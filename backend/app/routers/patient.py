from typing import List
from fastapi import APIRouter, Depends, Query, status
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import get_current_user, require_roles, security
from app.core.exceptions import AppException, ForbiddenException
from app.core.response import ResponseEnvelope, PaginationMeta
from app.models.user import TaiKhoan, VaiTroEnum
from app.schemas.patient import (
    PatientMedicalRecordSummaryResponse,
    PatientLabResultResponse,
    PatientPrescriptionResponse,
    PatientProfileResponse,
    PatientProfileUpdateRequest,
    ServiceFeedbackCreateRequest,
    ServiceFeedbackResponse,
)
from app.services.patient.patient_service import patient_service

router = APIRouter(prefix="/patient", tags=["8. Cổng Khách Hàng / Bệnh Nhân (Patient Portal)"])


async def get_patient_profile_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
    db: AsyncSession = Depends(get_db),
) -> TaiKhoan:
    if not credentials or not credentials.credentials:
        raise ForbiddenException("Truy cập hồ sơ bệnh nhân cần Authorization Bearer Token")
    return await get_current_user(credentials, db)


@router.get(
    "/profile",
    response_model=ResponseEnvelope[PatientProfileResponse],
    summary="Bệnh nhân xem thông tin hồ sơ sức khỏe và định danh của bản thân"
)
async def get_patient_profile(
    current_user: TaiKhoan = Depends(get_patient_profile_user),
    db: AsyncSession = Depends(get_db)
):
    profile = await patient_service.get_patient_profile(current_user, db)
    return ResponseEnvelope.success_response(
        data=profile,
        message="Lấy thông tin hồ sơ bệnh nhân thành công"
    )


@router.put(
    "/profile",
    response_model=ResponseEnvelope[PatientProfileResponse],
    summary="Bệnh nhân cập nhật thông tin nhân khẩu học và tiền sử sức khỏe"
)
async def update_patient_profile(
    payload: PatientProfileUpdateRequest,
    current_user: TaiKhoan = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    updated = await patient_service.update_patient_profile(payload, current_user, db)
    return ResponseEnvelope.success_response(
        data=updated,
        message="Cập nhật hồ sơ bệnh nhân thành công"
    )


def _raise_family_disabled() -> None:
    raise AppException(
        "Chức năng quản lý hồ sơ người thân đã tạm ngừng trong phiên bản hiện tại.",
        code=status.HTTP_410_GONE,
    )


@router.get(
    "/family-members",
    response_model=ResponseEnvelope[dict],
    status_code=status.HTTP_410_GONE,
    summary="Đã tạm ngừng chức năng quản lý hồ sơ người thân",
)
async def get_family_members(current_user: TaiKhoan = Depends(get_current_user)):
    _raise_family_disabled()


@router.post(
    "/family-members",
    response_model=ResponseEnvelope[dict],
    status_code=status.HTTP_410_GONE,
    summary="Đã tạm ngừng chức năng quản lý hồ sơ người thân",
)
async def create_family_member(current_user: TaiKhoan = Depends(get_current_user)):
    _raise_family_disabled()


@router.put(
    "/family-members/{member_id}",
    response_model=ResponseEnvelope[dict],
    status_code=status.HTTP_410_GONE,
    summary="Đã tạm ngừng chức năng quản lý hồ sơ người thân",
)
async def update_family_member(member_id: int, current_user: TaiKhoan = Depends(get_current_user)):
    _raise_family_disabled()


@router.delete(
    "/family-members/{member_id}",
    response_model=ResponseEnvelope[dict],
    status_code=status.HTTP_410_GONE,
    summary="Đã tạm ngừng chức năng quản lý hồ sơ người thân",
)
async def delete_family_member(member_id: int, current_user: TaiKhoan = Depends(get_current_user)):
    _raise_family_disabled()


@router.get(
    "/medical-records",
    response_model=ResponseEnvelope[List[PatientMedicalRecordSummaryResponse]],
    summary="Bệnh nhân tra cứu lịch sử các lần khám, chẩn đoán, đơn thuốc và cận lâm sàng"
)
async def get_medical_records(
    current_user: TaiKhoan = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    records = await patient_service.get_patient_medical_records(current_user, db)
    return ResponseEnvelope.success_response(
        data=records,
        message=f"Tìm thấy {len(records)} lượt khám trong sổ sức khỏe điện tử"
    )


@router.get(
    "/prescriptions",
    response_model=ResponseEnvelope[List[PatientPrescriptionResponse]],
    summary="Bệnh nhân tra cứu đơn thuốc điện tử và liều dùng theo từng buổi"
)
async def get_patient_prescriptions(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    current_user: TaiKhoan = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    prescriptions, total = await patient_service.get_patient_prescriptions(current_user, db, page, page_size)
    return ResponseEnvelope.success_response(
        meta=PaginationMeta.create(page, page_size, total),
        data=prescriptions,
        message=f"Tìm thấy {len(prescriptions)} đơn thuốc điện tử"
    )


@router.get(
    "/lab-results",
    response_model=ResponseEnvelope[List[PatientLabResultResponse]],
    summary="Bệnh nhân xem và tải kết quả xét nghiệm, chẩn đoán hình ảnh"
)
async def get_patient_lab_results(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    current_user: TaiKhoan = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    results, total = await patient_service.get_patient_lab_results(current_user, db, page, page_size)
    return ResponseEnvelope.success_response(
        meta=PaginationMeta.create(page, page_size, total),
        data=results,
        message=f"Tìm thấy {len(results)} kết quả cận lâm sàng"
    )


@router.post(
    "/feedback",
    response_model=ResponseEnvelope[ServiceFeedbackResponse],
    status_code=status.HTTP_201_CREATED,
    summary="Khách hàng gửi đánh giá hài lòng sau khi hoàn tất buổi khám bệnh"
)
async def create_service_feedback(
    payload: ServiceFeedbackCreateRequest,
    current_user: TaiKhoan = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    feedback = await patient_service.create_service_feedback(payload, current_user, db)
    return ResponseEnvelope.success_response(
        data=feedback,
        message="Cảm ơn bạn đã gửi đánh giá chất lượng dịch vụ phòng khám!",
        code=status.HTTP_201_CREATED
    )



class PatientCodeLookup(BaseModel):
    keyword: str = Field(min_length=1, max_length=100)


@router.post(
    "/find-lost-code",
    response_model=ResponseEnvelope[List[dict]],
    summary="Tra cứu mã hồ sơ thuộc tài khoản bệnh nhân đã đăng nhập",
)
async def find_lost_patient_code(
    payload: PatientCodeLookup,
    current_user: TaiKhoan = Depends(require_roles([VaiTroEnum.BENH_NHAN])),
    db: AsyncSession = Depends(get_db)
):
    results = await patient_service.find_lost_patient_code(current_user, payload.keyword, db)
    return ResponseEnvelope.success_response(
        data=results,
        message=f"Tìm thấy {len(results)} hồ sơ bệnh nhân khớp thông tin"
    )

@router.get(
    "/invoices",
    response_model=ResponseEnvelope[List[dict]],
    summary="Bệnh nhân xem hóa đơn của chính mình (không có chức năng xác nhận thanh toán)",
)
async def get_my_invoices(
    current_user: TaiKhoan = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    data = await patient_service.get_my_invoices(current_user, db)
    return ResponseEnvelope.success_response(
        data=data,
        message="Lấy danh sách hóa đơn bệnh nhân thành công",
    )
