import uuid
from decimal import Decimal
import pytest
from sqlalchemy import select

from app.core.exceptions import BadRequestException
from app.models.appointment import LichKham
from app.models.compliance import GiayPhepCoSo
from app.models.content import BaiVietTinTuc, MauBieuYTe
from app.models.medical import DichVu, KhaiNiem, Thuoc
from app.models.specialized import LieuTrinhDieuTri
from app.models.user import BenhNhan, ChuyenKhoa, PhongKham
from app.services.admin.bff.admin_sync_service import AdminSyncService


@pytest.mark.asyncio
async def test_sync_relational_tables_creates_and_updates_core_collections(db_session):
    service = AdminSyncService()
    suffix = uuid.uuid4().hex[:6].upper()

    lic_no = f"GPHD-{suffix}"
    await service.sync_relational_tables(
        db_session,
        "clinicSettings",
        {"giayPhepHoatDong": lic_no, "tenPhongKham": "Clinic Ban Đầu", "diaChi": "Hà Nội"},
    )
    await service.sync_relational_tables(
        db_session,
        "clinicSettings",
        {"giayPhepHoatDong": lic_no, "tenPhongKham": "Clinic Đã Cập Nhật", "diaChi": "TP.HCM"},
    )
    lic_row = (await db_session.execute(select(GiayPhepCoSo).where(GiayPhepCoSo.so_giay_phep == lic_no))).scalar_one()
    assert lic_row.ten_co_so == "Clinic Đã Cập Nhật"
    assert lic_row.ghi_chu == "TP.HCM"

    patient_code = f"BN-{suffix}"
    await service.sync_relational_tables(
        db_session,
        "patients",
        [{"maBN": patient_code, "hoTen": "Nguyễn Test", "nhomMau": "A+", "diUng": "Không"}],
    )
    await service.sync_relational_tables(
        db_session,
        "patients",
        [{"maBN": patient_code, "nhomMau": "AB+", "diUng": "Penicillin"}],
    )
    bn_row = (
        await db_session.execute(select(BenhNhan).where(BenhNhan.ma_dinh_danh_y_te == patient_code))
    ).scalar_one()
    assert bn_row.nhom_mau == "AB+"
    assert bn_row.di_ung_thuoc == "Penicillin"

    apt_code = f"LH-{suffix}"
    await service.sync_relational_tables(
        db_session,
        "appointments",
        [{"maLH": apt_code, "trangThai": "Chờ xác nhận", "ngayDatLich": "2026-12-01T09:15", "trieuChung": "Ho khan"}],
    )
    await service.sync_relational_tables(
        db_session,
        "appointments",
        [{"maLH": apt_code, "trangThai": "Xác nhận", "ngayDatLich": "2026-12-01T10:30", "trieuChung": "Sốt nhẹ"}],
    )
    apt_row = (await db_session.execute(select(LichKham).where(LichKham.ma_lich_kham == apt_code))).scalar_one()
    assert apt_row.trang_thai == "da_xac_nhan"
    assert apt_row.ly_do_kham == "Sốt nhẹ"
    assert apt_row.gio_kham.hour == 10
    assert apt_row.gio_kham.minute == 30

    tpl_code = f"MAU-{suffix}"
    await service.sync_relational_tables(
        db_session,
        "templates",
        [{"id": tpl_code, "tenMau": "Mẫu 1", "noiDung": "Nội dung A", "loaiMau": "DON_THUOC"}],
    )
    await service.sync_relational_tables(
        db_session,
        "templates",
        [{"id": tpl_code, "tenMau": "Mẫu 1 Sửa", "noiDung": "Nội dung B", "loaiMau": "DON_THUOC"}],
    )
    tpl_row = (await db_session.execute(select(MauBieuYTe).where(MauBieuYTe.ma_mau == tpl_code))).scalar_one()
    assert tpl_row.ten_mau == "Mẫu 1 Sửa"
    assert tpl_row.noi_dung_text == "Nội dung B"

    art_id = f"tin-{suffix.lower()}"
    await service.sync_relational_tables(
        db_session,
        "newsArticles",
        [{"id": art_id, "tieuDe": "Bài viết A", "noiDung": "<p>A</p>", "luotXem": 3}],
    )
    await service.sync_relational_tables(
        db_session,
        "newsArticles",
        [{"id": art_id, "tieuDe": "Bài viết B", "noiDung": "<p>B</p>", "luotXem": 9}],
    )
    art_row = (
        await db_session.execute(select(BaiVietTinTuc).where(BaiVietTinTuc.slug == f"bai-viet-{art_id}"))
    ).scalar_one()
    assert art_row.tieu_de == "Bài viết B"
    assert art_row.luot_xem == 9

    tc_code = f"LT-{suffix}"
    await service.sync_relational_tables(
        db_session,
        "treatmentCourses",
        [{"maDangKy": tc_code, "tenLieuTrinh": "Vật lý trị liệu", "soBuoiDaTap": 2, "tongSoBuoi": 5}],
    )
    await service.sync_relational_tables(
        db_session,
        "treatmentCourses",
        [{"maDangKy": tc_code, "soBuoiDaTap": 5, "tongSoBuoi": 5}],
    )
    tc_row = (
        await db_session.execute(select(LieuTrinhDieuTri).where(LieuTrinhDieuTri.ma_lieu_trinh == tc_code))
    ).scalar_one()
    assert tc_row.so_buoi_da_thuc_hien == 5
    assert tc_row.trang_thai == "HOAN_THANH"


@pytest.mark.asyncio
async def test_sync_relational_tables_rejects_staff_list(db_session):
    service = AdminSyncService()
    with pytest.raises(BadRequestException):
        await service.sync_relational_tables(db_session, "staffList", [{"id": "S1"}])


@pytest.mark.asyncio
async def test_sync_catalog_relational_tables_and_unit_rename(db_session):
    service = AdminSyncService()
    suffix = uuid.uuid4().hex[:6].upper()

    ck_code = f"CK{suffix}"
    ck_name = f"Khoa Test {suffix}"
    await service.sync_catalog_relational_tables(
        db_session,
        "chuyenKhoa",
        [{"maChuyenKhoa": ck_code, "tenChuyenKhoa": ck_name, "viTriPhong": "Tầng 2", "trangThai": True}],
    )
    ck_row = (await db_session.execute(select(ChuyenKhoa).where(ChuyenKhoa.ma_chuyen_khoa == ck_code))).scalar_one()
    assert ck_row.ten_chuyen_khoa == ck_name

    room_code = f"P-{suffix}"
    await service.sync_catalog_relational_tables(
        db_session,
        "khoaPhong",
        [{"maPhong": room_code, "tenPhong": "Phòng 201", "chuyenKhoa": ck_name, "trangThai": True}],
    )
    room_row = (await db_session.execute(select(PhongKham).where(PhongKham.ma_phong == room_code))).scalar_one()
    assert room_row.chuyen_khoa_id == ck_row.id

    old_unit = f"ĐơnVịCũ_{suffix}"
    new_unit = f"ĐơnVịMới_{suffix}"
    dv_code = f"DV-{suffix}"
    thuoc_code = f"TH-{suffix}"
    icd_code = f"J99.{suffix[:2]}"

    await service.sync_catalog_relational_tables(
        db_session,
        "dichVu",
        [{"maDV": dv_code, "tenDV": "Siêu âm tổng quát", "giaDV": 250000, "donViTinh": old_unit}],
    )
    await service.sync_catalog_relational_tables(
        db_session,
        "thuocVatTu",
        [{"maThuoc": thuoc_code, "tenThuoc": "Paracetamol 500mg", "dvt": old_unit}],
    )
    await service.sync_catalog_relational_tables(
        db_session,
        "danhMucBenh",
        [{"maICD": icd_code, "tenBenh": "Bệnh hô hấp mẫu"}],
    )

    catalogs = {
        "dichVu": [{"maDV": dv_code, "donViTinh": old_unit}],
        "thuocVatTu": [{"maThuoc": thuoc_code, "dvt": old_unit}],
    }
    await service.sync_catalog_relational_tables(
        db_session,
        "donViTinh",
        [{"id": f"DVT-{suffix}", "ma": f"U{suffix}", "ten": new_unit}],
        prev_items=[{"id": f"DVT-{suffix}", "ma": f"U{suffix}", "ten": old_unit}],
        catalogs=catalogs,
    )

    dv_row = (await db_session.execute(select(DichVu).where(DichVu.ma_dich_vu == dv_code))).scalar_one()
    thuoc_row = (await db_session.execute(select(Thuoc).where(Thuoc.ma_thuoc_noi_bo == thuoc_code))).scalar_one()
    icd_row = (await db_session.execute(select(KhaiNiem).where(KhaiNiem.ma_khai_niem == icd_code))).scalar_one()

    assert dv_row.don_gia == Decimal("250000")
    assert dv_row.don_vi_tinh == new_unit
    assert thuoc_row.don_vi_tinh == new_unit
    assert icd_row.loai_khai_niem == "benh_icd10"
    assert catalogs["dichVu"][0]["donViTinh"] == new_unit
    assert catalogs["thuocVatTu"][0]["dvt"] == new_unit
