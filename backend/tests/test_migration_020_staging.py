import asyncio
import os
import subprocess
import sys
import uuid
from decimal import Decimal
from pathlib import Path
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

from app.core.database import get_db
from app.core.security import create_access_token
from app.main import app
from app.models.medical import GiaoDichThanhToan, HoaDon, PhieuThuChi
from app.models.user import BenhNhan, NguoiDung, TaiKhoan, VaiTroEnum

BACKEND_DIR = Path(__file__).resolve().parents[1]
INDEX_NAME = "uq_giao_dich_ma_tham_chieu_cong_tt"


def _get_staging_postgres_url() -> str:
    raw = os.environ.get("BATCH1_STAGING_POSTGRES_URL", "").strip()
    if not raw:
        pytest.skip("BATCH1_STAGING_POSTGRES_URL chưa được thiết lập; bỏ qua kiểm thử migration staging.")
    parsed = make_url(raw)
    db_name = (parsed.database or "").lower()
    if "postgresql" not in parsed.drivername:
        pytest.fail(f"Driver không phải PostgreSQL: {parsed.drivername}")
    if not any(tag in db_name for tag in ("staging", "isolated", "test")):
        pytest.fail(f"Từ chối chạy migration test trên database không phải staging/isolated: {db_name}")
    return raw


def _run_alembic(staging_url: str, *args: str) -> subprocess.CompletedProcess:
    env = os.environ.copy()
    env["DATABASE_URL"] = staging_url
    return subprocess.run(
        [sys.executable, "-m", "alembic", *args],
        cwd=str(BACKEND_DIR),
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
    )


def _run_migrations_cli(staging_url: str, environment: str = "production") -> subprocess.CompletedProcess:
    env = os.environ.copy()
    env["DATABASE_URL"] = staging_url
    env["ENVIRONMENT"] = environment
    env["DEBUG"] = "false"
    env["ENABLE_OUTBOUND_NOTIFICATIONS"] = "false"
    env["SECRET_KEY"] = "test_secret_key_staging_runner_2026_32chars"
    env["PAYMENT_WEBHOOK_SECRET"] = "test_payment_webhook_secret_staging_2026"
    return subprocess.run(
        [sys.executable, "-m", "scripts.run_migrations"],
        cwd=str(BACKEND_DIR),
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
    )


async def _fetch_index_status(engine):
    async with engine.connect() as conn:
        row = (
            await conn.execute(
                text(
                    """
                    SELECT i.indisvalid, i.indisready
                    FROM pg_index i
                    JOIN pg_class c ON c.oid = i.indexrelid
                    WHERE c.relname = :index_name
                    """
                ),
                {"index_name": INDEX_NAME},
            )
        ).first()
        pg_idx = (
            await conn.execute(
                text(
                    """
                    SELECT indexdef
                    FROM pg_indexes
                    WHERE tablename = 'giao_dich_thanh_toan'
                      AND indexname = :index_name
                    """
                ),
                {"index_name": INDEX_NAME},
            )
        ).scalar_one_or_none()
        return row, pg_idx


@pytest_asyncio.fixture(loop_scope="function")
async def staging_pg():
    staging_url = _get_staging_postgres_url()
    engine = create_async_engine(staging_url, poolclass=NullPool)
    session_factory = async_sessionmaker(engine, expire_on_commit=False)

    created_user_ids: list[int] = []
    created_patient_ids: list[int] = []
    created_invoice_ids: list[int] = []
    created_tx_ids: list[int] = []

    async def override_get_db():
        async with session_factory() as session:
            try:
                yield session
            except Exception:
                await session.rollback()
                raise

    app.dependency_overrides[get_db] = override_get_db

    async def seed_actor_and_invoice(amount: str = "250000.00"):
        suffix = uuid.uuid4().hex[:8]
        async with session_factory() as db:
            cashier_user = NguoiDung(ho_ten=f"STG Thu Ngan {suffix}", email=f"stg.cashier.{suffix}@test.local")
            patient_user = NguoiDung(ho_ten=f"STG Benh Nhan {suffix}", email=f"stg.patient.{suffix}@test.local")
            db.add_all([cashier_user, patient_user])
            await db.flush()
            created_user_ids.extend([cashier_user.id, patient_user.id])

            cashier_acc = TaiKhoan(
                nguoi_dung_id=cashier_user.id,
                email=cashier_user.email,
                mat_khau_hash="not-used-in-test",
                vai_tro=VaiTroEnum.THU_NGAN.value,
                is_active=True,
            )
            patient = BenhNhan(nguoi_dung_id=patient_user.id, ma_dinh_danh_y_te=f"BN-STG-{suffix}")
            db.add_all([cashier_acc, patient])
            await db.flush()
            created_patient_ids.append(patient.id)

            dec_amount = Decimal(amount)
            invoice = HoaDon(
                ma_hoa_don=f"HD-261212-{suffix[:6].upper()}",
                benh_nhan_id=patient.id,
                thu_ngan_id=cashier_user.id,
                tong_tien=dec_amount,
                mien_giam=Decimal("0.00"),
                thuc_thu=dec_amount,
                phuong_thuc_thanh_toan="chuyen_khoan",
                trang_thai="chua_thu",
            )
            db.add(invoice)
            await db.commit()
            await db.refresh(invoice)
            created_invoice_ids.append(invoice.id)

            token = create_access_token(subject=cashier_acc.id, role=VaiTroEnum.THU_NGAN.value)
            return SimpleNamespace(
                suffix=suffix,
                cashier_user=cashier_user,
                cashier_headers={"Authorization": f"Bearer {token}"},
                patient=patient,
                invoice=invoice,
            )

    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            yield SimpleNamespace(
                url=staging_url,
                engine=engine,
                session_factory=session_factory,
                client=client,
                seed=seed_actor_and_invoice,
                track_tx=created_tx_ids.append,
            )
    finally:
        app.dependency_overrides.pop(get_db, None)
        async with engine.begin() as cleanup:
            if created_tx_ids:
                await cleanup.execute(delete(GiaoDichThanhToan).where(GiaoDichThanhToan.id.in_(created_tx_ids)))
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


@pytest.mark.asyncio
async def test_migration_020_preflight_upgrade_downgrade_reupgrade_and_data_preservation(staging_pg):
    down_019 = _run_alembic(staging_pg.url, "downgrade", "019_align_demo_runtime")
    assert down_019.returncode == 0, down_019.stderr

    seeded = await staging_pg.seed("180000.00")
    async with staging_pg.session_factory() as db:
        rows_before = [
            GiaoDichThanhToan(
                ma_giao_dich=f"GD-STG-NULL-{uuid.uuid4().hex[:6]}",
                hoa_don_id=seeded.invoice.id,
                so_tien=Decimal("180000.00"),
                phuong_thuc="tien_mat",
                nguon_tao_giao_dich="TAI_QUAY",
                ma_tham_chieu_cong_thanh_toan=None,
            ),
            GiaoDichThanhToan(
                ma_giao_dich=f"GD-STG-EMPTY-{uuid.uuid4().hex[:6]}",
                hoa_don_id=seeded.invoice.id,
                so_tien=Decimal("180000.00"),
                phuong_thuc="tien_mat",
                nguon_tao_giao_dich="TAI_QUAY",
                ma_tham_chieu_cong_thanh_toan="",
            ),
            GiaoDichThanhToan(
                ma_giao_dich=f"GD-STG-SEP-{uuid.uuid4().hex[:6]}",
                hoa_don_id=seeded.invoice.id,
                so_tien=Decimal("180000.00"),
                phuong_thuc="chuyen_khoan",
                nguon_tao_giao_dich="CONG_SEPAY",
                ma_tham_chieu_cong_thanh_toan=f"SEPAY:MIG-{seeded.suffix}",
            ),
        ]
        db.add_all(rows_before)
        await db.commit()
        total_before = (await db.execute(select(func.count(GiaoDichThanhToan.id)))).scalar_one()

    up_020 = _run_alembic(staging_pg.url, "upgrade", "head")
    assert up_020.returncode == 0, f"{up_020.stdout}\n{up_020.stderr}"

    cur_after_up = _run_alembic(staging_pg.url, "current")
    assert "020_unique_gateway_tx_ref_index" in cur_after_up.stdout

    idx_state, idx_def = await _fetch_index_status(staging_pg.engine)
    assert idx_state is not None and idx_state[0] is True and idx_state[1] is True
    assert idx_def and "UNIQUE INDEX" in idx_def

    down_again = _run_alembic(staging_pg.url, "downgrade", "019_align_demo_runtime")
    assert down_again.returncode == 0, f"{down_again.stdout}\n{down_again.stderr}"

    idx_state_after_down, idx_def_after_down = await _fetch_index_status(staging_pg.engine)
    assert idx_state_after_down is None and idx_def_after_down is None

    async with staging_pg.session_factory() as db:
        total_after_down = (await db.execute(select(func.count(GiaoDichThanhToan.id)))).scalar_one()
        kept_ref = (
            await db.execute(
                select(GiaoDichThanhToan.ma_tham_chieu_cong_thanh_toan).where(
                    GiaoDichThanhToan.ma_tham_chieu_cong_thanh_toan == f"SEPAY:MIG-{seeded.suffix}"
                )
            )
        ).scalar_one_or_none()
    assert total_after_down == total_before
    assert kept_ref == f"SEPAY:MIG-{seeded.suffix}"

    reup_020 = _run_alembic(staging_pg.url, "upgrade", "head")
    assert reup_020.returncode == 0, f"{reup_020.stdout}\n{reup_020.stderr}"
    idx_state_reup, _ = await _fetch_index_status(staging_pg.engine)
    assert idx_state_reup is not None and idx_state_reup[0] is True and idx_state_reup[1] is True


@pytest.mark.asyncio
async def test_migration_020_blocks_upgrade_without_mutating_data_when_duplicates_exist(staging_pg):
    down_019 = _run_alembic(staging_pg.url, "downgrade", "019_align_demo_runtime")
    assert down_019.returncode == 0, down_019.stderr

    seeded = await staging_pg.seed("110000.00")
    dup_ref = f"SEPAY:PREEXIST-DUP-{seeded.suffix}"
    dup_ids: list[int] = []

    async with staging_pg.session_factory() as db:
        r1 = GiaoDichThanhToan(
            ma_giao_dich=f"GD-DUP-A-{seeded.suffix}",
            hoa_don_id=seeded.invoice.id,
            so_tien=Decimal("110000.00"),
            phuong_thuc="chuyen_khoan",
            nguon_tao_giao_dich="CONG_SEPAY",
            ma_tham_chieu_cong_thanh_toan=dup_ref,
        )
        r2 = GiaoDichThanhToan(
            ma_giao_dich=f"GD-DUP-B-{seeded.suffix}",
            hoa_don_id=seeded.invoice.id,
            so_tien=Decimal("110000.00"),
            phuong_thuc="chuyen_khoan",
            nguon_tao_giao_dich="CONG_SEPAY",
            ma_tham_chieu_cong_thanh_toan=dup_ref,
        )
        db.add_all([r1, r2])
        await db.commit()
        dup_ids = [r1.id, r2.id]
        for tx_id in dup_ids:
            staging_pg.track_tx(tx_id)

    failed_up = _run_alembic(staging_pg.url, "upgrade", "head")
    assert failed_up.returncode != 0
    assert dup_ref in (failed_up.stderr + failed_up.stdout)

    async with staging_pg.session_factory() as db:
        surviving = (
            await db.execute(select(GiaoDichThanhToan).where(GiaoDichThanhToan.ma_tham_chieu_cong_thanh_toan == dup_ref))
        ).scalars().all()
    assert len(surviving) == 2

    async with staging_pg.session_factory() as db:
        await db.execute(delete(GiaoDichThanhToan).where(GiaoDichThanhToan.id.in_(dup_ids)))
        await db.commit()

    clean_up = _run_alembic(staging_pg.url, "upgrade", "head")
    assert clean_up.returncode == 0, clean_up.stderr


@pytest.mark.asyncio
async def test_migration_020_enforces_null_empty_distinct_and_duplicate_rules(staging_pg):
    up_020 = _run_alembic(staging_pg.url, "upgrade", "head")
    assert up_020.returncode == 0, up_020.stderr

    seeded = await staging_pg.seed("200000.00")
    suffix = seeded.suffix

    async with staging_pg.session_factory() as db:
        db.add_all([
            GiaoDichThanhToan(
                ma_giao_dich=f"GD-N1-{suffix}",
                hoa_don_id=seeded.invoice.id,
                so_tien=Decimal("200000.00"),
                phuong_thuc="tien_mat",
                nguon_tao_giao_dich="TAI_QUAY",
                ma_tham_chieu_cong_thanh_toan=None,
            ),
            GiaoDichThanhToan(
                ma_giao_dich=f"GD-N2-{suffix}",
                hoa_don_id=seeded.invoice.id,
                so_tien=Decimal("200000.00"),
                phuong_thuc="tien_mat",
                nguon_tao_giao_dich="TAI_QUAY",
                ma_tham_chieu_cong_thanh_toan=None,
            ),
            GiaoDichThanhToan(
                ma_giao_dich=f"GD-E1-{suffix}",
                hoa_don_id=seeded.invoice.id,
                so_tien=Decimal("200000.00"),
                phuong_thuc="tien_mat",
                nguon_tao_giao_dich="TAI_QUAY",
                ma_tham_chieu_cong_thanh_toan="",
            ),
            GiaoDichThanhToan(
                ma_giao_dich=f"GD-E2-{suffix}",
                hoa_don_id=seeded.invoice.id,
                so_tien=Decimal("200000.00"),
                phuong_thuc="tien_mat",
                nguon_tao_giao_dich="TAI_QUAY",
                ma_tham_chieu_cong_thanh_toan="   ",
            ),
            GiaoDichThanhToan(
                ma_giao_dich=f"GD-D1-{suffix}",
                hoa_don_id=seeded.invoice.id,
                so_tien=Decimal("200000.00"),
                phuong_thuc="chuyen_khoan",
                nguon_tao_giao_dich="CONG_SEPAY",
                ma_tham_chieu_cong_thanh_toan=f"SEPAY:STG-A-{suffix}",
            ),
            GiaoDichThanhToan(
                ma_giao_dich=f"GD-D2-{suffix}",
                hoa_don_id=seeded.invoice.id,
                so_tien=Decimal("200000.00"),
                phuong_thuc="chuyen_khoan",
                nguon_tao_giao_dich="CONG_SEPAY",
                ma_tham_chieu_cong_thanh_toan=f"SEPAY:STG-B-{suffix}",
            ),
        ])
        await db.commit()

    async with staging_pg.session_factory() as db:
        db.add(
            GiaoDichThanhToan(
                ma_giao_dich=f"GD-DUP-{suffix}",
                hoa_don_id=seeded.invoice.id,
                so_tien=Decimal("200000.00"),
                phuong_thuc="chuyen_khoan",
                nguon_tao_giao_dich="CONG_SEPAY",
                ma_tham_chieu_cong_thanh_toan=f"SEPAY:STG-A-{suffix}",
            )
        )
        with pytest.raises(IntegrityError):
            await db.commit()
        await db.rollback()


@pytest.mark.asyncio
async def test_migration_020_concurrent_duplicate_webhook_and_cash_payment_on_staging(staging_pg):
    up_020 = _run_alembic(staging_pg.url, "upgrade", "head")
    assert up_020.returncode == 0, up_020.stderr

    sepay_seeded = await staging_pg.seed("310000.00")
    cash_seeded = await staging_pg.seed("140000.00")

    payload = {
        "id": 9920001,
        "gateway": "Vietcombank",
        "transferType": "in",
        "transferAmount": 310000,
        "content": f"CLINIC {sepay_seeded.invoice.ma_hoa_don.replace('-', '')} {sepay_seeded.patient.ma_dinh_danh_y_te}",
    }

    with patch(
        "app.services.billing.cashier_webhook_service.settings",
        SimpleNamespace(is_hosted=False, DEBUG=False, SEPAY_WEBHOOK_TOKEN="stg_tok_020", SEPAY_API_KEY=None),
    ):
        responses = await asyncio.gather(
            *[
                staging_pg.client.post(
                    "/api/v1/cashier/webhook/sepay",
                    headers={"Authorization": "Apikey stg_tok_020"},
                    json=payload,
                )
                for _ in range(5)
            ]
        )

    assert all(res.status_code == 200 and res.json()["data"]["success"] is True for res in responses)

    res_cash = await staging_pg.client.post(
        f"/api/v1/cashier/invoices/{cash_seeded.invoice.id}/pay",
        headers=cash_seeded.cashier_headers,
        json={"phuong_thuc_thanh_toan": "tien_mat", "so_tien_khach_tra": 140000, "ghi_chu": "Tiền mặt staging"},
    )
    assert res_cash.status_code == 200, res_cash.text
    assert res_cash.json()["data"]["trang_thai"] == "da_thu"

    async with staging_pg.session_factory() as db:
        sepay_txs = (
            await db.execute(select(GiaoDichThanhToan).where(GiaoDichThanhToan.hoa_don_id == sepay_seeded.invoice.id))
        ).scalars().all()
        sepay_slips = (
            await db.execute(select(func.count(PhieuThuChi.id)).where(PhieuThuChi.hoa_don_id == sepay_seeded.invoice.id))
        ).scalar_one()
        cash_tx = (
            await db.execute(select(GiaoDichThanhToan).where(GiaoDichThanhToan.hoa_don_id == cash_seeded.invoice.id))
        ).scalar_one()

    assert len(sepay_txs) == 1
    assert sepay_txs[0].ma_tham_chieu_cong_thanh_toan == "SEPAY:9920001"
    assert sepay_slips == 1
    assert cash_tx.nguon_tao_giao_dich == "TAI_QUAY"
    assert cash_tx.ma_tham_chieu_cong_thanh_toan is None


@pytest.mark.asyncio
async def test_run_migrations_entrypoint_upgrades_019_to_020_and_app_startup_passes(staging_pg):
    down_019 = _run_alembic(staging_pg.url, "downgrade", "019_align_demo_runtime")
    assert down_019.returncode == 0, down_019.stderr

    async with staging_pg.engine.begin() as conn:
        await conn.execute(text("COMMENT ON TABLE alembic_version IS 'clinic-ai-dedicated-demo'"))

    idx_before, _ = await _fetch_index_status(staging_pg.engine)
    assert idx_before is None

    demo_run = _run_migrations_cli(staging_pg.url, environment="demo")
    assert demo_run.returncode == 0, f"{demo_run.stdout}\n{demo_run.stderr}"
    assert "Database migrated to 020_unique_gateway_tx_ref_index" in demo_run.stdout

    idx_after_demo, _ = await _fetch_index_status(staging_pg.engine)
    assert idx_after_demo is not None and idx_after_demo[0] is True and idx_after_demo[1] is True

    down_again = _run_alembic(staging_pg.url, "downgrade", "019_align_demo_runtime")
    assert down_again.returncode == 0, down_again.stderr

    prod_run = _run_migrations_cli(staging_pg.url, environment="production")
    assert prod_run.returncode == 0, f"{prod_run.stdout}\n{prod_run.stderr}"
    assert "Database migrated to 020_unique_gateway_tx_ref_index" in prod_run.stdout

    idx_after_prod, _ = await _fetch_index_status(staging_pg.engine)
    assert idx_after_prod is not None and idx_after_prod[0] is True and idx_after_prod[1] is True

    from app.main import _check_database

    with patch("app.main.engine", staging_pg.engine):
        with patch("app.main.settings", SimpleNamespace(is_demo=True)):
            await _check_database()
        with patch("app.main.settings", SimpleNamespace(is_demo=False)):
            await _check_database()


@pytest.mark.asyncio
async def test_run_migrations_entrypoint_bootstraps_fresh_demo_schema_cleanly(staging_pg):
    fresh_db = "clinic_batch1_fresh_demo_test"
    parsed = make_url(staging_pg.url)
    fresh_url = parsed.set(database=fresh_db).render_as_string(hide_password=False)

    async with staging_pg.engine.connect() as raw_conn:
        admin_conn = await raw_conn.execution_options(isolation_level="AUTOCOMMIT")
        await admin_conn.execute(text(f"DROP DATABASE IF EXISTS {fresh_db} WITH (FORCE)"))
        await admin_conn.execute(text(f"CREATE DATABASE {fresh_db}"))

    fresh_engine = create_async_engine(fresh_url, poolclass=NullPool)
    try:
        demo_bootstrap = _run_migrations_cli(fresh_url, environment="demo")
        assert demo_bootstrap.returncode == 0, f"{demo_bootstrap.stdout}\n{demo_bootstrap.stderr}"
        assert "Database migrated to 020_unique_gateway_tx_ref_index" in demo_bootstrap.stdout

        idx_state, idx_def = await _fetch_index_status(fresh_engine)
        assert idx_state is not None and idx_state[0] is True and idx_state[1] is True
        assert idx_def and "UNIQUE INDEX" in idx_def

        async with fresh_engine.connect() as conn:
            row = (
                await conn.execute(
                    text("SELECT version_num, obj_description('alembic_version'::regclass, 'pg_class') FROM alembic_version")
                )
            ).one()
        assert row == ("020_unique_gateway_tx_ref_index", "clinic-ai-dedicated-demo")
    finally:
        await fresh_engine.dispose()
        async with staging_pg.engine.connect() as raw_conn:
            admin_conn = await raw_conn.execution_options(isolation_level="AUTOCOMMIT")
            await admin_conn.execute(text(f"DROP DATABASE IF EXISTS {fresh_db} WITH (FORCE)"))
