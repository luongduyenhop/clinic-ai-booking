from datetime import datetime, timedelta, timezone
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from sqlalchemy import select

from app.models.appointment import LichKham
from app.models.compliance import NhatKyTruyCapDuLieuYTe
from app.models.medical import ChiDinh, DichVu, HoaDon, LuotKham
from app.models.user import BacSi, Quyen, TaiKhoan, VaiTro, VaiTroEnum, VaiTroQuyen
from app.services.admin.admin_rbac_service import admin_rbac_service
from app.services.appointment.appointment_service import clinic_now

_TODAY = clinic_now().date()
_WEEK = {"tu_ngay": _TODAY.isoformat(), "den_ngay": (_TODAY + timedelta(days=6)).isoformat()}
ENV_BANK = SimpleNamespace(
    SEPAY_ACCOUNT_NUMBER="9988776655",
    SEPAY_BANK_BIN="970422",
    SEPAY_BANK_NAME="MBBank",
    SEPAY_ACCOUNT_NAME="PHONG KHAM ENV",
)


async def _role(booking, key, role):
    if key not in booking.tokens:
        await booking.tao_tai_khoan(key, role)
    return booking.tokens[key]


async def _grant(db_session, role_code, codes):
    await admin_rbac_service._ensure_catalog(db_session)
    role = (await db_session.execute(select(VaiTro).where(VaiTro.ma_vai_tro == role_code))).scalar_one()
    perms = (await db_session.execute(select(Quyen).where(Quyen.ma_quyen.in_(codes)))).scalars().all()
    for perm in perms:
        db_session.add(VaiTroQuyen(vai_tro_id=role.id, quyen_id=perm.id))
    await db_session.commit()


async def _encounter(db_session, booking, benh_nhan, bac_si):
    lich = await booking.tao_lich(benh_nhan, bac_si, clinic_now())
    lk = LuotKham(lich_kham_id=lich.id, bac_si_id=bac_si.id, benh_nhan_id=benh_nhan.id,
                  thoi_gian_bat_dau=datetime.now(timezone.utc), ly_do_vao_kham="Batch 7")
    db_session.add(lk)
    await db_session.flush()
    return lk


@pytest.mark.asyncio
async def test_bac_si_khong_tao_ca_truc_va_mau_lich_cho_bac_si_khac(api_client, booking, db_session):
    await db_session.commit()
    day = (clinic_now() + timedelta(days=3)).date().isoformat()
    res = await api_client.post(
        "/api/v1/admin/shifts",
        json={"bac_si_id": booking.bs_y.id, "ngay_lam_viec": day, "ca_lam_viec": "chieu"},
        headers=booking.tokens["bs_x"],
    )
    assert res.status_code == 403, res.text
    res = await api_client.post(
        "/api/v1/admin/rosters",
        json={"bac_si_id": booking.bs_y.id, "thu_trong_tuan": 3, "ca_lam_viec": "chieu"},
        headers=booking.tokens["bs_x"],
    )
    assert res.status_code == 403, res.text
    res = await api_client.get("/api/v1/admin/shifts/schedule-matrix", params=_WEEK, headers=booking.tokens["bs_x"])
    assert res.status_code == 200, res.text


@pytest.mark.asyncio
@pytest.mark.parametrize("key,role", [("bs_x", None), ("le_tan", VaiTroEnum.LE_TAN.value)])
async def test_danh_ba_benh_nhan_quan_tri_chi_admin(api_client, booking, db_session, key, role):
    headers = booking.tokens[key] if role is None else await _role(booking, key, role)
    await db_session.commit()
    assert (await api_client.get("/api/v1/admin/patients", headers=headers)).status_code == 403
    res = await api_client.get(f"/api/v1/admin/patients/{booking.bn_a.id}", headers=headers)
    assert res.status_code == 403, res.text
    assert (await api_client.get("/api/v1/admin/patients", headers=booking.tokens["admin"])).status_code == 200


@pytest.mark.asyncio
async def test_ma_tran_quyen_khong_mo_duong_chiem_tai_khoan_admin(api_client, booking, db_session):
    headers = await _role(booking, "le_tan", VaiTroEnum.LE_TAN.value)
    await _grant(db_session, "le_tan", ["ROLE_RBAC.view", "ROLE_RBAC.update", "ROLE_RBAC.create"])
    await _grant(db_session, "benh_nhan", ["ROLE_RBAC.view"])
    admin_acc = (await db_session.execute(select(TaiKhoan).where(TaiKhoan.vai_tro == "admin"))).scalars().first()
    res = await api_client.post(
        f"/api/v1/admin/accounts/{admin_acc.id}/reset-password",
        json={"new_password": "Receptionist0wn3d"},
        headers=headers,
    )
    assert res.status_code == 403, res.text
    assert (await api_client.get("/api/v1/admin/staff", headers=headers)).status_code == 403
    assert (await api_client.get("/api/v1/admin/doctors", headers=booking.tokens["bn_a"])).status_code == 403
    assert (await api_client.get("/api/v1/admin/staff", headers=booking.tokens["admin"])).status_code == 200


@pytest.mark.asyncio
async def test_bo_quyen_trong_ma_tran_khong_doi_quyen_thuc_te(api_client, booking, db_session):
    await _role(booking, "le_tan", VaiTroEnum.LE_TAN.value)
    await db_session.commit()
    res = await api_client.put(
        "/api/v1/admin/rbac/roles/bac_si/permissions",
        json={"permission_codes": ["CLINICAL_EXAM.view"]},
        headers=booking.tokens["admin"],
    )
    assert res.status_code == 200, res.text
    res = await api_client.get("/api/v1/admin/shifts/schedule-matrix", params=_WEEK, headers=booking.tokens["bs_x"])
    assert res.status_code == 200, res.text


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "key,role,collection",
    [
        ("le_tan", VaiTroEnum.LE_TAN.value, "appointments"),
        ("le_tan", VaiTroEnum.LE_TAN.value, "patients"),
        ("bs_x", None, "registrations"),
        ("ktv", VaiTroEnum.KY_THUAT_VIEN.value, "paraclinicalTasks"),
        ("thu_ngan", VaiTroEnum.THU_NGAN.value, "vouchers"),
    ],
)
async def test_nhan_vien_khong_ghi_kho_json(api_client, booking, db_session, key, role, collection):
    headers = booking.tokens[key] if role is None else await _role(booking, key, role)
    await db_session.commit()
    res = await api_client.put(f"/api/v1/staff/collections/{collection}", json={"items": []}, headers=headers)
    assert res.status_code == 403, res.text


@pytest.mark.asyncio
async def test_kho_json_khong_ghi_lich_hen_benh_nhan_cls_vao_bang_that(api_client, booking, db_session):
    lich_b = await booking.tao_lich(booking.bn_b, booking.bs_y, clinic_now() + timedelta(days=2))
    lk = await _encounter(db_session, booking, booking.bn_a, booking.bs_x)
    booking.bn_b.di_ung_thuoc = "Penicillin"
    await db_session.commit()
    ngay_cu, trang_thai_cu = lich_b.ngay_kham, lich_b.trang_thai
    admin = booking.tokens["admin"]
    payloads = {
        "appointments": [
            {"maLH": lich_b.ma_lich_kham, "trangThai": "Đã hủy", "ngayDatLich": "2020-01-01 07:00"},
            {"maLH": "LH-FAKE-B7", "trangThai": "Xác nhận", "ngayDatLich": "2030-01-01 08:00"},
        ],
        "patients": [{"maBN": booking.bn_b.ma_dinh_danh_y_te, "diUng": "Không"}, {"maBN": "BN-NEW-B7", "hoTen": "BN B7"}],
        "paraclinicalTasks": [{"trangThai": "Đã có kết quả", "ketLuan": "Bình thường B7"}],
        "registrations": [{"vitals": {"chieuCao": 168}}],
    }
    for key, items in payloads.items():
        res = await api_client.put(f"/api/v1/admin/collections/{key}", json={"collectionKey": key, "items": items}, headers=admin)
        assert res.status_code == 200, res.text
    await db_session.refresh(lich_b)
    await db_session.refresh(booking.bn_b)
    assert (lich_b.ngay_kham, lich_b.trang_thai) == (ngay_cu, trang_thai_cu)
    assert booking.bn_b.di_ung_thuoc == "Penicillin"
    assert (await db_session.execute(select(LichKham).where(LichKham.ma_lich_kham == "LH-FAKE-B7"))).scalar_one_or_none() is None
    assert (await db_session.execute(select(ChiDinh).where(ChiDinh.luot_kham_id == lk.id))).scalars().all() == []


@pytest.mark.asyncio
async def test_luu_danh_muc_dich_vu_khong_doi_gia_dich_vu_mien_phi(api_client, booking, db_session):
    free = DichVu(ma_dich_vu="DV-FREE-B7", ten_dich_vu="Tư vấn miễn phí B7", don_gia=0, ma_nhom_byt="KB")
    paid = DichVu(ma_dich_vu="DV-PAID-B7", ten_dich_vu="Khám B7", don_gia=Decimal("200000"), ma_nhom_byt="KB")
    db_session.add_all([free, paid])
    await db_session.commit()
    boot = await api_client.get("/api/v1/admin/bootstrap", headers=booking.tokens["admin"])
    services = boot.json()["data"]["catalogs"]["dichVu"]
    for item in services:
        if item.get("maDV") == "DV-PAID-B7":
            item["tenDV"] = "Khám B7 (đổi tên)"
    services.append({"maDV": "DV-NEW-FREE-B7", "tenDV": "Dịch vụ mới 0đ", "donGia": 0})
    res = await api_client.put(
        "/api/v1/admin/catalogs/dichVu",
        json={"subKey": "dichVu", "items": services},
        headers=booking.tokens["admin"],
    )
    assert res.status_code == 200, res.text
    await db_session.refresh(free)
    await db_session.refresh(paid)
    assert Decimal(free.don_gia) == Decimal("0")
    assert Decimal(paid.don_gia) == Decimal("200000")
    new_free = (await db_session.execute(select(DichVu).where(DichVu.ma_dich_vu == "DV-NEW-FREE-B7"))).scalar_one()
    assert Decimal(new_free.don_gia) == Decimal("0")


@pytest.mark.asyncio
async def test_doanh_thu_dashboard_chi_tinh_tien_da_thu(api_client, booking, db_session):
    bs = await db_session.get(BacSi, booking.bs_x.id)
    bs.gia_kham_mac_dinh = Decimal("500000")
    await booking.tao_lich(booking.bn_a, booking.bs_x, clinic_now().replace(hour=10, minute=0, second=0, microsecond=0))
    now = datetime.now(timezone.utc)
    db_session.add_all([
        HoaDon(ma_hoa_don="HD-B7-PAID", benh_nhan_id=booking.bn_a.id, tong_tien=Decimal("120000"),
               so_tien_phai_thu=Decimal("120000"), thuc_thu=Decimal("120000"), trang_thai="da_thu", ngay_thanh_toan=now),
        HoaDon(ma_hoa_don="HD-B7-WAIT", benh_nhan_id=booking.bn_b.id, tong_tien=Decimal("900000"),
               so_tien_phai_thu=Decimal("900000"), thuc_thu=Decimal("0"), trang_thai="chua_thu"),
    ])
    await db_session.commit()
    res = await api_client.get("/api/v1/admin/dashboard-stats", headers=booking.tokens["admin"])
    assert res.status_code == 200, res.text
    data = res.json()["data"]
    assert Decimal(str(data["tong_doanh_thu_trong_ngay"])) == Decimal("120000")
    assert Decimal(str(data["doanh_thu_du_kien_hom_nay"])) >= Decimal("500000")


@pytest.mark.asyncio
async def test_thao_tac_quan_tri_nhay_cam_ghi_nhat_ky_that(api_client, booking, db_session):
    headers = await _role(booking, "le_tan", VaiTroEnum.LE_TAN.value)
    await db_session.commit()
    acc = (await db_session.execute(select(TaiKhoan).where(TaiKhoan.vai_tro == "le_tan"))).scalars().first()
    admin_acc = (await db_session.execute(select(TaiKhoan).where(TaiKhoan.vai_tro == "admin"))).scalars().first()
    admin = booking.tokens["admin"]
    assert (await api_client.post(f"/api/v1/admin/accounts/{acc.id}/reset-password",
                                  json={"new_password": "MatKhauMoi2026"}, headers=admin)).status_code == 200
    assert (await api_client.patch(f"/api/v1/admin/accounts/{acc.id}/status",
                                   json={"is_active": False}, headers=admin)).status_code == 200
    assert headers
    rows = (await db_session.execute(
        select(NhatKyTruyCapDuLieuYTe).where(NhatKyTruyCapDuLieuYTe.resource_id == acc.id)
    )).scalars().all()
    actions = {row.action for row in rows}
    assert {"RESET_PASSWORD", "LOCK_ACCOUNT"} <= actions
    assert all(row.user_id == admin_acc.id for row in rows)
    res = await api_client.get("/api/v1/admin/audit/logs", params={"action": "RESET_PASSWORD"}, headers=admin)
    assert res.status_code == 200 and res.json()["data"]["items"], res.text


@pytest.mark.asyncio
async def test_tai_khoan_ngan_hang_qr_chi_lay_tu_bien_moi_truong(api_client, booking, db_session):
    headers = await _role(booking, "le_tan", VaiTroEnum.LE_TAN.value)
    await db_session.commit()
    res = await api_client.put(
        "/api/v1/admin/collections/clinicSettings",
        json={"collectionKey": "clinicSettings", "items": {
            "tenPhongKham": "PK B7",
            "bankInfo": {"bankName": "Vietcombank", "accountNumber": "1111222233", "accountName": "KE GIAN"},
        }},
        headers=booking.tokens["admin"],
    )
    assert res.status_code == 200, res.text
    with patch("app.services.auth.staff_portal_service.settings", ENV_BANK):
        staff = (await api_client.get("/api/v1/staff/bootstrap", headers=headers)).json()["data"]
        admin = (await api_client.get("/api/v1/admin/bootstrap", headers=booking.tokens["admin"])).json()["data"]
    for data in (staff, admin):
        assert data["clinicSettings"]["bankInfo"]["accountNumber"] == "9988776655"


@pytest.mark.asyncio
async def test_huy_hoa_don_bat_buoc_ly_do_va_hoan_tien_ghi_nhat_ky(api_client, booking, db_session):
    headers = await _role(booking, "le_tan", VaiTroEnum.LE_TAN.value)
    cho_thu = HoaDon(ma_hoa_don="HD-B7-CANCEL", benh_nhan_id=booking.bn_a.id, tong_tien=Decimal("100000"),
                     so_tien_phai_thu=Decimal("100000"), thuc_thu=Decimal("0"), trang_thai="chua_thu")
    da_thu = HoaDon(ma_hoa_don="HD-B7-REFUND", benh_nhan_id=booking.bn_a.id, tong_tien=Decimal("100000"),
                    so_tien_phai_thu=Decimal("100000"), thuc_thu=Decimal("100000"), trang_thai="da_thu",
                    ngay_thanh_toan=datetime.now(timezone.utc))
    db_session.add_all([cho_thu, da_thu])
    await db_session.commit()
    res = await api_client.post(f"/api/v1/cashier/invoices/{cho_thu.id}/cancel", headers=headers)
    assert res.status_code == 422, res.text
    res = await api_client.post(f"/api/v1/cashier/invoices/{cho_thu.id}/cancel",
                                params={"ly_do": "Bệnh nhân đổi ý không khám"}, headers=headers)
    assert res.status_code == 200, res.text
    res = await api_client.post("/api/v1/cashier/refund",
                                json={"invoice_id": da_thu.id, "ly_do": "Bệnh nhân bỏ về"}, headers=headers)
    assert res.status_code == 200, res.text
    rows = (await db_session.execute(
        select(NhatKyTruyCapDuLieuYTe).where(NhatKyTruyCapDuLieuYTe.action == "REFUND_INVOICE",
                                             NhatKyTruyCapDuLieuYTe.resource_id == da_thu.id)
    )).scalars().all()
    assert rows and "Bệnh nhân bỏ về" in rows[0].purpose


@pytest.mark.asyncio
async def test_tai_khoan_thu_ngan_lam_duoc_viec_le_tan(api_client, booking, db_session):
    headers = await _role(booking, "thu_ngan", VaiTroEnum.THU_NGAN.value)
    lich = await booking.tao_lich(booking.bn_a, booking.bs_x, clinic_now() + timedelta(days=2))
    await db_session.commit()
    res = await api_client.post(
        "/api/v1/reception/patients",
        json={"ho_ten": "Bệnh nhân B7", "so_dien_thoai": "0912000777"},
        headers=headers,
    )
    assert res.status_code == 201, res.text
    res = await api_client.post(
        f"/api/v1/appointments/{lich.id}/cancel",
        json={"ly_do_huy": "Bệnh nhân gọi điện hủy lịch"},
        headers=headers,
    )
    assert res.status_code == 200, res.text
