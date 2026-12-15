from datetime import date, datetime, time, timezone

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models.appointment import LichKham, TrangThaiLichEnum
from app.models.user import BenhNhan, NguoiDung
from scripts.seed_one_week_realistic import seed_week_and_today_cases

LATE_EVENING = datetime(2026, 11, 20, 16, 52, tzinfo=timezone.utc)
AFTER_MIDNIGHT = datetime(2026, 11, 20, 17, 54, tzinfo=timezone.utc)
NEXT_DAY = date(2026, 11, 21)


@pytest.mark.asyncio
async def test_seed_next_day_keeps_real_booking_and_moves_today_case_to_free_slot():
    engine = create_async_engine(
        "sqlite+aiosqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    try:
        async with factory() as session:
            async with session.begin():
                await seed_week_and_today_cases(session, "Demo@12345678", now_override=LATE_EVENING)

        async with factory() as session:
            today_case = await session.scalar(select(LichKham).where(LichKham.ma_lich_kham == "LK-TODAY-001"))
            person = NguoiDung(ho_ten="Khách đặt sớm", email="khach.dat.som@clinic-ai.test", so_dien_thoai="0912999888")
            session.add(person)
            await session.flush()
            booker = BenhNhan(nguoi_dung_id=person.id, ma_dinh_danh_y_te="BN-BOOKED-EARLY")
            session.add(booker)
            await session.flush()
            session.add(LichKham(
                ma_lich_kham="LK-REAL-BOOKING",
                benh_nhan_id=booker.id,
                bac_si_id=today_case.bac_si_id,
                chuyen_khoa_id=today_case.chuyen_khoa_id,
                ngay_kham=NEXT_DAY,
                gio_kham=today_case.gio_kham,
                ca_kham=today_case.ca_kham,
                trang_thai=TrangThaiLichEnum.DA_XAC_NHAN.value,
                so_thu_tu=1,
            ))
            await session.commit()
            booked_time = today_case.gio_kham

        async with factory() as session:
            async with session.begin():
                await seed_week_and_today_cases(session, "Demo@12345678", now_override=AFTER_MIDNIGHT)

        async with factory() as session:
            real = await session.scalar(select(LichKham).where(LichKham.ma_lich_kham == "LK-REAL-BOOKING"))
            moved = await session.scalar(select(LichKham).where(LichKham.ma_lich_kham == "LK-TODAY-001"))
            assert (real.ngay_kham, real.gio_kham, real.trang_thai) == (
                NEXT_DAY, booked_time, TrangThaiLichEnum.DA_XAC_NHAN.value
            )
            assert moved.ngay_kham == NEXT_DAY
            assert moved.gio_kham != booked_time
            assert time(7, 30) <= moved.gio_kham <= time(16, 30)
    finally:
        await engine.dispose()
