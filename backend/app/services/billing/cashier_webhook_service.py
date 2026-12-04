import hmac
import logging
import re
import uuid
from decimal import Decimal
from typing import Any, Callable, List, Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.exceptions import ForbiddenException
from app.models.medical import GiaoDichThanhToan, HoaDon
from app.models.user import NguoiDung
from app.schemas.cashier import (
    InvoicePayRequest,
    SepayWebhookPayload,
    SepayWebhookResponse,
)
from app.services.billing.billing_calculator import ZERO

MAX_PENDING_INVOICES_TO_SCAN = 200
MIN_INVOICE_CODE_LENGTH_TO_MATCH = 10
CLINIC_CODE_PATTERN = re.compile(r"CLINIC\s+HD\s+([A-Za-z0-9\-_]+)", re.IGNORECASE)
INVOICE_CODE_PATTERN = re.compile(
    r"(?<![A-Za-z0-9])HD[-_ ]?(\d{6})[-_ ]?([A-Za-z0-9]{4,})(?![A-Za-z0-9])",
    re.IGNORECASE,
)

logger = logging.getLogger(__name__)


def _sepay_tx_key(payload: SepayWebhookPayload) -> Optional[str]:
    if payload.id is not None:
        return f"SEPAY:{payload.id}"
    ref = (payload.referenceCode or "").strip()
    return f"SEPAY-REF:{ref}"[:255] if ref else None


def _verify_sepay_token(authorization_header: Optional[str]) -> None:
    configured_token = (settings.SEPAY_WEBHOOK_TOKEN or settings.SEPAY_API_KEY or "").strip()
    if not configured_token:
        if settings.is_hosted or not bool(getattr(settings, "DEBUG", False)):
            raise ForbiddenException("Mã xác thực SePay Webhook chưa được cấu hình (SEPAY_WEBHOOK_TOKEN).")
        return

    provided_token = (authorization_header or "").strip()
    if provided_token[:7].lower() in ("apikey ", "bearer "):
        provided_token = provided_token[7:].strip()
    if not provided_token or not hmac.compare_digest(provided_token, configured_token):
        raise ForbiddenException("Mã xác thực SePay Webhook không hợp lệ")


def _compact(text: str) -> str:
    return re.sub(r"[^A-Za-z0-9]", "", text).upper()


def _invoice_codes_in(content: str) -> List[str]:
    codes = []
    clinic_match = CLINIC_CODE_PATTERN.search(content)
    if clinic_match:
        codes.append(clinic_match.group(1))
    for match in INVOICE_CODE_PATTERN.finditer(content):
        code = f"HD-{match.group(1)}-{match.group(2).upper()}"
        if code not in codes:
            codes.append(code)
    return codes


async def _find_duplicate_transaction(tx_key: Optional[str], db: AsyncSession) -> Optional[GiaoDichThanhToan]:
    if not tx_key:
        return None
    stmt = select(GiaoDichThanhToan).where(GiaoDichThanhToan.ma_tham_chieu_cong_thanh_toan == tx_key)
    return (await db.execute(stmt)).scalars().first()


async def _find_invoice_from_content(
    content: str,
    db: AsyncSession,
    find_invoice_by_ref_fn: Callable[..., Any],
) -> Optional[HoaDon]:
    for code in _invoice_codes_in(content):
        invoice = await find_invoice_by_ref_fn(code, db, lock=True)
        if invoice:
            return invoice

    pending_stmt = (
        select(HoaDon)
        .where(HoaDon.trang_thai == "chua_thu")
        .order_by(HoaDon.id.desc())
        .limit(MAX_PENDING_INVOICES_TO_SCAN)
    )
    pending_invoices = (await db.execute(pending_stmt)).scalars().all()
    compact_content = _compact(content)
    matched = [
        invoice for invoice in pending_invoices
        if (code := _compact(invoice.ma_hoa_don))
        and len(code) >= MIN_INVOICE_CODE_LENGTH_TO_MATCH
        and code in compact_content
    ]
    if len(matched) == 1:
        return await find_invoice_by_ref_fn(matched[0].id, db, lock=True)
    return None


def _reject_unpayable_invoice(invoice: HoaDon, amount: Decimal, tx_key: Optional[str]) -> Optional[SepayWebhookResponse]:
    if invoice.trang_thai == "da_huy":
        return SepayWebhookResponse(
            success=False,
            message=f"Hóa đơn {invoice.ma_hoa_don} đã bị hủy",
            invoice_id=invoice.id,
            ma_hoa_don=invoice.ma_hoa_don,
        )
    if invoice.trang_thai != "chua_thu":
        logger.warning(
            "[SEPAY_RECONCILE] Nhận chuyển khoản %s cho hóa đơn %s ở trạng thái %s (tx=%s) — cần đối soát/hoàn tiền thủ công",
            amount, invoice.ma_hoa_don, invoice.trang_thai, tx_key,
        )
        return SepayWebhookResponse(
            success=True,
            message=(
                f"Hóa đơn {invoice.ma_hoa_don} đã được thanh toán trước đó ({invoice.trang_thai}); "
                "khoản chuyển khoản này cần đối soát thủ công"
            ),
            invoice_id=invoice.id,
            ma_hoa_don=invoice.ma_hoa_don,
            amount_paid=invoice.thuc_thu,
        )

    due_amount = _amount_due(invoice)
    if amount < due_amount:
        return SepayWebhookResponse(
            success=False,
            message=f"Số tiền thanh toán ({amount:,.0f}đ) chưa đủ số tiền hóa đơn ({due_amount:,.0f}đ)",
            invoice_id=invoice.id,
            ma_hoa_don=invoice.ma_hoa_don,
            amount_paid=amount,
        )
    return None


def _amount_due(invoice: HoaDon) -> Decimal:
    if invoice.thuc_thu and invoice.thuc_thu > ZERO:
        return invoice.thuc_thu
    return invoice.so_tien_phai_thu or ZERO


async def _resolve_cashier_id(invoice: HoaDon, db: AsyncSession) -> int:
    cashier_id = invoice.thu_ngan_id or invoice.nguoi_lap_id
    if cashier_id:
        return cashier_id
    first_user_stmt = select(NguoiDung.id).order_by(NguoiDung.id.asc()).limit(1)
    return (await db.execute(first_user_stmt)).scalar() or 1


async def _tag_last_transaction_as_sepay(invoice_id: int, tx_ref: str, db: AsyncSession) -> None:
    stmt = (
        select(GiaoDichThanhToan)
        .where(GiaoDichThanhToan.hoa_don_id == invoice_id)
        .order_by(GiaoDichThanhToan.id.desc())
        .limit(1)
    )
    last_transaction = (await db.execute(stmt)).scalars().first()
    if last_transaction:
        last_transaction.nguon_tao_giao_dich = "CONG_SEPAY"
        last_transaction.ma_tham_chieu_cong_thanh_toan = tx_ref
        await db.commit()


async def process_sepay_webhook(
    payload: SepayWebhookPayload,
    authorization_header: Optional[str],
    db: AsyncSession,
    find_invoice_by_ref_fn: Callable[..., Any],
    pay_invoice_fn: Callable[..., Any],
) -> SepayWebhookResponse:
    _verify_sepay_token(authorization_header)

    if payload.transferType and str(payload.transferType).strip().lower() != "in":
        return SepayWebhookResponse(success=True, message="Bỏ qua giao dịch không phải tiền vào")

    amount = Decimal(str(payload.transferAmount or 0))
    if amount <= ZERO:
        return SepayWebhookResponse(success=False, message="Số tiền giao dịch không hợp lệ")

    tx_key = _sepay_tx_key(payload)
    duplicate = await _find_duplicate_transaction(tx_key, db)
    if duplicate:
        return SepayWebhookResponse(
            success=True,
            message=f"Giao dịch {tx_key} đã được xử lý trước đó",
            invoice_id=duplicate.hoa_don_id,
            amount_paid=duplicate.so_tien,
        )

    content = f"{payload.content or ''} {payload.description or ''} {payload.code or ''}".strip()
    invoice = await _find_invoice_from_content(content, db, find_invoice_by_ref_fn)
    if not invoice:
        return SepayWebhookResponse(
            success=False,
            message=f"Không tìm thấy hóa đơn phù hợp từ nội dung: {content}",
        )

    rejection = _reject_unpayable_invoice(invoice, amount, tx_key)
    if rejection:
        return rejection

    tx_ref = tx_key or uuid.uuid4().hex[:8]
    overpaid = amount - _amount_due(invoice)
    is_overpaid = overpaid > ZERO
    pay_request = InvoicePayRequest(
        phuong_thuc_thanh_toan="VIETQR",
        so_tien_khach_tra=amount,
        ghi_chu=(
            f"SePay Webhook #{payload.id or ''} - Ref: {tx_ref} - Ngân hàng: {payload.gateway or ''}"
            + (f" - THỪA {overpaid:,.0f}đ (thực nhận {amount:,.0f}đ), cần hoàn lại" if is_overpaid else "")
        ),
    )
    paid_invoice = await pay_invoice_fn(
        invoice_id=invoice.id,
        payload=pay_request,
        thu_ngan_user_id=await _resolve_cashier_id(invoice, db),
        db=db,
    )
    await _tag_last_transaction_as_sepay(paid_invoice.id, tx_ref, db)

    return SepayWebhookResponse(
        success=True,
        message=(
            f"Tự động thanh toán thành công hóa đơn {paid_invoice.ma_hoa_don} qua SePay"
            + (f"; khách chuyển thừa {overpaid:,.0f}đ cần hoàn lại" if is_overpaid else "")
        ),
        invoice_id=paid_invoice.id,
        ma_hoa_don=paid_invoice.ma_hoa_don,
        amount_paid=paid_invoice.thuc_thu,
    )
