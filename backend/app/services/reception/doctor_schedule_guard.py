from datetime import date, time
from typing import Optional, Tuple

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.exceptions import ConflictException, NotFoundException
from app.models.appointment import (
    CaLamViecEnum,
    HangDoiKham,
    LichKham,
    LichLamViec,
    NghiPhepBacSi,
    TrangThaiHangDoiEnum,
    TrangThaiLichEnum,
    TrangThaiNghiPhepEnum,
)
from app.models.user import BacSi


async def is_doctor_on_approved_leave(
    doctor_id: int,
    target_date: date,
    ca_kham: Optional[str],
    db: AsyncSession,
) -> bool:
    stmt = select(NghiPhepBacSi.id).where(
        NghiPhepBacSi.bac_si_id == doctor_id,
        NghiPhepBacSi.trang_thai == TrangThaiNghiPhepEnum.DA_DUYET.value,
        NghiPhepBacSi.tu_ngay <= target_date,
        NghiPhepBacSi.den_ngay >= target_date,
    )
    if ca_kham:
        stmt = stmt.where(
            or_(
                NghiPhepBacSi.ca_lam_viec.is_(None),
                NghiPhepBacSi.ca_lam_viec == ca_kham,
            )
        )
    return (await db.execute(stmt.limit(1))).scalar_one_or_none() is not None


async def validate_doctor_shift_available(
    doctor_id: int,
    target_date: date,
    ca_kham: str,
    db: AsyncSession,
    *,
    require_explicit_shift: bool = False,
) -> Optional[LichLamViec]:
    stmt_bs = (
        select(BacSi)
        .options(selectinload(BacSi.nguoi_dung))
        .where(BacSi.id == doctor_id)
    )
    bs = (await db.execute(stmt_bs)).scalar_one_or_none()
    if not bs:
        raise NotFoundException("Không tìm thấy thông tin bác sĩ tiếp nhận!")

    doc_name = bs.nguoi_dung.ho_ten if bs.nguoi_dung else f"ID {doctor_id}"
    if not bs.is_active:
        raise ConflictException(f"Bác sĩ {doc_name} hiện đang ngừng hoạt động, không thể tiếp nhận!")

    if await is_doctor_on_approved_leave(doctor_id, target_date, ca_kham, db):
        raise ConflictException(
            f"Bác sĩ {doc_name} đang nghỉ phép trong ca {ca_kham} ngày {target_date.strftime('%d/%m/%Y')}, "
            f"vui lòng chọn hoặc điều phối sang bác sĩ khác!"
        )

    stmt_shift = (
        select(LichLamViec)
        .where(
            LichLamViec.bac_si_id == doctor_id,
            LichLamViec.ngay_lam_viec == target_date,
            LichLamViec.ca_lam_viec == ca_kham,
            LichLamViec.is_active.is_(True),
        )
        .order_by(LichLamViec.id.desc())
    )
    shift = (await db.execute(stmt_shift)).scalars().first()
    if shift:
        return shift

    if require_explicit_shift:
        raise ConflictException(
            f"Bác sĩ {doc_name} không có lịch làm việc trong ca {ca_kham} ngày {target_date.strftime('%d/%m/%Y')}!"
        )

    has_any_schedule_for_day = (
        await db.execute(
            select(LichLamViec.id)
            .where(LichLamViec.ngay_lam_viec == target_date)
            .limit(1)
        )
    ).scalar_one_or_none() is not None
    if has_any_schedule_for_day:
        raise ConflictException(
            f"Bác sĩ {doc_name} không có lịch làm việc trong ca {ca_kham} ngày {target_date.strftime('%d/%m/%Y')}!"
        )
    return None


async def lock_doctor_and_shift(
    doctor_id: int,
    target_date: date,
    ca_kham: Optional[str],
    db: AsyncSession,
) -> Tuple[Optional[BacSi], Optional[LichLamViec]]:
    stmt_bs = (
        select(BacSi)
        .options(selectinload(BacSi.nguoi_dung), selectinload(BacSi.chuyen_khoa), selectinload(BacSi.phong_kham))
        .where(BacSi.id == doctor_id)
        .with_for_update(of=BacSi)
    )
    bs = (await db.execute(stmt_bs)).scalar_one_or_none()
    if not bs:
        return None, None

    stmt_shift = (
        select(LichLamViec)
        .where(
            LichLamViec.bac_si_id == doctor_id,
            LichLamViec.ngay_lam_viec == target_date,
            LichLamViec.is_active.is_(True),
        )
        .order_by(LichLamViec.id.desc())
        .with_for_update()
    )
    if ca_kham:
        stmt_shift = stmt_shift.where(LichLamViec.ca_lam_viec == ca_kham)
    shift = (await db.execute(stmt_shift)).scalars().first()
    return bs, shift


async def find_room_shift_doctor(
    room_id: int,
    target_date: date,
    ca_kham: str,
    db: AsyncSession,
) -> Tuple[Optional[int], Optional[int]]:
    stmt_rosters = (
        select(LichLamViec)
        .join(BacSi, LichLamViec.bac_si_id == BacSi.id)
        .where(
            LichLamViec.phong_kham_id == room_id,
            LichLamViec.ngay_lam_viec == target_date,
            LichLamViec.ca_lam_viec == ca_kham,
            LichLamViec.is_active.is_(True),
            BacSi.is_active.is_(True),
        )
        .order_by(LichLamViec.id.asc())
    )
    rosters = (await db.execute(stmt_rosters)).scalars().all()
    for roster in rosters:
        if not await is_doctor_on_approved_leave(roster.bac_si_id, target_date, ca_kham, db):
            return roster.id, roster.bac_si_id
    return None, None


async def count_doctor_shift_occupancy(
    doctor_id: int,
    target_date: date,
    ca_kham: str,
    db: AsyncSession,
    shift_id: Optional[int] = None,
) -> int:
    stmt_tickets = select(HangDoiKham.id, HangDoiKham.lich_kham_id).where(
        HangDoiKham.bac_si_id == doctor_id,
        HangDoiKham.ngay_kham == target_date,
        HangDoiKham.ca_kham == ca_kham,
        HangDoiKham.trang_thai.notin_(
            [TrangThaiHangDoiEnum.BO_KHAM.value, TrangThaiHangDoiEnum.DA_DONG_VE.value]
        ),
    )
    ticket_rows = (await db.execute(stmt_tickets)).all()
    checked_in_lich_ids = {row.lich_kham_id for row in ticket_rows if row.lich_kham_id is not None}

    stmt_bookings = select(
        LichKham.id,
        LichKham.ca_kham,
        LichKham.gio_kham,
        LichKham.lich_lam_viec_id,
    ).where(
        LichKham.bac_si_id == doctor_id,
        LichKham.ngay_kham == target_date,
        LichKham.trang_thai.in_(
            [TrangThaiLichEnum.CHO_XAC_NHAN.value, TrangThaiLichEnum.DA_XAC_NHAN.value]
        ),
    )
    booking_rows = (await db.execute(stmt_bookings)).all()
    unchecked_in_count = 0
    for booking in booking_rows:
        if booking.id in checked_in_lich_ids:
            continue
        booking_ca = booking.ca_kham
        if not booking_ca and booking.gio_kham is not None:
            booking_ca = CaLamViecEnum.SANG.value if booking.gio_kham < time(12, 30) else CaLamViecEnum.CHIEU.value
        if booking_ca == ca_kham or (not booking_ca and shift_id and booking.lich_lam_viec_id == shift_id):
            unchecked_in_count += 1

    return len(ticket_rows) + unchecked_in_count
