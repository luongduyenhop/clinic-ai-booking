from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.core.exceptions import ForbiddenException
from app.core.response import ResponseEnvelope
from app.models.user import TaiKhoan, VaiTroEnum
from app.services.admin.admin_audit_service import admin_audit_service

audit_router = APIRouter()


def require_admin(current_user: TaiKhoan = Depends(get_current_user)) -> TaiKhoan:
    if current_user.vai_tro != VaiTroEnum.ADMIN.value:
        raise ForbiddenException("Chức năng quản trị chỉ dành riêng cho Quản trị viên (Admin)!")
    return current_user


@audit_router.get("/logs", response_model=ResponseEnvelope[dict])
async def get_audit_logs(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    action: Optional[str] = Query(None),
    actor: Optional[str] = Query(None),
    from_date: Optional[str] = Query(None),
    to_date: Optional[str] = Query(None),
    current_user: TaiKhoan = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    data, meta = await admin_audit_service.list_audit_logs(
        db=db,
        page=page,
        page_size=page_size,
        action=action,
        actor=actor,
        from_date=from_date,
        to_date=to_date,
    )
    return ResponseEnvelope.success_response(
        data=data,
        meta=meta,
        message="Lấy danh sách nhật ký kiểm toán thành công",
    )
