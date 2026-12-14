import hashlib
import hmac
import logging
import re
import uuid
from decimal import Decimal, InvalidOperation
from typing import Any, Callable, List, Optional

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.exceptions import ConflictException, ForbiddenException
from app.core.clinic_time import utc_now
from app.models.compliance import NhatKyTruyCapDuLieuYTe
from app.models.medical import GiaoDichThanhToan, HoaDon
from app.schemas.cashier import (
    InvoicePayRequest,
    SepayWebhookPayload,
    SepayWebhookResponse,
)
from app.services.billing.billing_calculator import ZERO
from app.services.billing.system_accounts import ensure_sepay_system_user_id

MAX_PENDING_INVOICES_TO_SCAN = 200
MIN_INVOICE_CODE_LENGTH_TO_MATCH = 10
CLINIC_CODE_PATTERN = re.compile(r"CLINIC\s+HD\s+([A-Za-z0-9\-_]+)", re.IGNORECASE)
INVOICE_CODE_PATTERN = re.compile(
    r"(?<![A-Za-z0-9])HD[-_ ]?(\d{6})[-_ ]?([A-Za-z0-9]{4,})(?![A-Za-z0-9])",
    re.IGNORECASE,
)

logger = logging.getLogger(__name__)
SEPAY_UNMATCHED_ACTION = "SEPAY_UNMATCHED"
SEPAY_UNMATCHED_LOG_TYPE = "SEPAY_KHONG_KHOP"


def _sepay_tx_key(payload: SepayWebhookPayload) -> Optional[str]:
    if payload.id is not None:
        return f"SEPAY:{payload.id}"
    ref = (payload.referenceCode or "").strip()
    if ref:
        return f"SEPAY-REF:{ref}"[:255]
    tx_date = (payload.transactionDate or "").strip()
    if tx_date:
        raw_fp = "|".join([
            tx_date,
            (payload.accountNumber or "").strip(),
            str(payload.transferAmount or ""),
            (payload.content or "").strip(),
        ])
        digest = hashlib.sha256(raw_fp.encode("utf-8")).hexdigest()[:32]
        return f"SEPAY-FP:{digest}"
    return None


def _parse_transfer_amount(raw_amount: Any) -> Optional[Decimal]:
    if raw_amount is None:
        return None
    try:
        amount = Decimal(str(raw_amount))
    except (InvalidOperation, ValueError, TypeError):
        return None
    if not amount.is_finite() or amount <= ZERO:
        return None
    return amount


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
        logger.warning(
            "[SEPAY_WEBHOOK_REJECTED] Hóa đơn %s đã hủy, bỏ qua giao dịch %s",
            invoice.ma_hoa_don, tx_key,
        )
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
        logger.warning(
            "[SEPAY_RECONCILE] Chuyển khoản thiếu tiền cho hóa đơn %s: nhận=%s, phải thu=%s (tx=%s)",
            invoice.ma_hoa_don, amount, due_amount, tx_key,
        )
        return SepayWebhookResponse(
            success=False,
            message=f"Số tiền thanh toán ({amount:,.0f}đ) chưa đủ số tiền hóa đơn ({due_amount:,.0f}đ)",
            invoice_id=invoice.id,
            ma_hoa_don=invoice.ma_hoa_don,
            amount_paid=amount,
        )
    if amount > due_amount:
        logger.warning(
            "[SEPAY_RECONCILE] Chuyển khoản thừa tiền cho hóa đơn %s: nhận=%s, phải thu=%s (tx=%s) — giữ trạng thái chua_thu",
            invoice.ma_hoa_don, amount, due_amount, tx_key,
        )
        return SepayWebhookResponse(
            success=False,
            message=(
                f"Số tiền chuyển khoản ({amount:,.0f}đ) vượt quá số tiền hóa đơn ({due_amount:,.0f}đ); "
                "không tự động xác nhận, cần thu ngân đối soát thủ công"
            ),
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
    if invoice.thu_ngan_id:
        return invoice.thu_ngan_id
    return await ensure_sepay_system_user_id(db)


async def _execute_sepay_payment(
    invoice: Any,
    amount: Any,
    tx_key: Optional[str],
    tx_ref: str,
    payload: SepayWebhookPayload,
    db: AsyncSession,
    find_invoice_by_ref_fn: Callable[..., Any],
    pay_invoice_fn: Callable[..., Any],
) -> SepayWebhookResponse:
    pay_request = InvoicePayRequest(
        phuong_thuc_thanh_toan="VIETQR",
        so_tien_khach_tra=amount,
        ghi_chu=f"SePay Webhook #{payload.id or ''} - Ref: {tx_ref} - Ngân hàng: {payload.gateway or ''}",
    )
    try:
        paid_invoice = await pay_invoice_fn(
            invoice_id=invoice.id,
            payload=pay_request,
            thu_ngan_user_id=await _resolve_cashier_id(invoice, db),
            db=db,
            payment_source="CONG_SEPAY",
            gateway_tx_ref=tx_ref,
        )
    except IntegrityError:
        await db.rollback()
        duplicate_after_commit = await _find_duplicate_transaction(tx_key, db)
        if duplicate_after_commit:
            return SepayWebhookResponse(
                success=True,
                message=f"Giao dịch {tx_key} đã được xử lý trước đó",
                invoice_id=duplicate_after_commit.hoa_don_id,
                amount_paid=duplicate_after_commit.so_tien,
            )
        raise
    except ConflictException:
        await db.rollback()
        reloaded = await find_invoice_by_ref_fn(invoice.id, db, lock=False)
        current_invoice = reloaded or invoice
        logger.warning(
            "[SEPAY_RECONCILE] Xung đột đồng thời trên hóa đơn %s (tx=%s) — giữ idempotent/đối soát thủ công",
            current_invoice.ma_hoa_don,
            tx_ref,
        )
        return SepayWebhookResponse(
            success=True,
            message=(
                f"Hóa đơn {current_invoice.ma_hoa_don} đã được thanh toán trước đó ({current_invoice.trang_thai}); "
                "khoản chuyển khoản này cần đối soát thủ công"
            ),
            invoice_id=current_invoice.id,
            ma_hoa_don=current_invoice.ma_hoa_don,
            amount_paid=current_invoice.thuc_thu,
        )

    logger.info(
        "[SEPAY_WEBHOOK_PAID] Hóa đơn=%s số_tiền=%s tx=%s gateway=%s",
        paid_invoice.ma_hoa_don,
        amount,
        tx_ref,
        payload.gateway or "",
    )
    return SepayWebhookResponse(
        success=True,
        message=f"Tự động thanh toán thành công hóa đơn {paid_invoice.ma_hoa_don} qua SePay",
        invoice_id=paid_invoice.id,
        ma_hoa_don=paid_invoice.ma_hoa_don,
        amount_paid=paid_invoice.thuc_thu,
    )


async def record_unmatched_transfer(
    db: AsyncSession,
    reason: str,
    amount: Decimal,
    tx_key: Optional[str],
    content: str,
    invoice: Optional[HoaDon] = None,
) -> None:
    tx_label = tx_key or "không có mã giao dịch"
    if tx_key:
        existing = (await db.execute(
            select(NhatKyTruyCapDuLieuYTe.id).where(
                NhatKyTruyCapDuLieuYTe.action == SEPAY_UNMATCHED_ACTION,
                NhatKyTruyCapDuLieuYTe.purpose.contains(f"[{tx_key}]"),
            ).limit(1)
        )).scalar_one_or_none()
        if existing:
            return
    db.add(NhatKyTruyCapDuLieuYTe(
        user_id=0,
        user_role="sepay",
        loai_nhat_ky=SEPAY_UNMATCHED_LOG_TYPE,
        patient_id=invoice.benh_nhan_id if invoice else None,
        action=SEPAY_UNMATCHED_ACTION,
        resource_type="SEPAY_TRANSFER",
        resource_id=invoice.id if invoice else None,
        purpose=f"{reason} | {amount:,.0f}đ | [{tx_label}] | {content}"[:255],
        noi_dung_moi_json={
            "ly_do": reason,
            "so_tien": str(amount),
            "ma_giao_dich": tx_key,
            "noi_dung": content[:500],
            "ma_hoa_don": invoice.ma_hoa_don if invoice else None,
        },
        client_ip="sepay-webhook",
        timestamp=utc_now(),
    ))
    await db.commit()


async def list_unmatched_transfers(db: AsyncSession, limit: int = 50) -> List[dict]:
    rows = (await db.execute(
        select(NhatKyTruyCapDuLieuYTe)
        .where(NhatKyTruyCapDuLieuYTe.action == SEPAY_UNMATCHED_ACTION)
        .order_by(NhatKyTruyCapDuLieuYTe.timestamp.desc())
        .limit(limit)
    )).scalars().all()
    return [
        {
            "id": row.id,
            "thoi_gian": row.timestamp.isoformat() if row.timestamp else None,
            "hoa_don_id": row.resource_id,
            **(row.noi_dung_moi_json or {}),
        }
        for row in rows
    ]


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

    amount = _parse_transfer_amount(payload.transferAmount)
    if amount is None:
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
        logger.warning("[SEPAY_RECONCILE] Không tìm thấy hóa đơn khớp nội dung (tx=%s)", tx_key)
        await record_unmatched_transfer(db, "Không tìm thấy hóa đơn khớp nội dung", amount, tx_key, content)
        return SepayWebhookResponse(
            success=False,
            message=f"Không tìm thấy hóa đơn phù hợp từ nội dung: {content}",
        )

    duplicate_after_lock = await _find_duplicate_transaction(tx_key, db)
    if duplicate_after_lock:
        return SepayWebhookResponse(
            success=True,
            message=f"Giao dịch {tx_key} đã được xử lý trước đó",
            invoice_id=duplicate_after_lock.hoa_don_id,
            amount_paid=duplicate_after_lock.so_tien,
        )

    rejection = _reject_unpayable_invoice(invoice, amount, tx_key)
    if rejection:
        await record_unmatched_transfer(db, rejection.message, amount, tx_key, content, invoice)
        return rejection

    tx_ref = tx_key or f"SEPAY-ANON:{uuid.uuid4().hex[:12]}"
    return await _execute_sepay_payment(
        invoice, amount, tx_key, tx_ref, payload, db, find_invoice_by_ref_fn, pay_invoice_fn
    )
