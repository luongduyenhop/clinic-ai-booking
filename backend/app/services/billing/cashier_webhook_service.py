import hmac
import logging
import re
import uuid
from decimal import Decimal
from typing import Any, Callable, Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.exceptions import ForbiddenException
from app.models.user import NguoiDung
from app.models.medical import GiaoDichThanhToan, HoaDon
from app.schemas.cashier import (
    InvoicePayRequest,
    SepayWebhookPayload,
    SepayWebhookResponse,
)

ZERO = Decimal("0.00")
logger = logging.getLogger(__name__)


def _sepay_tx_key(payload: SepayWebhookPayload) -> Optional[str]:
    """Khóa idempotency của một giao dịch SePay (id giao dịch, hoặc mã tham chiếu ngân hàng)."""
    if payload.id is not None:
        return f"SEPAY:{payload.id}"
    ref = (payload.referenceCode or "").strip()
    return f"SEPAY-REF:{ref}"[:255] if ref else None

async def process_sepay_webhook(
    payload: SepayWebhookPayload,
    authorization_header: Optional[str],
    db: AsyncSession,
    find_invoice_by_ref_fn: Callable[..., Any],
    pay_invoice_fn: Callable[..., Any],
) -> SepayWebhookResponse:
    configured_token = (settings.SEPAY_WEBHOOK_TOKEN or settings.SEPAY_API_KEY or "").strip()
    if not configured_token:
        # Fail-closed: chỉ cho phép webhook không xác thực khi chạy local có DEBUG bật rõ ràng.
        # Trước đây chỉ cần ENVIRONMENT != hosted (mặc định "development") là ai cũng POST được.
        if settings.is_hosted or not bool(getattr(settings, "DEBUG", False)):
            raise ForbiddenException("Mã xác thực SePay Webhook chưa được cấu hình (SEPAY_WEBHOOK_TOKEN).")
    else:
        auth_val = (authorization_header or "").strip()
        if auth_val[:7].lower() in ("apikey ", "bearer "):
            auth_val = auth_val[7:].strip()
        if not auth_val or not hmac.compare_digest(auth_val, configured_token):
            raise ForbiddenException("Mã xác thực SePay Webhook không hợp lệ")

    if payload.transferType and str(payload.transferType).strip().lower() != "in":
        return SepayWebhookResponse(
            success=True,
            message="Bỏ qua giao dịch không phải tiền vào",
        )

    amount = Decimal(str(payload.transferAmount or 0))
    if amount <= ZERO:
        return SepayWebhookResponse(
            success=False,
            message="Số tiền giao dịch không hợp lệ",
        )

    tx_key = _sepay_tx_key(payload)
    if tx_key:
        dup = (
            await db.execute(
                select(GiaoDichThanhToan).where(GiaoDichThanhToan.ma_tham_chieu_cong_thanh_toan == tx_key)
            )
        ).scalars().first()
        if dup:
            # Idempotent: SePay gửi lại cùng giao dịch -> không ghi nhận lần hai.
            return SepayWebhookResponse(
                success=True,
                message=f"Giao dịch {tx_key} đã được xử lý trước đó",
                invoice_id=dup.hoa_don_id,
                amount_paid=dup.so_tien,
            )

    raw_content = f"{payload.content or ''} {payload.description or ''} {payload.code or ''}".strip()
    candidates = []
    m_clinic = re.search(r"CLINIC\s+HD\s+([A-Za-z0-9\-_]+)", raw_content, re.IGNORECASE)
    if m_clinic:
        candidates.append(m_clinic.group(1))

    # Chỉ nhận mã hóa đơn đầy đủ dạng HD-YYMMDD-XXXXXX (ngân hàng có thể bỏ dấu '-'),
    # không coi mọi chuỗi bắt đầu bằng "HD" hay số trần là tham chiếu hóa đơn.
    for m in re.finditer(r"(?<![A-Za-z0-9])HD[-_ ]?(\d{6})[-_ ]?([A-Za-z0-9]{4,})(?![A-Za-z0-9])", raw_content, re.IGNORECASE):
        code = f"HD-{m.group(1)}-{m.group(2).upper()}"
        if code not in candidates:
            candidates.append(code)

    invoice = None
    for cand in candidates:
        invoice = await find_invoice_by_ref_fn(cand, db, lock=True)
        if invoice:
            break

    if not invoice:
        pending_invoices_stmt = (
            select(HoaDon)
            .where(HoaDon.trang_thai == "chua_thu")
            .order_by(HoaDon.id.desc())
            .limit(200)
        )
        pending_invoices = (await db.execute(pending_invoices_stmt)).scalars().all()
        compact_content = re.sub(r"[^A-Za-z0-9]", "", raw_content).upper()
        matched = [
            cand_inv for cand_inv in pending_invoices
            if (code := re.sub(r"[^A-Za-z0-9]", "", cand_inv.ma_hoa_don).upper())
            and len(code) >= 10 and code in compact_content
        ]
        # Chỉ ghi nhận khi khớp DUY NHẤT một hóa đơn, tránh trả tiền nhầm hóa đơn.
        if len(matched) == 1:
            invoice = await find_invoice_by_ref_fn(matched[0].id, db, lock=True)

    if not invoice:
        return SepayWebhookResponse(
            success=False,
            message=f"Không tìm thấy hóa đơn phù hợp từ nội dung: {raw_content}",
        )

    if invoice.trang_thai != "chua_thu" and invoice.trang_thai != "da_huy":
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

    if invoice.trang_thai == "da_huy":
        return SepayWebhookResponse(
            success=False,
            message=f"Hóa đơn {invoice.ma_hoa_don} đã bị hủy",
            invoice_id=invoice.id,
            ma_hoa_don=invoice.ma_hoa_don,
        )

    due_amount = invoice.thuc_thu if (invoice.thuc_thu and invoice.thuc_thu > ZERO) else (invoice.so_tien_phai_thu or ZERO)
    if amount < due_amount:
        return SepayWebhookResponse(
            success=False,
            message=f"Số tiền thanh toán ({amount:,.0f}đ) chưa đủ số tiền hóa đơn ({due_amount:,.0f}đ)",
            invoice_id=invoice.id,
            ma_hoa_don=invoice.ma_hoa_don,
            amount_paid=amount,
        )

    thu_ngan_user_id = invoice.thu_ngan_id or invoice.nguoi_lap_id
    if not thu_ngan_user_id:
        user_stmt = select(NguoiDung.id).order_by(NguoiDung.id.asc()).limit(1)
        thu_ngan_user_id = (await db.execute(user_stmt)).scalar() or 1

    tx_ref = tx_key or uuid.uuid4().hex[:8]
    overpaid = amount - due_amount
    pay_request = InvoicePayRequest(
        phuong_thuc_thanh_toan="VIETQR",
        so_tien_khach_tra=amount,
        ghi_chu=(
            f"SePay Webhook #{payload.id or ''} - Ref: {tx_ref} - Ngân hàng: {payload.gateway or ''}"
            + (f" - THỪA {overpaid:,.0f}đ (thực nhận {amount:,.0f}đ), cần hoàn lại" if overpaid > ZERO else "")
        ),
    )

    updated_invoice = await pay_invoice_fn(
        invoice_id=invoice.id,
        payload=pay_request,
        thu_ngan_user_id=thu_ngan_user_id,
        db=db,
    )

    last_gd_stmt = (
        select(GiaoDichThanhToan)
        .where(GiaoDichThanhToan.hoa_don_id == updated_invoice.id)
        .order_by(GiaoDichThanhToan.id.desc())
        .limit(1)
    )
    last_gd = (await db.execute(last_gd_stmt)).scalars().first()
    if last_gd:
        last_gd.nguon_tao_giao_dich = "CONG_SEPAY"
        last_gd.ma_tham_chieu_cong_thanh_toan = tx_ref
        await db.commit()

    return SepayWebhookResponse(
        success=True,
        message=(
            f"Tự động thanh toán thành công hóa đơn {updated_invoice.ma_hoa_don} qua SePay"
            + (f"; khách chuyển thừa {overpaid:,.0f}đ cần hoàn lại" if overpaid > ZERO else "")
        ),
        invoice_id=updated_invoice.id,
        ma_hoa_don=updated_invoice.ma_hoa_don,
        amount_paid=updated_invoice.thuc_thu,
    )
