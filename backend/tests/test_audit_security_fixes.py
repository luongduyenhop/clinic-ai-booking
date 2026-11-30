"""Hồi quy cho các lỗi bảo mật/thanh toán phát hiện ở đợt audit (.audit/01-system-map.md).

Mỗi test khóa một lỗ hổng đã sửa ở bước 2 (.audit/02-be-contract.md):
RBAC/IDOR lâm sàng, route CLS trùng, guard admin theo chuỗi URL, lịch nghỉ,
lịch hẹn, trạng thái hóa đơn, webhook SePay, chốt ca, đồng bộ blob tài chính.
"""
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from unittest.mock import patch

import pytest
from sqlalchemy import func, select

from app.core.exceptions import UnprocessableEntityException
from app.models.medical import DonThuoc, HoaDon, LuotKham, PhieuThuChi
from app.models.user import NguoiDung, VaiTroEnum
from app.services.billing.cashier_helpers import normalize_payment_method
from app.services.billing.cashier_shift_service import _summarize_slips


async def _encounter(db, booking, benh_nhan, bac_si) -> LuotKham:
    lk = LuotKham(
        benh_nhan_id=benh_nhan.id,
        bac_si_id=bac_si.id,
        thoi_gian_bat_dau=datetime.now(timezone.utc),
    )
    db.add(lk)
    await db.flush()
    return lk


async def _prescription(db, lk: LuotKham, bac_si) -> DonThuoc:
    rx = DonThuoc(
        ma_don_thuoc=f"DT-AUD-{lk.id}",
        luot_kham_id=lk.id,
        bac_si_ke_don_id=bac_si.id,
        ngay_ke_don=datetime.now(timezone.utc),
    )
    db.add(rx)
    await db.flush()
    return rx


async def _invoice(db, benh_nhan, trang_thai="chua_thu", thuc_thu="300000.00", suffix="A") -> HoaDon:
    hd = HoaDon(
        ma_hoa_don=f"HD-261130-AUD{suffix}{benh_nhan.id}",
        benh_nhan_id=benh_nhan.id,
        tong_tien=Decimal(thuc_thu),
        mien_giam=Decimal("0.00"),
        thuc_thu=Decimal(thuc_thu),
        phuong_thuc_thanh_toan="tien_mat",
        trang_thai=trang_thai,
    )
    db.add(hd)
    await db.flush()
    return hd


# ---------------------------------------------------------------- RBAC / IDOR lâm sàng

@pytest.mark.asyncio
async def test_patient_cannot_seal_and_sign_encounter(api_client, booking, db_session):
    lk = await _encounter(db_session, booking, booking.bn_a, booking.bs_x)
    res = await api_client.post(f"/api/v1/clinical/encounters/{lk.id}/seal-and-sign", headers=booking.tokens["bn_a"])
    assert res.status_code == 403, res.text
    res_other_doc = await api_client.post(
        f"/api/v1/clinical/encounters/{lk.id}/seal-and-sign", headers=booking.tokens["bs_y"]
    )
    assert res_other_doc.status_code == 403, res_other_doc.text
    await db_session.refresh(lk)
    assert not lk.is_locked


@pytest.mark.asyncio
@pytest.mark.parametrize("method,suffix,body", [
    ("put", "", {"loi_dan_uong_thuoc": "sua trai phep"}),
    ("post", "/validate", None),
    ("post", "/supersede", {"ly_do": "thay the trai phep"}),
])
async def test_prescription_mutations_require_owning_doctor(api_client, booking, db_session, method, suffix, body):
    lk = await _encounter(db_session, booking, booking.bn_a, booking.bs_x)
    rx = await _prescription(db_session, lk, booking.bs_x)
    url = f"/api/v1/clinical/prescriptions/{rx.id}{suffix}"
    for who in ("bn_a", "bs_y"):
        res = await getattr(api_client, method)(url, headers=booking.tokens[who], json=body)
        assert res.status_code == 403, f"{who}: {res.text}"
    await db_session.refresh(rx)
    assert rx.trang_thai == "DRAFT"


@pytest.mark.asyncio
async def test_patient_cannot_write_cls_results(api_client, booking):
    # Route trùng /subclinical/orders/{id}/results trước đây chỉ cần đăng nhập.
    res = await api_client.post(
        "/api/v1/subclinical/orders/999999/results",
        headers=booking.tokens["bn_a"],
        json={"ket_qua_chi_tiet": "gia mao"},
    )
    assert res.status_code == 403, res.text
    res2 = await api_client.put(
        "/api/v1/clinical/orders/999999/result",
        headers=booking.tokens["bn_a"],
        json={"ket_qua_chi_tiet": "gia mao"},
    )
    assert res2.status_code == 403, res2.text


def test_cls_results_route_registered_once():
    from app.routers.subclinical import router
    routes = [
        r for r in router.routes
        if getattr(r, "path", "") == "/subclinical/orders/{order_id}/results" and "POST" in r.methods
    ]
    assert len(routes) == 1


@pytest.mark.asyncio
async def test_vitals_and_allergy_check_are_doctor_only(api_client, booking, db_session):
    lk = await _encounter(db_session, booking, booking.bn_a, booking.bs_x)
    vitals = {"systolic_bp": 120, "diastolic_bp": 80, "heart_rate": 70, "body_temperature": 37}
    res = await api_client.post(f"/api/v1/clinical/encounters/{lk.id}/vitals", headers=booking.tokens["bn_b"], json=vitals)
    assert res.status_code == 403, res.text
    res2 = await api_client.post(
        "/api/v1/clinical/allergy-check",
        headers=booking.tokens["bn_b"],
        json={"patient_id": booking.bn_a.id, "active_ingredient": "Paracetamol"},
    )
    assert res2.status_code == 403, res2.text


@pytest.mark.asyncio
async def test_amendments_of_other_patient_not_readable(api_client, booking, db_session):
    lk = await _encounter(db_session, booking, booking.bn_a, booking.bs_x)
    res = await api_client.get(f"/api/v1/clinical/encounters/{lk.id}/amendments", headers=booking.tokens["bn_b"])
    assert res.status_code == 403, res.text
    own = await api_client.get(f"/api/v1/clinical/encounters/{lk.id}/amendments", headers=booking.tokens["bn_a"])
    assert own.status_code == 200, own.text


@pytest.mark.asyncio
async def test_copy_prescription_requires_same_patient(api_client, booking, db_session):
    lk_a = await _encounter(db_session, booking, booking.bn_a, booking.bs_x)
    lk_b = await _encounter(db_session, booking, booking.bn_b, booking.bs_y)
    rx_b = await _prescription(db_session, lk_b, booking.bs_y)
    res = await api_client.post(
        f"/api/v1/clinical/encounters/{lk_a.id}/copy-prescription/{rx_b.id}", headers=booking.tokens["bs_x"]
    )
    assert res.status_code == 403, res.text


# ---------------------------------------------------------------- RBAC admin / lịch nghỉ / lịch hẹn

@pytest.mark.asyncio
async def test_patient_cannot_read_admin_patient_directory(api_client, booking):
    res = await api_client.get("/api/v1/admin/patients", headers=booking.tokens["bn_a"])
    assert res.status_code == 403, res.text


@pytest.mark.asyncio
async def test_doctor_cannot_approve_leave_or_trigger_mass_actions(api_client, booking):
    for url in (
        "/api/v1/admin/leaves/1/approve",
        "/api/v1/admin/rosters/generate-shifts",
        "/api/v1/admin/shifts/1/postpone-and-cancel",
    ):
        res = await api_client.post(url, headers=booking.tokens["bs_x"], json={})
        assert res.status_code == 403, f"{url}: {res.text}"


@pytest.mark.asyncio
async def test_leave_registration_scope(api_client, booking):
    today = date.today() + timedelta(days=30)
    body = {
        "bac_si_id": booking.bs_y.id,
        "loai_nghi": "NGHI_DOT_XUAT",
        "tu_ngay": today.isoformat(),
        "den_ngay": today.isoformat(),
        "ly_do": "khong hop le",
    }
    res_patient = await api_client.post("/api/v1/schedules/leaves", headers=booking.tokens["bn_a"], json=body)
    assert res_patient.status_code == 403, res_patient.text
    res_other_doc = await api_client.post("/api/v1/schedules/leaves", headers=booking.tokens["bs_x"], json=body)
    assert res_other_doc.status_code == 403, res_other_doc.text
    res_admin_staff = await api_client.post(
        "/api/v1/admin/staff/doctor-leaves", headers=booking.tokens["bs_x"], json=body
    )
    assert res_admin_staff.status_code == 403, res_admin_staff.text


@pytest.mark.asyncio
async def test_cashier_cannot_cancel_or_confirm_appointments(api_client, booking):
    await booking.tao_tai_khoan("cashier", VaiTroEnum.THU_NGAN.value)
    lich = await booking.tao_lich(booking.bn_a, booking.bs_x, datetime.now(timezone.utc) + timedelta(days=3))
    res = await api_client.post(
        f"/api/v1/appointments/{lich.id}/cancel", headers=booking.tokens["cashier"], json={"ly_do_huy": "thu ngan huy"}
    )
    assert res.status_code == 403, res.text
    res2 = await api_client.post(f"/api/v1/appointments/{lich.id}/confirm", headers=booking.tokens["cashier"])
    assert res2.status_code == 403, res2.text


# ---------------------------------------------------------------- Thanh toán

def test_payment_method_whitelist():
    assert normalize_payment_method("VIETQR") == "chuyen_khoan"
    assert normalize_payment_method(None) == "tien_mat"
    with pytest.raises(UnprocessableEntityException):
        normalize_payment_method("tien_ao")


@pytest.mark.asyncio
@pytest.mark.parametrize("trang_thai", ["da_hoan_tien", "hoan_tien_mot_phan"])
async def test_refunded_invoice_cannot_be_paid_or_cancelled(api_client, booking, db_session, trang_thai):
    await booking.tao_tai_khoan("cashier", VaiTroEnum.THU_NGAN.value)
    hd = await _invoice(db_session, booking.bn_a, trang_thai=trang_thai)
    pay = await api_client.post(
        f"/api/v1/cashier/invoices/{hd.id}/pay",
        headers=booking.tokens["cashier"],
        json={"phuong_thuc_thanh_toan": "tien_mat", "so_tien_khach_tra": 300000},
    )
    assert pay.status_code == 409, pay.text
    cancel = await api_client.post(
        f"/api/v1/cashier/invoices/{hd.id}/cancel", headers=booking.tokens["cashier"], params={"ly_do": "huy sai"}
    )
    assert cancel.status_code == 409, cancel.text


@pytest.mark.asyncio
async def test_pay_rejects_unknown_payment_method(api_client, booking, db_session):
    await booking.tao_tai_khoan("cashier", VaiTroEnum.THU_NGAN.value)
    hd = await _invoice(db_session, booking.bn_a)
    pay = await api_client.post(
        f"/api/v1/cashier/invoices/{hd.id}/pay",
        headers=booking.tokens["cashier"],
        json={"phuong_thuc_thanh_toan": "tien_ao", "so_tien_khach_tra": 300000},
    )
    assert pay.status_code == 422, pay.text
    await db_session.refresh(hd)
    assert hd.trang_thai == "chua_thu"


@pytest.mark.asyncio
async def test_sepay_webhook_fails_closed_without_token_outside_debug(api_client):
    with patch("app.services.billing.cashier_webhook_service.settings") as s:
        s.is_hosted = False
        s.DEBUG = False
        s.SEPAY_WEBHOOK_TOKEN = None
        s.SEPAY_API_KEY = None
        res = await api_client.post(
            "/api/v1/webhook/sepay", json={"transferType": "in", "transferAmount": 1000, "content": "x"}
        )
    assert res.status_code == 403, res.text


@pytest.mark.asyncio
async def test_sepay_webhook_is_idempotent_per_transaction(api_client, booking, db_session):
    hd = await _invoice(db_session, booking.bn_a, thuc_thu="250000.00", suffix="SP")
    body = {
        "id": 98765001,
        "transferType": "in",
        "transferAmount": 250000,
        "content": f"CLINIC HD {hd.id} BN",
        "referenceCode": "FT-AUDIT-1",
    }
    with patch("app.services.billing.cashier_webhook_service.settings") as s:
        s.is_hosted = False
        s.SEPAY_WEBHOOK_TOKEN = "tok_audit_2026"
        s.SEPAY_API_KEY = None
        headers = {"Authorization": "Apikey tok_audit_2026"}
        first = await api_client.post("/api/v1/webhook/sepay", json=body, headers=headers)
        second = await api_client.post("/api/v1/webhook/sepay", json=body, headers=headers)
    assert first.status_code == 200 and first.json()["data"]["success"] is True, first.text
    assert second.status_code == 200 and second.json()["data"]["success"] is True, second.text
    assert "đã được xử lý" in second.json()["data"]["message"]
    count = (
        await db_session.execute(
            select(func.count(PhieuThuChi.id)).where(PhieuThuChi.hoa_don_id == hd.id, PhieuThuChi.loai_phieu == "THU")
        )
    ).scalar_one()
    assert count == 1


@pytest.mark.asyncio
async def test_sepay_does_not_treat_random_hd_text_as_invoice(api_client, booking, db_session):
    await _invoice(db_session, booking.bn_a, thuc_thu="100000.00", suffix="RX")
    with patch("app.services.billing.cashier_webhook_service.settings") as s:
        s.is_hosted = False
        s.SEPAY_WEBHOOK_TOKEN = "tok_audit_2026"
        s.SEPAY_API_KEY = None
        res = await api_client.post(
            "/api/v1/webhook/sepay",
            json={"id": 98765002, "transferType": "in", "transferAmount": 100000, "content": "THANH TOAN HDX 1"},
            headers={"Authorization": "Apikey tok_audit_2026"},
        )
    assert res.status_code == 200
    assert res.json()["data"]["success"] is False


def test_shift_summary_nets_refunds_and_counts_ewallet():
    class Slip:
        def __init__(self, loai, pt, tien):
            self.loai_phieu, self.phuong_thuc, self.so_tien = loai, pt, Decimal(tien)

    summary = _summarize_slips(
        [Slip("THU", "tien_mat", "500000"), Slip("CHI", "tien_mat", "200000"), Slip("THU", "vi_dien_tu", "100000")],
        1,
        "TN",
    )
    assert summary.tong_tien_mat == Decimal("300000")
    assert summary.tong_vi_dien_tu == Decimal("100000")
    assert summary.tong_tien_hoan == Decimal("200000")
    assert summary.so_phieu_chi == 1
    assert summary.tong_doanh_thu == Decimal("400000")


@pytest.mark.asyncio
async def test_staff_voucher_blob_cannot_mark_invoice_paid(api_client, booking, db_session):
    await booking.tao_tai_khoan("cashier", VaiTroEnum.THU_NGAN.value)
    hd = await _invoice(db_session, booking.bn_a, thuc_thu="900000.00", suffix="BL")
    res = await api_client.put(
        "/api/v1/staff/collections/vouchers",
        headers=booking.tokens["cashier"],
        json={"items": [{"id": "PT-FAKE", "maPhieu": "PT-FAKE", "invoiceId": hd.id, "daThu": True, "tongTien": 1}]},
    )
    assert res.status_code == 200, res.text
    await db_session.refresh(hd)
    assert hd.trang_thai == "chua_thu"
    assert hd.thuc_thu == Decimal("900000.00")


# ---------------------------------------------------------------- Auth

@pytest.mark.asyncio
async def test_register_patient_with_taken_phone_returns_409(api_client, booking, db_session):
    nd = (await db_session.execute(
        select(NguoiDung).where(NguoiDung.email == f"bn_a.{booking.suffix}@test.local")
    )).scalar_one()
    nd.so_dien_thoai = "0909000111"
    await db_session.flush()
    with patch("app.routers.auth.settings") as s:
        s.is_demo = False
        res = await api_client.post("/api/v1/auth/register-patient", json={
            "ho_ten": "Nguyen Van Trung",
            "email": f"dup.{booking.suffix}@example.com",
            "so_dien_thoai": "0909000111",
            "mat_khau": "MatKhau@2026",
            "ngay_sinh": "1990-01-01",
            "gioi_tinh": "Nam",
        })
    assert res.status_code == 409, res.text


@pytest.mark.asyncio
async def test_doctor_can_read_schedule_matrix(api_client, booking):
    # F5 ở bước 1 nghi BAC_SI bị 403; thực tế path /shifts -> SHIFT_SCHEDULING.view mà BAC_SI có.
    res = await api_client.get(
        "/api/v1/admin/shifts/schedule-matrix",
        headers=booking.tokens["bs_x"],
        params={"tu_ngay": date.today().isoformat(), "den_ngay": (date.today() + timedelta(days=6)).isoformat()},
    )
    assert res.status_code == 200, res.text


@pytest.mark.asyncio
async def test_invoice_list_tat_ca_includes_refunded_and_cancelled(api_client, booking, db_session):
    await booking.tao_tai_khoan("cashier", VaiTroEnum.THU_NGAN.value)
    refunded = await _invoice(db_session, booking.bn_a, trang_thai="da_hoan_tien", suffix="RF")
    pending = await _invoice(db_session, booking.bn_a, trang_thai="chua_thu", suffix="PD")
    res_all = await api_client.get(
        "/api/v1/cashier/invoices", headers=booking.tokens["cashier"], params={"trang_thai": "tat_ca", "page_size": 200}
    )
    ids_all = {item["id"] for item in res_all.json()["data"]["items"]}
    assert {refunded.id, pending.id} <= ids_all
    res_default = await api_client.get(
        "/api/v1/cashier/invoices", headers=booking.tokens["cashier"], params={"page_size": 200}
    )
    ids_default = {item["id"] for item in res_default.json()["data"]["items"]}
    assert pending.id in ids_default and refunded.id not in ids_default
