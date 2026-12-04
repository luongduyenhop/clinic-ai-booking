from datetime import date, datetime
from typing import Optional, Sequence

from sqlalchemy import Select, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.exceptions import BadRequestException
from app.models.medical import HoaDon
from app.models.user import BenhNhan, NguoiDung
from app.schemas.cashier import (
    InvoiceLineItemResponse,
    PendingBillItem,
    PendingBillsListResponse,
)
from app.services.billing.cashier_helpers import build_patient_brief
from app.services.reception.timezone_utils import to_clinic_aware

AFTERNOON_START_HOUR = 12
DEFAULT_LIST_STATUSES = ("chua_thu", "da_thu")
INVOICE_LIST_LOAD_OPTIONS = (
    selectinload(HoaDon.chi_tiet_hoa_don),
    selectinload(HoaDon.benh_nhan).selectinload(BenhNhan.nguoi_dung),
    selectinload(HoaDon.luot_kham),
)


def _normalize_shift_filter(ca_kham: Optional[str]) -> Optional[str]:
    if ca_kham is None:
        return None
    normalized = ca_kham.strip().lower()
    if not normalized or normalized in ("all", "tat_ca"):
        return None
    if normalized in ("sang", "chieu"):
        return normalized
    raise BadRequestException("Ca làm việc không hợp lệ, chỉ hỗ trợ 'sang' hoặc 'chieu'")


def _resolve_invoice_clinic_dt(inv: HoaDon) -> Optional[datetime]:
    raw_dt = inv.ngay_thanh_toan or inv.created_at
    if raw_dt is None:
        return None
    return to_clinic_aware(raw_dt)


def _matches_date_and_shift(
    inv: HoaDon,
    tu_ngay: Optional[date],
    den_ngay: Optional[date],
    shift: Optional[str],
) -> bool:
    local_dt = _resolve_invoice_clinic_dt(inv)
    if local_dt is None:
        return False
    local_date = local_dt.date()
    if tu_ngay and local_date < tu_ngay:
        return False
    if den_ngay and local_date > den_ngay:
        return False
    is_afternoon = local_dt.hour >= AFTERNOON_START_HOUR
    if shift == "sang" and is_afternoon:
        return False
    if shift == "chieu" and not is_afternoon:
        return False
    return True


def _status_filters(trang_thai: Optional[str]) -> list:
    normalized_status = (trang_thai or "").strip().lower()
    if normalized_status == "tat_ca":
        return []
    if normalized_status:
        return [HoaDon.trang_thai == normalized_status]
    return [HoaDon.trang_thai.in_(DEFAULT_LIST_STATUSES)]


def _encounter_id_in_keyword(keyword: str) -> Optional[int]:
    upper_keyword = keyword.upper()
    if upper_keyword.startswith("KCB-") and upper_keyword[4:].isdigit():
        return int(upper_keyword[4:])
    if keyword.isdigit():
        return int(keyword)
    return None


def _keyword_filters(ma_kcb: Optional[str]) -> list:
    keyword = (ma_kcb or "").strip()
    if not keyword:
        return []
    clauses = [
        HoaDon.ma_hoa_don.ilike(f"%{keyword}%"),
        BenhNhan.ma_dinh_danh_y_te.ilike(f"%{keyword}%"),
        NguoiDung.ho_ten.ilike(f"%{keyword}%"),
    ]
    encounter_id = _encounter_id_in_keyword(keyword)
    if encounter_id is not None:
        clauses.append(HoaDon.luot_kham_id == encounter_id)
    return [or_(*clauses)]


def _to_pending_bill_item(inv: HoaDon) -> PendingBillItem:
    return PendingBillItem(
        id=inv.id,
        ma_hoa_don=inv.ma_hoa_don,
        luot_kham_id=inv.luot_kham_id or 0,
        benh_nhan=build_patient_brief(inv.benh_nhan),
        tong_tien=inv.tong_tien,
        mien_giam=inv.mien_giam,
        thuc_thu=inv.thuc_thu,
        trang_thai=inv.trang_thai,
        phuong_thuc_thanh_toan=inv.phuong_thuc_thanh_toan,
        ngay_thanh_toan=inv.ngay_thanh_toan,
        so_hoa_don_in=inv.so_hoa_don_in,
        ghi_chu=inv.ghi_chu,
        created_at=inv.created_at,
        cac_khoan_thu=[InvoiceLineItemResponse.model_validate(line) for line in (inv.chi_tiet_hoa_don or [])],
    )


async def _fetch_page_in_database(
    filters: list,
    page: int,
    page_size: int,
    db: AsyncSession,
) -> tuple[Sequence[HoaDon], int]:
    count_stmt = (
        select(func.count(HoaDon.id))
        .select_from(HoaDon)
        .outerjoin(HoaDon.benh_nhan)
        .outerjoin(BenhNhan.nguoi_dung)
        .where(*filters)
    )
    total = (await db.execute(count_stmt)).scalar_one()
    page_stmt = (
        _invoice_list_query(filters)
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    return (await db.execute(page_stmt)).scalars().all(), total


async def _fetch_page_by_clinic_time(
    filters: list,
    tu_ngay: Optional[date],
    den_ngay: Optional[date],
    shift: Optional[str],
    page: int,
    page_size: int,
    db: AsyncSession,
) -> tuple[list[HoaDon], int]:
    candidates = (await db.execute(_invoice_list_query(filters))).scalars().all()
    matched = [inv for inv in candidates if _matches_date_and_shift(inv, tu_ngay, den_ngay, shift)]
    start = (page - 1) * page_size
    return matched[start : start + page_size], len(matched)


def _invoice_list_query(filters: list) -> Select:
    return (
        select(HoaDon)
        .outerjoin(HoaDon.benh_nhan)
        .outerjoin(BenhNhan.nguoi_dung)
        .where(*filters)
        .options(*INVOICE_LIST_LOAD_OPTIONS)
        .order_by(HoaDon.id.desc())
    )


async def list_invoices(
    trang_thai: Optional[str] = None,
    ma_kcb: Optional[str] = None,
    tu_ngay: Optional[date] = None,
    den_ngay: Optional[date] = None,
    ca_kham: Optional[str] = None,
    page: int = 1,
    page_size: int = 50,
    db: AsyncSession = None,
) -> PendingBillsListResponse:
    if tu_ngay and den_ngay and tu_ngay > den_ngay:
        raise BadRequestException("Ngày bắt đầu không được lớn hơn ngày kết thúc")
    shift = _normalize_shift_filter(ca_kham)
    filters = _status_filters(trang_thai) + _keyword_filters(ma_kcb)

    if tu_ngay is None and den_ngay is None and shift is None:
        page_invoices, total = await _fetch_page_in_database(filters, page, page_size, db)
    else:
        page_invoices, total = await _fetch_page_by_clinic_time(
            filters, tu_ngay, den_ngay, shift, page, page_size, db
        )

    return PendingBillsListResponse(items=[_to_pending_bill_item(inv) for inv in page_invoices], total=total)


async def get_pending_bills(
    ma_kcb: Optional[str] = None,
    page: int = 1,
    page_size: int = 50,
    db: AsyncSession = None,
) -> PendingBillsListResponse:
    return await list_invoices(
        trang_thai="chua_thu",
        ma_kcb=ma_kcb,
        page=page,
        page_size=page_size,
        db=db,
    )
