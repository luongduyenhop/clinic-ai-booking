from typing import List, Optional
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.user import TaiKhoan, VaiTroEnum
from app.core.exceptions import ForbiddenException
from app.core.response import ResponseEnvelope
from app.schemas.admin import (
    DoctorLeaveCreateRequest,
    DoctorLeaveResponse,
    DoctorLeaveApproveRequest,
    AffectedBookingItem,
)
from app.services.appointment.schedule_service import schedule_service

router = APIRouter(prefix="/schedules", tags=["Schedules & Leaves"])


def _require_admin_or_reception(current_user: TaiKhoan = Depends(get_current_user)):
    if current_user.vai_tro not in (VaiTroEnum.ADMIN.value, VaiTroEnum.LE_TAN.value):
        raise ForbiddenException("Chỉ Quản trị viên hoặc Lễ tân mới có quyền thực hiện chức năng này!")
    return current_user


def _require_staff(current_user: TaiKhoan = Depends(get_current_user)):
    if current_user.vai_tro == VaiTroEnum.BENH_NHAN.value:
        raise ForbiddenException("Bệnh nhân không có quyền truy cập lịch nghỉ của bác sĩ.")
    return current_user


async def _assert_can_register_leave(bac_si_id: int, user: TaiKhoan, db: AsyncSession) -> None:
    """ADMIN/LE_TAN đăng ký hộ mọi bác sĩ; BAC_SI chỉ đăng ký cho chính mình."""
    if user.vai_tro in (VaiTroEnum.ADMIN.value, VaiTroEnum.LE_TAN.value):
        return
    if user.vai_tro == VaiTroEnum.BAC_SI.value:
        from app.services.clinical.clinical_service import clinical_service
        doctor = await clinical_service._get_doctor_from_user(user, db)
        if doctor.id == bac_si_id:
            return
        raise ForbiddenException("Bác sĩ chỉ được đăng ký nghỉ cho chính mình.")
    raise ForbiddenException("Vai trò hiện tại không được đăng ký lịch nghỉ bác sĩ.")


def _require_admin(current_user: TaiKhoan = Depends(get_current_user)):
    if current_user.vai_tro != VaiTroEnum.ADMIN.value:
        raise ForbiddenException("Chỉ Quản trị viên mới có quyền phê duyệt đơn nghỉ phép!")
    return current_user


@router.get(
    "/leaves",
    response_model=ResponseEnvelope[List[DoctorLeaveResponse]],
    summary="Danh sách đơn nghỉ phép của bác sĩ"
)
async def get_leaves(
    doctor_id: Optional[int] = Query(None, description="Lọc theo bác sĩ"),
    trang_thai: Optional[str] = Query(None, description="Lọc theo trạng thái"),
    current_user: TaiKhoan = Depends(_require_staff),
    db: AsyncSession = Depends(get_db)
):
    data = await schedule_service.get_leaves(db, doctor_id, trang_thai)
    return ResponseEnvelope.success_response(data=data, message="Lấy danh sách nghỉ phép thành công")


@router.post(
    "/leaves",
    response_model=ResponseEnvelope[DoctorLeaveResponse],
    status_code=status.HTTP_201_CREATED,
    summary="Đăng ký lịch nghỉ phép bác sĩ"
)
async def create_leave(
    payload: DoctorLeaveCreateRequest,
    current_user: TaiKhoan = Depends(_require_staff),
    db: AsyncSession = Depends(get_db)
):
    await _assert_can_register_leave(payload.bac_si_id, current_user, db)
    data = await schedule_service.create_leave(payload, db)
    return ResponseEnvelope.success_response(
        data=data,
        message="Đăng ký nghỉ phép thành công!",
        code=status.HTTP_201_CREATED
    )


@router.post(
    "/leaves/{leave_id}/approve",
    response_model=ResponseEnvelope[DoctorLeaveResponse],
    summary="Duyệt đơn nghỉ phép bác sĩ và tự động khóa ca trực"
)
async def approve_leave(
    leave_id: int,
    payload: DoctorLeaveApproveRequest,
    current_user: TaiKhoan = Depends(_require_admin),
    db: AsyncSession = Depends(get_db)
):
    data = await schedule_service.approve_leave(leave_id, payload, current_user, db)
    msg = "Đã duyệt đơn nghỉ phép và khóa ca trực liên quan!" if payload.hanh_dong == "DA_DUYET" else "Đã từ chối đơn nghỉ phép."
    return ResponseEnvelope.success_response(data=data, message=msg)


@router.get(
    "/leaves/{leave_id}/affected-bookings",
    response_model=ResponseEnvelope[List[AffectedBookingItem]],
    summary="Kiểm tra danh sách lịch hẹn bị ảnh hưởng khi bác sĩ nghỉ phép"
)
async def get_leave_affected_bookings(
    leave_id: int,
    current_user: TaiKhoan = Depends(_require_admin_or_reception),
    db: AsyncSession = Depends(get_db)
):
    data = await schedule_service.get_leave_affected_bookings(leave_id, db)
    return ResponseEnvelope.success_response(data=data, message="Lấy danh sách lịch hẹn bị ảnh hưởng thành công")


@router.post(
    "/leaves/{leave_id}/cancel",
    response_model=ResponseEnvelope[DoctorLeaveResponse],
    summary="Hủy đơn nghỉ phép bác sĩ và mở lại các ca trực"
)
async def cancel_leave(
    leave_id: int,
    current_user: TaiKhoan = Depends(_require_admin),
    db: AsyncSession = Depends(get_db)
):
    data = await schedule_service.cancel_leave(leave_id, current_user, db)
    return ResponseEnvelope.success_response(data=data, message="Đã hủy đơn nghỉ phép và mở lại ca trực liên quan!")


@router.delete(
    "/leaves/{leave_id}",
    response_model=ResponseEnvelope[None],
    summary="Xóa đơn nghỉ phép bác sĩ"
)
async def delete_leave(
    leave_id: int,
    current_user: TaiKhoan = Depends(_require_admin),
    db: AsyncSession = Depends(get_db)
):
    await schedule_service.delete_leave(leave_id, db)
    return ResponseEnvelope.success_response(data=None, message="Đã xóa đơn nghỉ phép thành công!")
