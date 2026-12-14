import logging
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Iterable, List, Optional

from sqlalchemy import and_, func, or_, select
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.exceptions import (
    ConflictException,
    NotFoundException,
    UnprocessableEntityException,
)
from app.models.appointment import LichKham
from app.models.medical import (
    ChiDinh,
    ChiTietHoaDon,
    DonThuoc,
    GiaoDichThanhToan,
    HoaDon,
    LuotKham,
    PhieuThuChi,
)
from app.models.user import BacSi, BenhNhan
from app.schemas.cashier import (
    CloseShiftResponse,
    InvoiceCreateRequest,
    InvoiceMergeRequest,
    InvoicePayRequest,
    InvoicePreviewLine,
    InvoicePreviewResponse,
    PendingBillsListResponse,
    RefundInvoiceRequest,
    RefundInvoiceResponse,
    SepayWebhookPayload,
    SepayWebhookResponse,
    ShiftClosingItem,
    ShiftSummaryResponse,
    UnbilledEncounterItem,
    UnbilledEncountersListResponse,
)
from app.services.billing import cashier_query_service, cashier_shift_service, cashier_webhook_service
from app.services.billing.billing_calculator import (
    ZERO,
    BillingEstimate,
    BillingLine,
    ExamServiceResolver,
    estimate_encounter,
    sum_cls_fee,
)
from app.services.billing.cashier_helpers import (
    doctor_name,
    encounter_code,
    find_invoice_by_ref,
    generate_document_code,
    is_lock_not_available,
    normalize_payment_method,
    patient_brief,
    visit_date_text,
)

logger = logging.getLogger(__name__)

THONG_BAO_DANG_XU_LY = "Lượt khám đang được thu ngân khác xử lý. Vui lòng tải lại dữ liệu."
THONG_BAO_DA_CO_HOA_DON = "Lượt khám này đã có hóa đơn hiệu lực. Vui lòng tải lại dữ liệu."
THONG_BAO_CLS_DA_THU = (
    "Chỉ định cận lâm sàng đã được thu tiền trên hóa đơn {ma_hoa_don}. "
    "Cần hoàn tiền trước khi hủy chỉ định."
)
LY_DO_TU_HUY_KHI_HUY_CLS = "Tự động hủy vì chỉ định cận lâm sàng duy nhất của hóa đơn đã bị hủy"

ACTIVE_INVOICE_STATUSES = ("chua_thu", "da_thu", "da_gop")
MERGED_INVOICE_STATUS = "da_gop"
CANCELLED_APPOINTMENT_STATUSES = ("da_huy", "tu_dong_huy", "no_show")
UNPAID_CLS_STATUSES = ("da_chi_dinh", "CHO_THUC_HIEN")

ENCOUNTER_BILLING_LOAD_OPTIONS = (
    selectinload(LuotKham.lich_kham).selectinload(LichKham.bac_si).selectinload(BacSi.nguoi_dung),
    selectinload(LuotKham.bac_si).selectinload(BacSi.nguoi_dung),
    selectinload(LuotKham.benh_nhan).selectinload(BenhNhan.nguoi_dung),
    selectinload(LuotKham.danh_sach_chi_dinh).selectinload(ChiDinh.dich_vu),
    selectinload(LuotKham.danh_sach_don_thuoc).selectinload(DonThuoc.danh_sach_chi_tiet),
)


def _to_invoice_line(hoa_don_id: int, line: BillingLine) -> ChiTietHoaDon:
    is_cls_line = line.loai_muc == "can_lam_sang"
    return ChiTietHoaDon(
        hoa_don_id=hoa_don_id,
        loai_muc=line.loai_muc,
        muc_tham_chieu_id=line.muc_tham_chieu_id,
        chi_dinh_id=line.muc_tham_chieu_id if is_cls_line else None,
        ten_khoan_thu=line.ten_khoan_thu,
        so_luong=line.so_luong,
        don_gia=line.don_gia,
        thanh_tien=line.thanh_tien,
        ghi_chu=line.ghi_chu,
    )


def _add_invoice_lines(db: AsyncSession, hoa_don_id: int, lines: Iterable[BillingLine]) -> None:
    for line in lines:
        db.add(_to_invoice_line(hoa_don_id, line))


def _to_preview_line(line: BillingLine) -> InvoicePreviewLine:
    return InvoicePreviewLine(
        loai_muc=line.loai_muc,
        muc_tham_chieu_id=line.muc_tham_chieu_id,
        ten_khoan_thu=line.ten_khoan_thu,
        so_luong=line.so_luong,
        don_gia=line.don_gia,
        thanh_tien=line.thanh_tien,
        ghi_chu=line.ghi_chu,
    )


def _unbilled_cls_orders(luot_kham: LuotKham, billed_cd_ids: set[int]) -> List[ChiDinh]:
    return [
        cd for cd in (luot_kham.danh_sach_chi_dinh or [])
        if cd.trang_thai != "da_huy" and cd.id not in billed_cd_ids
    ]


def _append_note(current: Optional[str], extra: str) -> str:
    clean_extra = (extra or "").strip()
    clean_current = (current or "").strip()
    if not clean_extra:
        return clean_current
    if not clean_current:
        return clean_extra
    segments = [seg.strip() for seg in clean_current.split("|") if seg.strip()]
    if clean_extra in segments or clean_extra == clean_current:
        return clean_current
    return f"{clean_current} | {clean_extra}"


def _drop_cls_line(invoice: HoaDon, chi_dinh_id: int) -> None:
    for line in [
        ln for ln in (invoice.chi_tiet_hoa_don or [])
        if ln.loai_muc == "can_lam_sang" and ln.muc_tham_chieu_id == chi_dinh_id
    ]:
        invoice.chi_tiet_hoa_don.remove(line)
    remaining = invoice.chi_tiet_hoa_don or []
    if not remaining:
        invoice.tong_tien = ZERO
        invoice.so_tien_phai_thu = ZERO
        invoice.thuc_thu = ZERO
        invoice.trang_thai = "da_huy"
        invoice.thoi_gian_huy = datetime.now(timezone.utc)
        invoice.ly_do_huy = LY_DO_TU_HUY_KHI_HUY_CLS
        invoice.ghi_chu = _append_note(invoice.ghi_chu, f"HỦY: {LY_DO_TU_HUY_KHI_HUY_CLS}")
        return
    new_total = sum((Decimal(str(ln.thanh_tien or ZERO)) for ln in remaining), ZERO)
    net_due = max(ZERO, new_total - Decimal(str(invoice.mien_giam or ZERO)))
    invoice.tong_tien = new_total
    invoice.so_tien_phai_thu = net_due
    invoice.thuc_thu = net_due


def _validate_discount(tong_tien: Decimal, mien_giam: Decimal, ghi_chu: Optional[str]) -> None:
    if mien_giam > tong_tien:
        raise UnprocessableEntityException(
            f"Số tiền miễn giảm ({mien_giam}) không được vượt tổng tiền hóa đơn ({tong_tien})!"
        )
    if mien_giam > ZERO and not (ghi_chu or "").strip():
        raise UnprocessableEntityException("Miễn giảm phải ghi rõ lý do trong ghi_chu.")


def _merged_into_marker(merged_id: int) -> str:
    return f"[MERGED_INTO:{merged_id}]"


def _source_line_note(source_invoice: HoaDon, line: ChiTietHoaDon) -> str:
    if source_invoice.luot_kham is not None:
        origin = f"[{encounter_code(source_invoice.luot_kham)} · {source_invoice.ma_hoa_don}]"
    else:
        origin = f"[{source_invoice.ma_hoa_don}]"
    return _append_note(line.ghi_chu, origin)


def _normalize_merge_ids(invoice_ids: List[int]) -> List[int]:
    unique_ids = sorted({int(inv_id) for inv_id in invoice_ids})
    if len(unique_ids) < 2:
        raise UnprocessableEntityException("Cần ít nhất 2 hóa đơn chưa thu để gộp thành hóa đơn tổng!")
    return unique_ids


def _validate_merge_candidates(invoices: List[HoaDon], expected_ids: List[int]) -> int:
    if len(invoices) != len(expected_ids):
        found_ids = {inv.id for inv in invoices}
        missing_ids = [inv_id for inv_id in expected_ids if inv_id not in found_ids]
        raise NotFoundException(f"Không tìm thấy hóa đơn ID {missing_ids[0]}!")
    patient_ids = {inv.benh_nhan_id for inv in invoices}
    if len(patient_ids) != 1:
        raise UnprocessableEntityException("Chỉ có thể gộp các hóa đơn thuộc cùng một bệnh nhân!")
    for inv in invoices:
        if inv.trang_thai != "chua_thu":
            raise ConflictException(
                f"Hóa đơn {inv.ma_hoa_don} đang ở trạng thái '{inv.trang_thai}', chỉ gộp được hóa đơn chưa thu!"
            )
    return next(iter(patient_ids))


def _ensure_invoice_is_payable(invoice: HoaDon) -> None:
    if invoice.trang_thai == "da_huy":
        raise ConflictException(f"Không thể thanh toán hóa đơn {invoice.ma_hoa_don} đã bị hủy!")
    if invoice.trang_thai != "chua_thu":
        raise ConflictException(
            f"Hóa đơn {invoice.ma_hoa_don} đang ở trạng thái '{invoice.trang_thai}', không thể thanh toán!"
        )


def _ensure_invoice_is_cancellable(invoice: HoaDon) -> None:
    if invoice.trang_thai == "da_huy":
        raise ConflictException(f"Hóa đơn {invoice.ma_hoa_don} đã ở trạng thái hủy!")
    if invoice.trang_thai == "da_thu":
        raise ConflictException("Hóa đơn đã thu tiền không thể hủy trực tiếp, vui lòng liên hệ quản trị phòng khám!")
    if invoice.trang_thai != "chua_thu":
        raise ConflictException(
            f"Chỉ hủy được hóa đơn chưa thu; hóa đơn đang ở trạng thái '{invoice.trang_thai}'. "
            "Hóa đơn đã thu phải xử lý bằng nghiệp vụ hoàn tiền."
        )


def _unbilled_encounter_filters() -> list:
    has_pending_invoice = (
        select(HoaDon.id)
        .where(HoaDon.luot_kham_id == LuotKham.id, HoaDon.trang_thai == "chua_thu")
        .exists()
    )
    has_active_invoice = (
        select(HoaDon.id)
        .where(HoaDon.luot_kham_id == LuotKham.id, HoaDon.trang_thai.in_(ACTIVE_INVOICE_STATUSES))
        .exists()
    )
    cls_order_is_billed = (
        select(ChiTietHoaDon.id)
        .join(HoaDon, ChiTietHoaDon.hoa_don_id == HoaDon.id)
        .where(
            ChiTietHoaDon.muc_tham_chieu_id == ChiDinh.id,
            ChiTietHoaDon.loai_muc == "can_lam_sang",
            HoaDon.trang_thai.in_(ACTIVE_INVOICE_STATUSES),
        )
        .exists()
    )
    has_unbilled_cls_order = (
        select(ChiDinh.id)
        .where(
            ChiDinh.luot_kham_id == LuotKham.id,
            ChiDinh.trang_thai != "da_huy",
            ~cls_order_is_billed,
        )
        .exists()
    )
    appointment_not_cancelled = or_(
        LuotKham.lich_kham_id.is_(None),
        LichKham.trang_thai.not_in(CANCELLED_APPOINTMENT_STATUSES),
    )
    still_needs_invoice = and_(~has_pending_invoice, or_(~has_active_invoice, has_unbilled_cls_order))
    return [appointment_not_cancelled, still_needs_invoice]


class CashierService:
    async def get_invoice_detail(self, invoice_id: int | str, db: AsyncSession) -> HoaDon:
        invoice = await find_invoice_by_ref(invoice_id, db, lock=False)
        if not invoice:
            raise NotFoundException(f"Không tìm thấy hóa đơn ID {invoice_id}!")
        return invoice

    async def _load_encounter_for_billing(
        self,
        luot_kham_id: int,
        db: AsyncSession,
        lock: bool,
    ) -> LuotKham:
        stmt = select(LuotKham).options(*ENCOUNTER_BILLING_LOAD_OPTIONS).where(LuotKham.id == luot_kham_id)
        if lock:
            stmt = stmt.with_for_update(nowait=True)

        try:
            luot_kham = (await db.execute(stmt)).scalar_one_or_none()
        except DBAPIError as exc:
            await db.rollback()
            if is_lock_not_available(exc):
                raise ConflictException(THONG_BAO_DANG_XU_LY) from exc
            raise

        if not luot_kham:
            raise NotFoundException(f"Không tìm thấy thông tin lượt khám ID {luot_kham_id}!")
        return luot_kham

    async def _inspect_billing_state(self, luot_kham_id: int, db: AsyncSession, lock: bool = False):
        stmt = (
            select(HoaDon)
            .options(selectinload(HoaDon.chi_tiet_hoa_don))
            .where(
                HoaDon.luot_kham_id == luot_kham_id,
                HoaDon.trang_thai.in_(ACTIVE_INVOICE_STATUSES),
            )
        )
        if lock:
            stmt = stmt.with_for_update().execution_options(populate_existing=True)
        active_invoices = (await db.execute(stmt)).scalars().all()
        billed_lines = [line for invoice in active_invoices for line in (invoice.chi_tiet_hoa_don or [])]

        pending_bill = next((inv for inv in active_invoices if inv.trang_thai == "chua_thu"), None)
        has_cong_kham = any(line.loai_muc == "cong_kham" for line in billed_lines)
        billed_cd_ids = {
            line.muc_tham_chieu_id
            for line in billed_lines
            if line.loai_muc == "can_lam_sang" and line.muc_tham_chieu_id is not None
        }
        return pending_bill, has_cong_kham, billed_cd_ids

    async def _ensure_not_billed(self, luot_kham: LuotKham, db: AsyncSession):
        pending_bill, has_cong_kham, billed_cd_ids = await self._inspect_billing_state(luot_kham.id, db)
        if pending_bill:
            raise ConflictException(f"Lượt khám này đã có hóa đơn chờ thu mã {pending_bill.ma_hoa_don}!")
        if has_cong_kham and not _unbilled_cls_orders(luot_kham, billed_cd_ids):
            raise ConflictException("Lượt khám này đã được lập hóa đơn và thanh toán viện phí hoàn tất!")
        return has_cong_kham, billed_cd_ids

    async def preview_invoice_for_encounter(
        self,
        luot_kham_id: int,
        db: AsyncSession,
    ) -> InvoicePreviewResponse:
        luot_kham = await self._load_encounter_for_billing(luot_kham_id, db, lock=False)
        has_cong_kham, billed_cd_ids = await self._ensure_not_billed(luot_kham, db)

        estimate = await estimate_encounter(
            luot_kham,
            db,
            excluded_chidinh_ids=billed_cd_ids,
            include_cong_kham=not has_cong_kham,
        )

        return InvoicePreviewResponse(
            luot_kham_id=luot_kham.id,
            ma_kcb=encounter_code(luot_kham),
            benh_nhan=patient_brief(luot_kham),
            bac_si_kham=doctor_name(luot_kham),
            ngay_kham=visit_date_text(luot_kham),
            cac_khoan_thu=[_to_preview_line(line) for line in estimate.lines],
            tong_tien=estimate.tong_tien,
            mien_giam=ZERO,
            thuc_thu_du_kien=estimate.tong_tien,
        )

    async def _estimate_new_invoice(
        self,
        luot_kham: LuotKham,
        payload: InvoiceCreateRequest,
        db: AsyncSession,
    ) -> BillingEstimate:
        has_cong_kham, billed_cd_ids = await self._ensure_not_billed(luot_kham, db)
        cashier_wants_cong_kham = payload.include_cong_kham is not False
        estimate = await estimate_encounter(
            luot_kham,
            db,
            excluded_chidinh_ids=billed_cd_ids,
            included_chidinh_ids=set(payload.chi_dinh_ids) if payload.chi_dinh_ids is not None else None,
            include_cong_kham=cashier_wants_cong_kham and not has_cong_kham,
        )
        if not estimate.lines:
            raise UnprocessableEntityException("Không có khoản thu hợp lệ nào được chọn để lập hóa đơn!")
        return estimate

    async def create_invoice_for_encounter(
        self,
        payload: InvoiceCreateRequest,
        thu_ngan_user_id: int,
        db: AsyncSession,
    ) -> HoaDon:
        luot_kham = await self._load_encounter_for_billing(payload.luot_kham_id, db, lock=True)
        mien_giam = Decimal(str(payload.mien_giam or 0))
        try:
            estimate = await self._estimate_new_invoice(luot_kham, payload, db)
            _validate_discount(estimate.tong_tien, mien_giam, payload.ghi_chu)
        except Exception:
            await db.rollback()
            raise

        hoa_don = HoaDon(
            ma_hoa_don=generate_document_code("HD", datetime.now(timezone.utc)),
            luot_kham_id=luot_kham.id,
            benh_nhan_id=luot_kham.benh_nhan_id,
            thu_ngan_id=thu_ngan_user_id,
            tong_tien=estimate.tong_tien,
            mien_giam=mien_giam,
            thuc_thu=max(ZERO, estimate.tong_tien - mien_giam),
            phuong_thuc_thanh_toan="tien_mat",
            trang_thai="chua_thu",
            ghi_chu=payload.ghi_chu,
        )
        try:
            db.add(hoa_don)
            await db.flush()
            _add_invoice_lines(db, hoa_don.id, estimate.lines)
            await db.commit()
        except IntegrityError as exc:
            await db.rollback()
            raise ConflictException(THONG_BAO_DA_CO_HOA_DON) from exc

        return await self.get_invoice_detail(hoa_don.id, db)

    async def _add_lines_to_pending_invoice(
        self,
        pending_bill: HoaDon,
        estimate: BillingEstimate,
        db: AsyncSession,
    ) -> HoaDon:
        _add_invoice_lines(db, pending_bill.id, estimate.lines)
        new_total = Decimal(str(pending_bill.tong_tien or ZERO)) + estimate.tong_tien
        discount = Decimal(str(pending_bill.mien_giam or ZERO))
        net_due = max(ZERO, new_total - discount)
        pending_bill.tong_tien = new_total
        pending_bill.so_tien_phai_thu = net_due
        pending_bill.thuc_thu = net_due
        await db.flush()
        return pending_bill

    async def _create_auto_invoice(
        self,
        luot_kham: LuotKham,
        estimate: BillingEstimate,
        nguoi_lap_id: Optional[int],
        db: AsyncSession,
    ) -> HoaDon:
        hoa_don = HoaDon(
            ma_hoa_don=generate_document_code("HD", datetime.now(timezone.utc)),
            luot_kham_id=luot_kham.id,
            benh_nhan_id=luot_kham.benh_nhan_id,
            nguoi_lap_id=nguoi_lap_id,
            thu_ngan_id=None,
            tong_tien=estimate.tong_tien,
            mien_giam=ZERO,
            so_tien_phai_thu=estimate.tong_tien,
            thuc_thu=estimate.tong_tien,
            phuong_thuc_thanh_toan="tien_mat",
            trang_thai="chua_thu",
            ghi_chu="Tự động khởi tạo khi hoàn tất lượt khám",
        )
        db.add(hoa_don)
        await db.flush()
        _add_invoice_lines(db, hoa_don.id, estimate.lines)
        await db.flush()
        return hoa_don

    async def sync_pending_invoice_if_exists(
        self,
        luot_kham_id: int,
        db: AsyncSession,
    ) -> Optional[HoaDon]:
        try:
            async with db.begin_nested():
                luot_kham = await self._load_encounter_for_billing(luot_kham_id, db, lock=False)
                pending_bill, has_cong_kham, billed_cd_ids = await self._inspect_billing_state(
                    luot_kham.id, db, lock=True
                )
                if pending_bill is None:
                    return None
                estimate = await estimate_encounter(
                    luot_kham,
                    db,
                    excluded_chidinh_ids=billed_cd_ids,
                    include_cong_kham=not has_cong_kham,
                )
                if not estimate.lines:
                    return pending_bill
                return await self._add_lines_to_pending_invoice(pending_bill, estimate, db)
        except Exception as exc:
            logger.warning(f"[SYNC_PENDING_INVOICE_SKIPPED] encounter_id={luot_kham_id} reason={exc}")
            return None

    async def release_cancelled_cls_order(self, chi_dinh_id: int, db: AsyncSession) -> None:
        stmt = (
            select(HoaDon)
            .join(ChiTietHoaDon, ChiTietHoaDon.hoa_don_id == HoaDon.id)
            .options(selectinload(HoaDon.chi_tiet_hoa_don))
            .where(
                ChiTietHoaDon.loai_muc == "can_lam_sang",
                ChiTietHoaDon.muc_tham_chieu_id == chi_dinh_id,
                HoaDon.trang_thai.in_(ACTIVE_INVOICE_STATUSES),
            )
            .with_for_update(of=HoaDon)
            .execution_options(populate_existing=True)
        )
        invoices = (await db.execute(stmt)).scalars().unique().all()
        paid = next((inv for inv in invoices if inv.trang_thai == "da_thu"), None)
        if paid is not None:
            raise ConflictException(THONG_BAO_CLS_DA_THU.format(ma_hoa_don=paid.ma_hoa_don))
        for invoice in invoices:
            _drop_cls_line(invoice, chi_dinh_id)
        await db.flush()

    async def ensure_invoice_for_completed_encounter(
        self,
        luot_kham_id: int,
        nguoi_lap_id: Optional[int],
        db: AsyncSession,
    ) -> Optional[HoaDon]:
        try:
            async with db.begin_nested():
                luot_kham = await self._load_encounter_for_billing(luot_kham_id, db, lock=False)
                pending_bill, has_cong_kham, billed_cd_ids = await self._inspect_billing_state(
                    luot_kham.id, db, lock=True
                )
                estimate = await estimate_encounter(
                    luot_kham,
                    db,
                    excluded_chidinh_ids=billed_cd_ids,
                    include_cong_kham=not has_cong_kham,
                )
                if not estimate.lines:
                    return pending_bill
                if pending_bill is not None:
                    return await self._add_lines_to_pending_invoice(pending_bill, estimate, db)
                return await self._create_auto_invoice(luot_kham, estimate, nguoi_lap_id, db)
        except Exception as exc:
            logger.warning(f"[AUTO_INVOICE_SKIPPED] encounter_id={luot_kham_id} reason={exc}")
            return None

    def _record_counter_payment(
        self,
        invoice: HoaDon,
        method: str,
        thu_ngan_user_id: int,
        ghi_chu: Optional[str],
        now: datetime,
        db: AsyncSession,
        payment_source: str = "TAI_QUAY",
        gateway_tx_ref: Optional[str] = None,
    ) -> None:
        db.add(
            PhieuThuChi(
                ma_phieu=generate_document_code("PT", now),
                loai_phieu="THU",
                hoa_don_id=invoice.id,
                nguoi_giao_dich=f"Bệnh nhân ID {invoice.benh_nhan_id}",
                so_tien=invoice.thuc_thu,
                phuong_thuc=method,
                ly_do=f"Thu tiền viện phí hóa đơn {invoice.ma_hoa_don}",
                nhan_vien_id=thu_ngan_user_id,
                thoi_gian=now,
                trang_thai_khoa_so=False,
            )
        )
        db.add(
            GiaoDichThanhToan(
                ma_giao_dich=generate_document_code("GD", now),
                hoa_don_id=invoice.id,
                loai_giao_dich="THU_VIEN_PHI",
                so_tien=invoice.thuc_thu,
                phuong_thuc=method,
                ma_tham_chieu_cong_thanh_toan=gateway_tx_ref,
                nguon_tao_giao_dich=payment_source,
                nguoi_thu_id=thu_ngan_user_id,
                thoi_gian_giao_dich=now,
                thoi_gian_xac_nhan=now,
                trang_thai="THANH_CONG",
                ghi_chu=ghi_chu,
            )
        )

    async def _mark_cls_orders_paid(self, invoice: HoaDon, db: AsyncSession) -> None:
        stmt = (
            select(ChiDinh)
            .join(ChiTietHoaDon, ChiTietHoaDon.muc_tham_chieu_id == ChiDinh.id)
            .where(
                ChiTietHoaDon.hoa_don_id == invoice.id,
                ChiTietHoaDon.loai_muc == "can_lam_sang",
                ChiDinh.trang_thai.in_(UNPAID_CLS_STATUSES),
            )
        )
        if invoice.luot_kham_id is not None:
            stmt = stmt.where(ChiDinh.luot_kham_id == invoice.luot_kham_id)
        for chi_dinh in (await db.execute(stmt)).scalars().all():
            chi_dinh.trang_thai = "da_thanh_toan"

    async def pay_invoice(
        self,
        invoice_id: int | str,
        payload: InvoicePayRequest,
        thu_ngan_user_id: int,
        db: AsyncSession,
        actor_account_id: Optional[int] = None,
        actor_role: Optional[str] = None,
        payment_source: str = "TAI_QUAY",
        gateway_tx_ref: Optional[str] = None,
    ) -> HoaDon:
        is_numeric_id = str(invoice_id).strip().isdigit()
        invoice = await find_invoice_by_ref(invoice_id, db, lock=True)
        if not invoice:
            raise NotFoundException(f"Không tìm thấy hóa đơn ID {invoice_id}!")

        if invoice.trang_thai == "da_thu":
            if is_numeric_id:
                raise ConflictException(f"Hóa đơn {invoice.ma_hoa_don} đã được thanh toán trước đó!")
            return await self.get_invoice_detail(invoice.id, db)
        _ensure_invoice_is_payable(invoice)

        thuc_thu_missing = invoice.thuc_thu is None or invoice.thuc_thu <= ZERO
        if thuc_thu_missing and invoice.so_tien_phai_thu and invoice.so_tien_phai_thu > ZERO:
            invoice.thuc_thu = invoice.so_tien_phai_thu

        so_tien_tra = Decimal(str(payload.so_tien_khach_tra))
        if so_tien_tra < invoice.thuc_thu:
            raise UnprocessableEntityException(
                f"Số tiền thanh toán ({so_tien_tra}) không đủ số tiền thực thu ({invoice.thuc_thu})!"
            )
        method = normalize_payment_method(payload.phuong_thuc_thanh_toan)

        now = datetime.now(timezone.utc)
        invoice.trang_thai = "da_thu"
        invoice.phuong_thuc_thanh_toan = method
        invoice.ngay_thanh_toan = now
        invoice.thu_ngan_id = thu_ngan_user_id
        invoice.so_hoa_don_in = f"BL-{now.strftime('%Y')}-{invoice.id:06d}"
        if payload.ghi_chu:
            invoice.ghi_chu = _append_note(invoice.ghi_chu, payload.ghi_chu)

        self._record_counter_payment(
            invoice,
            method,
            thu_ngan_user_id,
            payload.ghi_chu,
            now,
            db,
            payment_source=payment_source,
            gateway_tx_ref=gateway_tx_ref,
        )
        await self._mark_cls_orders_paid(invoice, db)
        if actor_account_id and invoice.benh_nhan_id:
            from app.services.compliance.audit_trail_service import audit_trail_service
            await audit_trail_service.log_access(
                db=db,
                user_id=actor_account_id,
                user_role=actor_role or "thu_ngan",
                patient_id=invoice.benh_nhan_id,
                action="COLLECT_FEE",
                resource_type="INVOICE",
                resource_id=invoice.id,
                purpose=f"Thu viện phí hóa đơn {invoice.ma_hoa_don} ({method})",
            )

        await db.commit()
        return await self.get_invoice_detail(invoice.id, db)

    async def cancel_invoice(
        self,
        invoice_id: int,
        ly_do: str,
        thu_ngan_user_id: int,
        db: AsyncSession,
        actor_account_id: Optional[int] = None,
        actor_role: Optional[str] = None,
    ) -> HoaDon:
        stmt = select(HoaDon).where(HoaDon.id == invoice_id).with_for_update()
        invoice = (await db.execute(stmt)).scalar_one_or_none()
        if not invoice:
            raise NotFoundException(f"Không tìm thấy hóa đơn ID {invoice_id}!")
        _ensure_invoice_is_cancellable(invoice)

        invoice.trang_thai = "da_huy"
        invoice.ghi_chu = _append_note(invoice.ghi_chu, f"HỦY: {ly_do}")
        if actor_account_id and invoice.benh_nhan_id:
            from app.services.compliance.audit_trail_service import audit_trail_service
            await audit_trail_service.log_access(
                db=db,
                user_id=actor_account_id,
                user_role=actor_role or "thu_ngan",
                patient_id=invoice.benh_nhan_id,
                action="CANCEL_INVOICE",
                resource_type="INVOICE",
                resource_id=invoice.id,
                purpose=f"Hủy hóa đơn {invoice.ma_hoa_don}: {ly_do}",
            )
        await db.commit()
        return await self.get_invoice_detail(invoice.id, db)

    async def _lock_invoices_for_merge(self, unique_ids: List[int], db: AsyncSession) -> List[HoaDon]:
        stmt = (
            select(HoaDon)
            .options(
                selectinload(HoaDon.chi_tiet_hoa_don),
                selectinload(HoaDon.luot_kham),
            )
            .where(HoaDon.id.in_(unique_ids))
            .order_by(HoaDon.id.asc())
            .with_for_update()
        )
        invoices = list((await db.execute(stmt)).scalars().all())
        _validate_merge_candidates(invoices, unique_ids)
        paid_tx_stmt = (
            select(GiaoDichThanhToan.hoa_don_id)
            .where(
                GiaoDichThanhToan.hoa_don_id.in_(unique_ids),
                GiaoDichThanhToan.loai_giao_dich == "THU_VIEN_PHI",
                GiaoDichThanhToan.trang_thai == "THANH_CONG",
            )
            .limit(1)
        )
        if (await db.execute(paid_tx_stmt)).scalar_one_or_none() is not None:
            raise ConflictException("Một trong các hóa đơn đã có giao dịch thanh toán, không thể gộp!")
        return invoices

    async def merge_invoices(
        self,
        payload: InvoiceMergeRequest,
        thu_ngan_user_id: int,
        db: AsyncSession,
        actor_account_id: Optional[int] = None,
        actor_role: Optional[str] = None,
    ) -> HoaDon:
        unique_ids = _normalize_merge_ids(payload.invoice_ids)
        invoices = await self._lock_invoices_for_merge(unique_ids, db)
        patient_id = invoices[0].benh_nhan_id

        tong_tien = sum((Decimal(str(inv.tong_tien or ZERO)) for inv in invoices), ZERO)
        mien_giam = sum((Decimal(str(inv.mien_giam or ZERO)) for inv in invoices), ZERO)
        so_tien_phai_thu = max(ZERO, tong_tien - mien_giam)
        source_codes = ", ".join(inv.ma_hoa_don for inv in invoices)
        note = _append_note(f"Hóa đơn gộp từ: {source_codes}", payload.ghi_chu or "")
        now = datetime.now(timezone.utc)

        merged = HoaDon(
            ma_hoa_don=generate_document_code("HD", now),
            luot_kham_id=None,
            benh_nhan_id=patient_id,
            tong_tien=tong_tien,
            mien_giam=mien_giam,
            so_tien_phai_thu=so_tien_phai_thu,
            thuc_thu=so_tien_phai_thu,
            trang_thai="chua_thu",
            nguoi_lap_id=thu_ngan_user_id,
            thu_ngan_id=thu_ngan_user_id,
            ghi_chu=note,
            phuong_thuc_thanh_toan="chuyen_khoan",
        )
        db.add(merged)
        await db.flush()

        for src in invoices:
            for line in src.chi_tiet_hoa_don or []:
                db.add(
                    ChiTietHoaDon(
                        hoa_don_id=merged.id,
                        loai_muc=line.loai_muc,
                        muc_tham_chieu_id=line.muc_tham_chieu_id,
                        chi_dinh_id=line.chi_dinh_id,
                        goi_kham_da_mua_id=line.goi_kham_da_mua_id,
                        ten_khoan_thu=line.ten_khoan_thu,
                        so_luong=line.so_luong,
                        don_gia=line.don_gia,
                        thanh_tien=line.thanh_tien,
                        ghi_chu=_source_line_note(src, line),
                    )
                )
            src.trang_thai = MERGED_INVOICE_STATUS
            src.ghi_chu = _append_note(
                src.ghi_chu, f"Đã gộp vào {merged.ma_hoa_don} {_merged_into_marker(merged.id)}"
            )

        if actor_account_id and patient_id:
            from app.services.compliance.audit_trail_service import audit_trail_service
            await audit_trail_service.log_access(
                db=db,
                user_id=actor_account_id,
                user_role=actor_role or "thu_ngan",
                patient_id=patient_id,
                action="MERGE_INVOICES",
                resource_type="INVOICE",
                resource_id=merged.id,
                purpose=f"Gộp {len(invoices)} hóa đơn ({source_codes}) thành {merged.ma_hoa_don}",
            )

        await db.commit()
        return await self.get_invoice_detail(merged.id, db)

    async def unmerge_invoice(
        self,
        invoice_id: int | str,
        thu_ngan_user_id: int,
        db: AsyncSession,
        actor_account_id: Optional[int] = None,
        actor_role: Optional[str] = None,
    ) -> HoaDon:
        merged = await find_invoice_by_ref(invoice_id, db, lock=True)
        if not merged:
            raise NotFoundException(f"Không tìm thấy hóa đơn ID {invoice_id}!")
        if merged.luot_kham_id is not None:
            raise ConflictException("Hóa đơn đơn lẻ không thể tách gộp!")
        if merged.trang_thai != "chua_thu":
            raise ConflictException(
                f"Chỉ tách được hóa đơn gộp chưa thanh toán; trạng thái hiện tại là '{merged.trang_thai}'."
            )

        marker = _merged_into_marker(merged.id)
        child_stmt = (
            select(HoaDon)
            .where(HoaDon.trang_thai == MERGED_INVOICE_STATUS, HoaDon.ghi_chu.contains(marker))
            .order_by(HoaDon.id.asc())
            .with_for_update()
        )
        children = list((await db.execute(child_stmt)).scalars().all())
        if not children:
            raise ConflictException("Không tìm thấy các hóa đơn con thuộc hóa đơn gộp này!")

        for child in children:
            child.trang_thai = "chua_thu"
            child.ghi_chu = _append_note(child.ghi_chu, f"Tách lại từ hóa đơn gộp {merged.ma_hoa_don}")

        now = datetime.now(timezone.utc)
        merged.trang_thai = "da_huy"
        merged.nguoi_huy_id = thu_ngan_user_id
        merged.thoi_gian_huy = now
        merged.ly_do_huy = "Tách lại thành các hóa đơn lẻ"
        merged.ghi_chu = _append_note(merged.ghi_chu, "HỦY: Tách lại thành các hóa đơn lẻ")

        if actor_account_id and merged.benh_nhan_id:
            from app.services.compliance.audit_trail_service import audit_trail_service
            await audit_trail_service.log_access(
                db=db,
                user_id=actor_account_id,
                user_role=actor_role or "thu_ngan",
                patient_id=merged.benh_nhan_id,
                action="UNMERGE_INVOICE",
                resource_type="INVOICE",
                resource_id=merged.id,
                purpose=f"Tách hóa đơn gộp {merged.ma_hoa_don} về {len(children)} hóa đơn lẻ",
            )

        await db.commit()
        return await self.get_invoice_detail(merged.id, db)

    async def list_invoices(
        self,
        trang_thai: Optional[str] = None,
        ma_kcb: Optional[str] = None,
        tu_ngay: Optional[date] = None,
        den_ngay: Optional[date] = None,
        ca_kham: Optional[str] = None,
        page: int = 1,
        page_size: int = 50,
        db: AsyncSession = None,
    ) -> PendingBillsListResponse:
        return await cashier_query_service.list_invoices(
            trang_thai=trang_thai,
            ma_kcb=ma_kcb,
            tu_ngay=tu_ngay,
            den_ngay=den_ngay,
            ca_kham=ca_kham,
            page=page,
            page_size=page_size,
            db=db,
        )

    async def get_pending_bills(
        self,
        ma_kcb: Optional[str] = None,
        page: int = 1,
        page_size: int = 50,
        db: AsyncSession = None,
    ) -> PendingBillsListResponse:
        return await cashier_query_service.get_pending_bills(ma_kcb=ma_kcb, page=page, page_size=page_size, db=db)

    async def get_shift_summary(
        self,
        thu_ngan_user_id: int,
        db: AsyncSession,
    ) -> ShiftSummaryResponse:
        return await cashier_shift_service.get_shift_summary(thu_ngan_user_id, db)

    async def close_shift(
        self,
        thu_ngan_user_id: int,
        ghi_chu: Optional[str] = None,
        tien_mat_thuc_te: Optional[Decimal] = None,
        db: AsyncSession = None,
    ) -> CloseShiftResponse:
        return await cashier_shift_service.close_shift(
            thu_ngan_user_id=thu_ngan_user_id,
            ghi_chu=ghi_chu,
            tien_mat_thuc_te=tien_mat_thuc_te,
            db=db,
        )

    async def list_shift_closings(
        self,
        thu_ngan_user_id: int,
        include_all: bool,
        limit: int,
        db: AsyncSession,
    ) -> List[ShiftClosingItem]:
        return await cashier_shift_service.list_shift_closings(thu_ngan_user_id, include_all, limit, db)

    async def refund_invoice(
        self,
        payload: RefundInvoiceRequest,
        thu_ngan_user_id: int,
        db: AsyncSession,
        actor_account_id: Optional[int] = None,
        actor_role: Optional[str] = None,
    ) -> RefundInvoiceResponse:
        return await cashier_shift_service.refund_invoice(
            payload, thu_ngan_user_id, db, actor_account_id=actor_account_id, actor_role=actor_role,
        )

    async def _to_unbilled_item(
        self,
        luot_kham: LuotKham,
        resolver: ExamServiceResolver,
        db: AsyncSession,
    ) -> UnbilledEncounterItem:
        _, has_cong_kham, billed_cd_ids = await self._inspect_billing_state(luot_kham.id, db)
        active_prescriptions = [rx for rx in (luot_kham.danh_sach_don_thuoc or []) if rx.trang_thai != "SUPERSEDED"]

        canh_bao_gia = None
        try:
            estimate = await estimate_encounter(
                luot_kham,
                db,
                resolver,
                excluded_chidinh_ids=billed_cd_ids,
                include_cong_kham=not has_cong_kham,
            )
            tam_tinh = estimate.tong_tien
        except UnprocessableEntityException as exc:
            tam_tinh = sum_cls_fee(luot_kham.danh_sach_chi_dinh, excluded_ids=billed_cd_ids)
            canh_bao_gia = exc.message

        return UnbilledEncounterItem(
            luot_kham_id=luot_kham.id,
            ma_kcb=encounter_code(luot_kham),
            benh_nhan=patient_brief(luot_kham),
            bac_si_kham=doctor_name(luot_kham),
            ngay_kham=visit_date_text(luot_kham),
            so_chi_dinh=len(_unbilled_cls_orders(luot_kham, billed_cd_ids)),
            so_thuoc=sum(len(rx.danh_sach_chi_tiet or []) for rx in active_prescriptions),
            tam_tinh=tam_tinh,
            thoi_gian_bat_dau=luot_kham.thoi_gian_bat_dau,
            is_locked=luot_kham.is_locked,
            canh_bao_gia=canh_bao_gia,
        )

    async def get_unbilled_encounters(
        self,
        page: int = 1,
        page_size: int = 50,
        db: AsyncSession = None,
    ) -> UnbilledEncountersListResponse:
        filters = _unbilled_encounter_filters()
        count_stmt = (
            select(func.count(LuotKham.id))
            .select_from(LuotKham)
            .outerjoin(LuotKham.lich_kham)
            .where(*filters)
        )
        total = (await db.execute(count_stmt)).scalar_one()

        page_stmt = (
            select(LuotKham)
            .outerjoin(LuotKham.lich_kham)
            .options(*ENCOUNTER_BILLING_LOAD_OPTIONS)
            .where(*filters)
            .order_by(LuotKham.id.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        encounters = (await db.execute(page_stmt)).scalars().all()

        resolver = ExamServiceResolver()
        items = [await self._to_unbilled_item(luot_kham, resolver, db) for luot_kham in encounters]
        return UnbilledEncountersListResponse(items=items, total=total)

    async def list_sepay_unmatched(self, db: AsyncSession, limit: int = 50) -> List[dict]:
        return await cashier_webhook_service.list_unmatched_transfers(db, limit=limit)

    async def process_sepay_webhook(
        self,
        payload: SepayWebhookPayload,
        authorization_header: Optional[str],
        db: AsyncSession,
    ) -> SepayWebhookResponse:
        return await cashier_webhook_service.process_sepay_webhook(
            payload=payload,
            authorization_header=authorization_header,
            db=db,
            find_invoice_by_ref_fn=find_invoice_by_ref,
            pay_invoice_fn=self.pay_invoice,
        )


cashier_service = CashierService()
