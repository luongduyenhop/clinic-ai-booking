import uuid
from datetime import datetime, timezone
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import patch

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.core.security import create_access_token
from app.main import app
from app.models.bff_store import HeThongTrangThaiBff
from app.models.medical import GiaoDichThanhToan, HoaDon, PhieuThuChi
from app.models.user import BenhNhan, NguoiDung, TaiKhoan, VaiTroEnum


@pytest_asyncio.fixture(loop_scope="function")
async def isolated_db():
    engine = create_async_engine(
        "sqlite+aiosqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session = AsyncSession(bind=engine, expire_on_commit=False)
    try:
        yield session
    finally:
        await session.close()
        await engine.dispose()


@pytest_asyncio.fixture(loop_scope="function")
async def isolated_client(isolated_db: AsyncSession):
    async def override_get_db():
        yield isolated_db

    app.dependency_overrides[get_db] = override_get_db
    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            yield client
    finally:
        app.dependency_overrides.pop(get_db, None)


async def _seed_cashier_and_invoice(db: AsyncSession, thuc_thu: str = "250000.00"):
    suffix = uuid.uuid4().hex[:8]

    cashier_user = NguoiDung(ho_ten=f"Thu Ngan {suffix}", email=f"cashier.{suffix}@test.local")
    patient_user = NguoiDung(ho_ten=f"Benh Nhan {suffix}", email=f"patient.{suffix}@test.local")
    db.add_all([cashier_user, patient_user])
    await db.flush()

    cashier_acc = TaiKhoan(
        nguoi_dung_id=cashier_user.id,
        email=cashier_user.email,
        mat_khau_hash="not-used-in-test",
        vai_tro=VaiTroEnum.THU_NGAN.value,
        is_active=True,
    )
    patient_acc = TaiKhoan(
        nguoi_dung_id=patient_user.id,
        email=patient_user.email,
        mat_khau_hash="not-used-in-test",
        vai_tro=VaiTroEnum.BENH_NHAN.value,
        is_active=True,
    )
    patient = BenhNhan(nguoi_dung_id=patient_user.id, ma_dinh_danh_y_te=f"BN-B1-{suffix}")
    db.add_all([cashier_acc, patient_acc, patient])
    await db.flush()

    amount = Decimal(thuc_thu)
    invoice = HoaDon(
        ma_hoa_don=f"HD-261212-{suffix.upper()[:6]}",
        benh_nhan_id=patient.id,
        thu_ngan_id=cashier_user.id,
        tong_tien=amount,
        mien_giam=Decimal("0.00"),
        thuc_thu=amount,
        phuong_thuc_thanh_toan="chuyen_khoan",
        trang_thai="chua_thu",
    )
    db.add(invoice)
    await db.commit()

    cashier_headers = {"Authorization": f"Bearer {create_access_token(subject=cashier_acc.id, role=VaiTroEnum.THU_NGAN.value)}"}
    return SimpleNamespace(
        suffix=suffix,
        cashier_user=cashier_user,
        cashier_acc=cashier_acc,
        cashier_headers=cashier_headers,
        patient=patient,
        invoice=invoice,
    )


def _mock_sepay_settings(token: str = "test_sepay_webhook_tok_123"):
    return patch(
        "app.services.billing.cashier_webhook_service.settings",
        SimpleNamespace(is_hosted=False, DEBUG=False, SEPAY_WEBHOOK_TOKEN=token, SEPAY_API_KEY=None),
    )


@pytest.mark.asyncio
async def test_webhook_valid_pays_invoice_atomically_and_updates_status(isolated_client, isolated_db):
    seeded = await _seed_cashier_and_invoice(isolated_db, "250000.00")
    inv = seeded.invoice

    with _mock_sepay_settings("tok_valid_1"):
        res = await isolated_client.post(
            "/api/v1/cashier/webhook/sepay",
            headers={"Authorization": "Apikey tok_valid_1"},
            json={
                "id": 770001,
                "gateway": "MBBank",
                "transferType": "in",
                "transferAmount": 250000,
                "referenceCode": "FT261212001",
                "content": f"CLINIC {inv.ma_hoa_don.replace('-', '')} {seeded.patient.ma_dinh_danh_y_te}",
            },
        )

    assert res.status_code == 200, res.text
    body = res.json()["data"]
    assert body["success"] is True
    assert body["invoice_id"] == inv.id
    assert Decimal(str(body["amount_paid"])) == Decimal("250000.00")

    await isolated_db.refresh(inv)
    assert inv.trang_thai == "da_thu"
    assert inv.phuong_thuc_thanh_toan == "chuyen_khoan"
    assert inv.so_hoa_don_in and inv.so_hoa_don_in.startswith("BL-")

    txs = (await isolated_db.execute(select(GiaoDichThanhToan).where(GiaoDichThanhToan.hoa_don_id == inv.id))).scalars().all()
    slips = (await isolated_db.execute(select(PhieuThuChi).where(PhieuThuChi.hoa_don_id == inv.id))).scalars().all()
    assert len(txs) == 1
    assert txs[0].nguon_tao_giao_dich == "CONG_SEPAY"
    assert txs[0].ma_tham_chieu_cong_thanh_toan == "SEPAY:770001"
    assert len(slips) == 1

    detail_res = await isolated_client.get(f"/api/v1/cashier/invoices/{inv.id}", headers=seeded.cashier_headers)
    assert detail_res.status_code == 200
    assert detail_res.json()["data"]["trang_thai"] == "da_thu"


@pytest.mark.asyncio
async def test_webhook_duplicate_transaction_is_idempotent(isolated_client, isolated_db):
    seeded = await _seed_cashier_and_invoice(isolated_db, "300000.00")
    inv = seeded.invoice
    payload = {
        "id": 770002,
        "gateway": "Vietcombank",
        "transferType": "in",
        "transferAmount": 300000,
        "referenceCode": "FT261212002",
        "content": f"CLINIC HD {inv.ma_hoa_don}",
    }

    with _mock_sepay_settings("tok_valid_2"):
        first = await isolated_client.post("/api/v1/cashier/webhook/sepay", headers={"Authorization": "Apikey tok_valid_2"}, json=payload)
        second = await isolated_client.post("/api/v1/cashier/webhook/sepay", headers={"Authorization": "Apikey tok_valid_2"}, json=payload)

    assert first.status_code == 200 and first.json()["data"]["success"] is True
    assert second.status_code == 200 and second.json()["data"]["success"] is True
    assert "đã được xử lý" in second.json()["data"]["message"]

    tx_count = (await isolated_db.execute(select(func.count(GiaoDichThanhToan.id)).where(GiaoDichThanhToan.hoa_don_id == inv.id))).scalar_one()
    slip_count = (await isolated_db.execute(select(func.count(PhieuThuChi.id)).where(PhieuThuChi.hoa_don_id == inv.id))).scalar_one()
    assert tx_count == 1
    assert slip_count == 1


@pytest.mark.asyncio
async def test_webhook_rejects_missing_or_invalid_token(isolated_client, isolated_db):
    seeded = await _seed_cashier_and_invoice(isolated_db, "150000.00")
    inv = seeded.invoice
    payload = {
        "id": 770003,
        "transferType": "in",
        "transferAmount": 150000,
        "content": f"CLINIC HD {inv.ma_hoa_don}",
    }

    with _mock_sepay_settings("tok_secret_expected"):
        res_missing = await isolated_client.post("/api/v1/cashier/webhook/sepay", json=payload)
        res_wrong = await isolated_client.post(
            "/api/v1/cashier/webhook/sepay",
            headers={"Authorization": "Apikey wrong_token"},
            json=payload,
        )

    assert res_missing.status_code == 403
    assert res_wrong.status_code == 403

    await isolated_db.refresh(inv)
    assert inv.trang_thai == "chua_thu"
    tx_count = (await isolated_db.execute(select(func.count(GiaoDichThanhToan.id)).where(GiaoDichThanhToan.hoa_don_id == inv.id))).scalar_one()
    assert tx_count == 0


@pytest.mark.asyncio
@pytest.mark.parametrize("transfer_amount", [100000, 350000])
async def test_webhook_amount_mismatch_never_auto_confirms(isolated_client, isolated_db, transfer_amount):
    seeded = await _seed_cashier_and_invoice(isolated_db, "200000.00")
    inv = seeded.invoice

    with _mock_sepay_settings("tok_amt"):
        res = await isolated_client.post(
            "/api/v1/cashier/webhook/sepay",
            headers={"Authorization": "Apikey tok_amt"},
            json={
                "id": 770004 + transfer_amount,
                "transferType": "in",
                "transferAmount": transfer_amount,
                "content": f"CLINIC HD {inv.ma_hoa_don}",
            },
        )

    assert res.status_code == 200
    assert res.json()["data"]["success"] is False

    await isolated_db.refresh(inv)
    assert inv.trang_thai == "chua_thu"
    tx_count = (await isolated_db.execute(select(func.count(GiaoDichThanhToan.id)).where(GiaoDichThanhToan.hoa_don_id == inv.id))).scalar_one()
    assert tx_count == 0


@pytest.mark.asyncio
async def test_webhook_unknown_invoice_reference_does_not_mutate_db(isolated_client, isolated_db):
    seeded = await _seed_cashier_and_invoice(isolated_db, "180000.00")
    inv = seeded.invoice

    with _mock_sepay_settings("tok_missing_ref"):
        res = await isolated_client.post(
            "/api/v1/cashier/webhook/sepay",
            headers={"Authorization": "Apikey tok_missing_ref"},
            json={
                "id": 770005,
                "transferType": "in",
                "transferAmount": 180000,
                "content": "CLINIC HD HD-999999-NOEXIST",
            },
        )

    assert res.status_code == 200
    assert res.json()["data"]["success"] is False
    await isolated_db.refresh(inv)
    assert inv.trang_thai == "chua_thu"


@pytest.mark.asyncio
async def test_webhook_malformed_payloads_handle_safely_without_500(isolated_client, isolated_db):
    seeded = await _seed_cashier_and_invoice(isolated_db, "220000.00")
    inv = seeded.invoice

    with _mock_sepay_settings("tok_malformed"):
        headers = {"Authorization": "Apikey tok_malformed"}
        res_bad_type = await isolated_client.post(
            "/api/v1/cashier/webhook/sepay",
            headers=headers,
            json={"id": 770006, "transferType": "in", "transferAmount": "not-a-number", "content": inv.ma_hoa_don},
        )
        res_bad_json = await isolated_client.post(
            "/api/v1/cashier/webhook/sepay",
            headers={**headers, "Content-Type": "application/json"},
            content="{bad-json",
        )
        res_empty = await isolated_client.post("/api/v1/cashier/webhook/sepay", headers=headers, json={})
        res_negative = await isolated_client.post(
            "/api/v1/cashier/webhook/sepay",
            headers=headers,
            json={"id": 770007, "transferType": "in", "transferAmount": -50000, "content": f"CLINIC HD {inv.ma_hoa_don}"},
        )
        res_outbound = await isolated_client.post(
            "/api/v1/cashier/webhook/sepay",
            headers=headers,
            json={"id": 770008, "transferType": "out", "transferAmount": 220000, "content": f"CLINIC HD {inv.ma_hoa_don}"},
        )

    assert res_bad_type.status_code == 422
    assert res_bad_json.status_code == 422
    assert res_empty.status_code == 200 and res_empty.json()["data"]["success"] is False
    assert res_negative.status_code == 200 and res_negative.json()["data"]["success"] is False
    assert res_outbound.status_code == 200

    await isolated_db.refresh(inv)
    assert inv.trang_thai == "chua_thu"


@pytest.mark.asyncio
async def test_webhook_on_already_paid_invoice_does_not_create_new_payment(isolated_client, isolated_db):
    seeded = await _seed_cashier_and_invoice(isolated_db, "400000.00")
    inv = seeded.invoice

    with _mock_sepay_settings("tok_paid"):
        headers = {"Authorization": "Apikey tok_paid"}
        res1 = await isolated_client.post(
            "/api/v1/cashier/webhook/sepay",
            headers=headers,
            json={"id": 770009, "transferType": "in", "transferAmount": 400000, "content": f"CLINIC HD {inv.ma_hoa_don}"},
        )
        res2 = await isolated_client.post(
            "/api/v1/cashier/webhook/sepay",
            headers=headers,
            json={"id": 770010, "transferType": "in", "transferAmount": 400000, "content": f"CLINIC HD {inv.ma_hoa_don}"},
        )

    assert res1.status_code == 200 and res1.json()["data"]["success"] is True
    assert res2.status_code == 200
    assert "đã được thanh toán trước đó" in res2.json()["data"]["message"]

    tx_count = (await isolated_db.execute(select(func.count(GiaoDichThanhToan.id)).where(GiaoDichThanhToan.hoa_don_id == inv.id))).scalar_one()
    slip_count = (await isolated_db.execute(select(func.count(PhieuThuChi.id)).where(PhieuThuChi.hoa_don_id == inv.id))).scalar_one()
    assert tx_count == 1
    assert slip_count == 1


@pytest.mark.asyncio
async def test_staff_bootstrap_returns_public_bank_info_only_and_strips_secrets(isolated_client, isolated_db):
    seeded = await _seed_cashier_and_invoice(isolated_db, "100000.00")
    isolated_db.add(
        HeThongTrangThaiBff(
            collection_key="clinicSettings",
            data_json={
                "tenPhongKham": "Phòng khám Test Batch 1",
                "bankInfo": {
                    "bankBin": "970436",
                    "bankName": "Vietcombank",
                    "accountNumber": "1029384756",
                    "accountName": "PHONG KHAM DEMO",
                    "webhookToken": "SECRET_SHOULD_NOT_LEAK",
                    "apiKey": "API_KEY_SHOULD_NOT_LEAK",
                    "secret": "RAW_SECRET",
                },
                "congLienThong": {"maLienThongCoSo": "SECRET_GW"},
                "heThong": {"batBuocICD10": True},
            },
        )
    )
    await isolated_db.commit()

    with patch(
        "app.services.auth.staff_portal_service.settings",
        SimpleNamespace(SEPAY_ACCOUNT_NUMBER=None, SEPAY_BANK_BIN="970422", SEPAY_BANK_NAME=None, SEPAY_ACCOUNT_NAME=None),
    ):
        res = await isolated_client.get("/api/v1/staff/bootstrap", headers=seeded.cashier_headers)

    assert res.status_code == 200, res.text
    clinic = res.json()["data"]["clinicSettings"]
    assert clinic["tenPhongKham"] == "Phòng khám Test Batch 1"
    assert clinic["bankInfo"] == {
        "bankBin": "970436",
        "bankName": "Vietcombank",
        "accountNumber": "1029384756",
        "accountName": "PHONG KHAM DEMO",
    }
    assert "congLienThong" not in clinic
    assert "heThong" not in clinic


@pytest.mark.asyncio
async def test_staff_bootstrap_handles_missing_or_invalid_bank_info_safely(isolated_client, isolated_db):
    seeded = await _seed_cashier_and_invoice(isolated_db, "100000.00")
    isolated_db.add(
        HeThongTrangThaiBff(
            collection_key="clinicSettings",
            data_json={"tenPhongKham": "Phòng khám Thiếu BankInfo", "bankInfo": "not-a-dict"},
        )
    )
    await isolated_db.commit()

    with patch(
        "app.services.auth.staff_portal_service.settings",
        SimpleNamespace(SEPAY_ACCOUNT_NUMBER=None, SEPAY_BANK_BIN="970422", SEPAY_BANK_NAME=None, SEPAY_ACCOUNT_NAME=None),
    ):
        res = await isolated_client.get("/api/v1/staff/bootstrap", headers=seeded.cashier_headers)

    assert res.status_code == 200, res.text
    clinic = res.json()["data"]["clinicSettings"]
    assert clinic["tenPhongKham"] == "Phòng khám Thiếu BankInfo"
    assert "bankInfo" not in clinic


@pytest.mark.asyncio
async def test_cash_payment_fallback_works_without_regression(isolated_client, isolated_db):
    seeded = await _seed_cashier_and_invoice(isolated_db, "175000.00")
    inv = seeded.invoice

    res = await isolated_client.post(
        f"/api/v1/cashier/invoices/{inv.id}/pay",
        headers=seeded.cashier_headers,
        json={"phuong_thuc_thanh_toan": "tien_mat", "so_tien_khach_tra": 175000, "ghi_chu": "Thu tiền mặt tại quầy"},
    )

    assert res.status_code == 200, res.text
    data = res.json()["data"]
    assert data["trang_thai"] == "da_thu"
    assert data["phuong_thuc_thanh_toan"] == "tien_mat"
    assert data["so_hoa_don_in"].startswith("BL-")

    tx = (await isolated_db.execute(select(GiaoDichThanhToan).where(GiaoDichThanhToan.hoa_don_id == inv.id))).scalar_one()
    assert tx.nguon_tao_giao_dich == "TAI_QUAY"
    assert tx.ma_tham_chieu_cong_thanh_toan is None


@pytest.mark.asyncio
async def test_webhook_alias_enforces_exact_amount_and_auth(isolated_client, isolated_db):
    seeded = await _seed_cashier_and_invoice(isolated_db, "500000.00")
    inv = seeded.invoice

    with _mock_sepay_settings("tok_alias"):
        res_overpay = await isolated_client.post(
            "/api/v1/webhook/sepay",
            headers={"Authorization": "Apikey tok_alias"},
            json={"id": 770011, "transferType": "in", "transferAmount": 550000, "content": f"CLINIC HD {inv.ma_hoa_don}"},
        )
        assert res_overpay.status_code == 200
        assert res_overpay.json()["data"]["success"] is False

        res_exact = await isolated_client.post(
            "/api/v1/webhook/sepay",
            headers={"Authorization": "Apikey tok_alias"},
            json={"id": 770012, "transferType": "in", "transferAmount": 500000, "content": f"CLINIC HD {inv.ma_hoa_don}"},
        )
        assert res_exact.status_code == 200
        assert res_exact.json()["data"]["success"] is True

    await isolated_db.refresh(inv)
    assert inv.trang_thai == "da_thu"


@pytest.mark.asyncio
async def test_staff_bootstrap_uses_env_fallback_without_exposing_secrets(isolated_client, isolated_db):
    seeded = await _seed_cashier_and_invoice(isolated_db, "100000.00")
    with patch(
        "app.services.auth.staff_portal_service.settings",
        SimpleNamespace(
            SEPAY_ACCOUNT_NUMBER="9988776655",
            SEPAY_BANK_BIN="970407",
            SEPAY_BANK_NAME="Techcombank",
            SEPAY_ACCOUNT_NAME="PHONG KHAM ENV",
            SEPAY_WEBHOOK_TOKEN="DO_NOT_EXPOSE",
            SEPAY_API_KEY="DO_NOT_EXPOSE_KEY",
        ),
    ):
        res = await isolated_client.get("/api/v1/staff/bootstrap", headers=seeded.cashier_headers)

    assert res.status_code == 200, res.text
    bank_info = res.json()["data"]["clinicSettings"]["bankInfo"]
    assert bank_info == {
        "accountNumber": "9988776655",
        "bankBin": "970407",
        "bankName": "Techcombank",
        "accountName": "PHONG KHAM ENV",
    }
    assert "DO_NOT_EXPOSE" not in res.text


@pytest.mark.asyncio
async def test_staff_bootstrap_never_defaults_unknown_or_other_bank_to_mbbank_bin(isolated_client, isolated_db):
    seeded = await _seed_cashier_and_invoice(isolated_db, "100000.00")

    with patch(
        "app.services.auth.staff_portal_service.settings",
        SimpleNamespace(
            SEPAY_ACCOUNT_NUMBER="1029384756",
            SEPAY_BANK_BIN=None,
            SEPAY_BANK_NAME="Vietcombank",
            SEPAY_ACCOUNT_NAME="PHONG KHAM VCB",
        ),
    ):
        res_vcb = await isolated_client.get("/api/v1/staff/bootstrap", headers=seeded.cashier_headers)

    assert res_vcb.status_code == 200
    assert res_vcb.json()["data"]["clinicSettings"]["bankInfo"]["bankBin"] == "970436"

    with patch(
        "app.services.auth.staff_portal_service.settings",
        SimpleNamespace(
            SEPAY_ACCOUNT_NUMBER="1029384756",
            SEPAY_BANK_BIN=None,
            SEPAY_BANK_NAME="UnknownBankXYZ",
            SEPAY_ACCOUNT_NAME="PHONG KHAM UNKNOWN",
        ),
    ):
        res_unknown = await isolated_client.get("/api/v1/staff/bootstrap", headers=seeded.cashier_headers)

    assert res_unknown.status_code == 200
    assert "bankBin" not in res_unknown.json()["data"]["clinicSettings"]["bankInfo"]


@pytest.mark.asyncio
async def test_webhook_combined_qr_memo_does_not_auto_pay_any_invoice(isolated_client, isolated_db):
    seeded = await _seed_cashier_and_invoice(isolated_db, "150000.00")
    second_inv = HoaDon(
        ma_hoa_don=f"HD-261212-{seeded.suffix.upper()[:4]}B2",
        benh_nhan_id=seeded.patient.id,
        thu_ngan_id=seeded.cashier_user.id,
        tong_tien=Decimal("200000.00"),
        mien_giam=Decimal("0.00"),
        thuc_thu=Decimal("200000.00"),
        phuong_thuc_thanh_toan="chuyen_khoan",
        trang_thai="chua_thu",
    )
    isolated_db.add(second_inv)
    await isolated_db.commit()

    compact_patient = seeded.patient.ma_dinh_danh_y_te.replace("-", "")
    with _mock_sepay_settings("tok_comb_sqlite"):
        res = await isolated_client.post(
            "/api/v1/cashier/webhook/sepay",
            headers={"Authorization": "Apikey tok_comb_sqlite"},
            json={
                "id": 770013,
                "transferType": "in",
                "transferAmount": 350000,
                "content": f"CLINIC GOP {compact_patient}",
            },
        )

    assert res.status_code == 200
    assert res.json()["data"]["success"] is False
    await isolated_db.refresh(seeded.invoice)
    await isolated_db.refresh(second_inv)
    assert seeded.invoice.trang_thai == "chua_thu"
    assert second_inv.trang_thai == "chua_thu"
