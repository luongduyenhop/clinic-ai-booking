import asyncio
import os
import uuid
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import patch

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import delete, func, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.database import Base, get_db
from app.main import app
from app.models.medical import GiaoDichThanhToan, HoaDon, PhieuThuChi
from app.models.user import BenhNhan, NguoiDung, TaiKhoan, VaiTroEnum


def _get_isolated_postgres_url() -> str:
    raw = os.environ.get("BATCH1_POSTGRES_TEST_URL", "").strip()
    if not raw:
        pytest.skip("BATCH1_POSTGRES_TEST_URL chưa được thiết lập; bỏ qua kiểm thử PostgreSQL.")
    parsed = make_url(raw)
    db_name = (parsed.database or "").lower()
    if "postgresql" not in parsed.drivername:
        pytest.fail(f"Driver không phải PostgreSQL: {parsed.drivername}")
    if "isolated" not in db_name and "test" not in db_name:
        pytest.fail(f"Từ chối chạy trên database không mang tên test/isolated: {db_name}")
    return raw


@pytest_asyncio.fixture(loop_scope="function")
async def pg_env():
    url = _get_isolated_postgres_url()
    engine = create_async_engine(url, poolclass=NullPool)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    created_patient_ids: list[int] = []
    created_user_ids: list[int] = []
    created_invoice_ids: list[int] = []
    created_index = False

    async def override_get_db():
        async with session_factory() as session:
            try:
                yield session
            except Exception:
                await session.rollback()
                raise

    app.dependency_overrides[get_db] = override_get_db

    async def seed_patient_and_invoices(amounts: list[str]):
        suffix = uuid.uuid4().hex[:8]
        async with session_factory() as db:
            cashier_user = NguoiDung(ho_ten=f"PG Thu Ngan {suffix}", email=f"pg.cashier.{suffix}@test.local")
            patient_user = NguoiDung(ho_ten=f"PG Benh Nhan {suffix}", email=f"pg.patient.{suffix}@test.local")
            db.add_all([cashier_user, patient_user])
            await db.flush()
            created_user_ids.extend([cashier_user.id, patient_user.id])

            patient = BenhNhan(nguoi_dung_id=patient_user.id, ma_dinh_danh_y_te=f"BN-PG-{suffix}")
            db.add(patient)
            await db.flush()
            created_patient_ids.append(patient.id)

            invoices = []
            for idx, raw_amount in enumerate(amounts, start=1):
                amt = Decimal(raw_amount)
                inv = HoaDon(
                    ma_hoa_don=f"HD-261212-{suffix[:4].upper()}{idx:02d}",
                    benh_nhan_id=patient.id,
                    thu_ngan_id=cashier_user.id,
                    tong_tien=amt,
                    mien_giam=Decimal("0.00"),
                    thuc_thu=amt,
                    phuong_thuc_thanh_toan="chuyen_khoan",
                    trang_thai="chua_thu",
                )
                db.add(inv)
                invoices.append(inv)
            await db.commit()
            for inv in invoices:
                await db.refresh(inv)
                created_invoice_ids.append(inv.id)
            return patient, invoices

    async def mark_index_created():
        nonlocal created_index
        created_index = True

    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            yield SimpleNamespace(
                client=client,
                session_factory=session_factory,
                seed=seed_patient_and_invoices,
                mark_index_created=mark_index_created,
            )
    finally:
        app.dependency_overrides.pop(get_db, None)
        async with engine.begin() as cleanup:
            if created_index:
                await cleanup.execute(text("DROP INDEX IF EXISTS uq_giao_dich_ma_tham_chieu_cong_tt"))
            if created_invoice_ids:
                await cleanup.execute(delete(GiaoDichThanhToan).where(GiaoDichThanhToan.hoa_don_id.in_(created_invoice_ids)))
                await cleanup.execute(delete(PhieuThuChi).where(PhieuThuChi.hoa_don_id.in_(created_invoice_ids)))
                await cleanup.execute(delete(HoaDon).where(HoaDon.id.in_(created_invoice_ids)))
            if created_patient_ids:
                await cleanup.execute(delete(BenhNhan).where(BenhNhan.id.in_(created_patient_ids)))
            if created_user_ids:
                await cleanup.execute(delete(TaiKhoan).where(TaiKhoan.nguoi_dung_id.in_(created_user_ids)))
                await cleanup.execute(delete(NguoiDung).where(NguoiDung.id.in_(created_user_ids)))
        await engine.dispose()


def _mock_pg_sepay_settings(token: str = "pg_test_sepay_tok"):
    return patch(
        "app.services.billing.cashier_webhook_service.settings",
        SimpleNamespace(is_hosted=False, DEBUG=False, SEPAY_WEBHOOK_TOKEN=token, SEPAY_API_KEY=None),
    )


@pytest.mark.asyncio
async def test_pg_concurrent_duplicate_sepay_webhook_idempotency(pg_env):
    patient, [invoice] = await pg_env.seed(["275000.00"])
    payload = {
        "id": 9910001,
        "gateway": "MBBank",
        "transferType": "in",
        "transferAmount": 275000,
        "referenceCode": "FT-PG-CONC-1",
        "content": f"CLINIC {invoice.ma_hoa_don.replace('-', '')} {patient.ma_dinh_danh_y_te}",
    }

    with _mock_pg_sepay_settings("pg_tok_dup"):
        responses = await asyncio.gather(
            *[
                pg_env.client.post(
                    "/api/v1/cashier/webhook/sepay",
                    headers={"Authorization": "Apikey pg_tok_dup"},
                    json=payload,
                )
                for _ in range(5)
            ]
        )

    assert all(res.status_code == 200 and res.json()["data"]["success"] is True for res in responses)
    messages = [res.json()["data"]["message"] for res in responses]
    paid_count = sum(1 for msg in messages if "Tự động thanh toán thành công" in msg)
    dup_count = sum(1 for msg in messages if "đã được xử lý trước đó" in msg)
    assert paid_count == 1
    assert dup_count + sum(1 for msg in messages if "đã được thanh toán trước đó" in msg) == 4

    async with pg_env.session_factory() as check_db:
        inv_row = (await check_db.execute(select(HoaDon).where(HoaDon.id == invoice.id))).scalar_one()
        tx_rows = (
            await check_db.execute(select(GiaoDichThanhToan).where(GiaoDichThanhToan.hoa_don_id == invoice.id))
        ).scalars().all()
        slip_count = (
            await check_db.execute(select(func.count(PhieuThuChi.id)).where(PhieuThuChi.hoa_don_id == invoice.id))
        ).scalar_one()

    assert inv_row.trang_thai == "da_thu"
    assert len(tx_rows) == 1
    assert tx_rows[0].nguon_tao_giao_dich == "CONG_SEPAY"
    assert tx_rows[0].ma_tham_chieu_cong_thanh_toan == "SEPAY:9910001"
    assert slip_count == 1


@pytest.mark.asyncio
async def test_pg_concurrent_different_webhooks_same_invoice_row_lock(pg_env):
    _, [invoice] = await pg_env.seed(["320000.00"])
    compact_code = invoice.ma_hoa_don.replace("-", "")

    with _mock_pg_sepay_settings("pg_tok_lock"):
        res_a, res_b = await asyncio.gather(
            pg_env.client.post(
                "/api/v1/cashier/webhook/sepay",
                headers={"Authorization": "Apikey pg_tok_lock"},
                json={
                    "id": 9910002,
                    "transferType": "in",
                    "transferAmount": 320000,
                    "content": f"THANH TOAN {compact_code}",
                },
            ),
            pg_env.client.post(
                "/api/v1/cashier/webhook/sepay",
                headers={"Authorization": "Apikey pg_tok_lock"},
                json={
                    "id": 9910003,
                    "transferType": "in",
                    "transferAmount": 320000,
                    "content": f"THANH TOAN {compact_code}",
                },
            ),
        )

    assert res_a.status_code == 200 and res_b.status_code == 200
    messages = [res_a.json()["data"]["message"], res_b.json()["data"]["message"]]
    assert sum(1 for msg in messages if "Tự động thanh toán thành công" in msg) == 1
    assert sum(1 for msg in messages if "đã được thanh toán trước đó" in msg) == 1

    async with pg_env.session_factory() as check_db:
        tx_count = (
            await check_db.execute(select(func.count(GiaoDichThanhToan.id)).where(GiaoDichThanhToan.hoa_don_id == invoice.id))
        ).scalar_one()
        slip_count = (
            await check_db.execute(select(func.count(PhieuThuChi.id)).where(PhieuThuChi.hoa_don_id == invoice.id))
        ).scalar_one()

    assert tx_count == 1
    assert slip_count == 1


@pytest.mark.asyncio
async def test_pg_partial_unique_index_allows_nulls_and_blocks_duplicates(pg_env):
    patient, [inv_cash, inv_qr] = await pg_env.seed(["120000.00", "240000.00"])

    async with pg_env.session_factory() as db:
        await db.execute(
            text(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_giao_dich_ma_tham_chieu_cong_tt "
                "ON giao_dich_thanh_toan (ma_tham_chieu_cong_thanh_toan) "
                "WHERE ma_tham_chieu_cong_thanh_toan IS NOT NULL "
                "AND btrim(ma_tham_chieu_cong_thanh_toan) <> ''"
            )
        )
        await db.commit()
    await pg_env.mark_index_created()

    async with pg_env.session_factory() as db:
        db.add_all([
            GiaoDichThanhToan(
                ma_giao_dich=f"GD-NULL-1-{uuid.uuid4().hex[:6]}",
                hoa_don_id=inv_cash.id,
                so_tien=Decimal("120000.00"),
                phuong_thuc="tien_mat",
                nguon_tao_giao_dich="TAI_QUAY",
                ma_tham_chieu_cong_thanh_toan=None,
            ),
            GiaoDichThanhToan(
                ma_giao_dich=f"GD-NULL-2-{uuid.uuid4().hex[:6]}",
                hoa_don_id=inv_cash.id,
                so_tien=Decimal("120000.00"),
                phuong_thuc="tien_mat",
                nguon_tao_giao_dich="TAI_QUAY",
                ma_tham_chieu_cong_thanh_toan="",
            ),
        ])
        await db.commit()

    async with pg_env.session_factory() as db:
        db.add(
            GiaoDichThanhToan(
                ma_giao_dich=f"GD-UNIQ-1-{uuid.uuid4().hex[:6]}",
                hoa_don_id=inv_qr.id,
                so_tien=Decimal("240000.00"),
                phuong_thuc="chuyen_khoan",
                nguon_tao_giao_dich="CONG_SEPAY",
                ma_tham_chieu_cong_thanh_toan="SEPAY:PG-UNIQUE-99",
            )
        )
        await db.commit()

    async with pg_env.session_factory() as db:
        db.add(
            GiaoDichThanhToan(
                ma_giao_dich=f"GD-UNIQ-2-{uuid.uuid4().hex[:6]}",
                hoa_don_id=inv_qr.id,
                so_tien=Decimal("240000.00"),
                phuong_thuc="chuyen_khoan",
                nguon_tao_giao_dich="CONG_SEPAY",
                ma_tham_chieu_cong_thanh_toan="SEPAY:PG-UNIQUE-99",
            )
        )
        with pytest.raises(IntegrityError):
            await db.commit()
        await db.rollback()

    _, [inv_endpoint] = await pg_env.seed(["190000.00"])
    payload = {
        "id": 9910004,
        "transferType": "in",
        "transferAmount": 190000,
        "content": f"CLINIC HD {inv_endpoint.ma_hoa_don} {patient.ma_dinh_danh_y_te}",
    }
    with _mock_pg_sepay_settings("pg_tok_idx"):
        r1, r2 = await asyncio.gather(
            pg_env.client.post("/api/v1/cashier/webhook/sepay", headers={"Authorization": "Apikey pg_tok_idx"}, json=payload),
            pg_env.client.post("/api/v1/cashier/webhook/sepay", headers={"Authorization": "Apikey pg_tok_idx"}, json=payload),
        )
    assert r1.status_code == 200 and r1.json()["data"]["success"] is True
    assert r2.status_code == 200 and r2.json()["data"]["success"] is True


@pytest.mark.asyncio
async def test_pg_combined_qr_memo_never_auto_pays_any_invoice(pg_env):
    patient, [inv_1, inv_2] = await pg_env.seed(["150000.00", "200000.00"])
    compact_patient = patient.ma_dinh_danh_y_te.replace("-", "")

    with _mock_pg_sepay_settings("pg_tok_comb"):
        res = await pg_env.client.post(
            "/api/v1/cashier/webhook/sepay",
            headers={"Authorization": "Apikey pg_tok_comb"},
            json={
                "id": 9910005,
                "transferType": "in",
                "transferAmount": 350000,
                "content": f"CLINIC GOP {compact_patient}",
            },
        )

    assert res.status_code == 200
    assert res.json()["data"]["success"] is False

    async with pg_env.session_factory() as check_db:
        rows = (await check_db.execute(select(HoaDon).where(HoaDon.id.in_([inv_1.id, inv_2.id])))).scalars().all()
        tx_count = (
            await check_db.execute(select(func.count(GiaoDichThanhToan.id)).where(GiaoDichThanhToan.hoa_don_id.in_([inv_1.id, inv_2.id])))
        ).scalar_one()

    assert all(row.trang_thai == "chua_thu" for row in rows)
    assert tx_count == 0
