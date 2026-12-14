import asyncio
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import patch

import pytest
import pytest_asyncio
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import settings
from app.core.database import Base
from app.models.medical import (
    ChiDinh,
    ChiTietHoaDon,
    DichVu,
    GiaoDichThanhToan,
    HoaDon,
    LuotKham,
    PhieuThuChi,
)
from app.models.user import BacSi, BenhNhan, NguoiDung, VaiTroEnum
from app.schemas.cashier import InvoiceCreateRequest
from app.services.billing.cashier_service import cashier_service
from app.services.billing.system_accounts import SEPAY_SYSTEM_EMAIL
from tests.test_clinical_skeleton import _dam_bao_ma_icd10

EXAM_FEE = Decimal("150000.00")
XRAY_FEE = Decimal("200000.00")
SEPAY_TOKEN = "tok_batch6"


def _sepay_settings():
    return patch(
        "app.services.billing.cashier_webhook_service.settings",
        SimpleNamespace(is_hosted=False, DEBUG=False, SEPAY_WEBHOOK_TOKEN=SEPAY_TOKEN, SEPAY_API_KEY=None),
    )


async def _start_encounter(api_client, booking, db_session):
    booking.bs_x.gia_kham_mac_dinh = EXAM_FEE
    await db_session.flush()
    lich = await booking.tao_lich(booking.bn_a, booking.bs_x, datetime.now(timezone.utc))
    await db_session.commit()
    res = await api_client.post(
        "/api/v1/clinical/encounters",
        json={"lich_kham_id": lich.id, "ly_do_vao_kham": "Batch 6"},
        headers=booking.tokens["bs_x"],
    )
    assert res.status_code == 201, res.text
    return res.json()["data"]["id"]


async def _order_xray(api_client, booking, db_session, enc_id):
    dv = DichVu(
        ma_dich_vu=f"DV-B6-{uuid.uuid4().hex[:6]}",
        ten_dich_vu="X-quang ngực thẳng",
        ma_nhom_byt="CDHA",
        don_gia=XRAY_FEE,
        don_vi_tinh="Lần",
        is_active=True,
    )
    db_session.add(dv)
    await db_session.commit()
    res = await api_client.post(
        f"/api/v1/clinical/encounters/{enc_id}/orders",
        json={"dich_vu_id": dv.id, "so_luong": 1},
        headers=booking.tokens["bs_x"],
    )
    assert res.status_code == 201, res.text
    return res.json()["data"]["id"]


async def _create_invoice(api_client, headers, enc_id, **extra):
    res = await api_client.post("/api/v1/cashier/invoices", json={"luot_kham_id": enc_id, "mien_giam": 0, **extra}, headers=headers)
    assert res.status_code == 201, res.text
    return res.json()["data"]


async def _pay_cash(api_client, headers, invoice):
    res = await api_client.post(
        f"/api/v1/cashier/invoices/{invoice['id']}/pay",
        json={"phuong_thuc_thanh_toan": "tien_mat", "so_tien_khach_tra": float(invoice["thuc_thu"])},
        headers=headers,
    )
    assert res.status_code == 200, res.text
    return res.json()["data"]


async def _receptionist(booking):
    if "le_tan" not in booking.tokens:
        await booking.tao_tai_khoan("le_tan", VaiTroEnum.LE_TAN.value)
    return booking.tokens["le_tan"]


async def _complete_encounter(api_client, booking, db_session, enc_id):
    await _dam_bao_ma_icd10(db_session, "J00", "Viêm mũi họng cấp")
    await db_session.commit()
    res_dx = await api_client.post(
        f"/api/v1/clinical/encounters/{enc_id}/diagnoses",
        json={"ma_icd10": "J00", "ten_benh_chan_doan": "Viêm mũi họng cấp", "loai_chan_doan": "chinh"},
        headers=booking.tokens["bs_x"],
    )
    assert res_dx.status_code in (200, 201), res_dx.text
    res = await api_client.post(
        f"/api/v1/clinical/encounters/{enc_id}/complete",
        json={"ket_luan_dieu_tri": "Ổn định"},
        headers=booking.tokens["bs_x"],
    )
    assert res.status_code == 200, res.text


async def _sepay_pay(api_client, invoice_code, amount, tx_id):
    with _sepay_settings():
        res = await api_client.post(
            "/api/v1/cashier/webhook/sepay",
            headers={"Authorization": f"Apikey {SEPAY_TOKEN}"},
            json={
                "id": tx_id,
                "gateway": "MBBank",
                "transferType": "in",
                "transferAmount": float(amount),
                "referenceCode": f"FT-B6-{tx_id}",
                "content": f"CLINIC {invoice_code.replace('-', '')}",
            },
        )
    assert res.status_code == 200, res.text
    assert res.json()["data"]["success"] is True, res.text


@pytest.mark.asyncio
async def test_cancel_cls_removes_line_and_amount_from_pending_invoice(api_client, booking, db_session):
    enc_id = await _start_encounter(api_client, booking, db_session)
    order_id = await _order_xray(api_client, booking, db_session, enc_id)
    invoice = await _create_invoice(api_client, booking.tokens["admin"], enc_id)
    assert Decimal(str(invoice["thuc_thu"])) == EXAM_FEE + XRAY_FEE

    res_cancel = await api_client.post(
        f"/api/v1/subclinical/orders/{order_id}/cancel?ly_do=Benh_nhan_tu_choi", headers=booking.tokens["bs_x"]
    )
    assert res_cancel.status_code == 200, res_cancel.text

    detail = (await api_client.get(f"/api/v1/cashier/invoices/{invoice['id']}", headers=booking.tokens["admin"])).json()["data"]
    assert detail["trang_thai"] == "chua_thu"
    assert Decimal(str(detail["tong_tien"])) == EXAM_FEE
    assert Decimal(str(detail["thuc_thu"])) == EXAM_FEE
    assert [line["loai_muc"] for line in detail["chi_tiet_hoa_don"]] == ["cong_kham"]

    paid = await _pay_cash(api_client, booking.tokens["admin"], detail)
    assert Decimal(str(paid["thuc_thu"])) == EXAM_FEE


@pytest.mark.asyncio
async def test_cancel_only_cls_line_cancels_the_empty_pending_invoice(api_client, booking, db_session):
    enc_id = await _start_encounter(api_client, booking, db_session)
    order_id = await _order_xray(api_client, booking, db_session, enc_id)
    invoice = await _create_invoice(
        api_client, booking.tokens["admin"], enc_id, include_cong_kham=False, chi_dinh_ids=[order_id]
    )
    assert [line["loai_muc"] for line in invoice["chi_tiet_hoa_don"]] == ["can_lam_sang"]

    res_cancel = await api_client.post(
        f"/api/v1/subclinical/orders/{order_id}/cancel?ly_do=Huy_nham", headers=booking.tokens["bs_x"]
    )
    assert res_cancel.status_code == 200, res_cancel.text

    detail = (await api_client.get(f"/api/v1/cashier/invoices/{invoice['id']}", headers=booking.tokens["admin"])).json()["data"]
    assert detail["trang_thai"] == "da_huy"
    assert detail["chi_tiet_hoa_don"] == []
    res_pay = await api_client.post(
        f"/api/v1/cashier/invoices/{invoice['id']}/pay",
        json={"phuong_thuc_thanh_toan": "tien_mat", "so_tien_khach_tra": float(XRAY_FEE)},
        headers=booking.tokens["admin"],
    )
    assert res_pay.status_code == 409


@pytest.mark.asyncio
async def test_cancel_cls_on_paid_invoice_is_blocked(api_client, booking, db_session):
    enc_id = await _start_encounter(api_client, booking, db_session)
    order_id = await _order_xray(api_client, booking, db_session, enc_id)
    invoice = await _create_invoice(api_client, booking.tokens["admin"], enc_id)
    await _pay_cash(api_client, booking.tokens["admin"], invoice)

    res_cancel = await api_client.post(
        f"/api/v1/subclinical/orders/{order_id}/cancel?ly_do=Huy_sau_khi_thu", headers=booking.tokens["bs_x"]
    )
    assert res_cancel.status_code == 409, res_cancel.text
    assert "hoàn tiền" in res_cancel.json()["message"]

    db_session.expire_all()
    order = (await db_session.execute(select(ChiDinh).where(ChiDinh.id == order_id))).scalar_one()
    assert order.trang_thai != "da_huy"
    paid = (await db_session.execute(select(HoaDon).where(HoaDon.id == invoice["id"]))).scalar_one()
    assert paid.trang_thai == "da_thu"
    assert Decimal(str(paid.thuc_thu)) == EXAM_FEE + XRAY_FEE


@pytest.mark.asyncio
async def test_sepay_payment_of_auto_invoice_is_attributed_to_sepay_system_account(api_client, booking, db_session):
    doctor_user_id = booking.bs_x.nguoi_dung_id
    enc_id = await _start_encounter(api_client, booking, db_session)
    await _complete_encounter(api_client, booking, db_session, enc_id)

    db_session.expire_all()
    auto_invoice = (await db_session.execute(select(HoaDon).where(HoaDon.luot_kham_id == enc_id))).scalar_one()
    invoice_id, invoice_code, amount = auto_invoice.id, auto_invoice.ma_hoa_don, auto_invoice.thuc_thu
    assert auto_invoice.thu_ngan_id is None

    await _sepay_pay(api_client, invoice_code, amount, 660001)

    db_session.expire_all()
    system_user = (await db_session.execute(select(NguoiDung).where(NguoiDung.email == SEPAY_SYSTEM_EMAIL))).scalar_one()
    paid = (await db_session.execute(select(HoaDon).where(HoaDon.id == invoice_id))).scalar_one()
    slip = (await db_session.execute(select(PhieuThuChi).where(PhieuThuChi.hoa_don_id == invoice_id))).scalar_one()
    assert system_user.ho_ten == "Cổng SePay"
    assert paid.trang_thai == "da_thu"
    assert paid.thu_ngan_id == system_user.id != doctor_user_id
    assert slip.nhan_vien_id == system_user.id

    detail = (await api_client.get(f"/api/v1/cashier/invoices/{invoice_id}", headers=booking.tokens["admin"])).json()["data"]
    assert detail["ten_thu_ngan"] == "Cổng SePay"
    assert [(tx["nguon_tao_giao_dich"], tx["ma_tham_chieu_cong_thanh_toan"]) for tx in detail["giao_dich"]] == [
        ("CONG_SEPAY", "SEPAY:660001")
    ]

    summary = (await api_client.get("/api/v1/cashier/shift-summary", headers=await _receptionist(booking))).json()["data"]
    assert summary["so_phieu_thu"] == 0
    assert summary["so_giao_dich_sepay_trong_ngay"] >= 1
    assert Decimal(str(summary["tong_sepay_trong_ngay"])) >= Decimal(str(amount))
    assert Decimal(str(summary["tong_tien_mat"])) == Decimal("0")


@pytest.mark.asyncio
async def test_sepay_payment_of_counter_invoice_keeps_the_receptionist_cashier(api_client, booking, db_session):
    token_le_tan = await _receptionist(booking)
    enc_id = await _start_encounter(api_client, booking, db_session)
    invoice = await _create_invoice(api_client, token_le_tan, enc_id)

    await _sepay_pay(api_client, invoice["ma_hoa_don"], invoice["thuc_thu"], 660002)

    db_session.expire_all()
    slip = (await db_session.execute(select(PhieuThuChi).where(PhieuThuChi.hoa_don_id == invoice["id"]))).scalar_one()
    assert slip.nhan_vien_id == invoice["thu_ngan_id"]
    summary = (await api_client.get("/api/v1/cashier/shift-summary", headers=token_le_tan)).json()["data"]
    assert summary["so_phieu_thu"] == 1
    assert Decimal(str(summary["tong_chuyen_khoan"])) == EXAM_FEE


@pytest.mark.asyncio
async def test_receptionist_cash_payment_exposes_receipt_number_cashier_and_transactions(api_client, booking, db_session):
    token_le_tan = await _receptionist(booking)
    enc_id = await _start_encounter(api_client, booking, db_session)
    invoice = await _create_invoice(api_client, token_le_tan, enc_id)
    assert invoice["giao_dich"] == []

    paid = await _pay_cash(api_client, token_le_tan, invoice)
    assert paid["so_hoa_don_in"].startswith("BL-")
    assert paid["ten_thu_ngan"].startswith("Test le_tan")
    assert [(tx["nguon_tao_giao_dich"], tx["phuong_thuc"], tx["trang_thai"]) for tx in paid["giao_dich"]] == [
        ("TAI_QUAY", "tien_mat", "THANH_CONG")
    ]

    listing = (await api_client.get("/api/v1/cashier/invoices?trang_thai=da_thu", headers=token_le_tan)).json()["data"]["items"]
    item = next(row for row in listing if row["id"] == invoice["id"])
    assert item["ten_thu_ngan"] == paid["ten_thu_ngan"]
    assert len(item["giao_dich"]) == 1


@pytest.mark.asyncio
async def test_patient_invoice_view_has_receipt_fields_only_when_paid(api_client, booking, db_session):
    token_le_tan = await _receptionist(booking)
    enc_id = await _start_encounter(api_client, booking, db_session)
    invoice = await _create_invoice(api_client, token_le_tan, enc_id)

    before = next(
        row for row in (await api_client.get("/api/v1/patient/invoices", headers=booking.tokens["bn_a"])).json()["data"]
        if row["id"] == invoice["id"]
    )
    assert before["trang_thai"] == "chua_thu"
    assert before["so_hoa_don_in"] is None
    assert before["phuong_thuc_thanh_toan"] is None
    assert before["nguoi_thu"] is None

    paid = await _pay_cash(api_client, token_le_tan, invoice)
    res_refund = await api_client.post(
        "/api/v1/cashier/refund",
        json={"invoice_id": invoice["id"], "so_tien_hoan": 50000, "ly_do": "Hoàn một phần công khám", "phuong_thuc": "tien_mat"},
        headers=token_le_tan,
    )
    assert res_refund.status_code == 200, res_refund.text

    after = next(
        row for row in (await api_client.get("/api/v1/patient/invoices", headers=booking.tokens["bn_a"])).json()["data"]
        if row["id"] == invoice["id"]
    )
    assert after["trang_thai"] == "hoan_tien_mot_phan"
    assert after["so_hoa_don_in"] == paid["so_hoa_don_in"]
    assert after["phuong_thuc_thanh_toan"] == "tien_mat"
    assert after["nguoi_thu"] == paid["ten_thu_ngan"]
    assert after["thuc_thu"] == float(EXAM_FEE)
    assert after["so_tien_da_hoan"] == 50000.0

    other = (await api_client.get("/api/v1/patient/invoices", headers=booking.tokens["bn_b"])).json()["data"]
    assert all(row["id"] != invoice["id"] for row in other)


@pytest.mark.asyncio
async def test_shift_closing_history_is_readable_after_reload(api_client, booking, db_session):
    token_le_tan = await _receptionist(booking)
    await booking.tao_tai_khoan("le_tan_2", VaiTroEnum.LE_TAN.value)
    enc_id = await _start_encounter(api_client, booking, db_session)
    invoice = await _create_invoice(api_client, token_le_tan, enc_id)
    await _pay_cash(api_client, token_le_tan, invoice)

    res_close = await api_client.post("/api/v1/cashier/close-shift", json={"ghi_chu": "Chốt ca"}, headers=token_le_tan)
    assert res_close.status_code == 200, res_close.text
    ma_khoa_so = res_close.json()["data"]["ma_khoa_so"]

    own = (await api_client.get("/api/v1/cashier/shift-closings", headers=token_le_tan)).json()["data"]
    assert [row["ma_khoa_so"] for row in own] == [ma_khoa_so]
    assert Decimal(str(own[0]["tong_tien_mat_he_thong"])) == EXAM_FEE
    assert own[0]["ten_thu_ngan"].startswith("Test le_tan")

    other = (await api_client.get("/api/v1/cashier/shift-closings", headers=booking.tokens["le_tan_2"])).json()["data"]
    assert ma_khoa_so not in [row["ma_khoa_so"] for row in other]
    admin_view = (await api_client.get("/api/v1/cashier/shift-closings", headers=booking.tokens["admin"])).json()["data"]
    assert ma_khoa_so in [row["ma_khoa_so"] for row in admin_view]
    res_patient = await api_client.get("/api/v1/cashier/shift-closings", headers=booking.tokens["bn_a"])
    assert res_patient.status_code == 403


@pytest_asyncio.fixture(loop_scope="function")
async def committed_encounter():
    if not settings.async_database_url.startswith("postgresql"):
        pytest.skip("Kiểm thử tranh chấp khóa dòng cần PostgreSQL.")
    engine = create_async_engine(settings.async_database_url, poolclass=NullPool)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    suffix = uuid.uuid4().hex[:8]
    async with factory() as db:
        users = [NguoiDung(ho_ten=f"B6 race {role}", email=f"b6.race.{role}.{suffix}@test.local") for role in ("bn", "bs", "tn")]
        db.add_all(users)
        await db.flush()
        patient = BenhNhan(nguoi_dung_id=users[0].id, ma_dinh_danh_y_te=f"BN-B6-RACE-{suffix}")
        doctor = BacSi(nguoi_dung_id=users[1].id, hoc_vi="BS", chung_chi_hanh_nghe=f"CC-B6-{suffix}", gia_kham_mac_dinh=EXAM_FEE)
        service = DichVu(ma_dich_vu=f"DV-B6-RACE-{suffix}", ten_dich_vu="Xét nghiệm công thức máu", don_gia=Decimal("90000"))
        db.add_all([patient, doctor, service])
        await db.flush()
        encounter = LuotKham(bac_si_id=doctor.id, benh_nhan_id=patient.id, thoi_gian_bat_dau=datetime.now(timezone.utc))
        db.add(encounter)
        await db.flush()
        ids = SimpleNamespace(
            users=[u.id for u in users],
            patient=patient.id,
            doctor=doctor.id,
            service=service.id,
            encounter=encounter.id,
            cashier=users[2].id,
        )
        await db.commit()
    try:
        yield SimpleNamespace(factory=factory, ids=ids)
    finally:
        async with engine.begin() as conn:
            invoice_ids = select(HoaDon.id).where(HoaDon.luot_kham_id == ids.encounter)
            await conn.execute(delete(ChiTietHoaDon).where(ChiTietHoaDon.hoa_don_id.in_(invoice_ids)))
            await conn.execute(delete(GiaoDichThanhToan).where(GiaoDichThanhToan.hoa_don_id.in_(invoice_ids)))
            await conn.execute(delete(PhieuThuChi).where(PhieuThuChi.hoa_don_id.in_(invoice_ids)))
            await conn.execute(delete(HoaDon).where(HoaDon.luot_kham_id == ids.encounter))
            await conn.execute(delete(ChiDinh).where(ChiDinh.luot_kham_id == ids.encounter))
            await conn.execute(delete(LuotKham).where(LuotKham.id == ids.encounter))
            await conn.execute(delete(DichVu).where(DichVu.id == ids.service))
            await conn.execute(delete(BacSi).where(BacSi.id == ids.doctor))
            await conn.execute(delete(BenhNhan).where(BenhNhan.id == ids.patient))
            await conn.execute(delete(NguoiDung).where(NguoiDung.id.in_(ids.users)))
        await engine.dispose()


@pytest.mark.asyncio
async def test_cls_added_while_invoice_is_being_paid_never_lands_on_the_paid_invoice(committed_encounter):
    factory, ids = committed_encounter.factory, committed_encounter.ids
    async with factory() as db:
        invoice = await cashier_service.create_invoice_for_encounter(
            InvoiceCreateRequest(luot_kham_id=ids.encounter), ids.cashier, db
        )
        invoice_id = invoice.id

    lock_taken = asyncio.Event()

    async def doctor_adds_cls():
        await lock_taken.wait()
        async with factory() as db:
            db.add(ChiDinh(luot_kham_id=ids.encounter, dich_vu_id=ids.service, so_luong=1, don_gia_tai_thoi_diem=Decimal("90000")))
            await db.flush()
            await cashier_service.sync_pending_invoice_if_exists(ids.encounter, db)
            await db.commit()

    async with factory() as cashier_db:
        locked = (await cashier_db.execute(select(HoaDon).where(HoaDon.id == invoice_id).with_for_update())).scalar_one()
        lock_taken.set()
        doctor = asyncio.create_task(doctor_adds_cls())
        await asyncio.sleep(0.5)
        locked.trang_thai = "da_thu"
        locked.ngay_thanh_toan = datetime.now(timezone.utc)
        await cashier_db.commit()
    await asyncio.wait_for(doctor, timeout=15)

    async with factory() as db:
        paid = (await db.execute(select(HoaDon).where(HoaDon.id == invoice_id))).scalar_one()
        lines = (await db.execute(select(ChiTietHoaDon).where(ChiTietHoaDon.hoa_don_id == invoice_id))).scalars().all()
        assert paid.trang_thai == "da_thu"
        assert Decimal(str(paid.thuc_thu)) == EXAM_FEE
        assert [line.loai_muc for line in lines] == ["cong_kham"]
        unbilled = await cashier_service.get_unbilled_encounters(page=1, page_size=100, db=db)
        assert any(item.luot_kham_id == ids.encounter and item.so_chi_dinh == 1 for item in unbilled.items)
