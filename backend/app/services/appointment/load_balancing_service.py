import logging
from datetime import date, datetime, timezone
from typing import Optional, List
from sqlalchemy import func, select, and_, or_
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.exceptions import BadRequestException, ConflictException, NotFoundException
from app.models.appointment import (
    HangDoiKham,
    LichLamViec,
    NghiPhepBacSi,
    TrangThaiHangDoiEnum,
    TrangThaiNghiPhepEnum,
)
from app.models.user import BacSi, ChuyenKhoa
from app.services.reception.doctor_schedule_guard import count_doctor_shift_occupancy

logger = logging.getLogger(__name__)


class DoctorLoadBalancingService:
    """
    Thuật toán Cân bằng tải Phân bổ Bác sĩ tự động (FC-05):
    - Dùng khi check-in lịch hẹn chưa có bác sĩ (đặt theo chuyên khoa)
    - Dùng khi bệnh nhân vãng lai không chỉ định bác sĩ
    - Dùng khi rebalance hàng đợi khi bác sĩ nghỉ đột xuất
    """

    async def assign_optimal_doctor(
        self,
        chuyen_khoa_id: int,
        ca_kham: str,
        ngay_kham: date,
        db: AsyncSession,
        exclude_doctor_id: Optional[int] = None,
    ) -> int:
        """
        Tìm và trả về bac_si_id tối ưu trong ca làm việc:
        1. Tìm các bác sĩ thuộc chuyên khoa có lịch làm việc (LichLamViec) active trong ngày/ca đó.
        2. Loại trừ các bác sĩ có đơn nghỉ phép đã duyệt (DA_DUYET) trong ngày/ca đó.
        3. Sử dụng SELECT ... FOR UPDATE trên LichLamViec để ngăn race-condition concurrency.
        4. Đếm số lượng bệnh nhân đang chờ (CHO_KHAM + DANG_KHAM) của từng bác sĩ.
        5. Loại trừ bác sĩ đã chạm giới hạn ca khám (gioi_han_ca_kham).
        6. Chọn bác sĩ có tải thấp nhất; nếu bằng nhau, chọn bác sĩ có thời điểm tiếp nhận gần nhất xa hơn (round-robin).
        """
        stmt_docs = (
            select(BacSi)
            .where(
                BacSi.chuyen_khoa_id == chuyen_khoa_id,
                BacSi.is_active.is_(True),
                BacSi.trang_thai_giay_phep == "ACTIVE",
            )
            .order_by(BacSi.id.asc())
            .with_for_update(of=BacSi)
        )
        if exclude_doctor_id is not None:
            stmt_docs = stmt_docs.where(BacSi.id != exclude_doctor_id)
        locked_doctors = list((await db.execute(stmt_docs)).scalars().all())
        if not locked_doctors:
            raise ConflictException(
                f"Không có bác sĩ nào thuộc chuyên khoa ID {chuyen_khoa_id} có lịch trực hợp lệ trong ca {ca_kham} ngày {ngay_kham}!"
            )

        stmt_shifts = (
            select(LichLamViec)
            .where(
                LichLamViec.bac_si_id.in_([bs.id for bs in locked_doctors]),
                LichLamViec.ngay_lam_viec == ngay_kham,
                LichLamViec.ca_lam_viec == ca_kham,
                LichLamViec.is_active.is_(True),
            )
            .order_by(LichLamViec.bac_si_id.asc(), LichLamViec.id.asc())
            .with_for_update(of=LichLamViec)
        )
        locked_shifts = list((await db.execute(stmt_shifts)).scalars().all())
        doctor_by_id = {bs.id: bs for bs in locked_doctors}
        shifts_result = [
            (shift, doctor_by_id[shift.bac_si_id])
            for shift in locked_shifts
            if shift.bac_si_id in doctor_by_id
        ]
        if not shifts_result:
            raise ConflictException(
                f"Không có bác sĩ nào thuộc chuyên khoa ID {chuyen_khoa_id} có lịch trực hợp lệ trong ca {ca_kham} ngày {ngay_kham}!"
            )

        doctor_ids = [bs.id for _, bs in shifts_result]
        stmt_leaves = (
            select(NghiPhepBacSi.bac_si_id)
            .where(
                NghiPhepBacSi.bac_si_id.in_(doctor_ids),
                NghiPhepBacSi.trang_thai == TrangThaiNghiPhepEnum.DA_DUYET.value,
                NghiPhepBacSi.tu_ngay <= ngay_kham,
                NghiPhepBacSi.den_ngay >= ngay_kham,
                or_(
                    NghiPhepBacSi.ca_lam_viec.is_(None),
                    NghiPhepBacSi.ca_lam_viec == ca_kham,
                ),
            )
        )
        leave_doctor_ids = set((await db.execute(stmt_leaves)).scalars().all())

        available_shifts = [
            (shift, bs) for shift, bs in shifts_result if bs.id not in leave_doctor_ids
        ]
        if not available_shifts:
            raise ConflictException(
                f"Tất cả bác sĩ thuộc chuyên khoa trong ca {ca_kham} ngày {ngay_kham} đều đang nghỉ phép!"
            )

        active_statuses = [
            TrangThaiHangDoiEnum.CHO_KHAM.value,
            TrangThaiHangDoiEnum.DANG_KHAM.value,
        ]

        scored_candidates = []
        for shift, bs in available_shifts:
            stmt_load = select(func.count(HangDoiKham.id)).where(
                HangDoiKham.bac_si_id == bs.id,
                HangDoiKham.ngay_kham == ngay_kham,
                HangDoiKham.ca_kham == ca_kham,
                HangDoiKham.trang_thai.in_(active_statuses),
            )
            current_load = (await db.execute(stmt_load)).scalar() or 0

            total_tickets = await count_doctor_shift_occupancy(
                bs.id,
                ngay_kham,
                ca_kham,
                db,
                shift_id=shift.id,
            )

            if shift.gioi_han_ca_kham and total_tickets >= shift.gioi_han_ca_kham:
                logger.info(
                    f"Bác sĩ ID {bs.id} đã đạt giới hạn ca ({total_tickets}/{shift.gioi_han_ca_kham})"
                )
                continue

            stmt_last_assigned = select(func.max(HangDoiKham.thoi_gian_check_in)).where(
                HangDoiKham.bac_si_id == bs.id,
                HangDoiKham.ngay_kham == ngay_kham,
                HangDoiKham.ca_kham == ca_kham,
            )
            last_assigned = (await db.execute(stmt_last_assigned)).scalar()
            last_timestamp = last_assigned.timestamp() if last_assigned else 0

            scored_candidates.append({
                "bac_si_id": bs.id,
                "current_load": current_load,
                "last_timestamp": last_timestamp,
            })

        if not scored_candidates:
            raise ConflictException(
                f"Tất cả bác sĩ thuộc chuyên khoa trong ca {ca_kham} ngày {ngay_kham} đã đạt giới hạn tiếp nhận tối đa!"
            )

        scored_candidates.sort(
            key=lambda x: (x["current_load"], x["last_timestamp"], x["bac_si_id"])
        )
        selected_doctor_id = scored_candidates[0]["bac_si_id"]
        logger.info(
            f"Load Balancing chọn Bác sĩ ID {selected_doctor_id} (Tải hiện tại: {scored_candidates[0]['current_load']})"
        )
        return selected_doctor_id


load_balancing_service = DoctorLoadBalancingService()
