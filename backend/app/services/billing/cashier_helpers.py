import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import or_, select
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.exceptions import UnprocessableEntityException
from app.models.medical import HoaDon, LuotKham, PhieuThuChi
from app.models.user import BenhNhan
from app.schemas.cashier import InvoiceTransactionResponse, PatientBrief

POSTGRES_LOCK_NOT_AVAILABLE = "55P03"

PAYMENT_METHODS = ("tien_mat", "chuyen_khoan", "the_pos", "vi_dien_tu")
INVOICE_DETAIL_LOAD_OPTIONS = (
    selectinload(HoaDon.chi_tiet_hoa_don),
    selectinload(HoaDon.benh_nhan).selectinload(BenhNhan.nguoi_dung),
    selectinload(HoaDon.luot_kham),
    selectinload(HoaDon.thu_ngan),
    selectinload(HoaDon.danh_sach_giao_dich),
)
_PAYMENT_METHOD_ALIASES = {"vietqr": "chuyen_khoan", "qr": "chuyen_khoan", "pos": "the_pos"}


def is_lock_not_available(exc: DBAPIError) -> bool:
    orig = getattr(exc, "orig", None)
    candidates = (orig, getattr(orig, "__cause__", None))
    return any(
        getattr(candidate, "sqlstate", None) == POSTGRES_LOCK_NOT_AVAILABLE
        or getattr(candidate, "pgcode", None) == POSTGRES_LOCK_NOT_AVAILABLE
        for candidate in candidates
        if candidate is not None
    )


def generate_document_code(prefix: str, now: datetime) -> str:
    random_suffix = uuid.uuid4().hex[:6].upper()
    return f"{prefix}-{now.strftime('%y%m%d')}-{random_suffix}"


def encounter_code(luot_kham: LuotKham) -> str:
    return luot_kham.ma_kcb or f"KCB-{luot_kham.id:06d}"


def visit_date_text(luot_kham: LuotKham) -> Optional[str]:
    if not luot_kham.thoi_gian_bat_dau:
        return None
    return luot_kham.thoi_gian_bat_dau.strftime("%d/%m/%Y")


def build_patient_brief(benh_nhan: Optional[BenhNhan]) -> PatientBrief:
    nguoi_dung = benh_nhan.nguoi_dung if benh_nhan else None
    return PatientBrief(
        mabn=benh_nhan.ma_dinh_danh_y_te if benh_nhan else None,
        ho_ten=nguoi_dung.ho_ten if nguoi_dung else "Chưa rõ",
        so_dien_thoai=nguoi_dung.so_dien_thoai if nguoi_dung else None,
    )


def patient_brief(luot_kham: LuotKham) -> PatientBrief:
    return build_patient_brief(luot_kham.benh_nhan)


def doctor_name(luot_kham: LuotKham) -> Optional[str]:
    lich_kham = luot_kham.lich_kham
    if lich_kham and lich_kham.bac_si and lich_kham.bac_si.nguoi_dung:
        return lich_kham.bac_si.nguoi_dung.ho_ten
    if luot_kham.bac_si and luot_kham.bac_si.nguoi_dung:
        return luot_kham.bac_si.nguoi_dung.ho_ten
    return None


async def find_invoice_by_ref(
    invoice_ref: int | str,
    db: AsyncSession,
    lock: bool = False,
) -> Optional[HoaDon]:
    ref_str = str(invoice_ref).strip()
    stmt = select(HoaDon).options(*INVOICE_DETAIL_LOAD_OPTIONS).execution_options(populate_existing=True)
    if lock:
        stmt = stmt.with_for_update()

    if ref_str.isdigit():
        invoice = (await db.execute(stmt.where(HoaDon.id == int(ref_str)))).scalar_one_or_none()
        if invoice:
            return invoice

    same_code = or_(HoaDon.ma_hoa_don == ref_str, HoaDon.ma_hoa_don == f"HD-{ref_str[:40]}")
    invoice = (await db.execute(stmt.where(same_code))).scalars().first()
    if invoice:
        return invoice

    receipt_stmt = select(PhieuThuChi.hoa_don_id).where(PhieuThuChi.ma_phieu == ref_str[:50])
    invoice_id = (await db.execute(receipt_stmt)).scalars().first()
    if invoice_id:
        return (await db.execute(stmt.where(HoaDon.id == invoice_id))).scalar_one_or_none()
    return None


def cashier_name(invoice: HoaDon) -> Optional[str]:
    return invoice.thu_ngan.ho_ten if invoice.thu_ngan else None


def invoice_transactions(invoice: HoaDon) -> list[InvoiceTransactionResponse]:
    rows = sorted(invoice.danh_sach_giao_dich or [], key=lambda tx: (tx.thoi_gian_giao_dich, tx.id))
    return [InvoiceTransactionResponse.model_validate(tx) for tx in rows]


def invoice_receipt_fields(invoice: HoaDon) -> dict:
    return {"ten_thu_ngan": cashier_name(invoice), "giao_dich": invoice_transactions(invoice)}


def normalize_payment_method(raw: Optional[str]) -> str:
    method = (raw or "tien_mat").strip().lower()
    method = _PAYMENT_METHOD_ALIASES.get(method, method)
    if method not in PAYMENT_METHODS:
        raise UnprocessableEntityException(
            f"Phương thức thanh toán '{raw}' không hợp lệ. Chỉ chấp nhận: {', '.join(PAYMENT_METHODS)}"
        )
    return method
