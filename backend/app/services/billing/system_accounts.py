from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import NguoiDung

SEPAY_SYSTEM_EMAIL = "cong.sepay@system.clinic-ai.local"
SEPAY_SYSTEM_NAME = "Cổng SePay"


async def ensure_sepay_system_user_id(db: AsyncSession) -> int:
    stmt = select(NguoiDung.id).where(NguoiDung.email == SEPAY_SYSTEM_EMAIL)
    existing = (await db.execute(stmt)).scalar_one_or_none()
    if existing is not None:
        return existing
    try:
        async with db.begin_nested():
            user = NguoiDung(ho_ten=SEPAY_SYSTEM_NAME, email=SEPAY_SYSTEM_EMAIL)
            db.add(user)
            await db.flush()
            return user.id
    except IntegrityError:
        return (await db.execute(stmt)).scalar_one()
