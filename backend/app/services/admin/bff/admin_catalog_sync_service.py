from typing import Any, Optional
from sqlalchemy import and_, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ConflictException
from app.models.appointment import HangDoiKham, LichKham, LichLamViec
from app.models.medical import (
    ChanDoan,
    ChiDinh,
    ChiTietDonThuoc,
    DichVu,
    KhaiNiem,
    PhieuKhamChuyenKhoa,
    Thuoc,
)
from app.models.specialized import ChiTietGoiKham, ChiTietGoiKhamDaMua
from app.models.user import BacSi, ChuyenKhoa, PhongKham


def _parse_prefixed_int(raw: str, prefix: str) -> Optional[int]:
    if not raw.startswith(prefix):
        return None
    try:
        return int(raw.replace(prefix, ""))
    except ValueError:
        return None


async def _ensure_unreferenced(db: AsyncSession, checks: list[tuple[Any, Any, str]]) -> None:
    reasons = []
    for col, condition, label in checks:
        cnt = (await db.execute(select(func.count(col)).where(condition))).scalar() or 0
        if cnt > 0:
            reasons.append(f"{cnt} {label}")
    if not reasons:
        return
    details = ", ".join(reasons)
    raise ConflictException(
        f"Dữ liệu này không xóa được vì đang được liên kết với dữ liệu khác: {details}. "
        "Vui lòng hủy liên kết hoặc chuyển sang trạng thái Tạm ngưng!"
    )


async def _delete_target_or_conflict(db: AsyncSession, target: Any) -> None:
    try:
        await db.delete(target)
        await db.flush()
    except IntegrityError:
        await db.rollback()
        raise ConflictException(
            "Dữ liệu này không xóa được vì đang được liên kết với dữ liệu khác: Ràng buộc toàn vẹn cơ sở dữ liệu y tế."
        )


class AdminCatalogSyncService:

    async def delete_catalog_relational_item(
        self,
        db: AsyncSession,
        sub_key: str,
        item: dict,
        item_key: Optional[str] = None,
    ) -> None:
        if not item or not isinstance(item, dict):
            return

        handlers = {
            "chuyenKhoa": self._delete_chuyen_khoa,
            "khoaPhong": self._delete_khoa_phong,
            "dichVu": self._delete_dich_vu,
            "thuocVatTu": self._delete_thuoc_vat_tu,
            "danhMucBenh": self._delete_danh_muc_benh,
            "donViTinh": self._check_don_vi_tinh_references,
        }
        handler = handlers.get(sub_key)
        if handler:
            await handler(db, item, item_key)

    async def _delete_chuyen_khoa(self, db: AsyncSession, item: dict, item_key: Optional[str]) -> None:
        code = str(item.get("maChuyenKhoa") or item.get("maCK") or item.get("ma") or item.get("id") or item_key or "").strip().upper()
        name = str(item.get("tenChuyenKhoa") or item.get("ten") or "").strip()
        raw_id = str(item.get("id") or "").strip()

        conditions = []
        if code:
            conditions.append(ChuyenKhoa.ma_chuyen_khoa == code[:50])
            code_id = _parse_prefixed_int(code, "CK-")
            if code_id is not None:
                conditions.append(ChuyenKhoa.id == code_id)
        if name:
            conditions.append(ChuyenKhoa.ten_chuyen_khoa == name[:100])
            conditions.append(ChuyenKhoa.ten_chuyen_khoa.ilike(name[:100]))
        if raw_id.isdigit():
            conditions.append(ChuyenKhoa.id == int(raw_id))
        else:
            parsed_id = _parse_prefixed_int(raw_id, "CK-")
            if parsed_id is not None:
                conditions.append(ChuyenKhoa.id == parsed_id)

        if not conditions:
            return
        target = (await db.execute(select(ChuyenKhoa).where(or_(*conditions)).limit(1))).scalar_one_or_none()
        if not target:
            return

        await _ensure_unreferenced(
            db,
            [
                (BacSi.id, BacSi.chuyen_khoa_id == target.id, "bác sĩ thuộc chuyên khoa"),
                (PhongKham.id, PhongKham.chuyen_khoa_id == target.id, "phòng khám trực thuộc"),
                (LichKham.id, LichKham.chuyen_khoa_id == target.id, "lịch khám hẹn của bệnh nhân"),
                (DichVu.id, DichVu.chuyen_khoa_id == target.id, "dịch vụ kỹ thuật"),
                (PhieuKhamChuyenKhoa.id, PhieuKhamChuyenKhoa.chuyen_khoa_id == target.id, "phiếu khám chuyên khoa"),
            ],
        )
        await _delete_target_or_conflict(db, target)

    async def _delete_khoa_phong(self, db: AsyncSession, item: dict, item_key: Optional[str]) -> None:
        code = str(item.get("maPhong") or item.get("id") or item_key or "").strip()
        name = str(item.get("tenPhong") or "").strip()
        raw_id = str(item.get("id") or "").strip()

        conditions = []
        if code:
            conditions.append(PhongKham.ma_phong == code[:50])
            conditions.append(PhongKham.ma_phong == code.replace(".", "")[:50])
            conditions.append(PhongKham.ma_phong == f"ROOM-{code}"[:50])
        if name:
            conditions.append(PhongKham.ten_phong == name[:100])
            conditions.append(PhongKham.ten_phong.ilike(name[:100]))
        if raw_id.isdigit():
            conditions.append(PhongKham.id == int(raw_id))
        elif "ROOM-DB-" in raw_id:
            parsed_id = _parse_prefixed_int(raw_id, "ROOM-DB-")
            if parsed_id is not None:
                conditions.append(PhongKham.id == parsed_id)

        if not conditions:
            return
        target = (await db.execute(select(PhongKham).where(or_(*conditions)).limit(1))).scalar_one_or_none()
        if not target:
            return

        await _ensure_unreferenced(
            db,
            [
                (BacSi.id, BacSi.phong_kham_id == target.id, "bác sĩ đang phụ trách/phân công"),
                (ChiDinh.id, ChiDinh.phong_thuc_hien_id == target.id, "chỉ định dịch vụ y tế tại phòng"),
                (DichVu.id, DichVu.phong_thuc_hien_id == target.id, "dịch vụ kỹ thuật liên kết phòng"),
                (LichLamViec.id, LichLamViec.phong_kham_id == target.id, "ca trực/lịch làm việc"),
                (PhieuKhamChuyenKhoa.id, PhieuKhamChuyenKhoa.phong_kham_id == target.id, "phiếu khám bệnh"),
                (HangDoiKham.id, HangDoiKham.phong_kham_id == target.id, "lượt hàng đợi khám"),
            ],
        )
        await _delete_target_or_conflict(db, target)

    async def _delete_dich_vu(self, db: AsyncSession, item: dict, item_key: Optional[str]) -> None:
        code = str(item.get("maDV") or item.get("id") or item_key or "").strip()
        name = str(item.get("tenDV") or "").strip()
        raw_id = str(item.get("id") or "").strip()

        conditions = []
        if code:
            conditions.append(DichVu.ma_dich_vu == code[:50])
        if name:
            conditions.append(DichVu.ten_dich_vu == name[:150])
            conditions.append(DichVu.ten_dich_vu.ilike(name[:150]))
        if raw_id.isdigit():
            conditions.append(DichVu.id == int(raw_id))

        if not conditions:
            return
        target = (await db.execute(select(DichVu).where(or_(*conditions)).limit(1))).scalar_one_or_none()
        if not target:
            return

        await _ensure_unreferenced(
            db,
            [
                (ChiDinh.id, ChiDinh.dich_vu_id == target.id, "chỉ định cận lâm sàng trong hồ sơ bệnh án"),
                (ChiTietGoiKham.id, ChiTietGoiKham.dich_vu_id == target.id, "cấu hình gói khám dịch vụ"),
                (ChiTietGoiKhamDaMua.id, ChiTietGoiKhamDaMua.dich_vu_id == target.id, "lượt gói dịch vụ đã mua của bệnh nhân"),
            ],
        )
        await _delete_target_or_conflict(db, target)

    async def _delete_thuoc_vat_tu(self, db: AsyncSession, item: dict, item_key: Optional[str]) -> None:
        code = str(item.get("maThuoc") or item.get("ma") or item.get("id") or item_key or "").strip().upper()
        name = str(item.get("tenThuoc") or item.get("ten") or "").strip()
        raw_id = str(item.get("id") or "").strip()

        conditions = []
        if code:
            conditions.append(Thuoc.ma_thuoc_noi_bo == code[:50])
        if name:
            conditions.append(Thuoc.ten_thuoc == name[:255])
            conditions.append(Thuoc.ten_thuoc.ilike(name[:255]))
        if raw_id.isdigit():
            conditions.append(Thuoc.id == int(raw_id))

        if not conditions:
            return
        target = (await db.execute(select(Thuoc).where(or_(*conditions)).limit(1))).scalar_one_or_none()
        if not target:
            return

        await _ensure_unreferenced(
            db,
            [
                (
                    ChiTietDonThuoc.id,
                    or_(ChiTietDonThuoc.thuoc_id == target.id, ChiTietDonThuoc.ten_thuoc == target.ten_thuoc),
                    "đơn thuốc đã kê cho bệnh nhân",
                ),
            ],
        )
        await _delete_target_or_conflict(db, target)

    async def _delete_danh_muc_benh(self, db: AsyncSession, item: dict, item_key: Optional[str]) -> None:
        code = str(item.get("maICD") or item.get("ma") or item.get("id") or item_key or "").strip().upper()
        name = str(item.get("tenBenh") or item.get("ten") or "").strip()
        raw_id = str(item.get("id") or "").strip()

        conditions = []
        if code:
            conditions.append(KhaiNiem.ma_khai_niem == code[:50])
        if name:
            conditions.append(KhaiNiem.ten_khai_niem == name[:255])
            conditions.append(KhaiNiem.ten_khai_niem.ilike(name[:255]))
        if raw_id.isdigit():
            conditions.append(KhaiNiem.id == int(raw_id))

        if not conditions:
            return
        stmt = select(KhaiNiem).where(and_(or_(*conditions), KhaiNiem.loai_khai_niem == "benh_icd10")).limit(1)
        target = (await db.execute(stmt)).scalar_one_or_none()
        if not target:
            return

        await _ensure_unreferenced(
            db,
            [
                (
                    ChanDoan.id,
                    or_(ChanDoan.khai_niem_id == target.id, ChanDoan.ma_icd10 == target.ma_khai_niem),
                    "hồ sơ chẩn đoán bệnh án của bệnh nhân",
                ),
            ],
        )
        await _delete_target_or_conflict(db, target)

    async def _check_don_vi_tinh_references(self, db: AsyncSession, item: dict, item_key: Optional[str]) -> None:
        unit_name = str(item.get("ten") or item.get("noiDung") or item.get("ma") or item_key or "").strip()
        if not unit_name:
            return

        await _ensure_unreferenced(
            db,
            [
                (Thuoc.id, Thuoc.don_vi_tinh == unit_name, "thuốc kê đơn trong danh mục"),
                (DichVu.id, DichVu.don_vi_tinh == unit_name, "dịch vụ kỹ thuật"),
            ],
        )
