from datetime import datetime, timezone
from decimal import Decimal

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models.medical import ChiTietHoaDon, HoaDon
from app.services.billing.cashier_service import cashier_service
from scripts.seed_one_week_realistic import seed_week_and_today_cases

SEED_AT = datetime(2026, 11, 20, 3, 0, tzinfo=timezone.utc)


async def _seeded_session_factory():
    engine = create_async_engine(
        "sqlite+aiosqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with factory() as session:
        async with session.begin():
            await seed_week_and_today_cases(session, "Demo@12345678", now_override=SEED_AT)
    return engine, factory


@pytest.mark.asyncio
async def test_seed_consult_lines_use_app_category_so_sync_does_not_bill_twice():
    engine, factory = await _seeded_session_factory()
    try:
        async with factory() as session:
            categories = set((await session.scalars(select(ChiTietHoaDon.loai_muc))).all())
            assert "kham_benh" not in categories
            assert "cong_kham" in categories

            invoice = await session.scalar(select(HoaDon).where(HoaDon.ma_hoa_don == "HD-TODAY-SEPAY-001"))
            total_before = Decimal(str(invoice.tong_tien))
            await cashier_service.sync_pending_invoice_if_exists(invoice.luot_kham_id, session)
            await session.commit()

            lines = list((await session.scalars(
                select(ChiTietHoaDon).where(ChiTietHoaDon.hoa_don_id == invoice.id)
            )).all())
            await session.refresh(invoice)
            assert [line.loai_muc for line in lines].count("cong_kham") == 1
            assert len(lines) == 1
            assert Decimal(str(invoice.tong_tien)) == total_before
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_seed_rerun_normalizes_legacy_consult_category():
    engine, factory = await _seeded_session_factory()
    try:
        async with factory() as session:
            line = await session.scalar(select(ChiTietHoaDon).where(ChiTietHoaDon.loai_muc == "cong_kham"))
            line.loai_muc = "kham_benh"
            await session.commit()

        async with factory() as session:
            async with session.begin():
                await seed_week_and_today_cases(session, "Demo@12345678", now_override=SEED_AT)

        async with factory() as session:
            categories = set((await session.scalars(select(ChiTietHoaDon.loai_muc))).all())
            assert "kham_benh" not in categories
    finally:
        await engine.dispose()
