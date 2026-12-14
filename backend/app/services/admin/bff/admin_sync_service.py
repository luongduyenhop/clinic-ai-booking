from datetime import datetime, time, timedelta, timezone
from typing import Any, Optional
from sqlalchemy import func, or_, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import BadRequestException
from app.models.bff_store import HeThongTrangThaiBff
from app.models.compliance import GiayPhepCoSo
from app.models.content import BaiVietTinTuc, MauBieuYTe
from app.models.medical import DichVu, KhaiNiem, Thuoc
from app.models.user import ChuyenKhoa, PhongKham
from app.services.admin.bff.admin_helpers import _parse_decimal_safe

SYNC_COLLECTIONS = [
    "patients",
    "appointments",
    "registrations",
    "paraclinicalTasks",
    "vouchers",
    "newsCategories",
    "newsArticles",
    "catalogs",
    "qaList",
    "roles",
    "templates",
    "auditLogs",
    "servicePackageRegistrations",
    "treatmentCourses",
    "corporateCheckups",
    "cashierClosings",
    "clinicSettings",
]

RELATIONAL_SYNC_KEYS = [
    "patients",
    "appointments",
    "registrations",
    "paraclinicalTasks",
    "templates",
    "newsArticles",
    "qaList",
    "vouchers",
    "cashierClosings",
    "servicePackageRegistrations",
    "treatmentCourses",
    "corporateCheckups",
    "clinicSettings",
]


def _resolve_is_active(item: dict) -> bool:
    raw = item.get("trangThai", True) if item.get("trangThai") is not None else item.get("is_active", True)
    return bool(raw)


def _parse_appointment_time(dt_str: Any) -> time:
    if not isinstance(dt_str, str) or "T" not in dt_str:
        return time(8, 0)
    try:
        t_parts = dt_str.split("T")[1][:5].split(":")
        return time(int(t_parts[0]), int(t_parts[1]))
    except Exception:
        return time(8, 0)


def _find_matching_prev_unit(item: dict, prev_items: list) -> Optional[dict]:
    item_id = str(item.get("id") or "").strip()
    item_code = str(item.get("ma") or "").strip().upper()
    for prev in prev_items:
        if not isinstance(prev, dict):
            continue
        p_id = str(prev.get("id") or "").strip()
        p_code = str(prev.get("ma") or "").strip().upper()
        if (item_id and p_id and item_id == p_id) or (item_code and p_code and item_code == p_code):
            return prev
    return None


def _rename_unit_in_catalogs(catalogs: Optional[dict], old_name: str, new_name: str) -> None:
    if catalogs is None:
        return
    for catalog_key in ("thuocVatTu", "dichVu"):
        for entry in catalogs.get(catalog_key) or []:
            if str(entry.get("dvt") or entry.get("donViTinh") or "").strip() == old_name:
                entry["dvt"] = new_name
                entry["donViTinh"] = new_name


class AdminSyncService:

    async def upsert_bff_key(
        self,
        db: AsyncSession,
        key: str,
        value: Any,
        user_id: Optional[int] = None,
    ) -> None:
        insert = sqlite_insert if db.bind.dialect.name == "sqlite" else pg_insert
        stmt = insert(HeThongTrangThaiBff).values(
            collection_key=key,
            data_json=value,
            updated_by_id=user_id,
        )
        await db.execute(
            stmt.on_conflict_do_update(
                index_elements=[HeThongTrangThaiBff.collection_key],
                set_={
                    "data_json": stmt.excluded.data_json,
                    "updated_by_id": stmt.excluded.updated_by_id,
                    "updated_at": func.now(),
                },
            )
        )

    async def append_audit_entry(
        self,
        db: AsyncSession,
        current_data: dict,
        audit_entry: Optional[dict],
        default_target: str,
        user_id: Optional[int] = None,
    ) -> None:
        if not audit_entry:
            return
        defaults = current_data.get("formDefaults") or {}
        now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        new_audit = {
            "id": f"AUD-{int(datetime.now().timestamp() * 1000) % 100000:05d}",
            "thoiGian": now_str,
            "nguoiDung": audit_entry.get("nguoiDung") or defaults.get("defaultDoctor", "BS.CKII Nguyễn Minh Hoàng"),
            "vaiTro": audit_entry.get("vaiTro") or "ADMIN",
            "hanhDong": audit_entry.get("hanhDong") or "UPDATE_DATA",
            "doiTuong": audit_entry.get("doiTuong") or default_target,
            "mucDich": audit_entry.get("mucDich") or "Thao tác nghiệp vụ quản lý phòng khám",
            "ip": "127.0.0.1",
            "ketQua": audit_entry.get("ketQua") or "THÀNH CÔNG",
        }
        audit_logs = [new_audit] + list(current_data.get("auditLogs") or [])
        current_data["auditLogs"] = audit_logs
        await self.upsert_bff_key(db, "auditLogs", audit_logs, user_id=user_id)

    async def sync_all_collections_to_relational(
        self,
        db: AsyncSession,
        data: dict,
        existing_bff_keys: Optional[set] = None,
    ) -> None:
        existing_bff_keys = existing_bff_keys or set()
        for key in SYNC_COLLECTIONS:
            if key not in existing_bff_keys and key in data:
                await self.upsert_bff_key(db, key, data[key])

        for key in RELATIONAL_SYNC_KEYS:
            if key in data:
                await self.sync_relational_tables(db, key, data[key])

        catalogs = data.get("catalogs") or {}
        if isinstance(catalogs, dict):
            for sub_key, sub_items in catalogs.items():
                await self.sync_catalog_relational_tables(db, sub_key, sub_items)

        await db.commit()

    async def sync_relational_tables(self, db: AsyncSession, collection_key: str, items: Any) -> None:
        if collection_key == "clinicSettings" and isinstance(items, dict):
            await self._sync_clinic_settings(db, items)
            return

        if not isinstance(items, list):
            return

        if collection_key == "staffList":
            raise BadRequestException(
                "staffList không còn được lưu qua dữ liệu BFF. Hãy dùng API hồ sơ nhân sự và bác sĩ chuyên dụng."
            )

        handlers = {
            "templates": self._sync_templates,
            "newsArticles": self._sync_news_articles,
        }
        handler = handlers.get(collection_key)
        if handler:
            await handler(db, items)

    async def _sync_clinic_settings(self, db: AsyncSession, items: dict) -> None:
        lic_no = str(items.get("giayPhepHoatDong") or "GPHĐ-001/SYT").strip()
        stmt = select(GiayPhepCoSo).where(GiayPhepCoSo.so_giay_phep == lic_no)
        existing = (await db.execute(stmt)).scalar_one_or_none()
        if existing:
            existing.ten_co_so = str(items.get("tenPhongKham") or existing.ten_co_so)
            existing.ghi_chu = str(items.get("diaChi") or existing.ghi_chu or "")
            return

        db.add(
            GiayPhepCoSo(
                so_giay_phep=lic_no,
                ten_co_so=str(items.get("tenPhongKham") or "Phòng khám Đa khoa Clinic-AI"),
                ngay_cap=datetime.now(timezone.utc) - timedelta(days=365),
                ngay_het_han=datetime.now(timezone.utc) + timedelta(days=365 * 4),
                pham_vi_hoat_dong="Khám chữa bệnh đa khoa ngoại trú",
                trang_thai="ACTIVE",
                ghi_chu=str(items.get("diaChi") or ""),
            )
        )

    async def _sync_templates(self, db: AsyncSession, items: list) -> None:
        for t in items:
            code = str(t.get("id") or t.get("maMau") or "").strip()
            if not code:
                continue
            stmt = select(MauBieuYTe).where(MauBieuYTe.ma_mau == code)
            existing = (await db.execute(stmt)).scalar_one_or_none()
            if existing:
                existing.ten_mau = str(t.get("tenMau") or existing.ten_mau)[:255]
                existing.noi_dung_text = str(t.get("noiDung") or existing.noi_dung_text or "")
                existing.loai_mau = str(t.get("loaiMau") or existing.loai_mau)[:30]
                continue

            db.add(
                MauBieuYTe(
                    ma_mau=code[:50],
                    ten_mau=str(t.get("tenMau") or code)[:255],
                    loai_mau=str(t.get("loaiMau") or "CHI_DINH_CLS")[:30],
                    noi_dung_text=str(t.get("noiDung") or "Mẫu biểu y tế"),
                    is_public=bool(t.get("trangThai", True)),
                )
            )

    async def _sync_news_articles(self, db: AsyncSession, items: list) -> None:
        for art in items:
            slug = f"bai-viet-{str(art.get('id') or '').lower().strip()}"
            if not slug or slug == "bai-viet-":
                continue
            stmt = select(BaiVietTinTuc).where(BaiVietTinTuc.slug == slug)
            existing = (await db.execute(stmt)).scalar_one_or_none()
            if existing:
                existing.tieu_de = str(art.get("tieuDe") or existing.tieu_de)[:255]
                existing.noi_dung_html = str(art.get("noiDung") or art.get("moTa") or existing.noi_dung_html)
                existing.luot_xem = int(art.get("luotXem") or existing.luot_xem or 0)
                continue

            db.add(
                BaiVietTinTuc(
                    tieu_de=str(art.get("tieuDe") or "Bài viết y khoa")[:255],
                    slug=slug[:255],
                    chuyen_muc=str(art.get("danhMuc") or "Y_HOC_THUONG_THUC")[:50],
                    tom_tat=str(art.get("moTa") or art.get("tomTat") or ""),
                    noi_dung_html=str(art.get("noiDung") or art.get("moTa") or "Nội dung bài viết"),
                    tac_gia=str(art.get("nguoiTao") or art.get("tacGia") or "Ban Biên Tập Clinic-AI")[:150],
                    luot_xem=int(art.get("luotXem") or 0),
                    is_published=art.get("trangThai") != "Bản nháp",
                )
            )

    async def sync_catalog_relational_tables(
        self,
        db: AsyncSession,
        sub_key: str,
        items: Any,
        prev_items: Optional[list] = None,
        catalogs: Optional[dict] = None,
    ) -> None:
        if not isinstance(items, list):
            return

        if sub_key == "donViTinh":
            await self._sync_catalog_don_vi_tinh(db, items, prev_items, catalogs)
            return

        catalog_handlers = {
            "khoaPhong": self._sync_catalog_khoa_phong,
            "dichVu": self._sync_catalog_dich_vu,
            "thuocVatTu": self._sync_catalog_thuoc_vat_tu,
            "danhMucBenh": self._sync_catalog_danh_muc_benh,
            "chuyenKhoa": self._sync_catalog_chuyen_khoa,
        }
        handler = catalog_handlers.get(sub_key)
        if handler:
            await handler(db, items)

    async def _resolve_chuyen_khoa_id(self, db: AsyncSession, ck_name: str) -> Optional[int]:
        if not ck_name:
            return None
        stmt_ck = (
            select(ChuyenKhoa.id)
            .where(
                or_(
                    ChuyenKhoa.ten_chuyen_khoa == ck_name,
                    ChuyenKhoa.ten_chuyen_khoa.ilike(f"%{ck_name}%"),
                    ChuyenKhoa.ma_chuyen_khoa.ilike(f"%{ck_name}%"),
                )
            )
            .limit(1)
        )
        return (await db.execute(stmt_ck)).scalar_one_or_none()

    async def _sync_catalog_khoa_phong(self, db: AsyncSession, items: list) -> None:
        for r in items:
            code = str(r.get("maPhong") or r.get("id") or "").strip()
            if not code:
                continue
            ck_id = await self._resolve_chuyen_khoa_id(db, str(r.get("chuyenKhoa") or "").strip())
            is_act = _resolve_is_active(r)
            existing = (await db.execute(select(PhongKham).where(PhongKham.ma_phong == code[:50]))).scalar_one_or_none()
            if existing:
                existing.ten_phong = str(r.get("tenPhong") or existing.ten_phong)[:100]
                if r.get("tang"):
                    existing.tang = str(r.get("tang"))[:20]
                if ck_id:
                    existing.chuyen_khoa_id = ck_id
                existing.is_active = is_act
                continue

            db.add(
                PhongKham(
                    ma_phong=code[:50],
                    ten_phong=str(r.get("tenPhong") or code)[:100],
                    tang=str(r.get("tang") or "Tầng 1")[:20],
                    chuyen_khoa_id=ck_id,
                    loai_phong="kham_benh",
                    is_active=is_act,
                )
            )

    async def _sync_catalog_dich_vu(self, db: AsyncSession, items: list) -> None:
        for s in items:
            code = str(s.get("maDV") or s.get("id") or "").strip()
            if not code:
                continue
            existing = (await db.execute(select(DichVu).where(DichVu.ma_dich_vu == code[:50]))).scalar_one_or_none()
            raw_price = s.get("giaDV") if s.get("giaDV") is not None else s.get("donGia")
            price = _parse_decimal_safe(raw_price)
            dvt_val = str(s.get("donViTinh") or s.get("dvt") or "Lần")[:30]
            nhom_val = str(s.get("loaiDV") or s.get("nhomDV") or "CLS")[:50]
            is_act = _resolve_is_active(s)
            if existing:
                existing.ten_dich_vu = str(s.get("tenDV") or existing.ten_dich_vu)[:150]
                existing.don_vi_tinh = dvt_val
                existing.ma_nhom_byt = nhom_val
                existing.is_active = is_act
                continue

            db.add(
                DichVu(
                    ma_dich_vu=code[:50],
                    ten_dich_vu=str(s.get("tenDV") or code)[:150],
                    don_gia=price,
                    don_vi_tinh=dvt_val,
                    ma_nhom_byt=nhom_val,
                    is_active=is_act,
                )
            )

    async def _sync_catalog_thuoc_vat_tu(self, db: AsyncSession, items: list) -> None:
        for item in items:
            code = str(item.get("maThuoc") or item.get("ma") or item.get("id") or "").strip().upper()
            if not code:
                continue
            name = str(item.get("tenThuoc") or item.get("ten") or code).strip()
            active_ing = str(item.get("hoatChat") or "").strip() or None
            strength = str(item.get("hamLuong") or "").strip() or None
            unit = str(item.get("dvt") or item.get("donViTinh") or "Viên").strip()[:50]
            usage = str(item.get("duongDung") or item.get("huongDan") or "Uống sau ăn").strip()[:100]
            is_act = _resolve_is_active(item)

            existing = (await db.execute(select(Thuoc).where(Thuoc.ma_thuoc_noi_bo == code[:50]))).scalar_one_or_none()
            if existing:
                existing.ten_thuoc = name[:255]
                if active_ing:
                    existing.hoat_chat = active_ing[:255]
                if strength:
                    existing.ham_luong = strength[:100]
                existing.don_vi_tinh = unit
                existing.duong_dung = usage
                existing.is_active = is_act
                continue

            db.add(
                Thuoc(
                    ma_thuoc_noi_bo=code[:50],
                    ten_thuoc=name[:255],
                    hoat_chat=active_ing[:255] if active_ing else None,
                    ham_luong=strength[:100] if strength else None,
                    don_vi_tinh=unit,
                    duong_dung=usage,
                    is_active=is_act,
                )
            )

    async def _sync_catalog_danh_muc_benh(self, db: AsyncSession, items: list) -> None:
        for item in items:
            code = str(item.get("maICD") or item.get("ma") or item.get("id") or "").strip().upper()
            if not code:
                continue
            name = str(item.get("tenBenh") or item.get("ten") or code).strip()
            chapter = str(item.get("chuongBenh") or item.get("moTa") or "").strip()[:255]
            is_act = _resolve_is_active(item)

            stmt = select(KhaiNiem).where(
                KhaiNiem.ma_khai_niem == code[:50],
                KhaiNiem.loai_khai_niem == "benh_icd10",
            )
            existing = (await db.execute(stmt)).scalar_one_or_none()
            if existing:
                existing.ten_khai_niem = name[:255]
                if chapter:
                    existing.mo_ta = chapter
                existing.is_active = is_act
                continue

            db.add(
                KhaiNiem(
                    ma_khai_niem=code[:50],
                    ten_khai_niem=name[:255],
                    loai_khai_niem="benh_icd10",
                    mo_ta=chapter or None,
                    is_active=is_act,
                )
            )

    async def _sync_catalog_chuyen_khoa(self, db: AsyncSession, items: list) -> None:
        for item in items:
            code = str(item.get("maChuyenKhoa") or item.get("maCK") or item.get("ma") or item.get("id") or "").strip().upper()
            if not code:
                continue
            name = str(item.get("tenChuyenKhoa") or item.get("ten") or code).strip()
            loc = str(item.get("viTriPhong") or "").strip()[:100]
            desc = str(item.get("moTa") or "").strip()
            is_act = _resolve_is_active(item)

            stmt = select(ChuyenKhoa).where(
                or_(
                    ChuyenKhoa.ma_chuyen_khoa == code[:50],
                    ChuyenKhoa.ten_chuyen_khoa == name[:100],
                )
            )
            existing = (await db.execute(stmt)).scalar_one_or_none()
            if existing:
                existing.ten_chuyen_khoa = name[:100]
                existing.ma_chuyen_khoa = code[:50]
                if loc:
                    existing.vi_tri_phong = loc
                if desc:
                    existing.mo_ta = desc
                existing.is_active = is_act
                continue

            db.add(
                ChuyenKhoa(
                    ma_chuyen_khoa=code[:50],
                    ten_chuyen_khoa=name[:100],
                    vi_tri_phong=loc or None,
                    mo_ta=desc or None,
                    is_active=is_act,
                )
            )

    async def _sync_catalog_don_vi_tinh(
        self,
        db: AsyncSession,
        items: list,
        prev_items: Optional[list],
        catalogs: Optional[dict],
    ) -> None:
        if not prev_items or not isinstance(items, list):
            return

        for item in items:
            if not isinstance(item, dict):
                continue
            item_code = str(item.get("ma") or "").strip().upper()
            new_name = str(item.get("ten") or item.get("noiDung") or item_code).strip()
            if not new_name:
                continue

            matched_prev = _find_matching_prev_unit(item, prev_items)
            if not matched_prev:
                continue

            old_name = str(matched_prev.get("ten") or matched_prev.get("noiDung") or matched_prev.get("ma") or "").strip()
            if not old_name or old_name == new_name:
                continue

            await db.execute(update(Thuoc).where(Thuoc.don_vi_tinh == old_name).values(don_vi_tinh=new_name))
            await db.execute(update(DichVu).where(DichVu.don_vi_tinh == old_name).values(don_vi_tinh=new_name))
            _rename_unit_in_catalogs(catalogs, old_name, new_name)
