from datetime import datetime, timezone
from typing import List, Optional
from sqlalchemy import select, desc
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ForbiddenException, UnprocessableEntityException
from app.models.compliance import (
    NhatKyTruyCapDuLieuYTe,
)
from app.models.user import BenhNhan, TaiKhoan, VaiTroEnum


class AuditTrailService:
    async def log_access(
        self,
        db: AsyncSession,
        user_id: int,
        user_role: str,
        patient_id: int,
        action: str,
        resource_type: str,
        resource_id: Optional[int] = None,
        purpose: str = "",
        client_ip: Optional[str] = "127.0.0.1",
    ) -> NhatKyTruyCapDuLieuYTe:
        if not user_id or not user_role:
            raise ForbiddenException("Không thể ghi log kiểm toán: thiếu thông tin định danh người dùng!")
        if not patient_id:
            raise UnprocessableEntityException("Mỗi truy cập dữ liệu sức khỏe bắt buộc phải gắn với Patient ID cụ thể!")
        if not purpose or len(purpose.strip()) < 3:
            raise UnprocessableEntityException("Mục đích truy cập dữ liệu sức khỏe (Purpose) là bắt buộc theo NĐ 102/2025/NĐ-CP!")

        log_entry = NhatKyTruyCapDuLieuYTe(
            user_id=user_id,
            user_role=user_role,
            patient_id=patient_id,
            action=action,
            resource_type=resource_type,
            resource_id=resource_id,
            purpose=purpose.strip(),
            client_ip=client_ip or "127.0.0.1",
            timestamp=datetime.now(timezone.utc),
        )
        db.add(log_entry)
        await db.flush()
        return log_entry

    async def log_admin_action(
        self,
        db: AsyncSession,
        actor: Optional[TaiKhoan],
        action: str,
        resource_type: str,
        resource_id: Optional[int],
        purpose: str,
    ) -> Optional[NhatKyTruyCapDuLieuYTe]:
        if actor is None:
            return None
        log_entry = NhatKyTruyCapDuLieuYTe(
            user_id=actor.id,
            user_role=actor.vai_tro,
            loai_nhat_ky="QUAN_TRI",
            patient_id=None,
            action=action,
            resource_type=resource_type,
            resource_id=resource_id,
            purpose=purpose.strip()[:255],
            client_ip="127.0.0.1",
            timestamp=datetime.now(timezone.utc),
        )
        db.add(log_entry)
        return log_entry

    async def get_patient_access_logs(
        self,
        db: AsyncSession,
        patient_id: int,
        skip: int = 0,
        limit: int = 100,
    ) -> List[NhatKyTruyCapDuLieuYTe]:
        stmt = (
            select(NhatKyTruyCapDuLieuYTe)
            .where(NhatKyTruyCapDuLieuYTe.patient_id == patient_id)
            .order_by(desc(NhatKyTruyCapDuLieuYTe.timestamp))
            .offset(skip)
            .limit(limit)
        )
        result = await db.execute(stmt)
        return list(result.scalars().all())

    async def assert_patient_can_log_own_access(
        self,
        current_user: TaiKhoan,
        patient_id: int,
        db: AsyncSession,
    ) -> None:
        if current_user.vai_tro != VaiTroEnum.BENH_NHAN.value:
            return
        bn = (
            await db.execute(
                select(BenhNhan).where(BenhNhan.nguoi_dung_id == current_user.nguoi_dung_id)
            )
        ).scalar_one_or_none()
        if not bn or bn.id != patient_id:
            raise ForbiddenException("Bạn chỉ được phép ghi nhận truy cập cho hồ sơ của chính mình")

    def assert_immutable(self, log_id: int):
        raise ForbiddenException("Bảng nhật ký truy cập dữ liệu sức khỏe là APPEND-ONLY. Mọi hành vi sửa/xóa bị nghiêm cấm!")


audit_trail_service = AuditTrailService()
