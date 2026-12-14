import uuid
from datetime import datetime, timezone
from decimal import Decimal
from typing import Optional

from sqlalchemy import Select, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.exceptions import (
    BadRequestException,
    ConflictException,
    NotFoundException,
    UnprocessableEntityException,
)
from app.core.clinic_time import clinic_day_range
from app.models.medical import GiaoDichThanhToan, HoaDon, KhoaSoCaTruc, PhieuThuChi
from app.models.user import BenhNhan, NguoiDung
from app.schemas.cashier import (
    CloseShiftResponse,
    RefundInvoiceRequest,
    RefundInvoiceResponse,
    ShiftClosingItem,
    ShiftSummaryResponse,
)
from app.services.appointment.appointment_service import clinic_now
from app.services.billing.billing_calculator import ZERO
from app.services.billing.cashier_helpers import (
    PAYMENT_METHODS,
    generate_document_code,
    normalize_payment_method,
)

AFTERNOON_SHIFT_START_HOUR = 13
REFUNDABLE_INVOICE_STATUSES = ("da_thu", "hoan_tien_mot_phan")
SEPAY_SOURCE = "CONG_SEPAY"


def _summarize_slips(slips, thu_ngan_user_id: int, ten_thu_ngan: str) -> ShiftSummaryResponse:
    thu = {method: ZERO for method in PAYMENT_METHODS}
    chi = dict(thu)
    so_phieu_thu = 0
    so_phieu_chi = 0
    for slip in slips:
        amount = slip.so_tien or ZERO
        method = slip.phuong_thuc if slip.phuong_thuc in thu else "tien_mat"
        if slip.loai_phieu == "THU":
            so_phieu_thu += 1
            thu[method] += amount
        elif slip.loai_phieu == "CHI":
            so_phieu_chi += 1
            chi[method] += amount

    net = {method: thu[method] - chi[method] for method in thu}
    return ShiftSummaryResponse(
        thu_ngan_id=thu_ngan_user_id,
        ten_thu_ngan=ten_thu_ngan,
        tong_hoa_don=so_phieu_thu,
        tong_tien_mat=net["tien_mat"],
        tong_chuyen_khoan=net["chuyen_khoan"],
        tong_the_pos=net["the_pos"],
        tong_vi_dien_tu=net["vi_dien_tu"],
        tong_tien_hoan=sum(chi.values(), ZERO),
        tong_doanh_thu=sum(net.values(), ZERO),
        so_phieu_thu=so_phieu_thu,
        so_phieu_chi=so_phieu_chi,
    )


async def _cashier_name(thu_ngan_user_id: int, db: AsyncSession) -> str:
    user = (await db.execute(select(NguoiDung).where(NguoiDung.id == thu_ngan_user_id))).scalar_one_or_none()
    return user.ho_ten if user else f"User {thu_ngan_user_id}"


def _open_slips_query(thu_ngan_user_id: int) -> Select:
    return select(PhieuThuChi).where(
        PhieuThuChi.nhan_vien_id == thu_ngan_user_id,
        PhieuThuChi.trang_thai_khoa_so.is_(False),
    )


async def _attach_sepay_today(summary: ShiftSummaryResponse, db: AsyncSession) -> ShiftSummaryResponse:
    day_start, day_end = clinic_day_range()
    stmt = select(
        func.coalesce(func.sum(GiaoDichThanhToan.so_tien), ZERO),
        func.count(GiaoDichThanhToan.id),
    ).where(
        GiaoDichThanhToan.nguon_tao_giao_dich == SEPAY_SOURCE,
        GiaoDichThanhToan.loai_giao_dich == "THU_VIEN_PHI",
        GiaoDichThanhToan.trang_thai == "THANH_CONG",
        GiaoDichThanhToan.thoi_gian_giao_dich >= day_start,
        GiaoDichThanhToan.thoi_gian_giao_dich < day_end,
    )
    total, count = (await db.execute(stmt)).one()
    summary.tong_sepay_trong_ngay = total or ZERO
    summary.so_giao_dich_sepay_trong_ngay = int(count or 0)
    return summary


async def get_shift_summary(
    thu_ngan_user_id: int,
    db: AsyncSession,
) -> ShiftSummaryResponse:
    slips = (await db.execute(_open_slips_query(thu_ngan_user_id))).scalars().all()
    summary = _summarize_slips(slips, thu_ngan_user_id, await _cashier_name(thu_ngan_user_id, db))
    return await _attach_sepay_today(summary, db)


async def list_shift_closings(
    thu_ngan_user_id: int,
    include_all: bool,
    limit: int,
    db: AsyncSession,
) -> list[ShiftClosingItem]:
    stmt = (
        select(KhoaSoCaTruc)
        .options(selectinload(KhoaSoCaTruc.thu_ngan_giao))
        .order_by(KhoaSoCaTruc.created_at.desc(), KhoaSoCaTruc.id.desc())
        .limit(limit)
    )
    if not include_all:
        stmt = stmt.where(KhoaSoCaTruc.thu_ngan_giao_id == thu_ngan_user_id)
    rows = (await db.execute(stmt)).scalars().all()
    return [
        ShiftClosingItem(
            khoa_so_id=row.id,
            ma_khoa_so=row.ma_khoa_so,
            ngay_khoa_so=row.ngay_khoa_so,
            ca_lam_viec=row.ca_lam_viec,
            thoi_gian_dong_so=row.created_at,
            thu_ngan_id=row.thu_ngan_giao_id,
            ten_thu_ngan=row.thu_ngan_giao.ho_ten if row.thu_ngan_giao else None,
            tong_tien_mat_he_thong=row.tong_tien_mat_he_thong,
            tong_chuyen_khoan_he_thong=row.tong_chuyen_khoan_he_thong,
            tong_the_pos_he_thong=row.tong_the_pos_he_thong,
            tien_mat_thuc_te=row.tien_mat_thuc_te,
            chenh_lech_tien_mat=row.chenh_lech_tien_mat,
            tong_so_phieu_thu=row.tong_so_phieu_thu,
            tong_so_phieu_chi=row.tong_so_phieu_chi,
            trang_thai=row.trang_thai,
            ghi_chu=row.ghi_chu,
        )
        for row in rows
    ]


async def close_shift(
    thu_ngan_user_id: int,
    ghi_chu: Optional[str] = None,
    tien_mat_thuc_te: Optional[Decimal] = None,
    db: AsyncSession = None,
) -> CloseShiftResponse:
    slips = (await db.execute(_open_slips_query(thu_ngan_user_id).with_for_update())).scalars().all()
    if not slips:
        raise ConflictException("Không có phiếu thu/chi nào chưa khóa sổ trong ca hiện tại để chốt.")
    summary = _summarize_slips(slips, thu_ngan_user_id, await _cashier_name(thu_ngan_user_id, db))
    summary = await _attach_sepay_today(summary, db)
    now = datetime.now(timezone.utc)
    for slip in slips:
        slip.trang_thai_khoa_so = True

    actual_cash = tien_mat_thuc_te if tien_mat_thuc_te is not None else summary.tong_tien_mat
    diff_cash = actual_cash - summary.tong_tien_mat
    if diff_cash != ZERO and not (ghi_chu or "").strip():
        await db.rollback()
        raise UnprocessableEntityException("Tiền mặt thực tế lệch với hệ thống: bắt buộc ghi chú giải trình chênh lệch.")

    now_clinic = clinic_now()
    khoa_so = KhoaSoCaTruc(
        ma_khoa_so=generate_document_code("KS", now_clinic),
        ca_lam_viec="SANG" if now_clinic.hour < AFTERNOON_SHIFT_START_HOUR else "CHIEU",
        ngay_khoa_so=now_clinic.date(),
        thu_ngan_giao_id=thu_ngan_user_id,
        tong_tien_mat_he_thong=summary.tong_tien_mat,
        tong_chuyen_khoan_he_thong=summary.tong_chuyen_khoan,
        tong_the_pos_he_thong=summary.tong_the_pos,
        tien_mat_thuc_te=actual_cash,
        chenh_lech_tien_mat=diff_cash,
        tong_so_phieu_thu=summary.so_phieu_thu,
        tong_so_phieu_chi=summary.so_phieu_chi,
        trang_thai="DA_KHOA_SO",
        ghi_chu=ghi_chu,
    )
    db.add(khoa_so)
    await db.commit()
    await db.refresh(khoa_so)

    return CloseShiftResponse(
        ok=True,
        ma_khoa_so=khoa_so.ma_khoa_so,
        thoi_gian_dong_so=now,
        tien_mat_thuc_te=actual_cash,
        chenh_lech_tien_mat=diff_cash,
        khoa_so_id=khoa_so.id,
        tong_ket=summary,
    )


async def _load_refundable_invoice(invoice_id: int, db: AsyncSession) -> HoaDon:
    stmt = (
        select(HoaDon)
        .options(selectinload(HoaDon.benh_nhan).selectinload(BenhNhan.nguoi_dung))
        .where(HoaDon.id == invoice_id)
        .with_for_update()
    )
    invoice = (await db.execute(stmt)).scalar_one_or_none()
    if not invoice:
        raise NotFoundException(f"Không tìm thấy hóa đơn ID {invoice_id}!")
    if invoice.trang_thai not in REFUNDABLE_INVOICE_STATUSES:
        raise BadRequestException(f"Chỉ có thể hoàn tiền hóa đơn đã thu (Trạng thái hiện tại: {invoice.trang_thai})!")
    return invoice


async def _ensure_receipt_not_closed(invoice: HoaDon, db: AsyncSession) -> None:
    stmt = select(PhieuThuChi).where(PhieuThuChi.hoa_don_id == invoice.id, PhieuThuChi.loai_phieu == "THU")
    phieu_thu = (await db.execute(stmt)).scalars().first()
    if phieu_thu and phieu_thu.trang_thai_khoa_so:
        raise ConflictException(f"Không thể hoàn tiền: Phiếu thu {phieu_thu.ma_phieu} thuộc ca trực đã khóa sổ!")


async def _total_refunded(invoice: HoaDon, db: AsyncSession) -> Decimal:
    stmt = select(func.coalesce(func.sum(PhieuThuChi.so_tien), ZERO)).where(
        PhieuThuChi.hoa_don_id == invoice.id,
        PhieuThuChi.loai_phieu == "CHI",
    )
    return (await db.execute(stmt)).scalar_one()


def _resolve_refund_amount(requested: Optional[Decimal], con_lai: Decimal) -> Decimal:
    if con_lai <= ZERO:
        raise BadRequestException("Hóa đơn này đã được hoàn trả toàn bộ số tiền!")
    so_tien_hoan = requested if requested is not None else con_lai
    if so_tien_hoan <= 0:
        raise BadRequestException("Số tiền hoàn phải lớn hơn 0!")
    if so_tien_hoan > con_lai:
        raise BadRequestException(
            f"Số tiền hoàn ({so_tien_hoan:,.0f}đ) không được vượt quá số thực thu còn lại của hóa đơn ({con_lai:,.0f}đ)!"
        )
    return so_tien_hoan


def _refund_slip_code(now: datetime) -> str:
    return f"PC-{now.strftime('%y%m%d%H%M%S')}-{uuid.uuid4().hex[:4].upper()}"


def _patient_name(invoice: HoaDon) -> str:
    if invoice.benh_nhan and invoice.benh_nhan.nguoi_dung:
        return invoice.benh_nhan.nguoi_dung.ho_ten
    return "Bệnh nhân"


async def refund_invoice(
    payload: RefundInvoiceRequest,
    thu_ngan_user_id: int,
    db: AsyncSession,
    actor_account_id: Optional[int] = None,
    actor_role: Optional[str] = None,
) -> RefundInvoiceResponse:
    invoice = await _load_refundable_invoice(payload.invoice_id, db)
    await _ensure_receipt_not_closed(invoice, db)
    da_hoan = await _total_refunded(invoice, db)
    so_tien_hoan = _resolve_refund_amount(payload.so_tien_hoan, invoice.thuc_thu - da_hoan)

    now = datetime.now(timezone.utc)
    phieu_chi = PhieuThuChi(
        ma_phieu=_refund_slip_code(now),
        loai_phieu="CHI",
        hoa_don_id=invoice.id,
        nguoi_giao_dich=_patient_name(invoice),
        so_tien=so_tien_hoan,
        phuong_thuc=normalize_payment_method(payload.phuong_thuc),
        ly_do=payload.ly_do,
        nhan_vien_id=thu_ngan_user_id,
        thoi_gian=now,
        trang_thai_khoa_so=False,
    )
    db.add(phieu_chi)

    is_fully_refunded = da_hoan + so_tien_hoan >= invoice.thuc_thu
    invoice.trang_thai = "da_hoan_tien" if is_fully_refunded else "hoan_tien_mot_phan"
    refund_note = f" | [Hoàn tiền: {so_tien_hoan:,.0f}đ, Phiếu: {phieu_chi.ma_phieu}, Lý do: {payload.ly_do}]"
    invoice.ghi_chu = (invoice.ghi_chu or "") + refund_note
    if actor_account_id and invoice.benh_nhan_id:
        from app.services.compliance.audit_trail_service import audit_trail_service
        await audit_trail_service.log_access(
            db=db,
            user_id=actor_account_id,
            user_role=actor_role or "thu_ngan",
            patient_id=invoice.benh_nhan_id,
            action="REFUND_INVOICE",
            resource_type="INVOICE",
            resource_id=invoice.id,
            purpose=f"Hoàn {so_tien_hoan:,.0f}đ hóa đơn {invoice.ma_hoa_don}: {payload.ly_do}"[:255],
        )

    await db.commit()
    await db.refresh(phieu_chi)

    return RefundInvoiceResponse(
        ma_phieu_chi=phieu_chi.ma_phieu,
        phieu_chi_id=phieu_chi.id,
        hoa_don_id=invoice.id,
        ma_hoa_don=invoice.ma_hoa_don,
        so_tien_hoan=so_tien_hoan,
        trang_thai_hoa_don_moi=invoice.trang_thai,
        thoi_gian=now,
        nguoi_thuc_hien_id=thu_ngan_user_id,
        ly_do=payload.ly_do,
    )
