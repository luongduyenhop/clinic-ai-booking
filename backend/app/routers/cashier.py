from datetime import date
from typing import List, Optional
from fastapi import APIRouter, Depends, Header, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import require_roles
from app.core.response import ResponseEnvelope
from app.models.user import TaiKhoan, VaiTroEnum
from app.schemas.cashier import (
    CloseShiftRequest,
    CloseShiftResponse,
    InvoiceCreateRequest,
    InvoiceLineItemResponse,
    InvoiceMergeRequest,
    InvoicePayRequest,
    InvoicePreviewResponse,
    InvoiceResponse,
    PendingBillsListResponse,
    SepayWebhookPayload,
    SepayWebhookResponse,
    ShiftSummaryResponse,
    UnbilledEncountersListResponse,
    RefundInvoiceRequest,
    RefundInvoiceResponse,
    ShiftClosingItem,
)
from app.services.billing.cashier_helpers import invoice_receipt_fields
from app.services.billing.cashier_service import cashier_service

router = APIRouter(prefix="/cashier", tags=["7. Thu Ngân & Quản Lý Viện Phí (Cashier & Billing)"])
cashier_role_guard = require_roles([VaiTroEnum.THU_NGAN, VaiTroEnum.ADMIN, VaiTroEnum.LE_TAN])


def _to_invoice_response(invoice) -> InvoiceResponse:
    items_dto = [
        InvoiceLineItemResponse(
            id=line.id,
            hoa_don_id=line.hoa_don_id,
            loai_muc=line.loai_muc,
            muc_tham_chieu_id=line.muc_tham_chieu_id,
            ten_khoan_thu=line.ten_khoan_thu,
            so_luong=line.so_luong,
            don_gia=line.don_gia,
            thanh_tien=line.thanh_tien,
            ghi_chu=line.ghi_chu,
        )
        for line in (invoice.chi_tiet_hoa_don or [])
    ]
    return InvoiceResponse(
        id=invoice.id,
        ma_hoa_don=invoice.ma_hoa_don,
        luot_kham_id=invoice.luot_kham_id,
        benh_nhan_id=invoice.benh_nhan_id,
        thu_ngan_id=invoice.thu_ngan_id,
        tong_tien=invoice.tong_tien,
        mien_giam=invoice.mien_giam,
        thuc_thu=invoice.thuc_thu,
        phuong_thuc_thanh_toan=invoice.phuong_thuc_thanh_toan,
        trang_thai=invoice.trang_thai,
        so_hoa_don_in=invoice.so_hoa_don_in,
        ghi_chu=invoice.ghi_chu,
        ngay_thanh_toan=invoice.ngay_thanh_toan,
        created_at=invoice.created_at,
        chi_tiet_hoa_don=items_dto,
        **invoice_receipt_fields(invoice),
    )


@router.get(
    "/unbilled-encounters",
    response_model=ResponseEnvelope[UnbilledEncountersListResponse],
    summary="Lấy danh sách các lượt khám chưa lập hóa đơn viện phí"
)
async def get_unbilled_encounters(
    page: int = Query(1, ge=1, description="Số trang"),
    page_size: int = Query(50, ge=1, le=100, description="Kích thước trang"),
    current_user: TaiKhoan = Depends(cashier_role_guard),
    db: AsyncSession = Depends(get_db)
):
    result = await cashier_service.get_unbilled_encounters(page=page, page_size=page_size, db=db)
    return ResponseEnvelope.success_response(
        data=result,
        message=f"Lấy danh sách {len(result.items)} ca khám chờ lập hóa đơn thành công"
    )


@router.get(
    "/pending-bills",
    response_model=ResponseEnvelope[PendingBillsListResponse],
    summary="Lấy danh sách các hóa đơn chờ thu viện phí"
)
async def get_pending_bills(
    ma_kcb: Optional[str] = Query(None, description="Lọc theo mã KCB hoặc mã bệnh nhân"),
    page: int = Query(1, ge=1, description="Số trang"),
    page_size: int = Query(50, ge=1, le=100, description="Kích thước trang"),
    current_user: TaiKhoan = Depends(cashier_role_guard),
    db: AsyncSession = Depends(get_db)
):
    result = await cashier_service.get_pending_bills(ma_kcb=ma_kcb, page=page, page_size=page_size, db=db)
    return ResponseEnvelope.success_response(
        data=result,
        message=f"Lấy danh sách {len(result.items)} hóa đơn chờ thu thành công"
    )


@router.get(
    "/encounters/{luot_kham_id}/invoice-preview",
    response_model=ResponseEnvelope[InvoicePreviewResponse],
    summary="Xem trước hóa đơn dự kiến của ca khám (chỉ đọc, không tạo dữ liệu)"
)
async def preview_invoice(
    luot_kham_id: int,
    current_user: TaiKhoan = Depends(cashier_role_guard),
    db: AsyncSession = Depends(get_db)
):
    result = await cashier_service.preview_invoice_for_encounter(luot_kham_id=luot_kham_id, db=db)
    return ResponseEnvelope.success_response(
        data=result,
        message="Lấy hóa đơn dự kiến thành công"
    )


@router.get(
    "/invoices",
    response_model=ResponseEnvelope[PendingBillsListResponse],
    summary="Lấy danh sách hóa đơn viện phí (chờ thu & đã thu)"
)
async def list_invoices(
    trang_thai: Optional[str] = Query(None, description="Lọc trạng thái: chua_thu, da_thu, tat_ca"),
    tu_khoa: Optional[str] = Query(None, description="Tìm kiếm theo mã hóa đơn, mã BN hoặc họ tên"),
    tu_ngay: Optional[date] = Query(None, description="Lọc từ ngày (YYYY-MM-DD, giờ phòng khám GMT+7)"),
    den_ngay: Optional[date] = Query(None, description="Lọc đến ngày (YYYY-MM-DD, giờ phòng khám GMT+7)"),
    ca_kham: Optional[str] = Query(None, description="Lọc theo ca thu tiền: sang (<12:00), chieu (>=12:00), all"),
    page: int = Query(1, ge=1, description="Số trang"),
    page_size: int = Query(50, ge=1, le=200, description="Kích thước trang"),
    current_user: TaiKhoan = Depends(cashier_role_guard),
    db: AsyncSession = Depends(get_db)
):
    result = await cashier_service.list_invoices(
        trang_thai=trang_thai,
        ma_kcb=tu_khoa,
        tu_ngay=tu_ngay,
        den_ngay=den_ngay,
        ca_kham=ca_kham,
        page=page,
        page_size=page_size,
        db=db,
    )
    return ResponseEnvelope.success_response(
        data=result,
        message=f"Lấy danh sách {len(result.items)} hóa đơn thành công"
    )


@router.post(
    "/invoices",
    response_model=ResponseEnvelope[InvoiceResponse],
    status_code=status.HTTP_201_CREATED,
    summary="Khởi tạo hóa đơn viện phí cho ca khám (công khám và cận lâm sàng, chưa bao gồm tiền thuốc)"
)
async def create_invoice(
    payload: InvoiceCreateRequest,
    current_user: TaiKhoan = Depends(cashier_role_guard),
    db: AsyncSession = Depends(get_db)
):
    invoice = await cashier_service.create_invoice_for_encounter(
        payload=payload,
        thu_ngan_user_id=current_user.nguoi_dung_id,
        db=db
    )
    items_dto = [
        InvoiceLineItemResponse(
            id=line.id,
            hoa_don_id=line.hoa_don_id,
            loai_muc=line.loai_muc,
            muc_tham_chieu_id=line.muc_tham_chieu_id,
            ten_khoan_thu=line.ten_khoan_thu,
            so_luong=line.so_luong,
            don_gia=line.don_gia,
            thanh_tien=line.thanh_tien,
            ghi_chu=line.ghi_chu,
        )
        for line in (invoice.chi_tiet_hoa_don or [])
    ]
    resp = InvoiceResponse(
        id=invoice.id,
        ma_hoa_don=invoice.ma_hoa_don,
        luot_kham_id=invoice.luot_kham_id,
        benh_nhan_id=invoice.benh_nhan_id,
        thu_ngan_id=invoice.thu_ngan_id,
        tong_tien=invoice.tong_tien,
        mien_giam=invoice.mien_giam,
        thuc_thu=invoice.thuc_thu,
        phuong_thuc_thanh_toan=invoice.phuong_thuc_thanh_toan,
        trang_thai=invoice.trang_thai,
        so_hoa_don_in=invoice.so_hoa_don_in,
        ghi_chu=invoice.ghi_chu,
        ngay_thanh_toan=invoice.ngay_thanh_toan,
        created_at=invoice.created_at,
        chi_tiet_hoa_don=items_dto,
        **invoice_receipt_fields(invoice),
    )
    return ResponseEnvelope.success_response(
        data=resp,
        message="Khởi tạo hóa đơn viện phí thành công",
        code=status.HTTP_201_CREATED
    )


@router.post(
    "/invoices/merge",
    response_model=ResponseEnvelope[InvoiceResponse],
    status_code=status.HTTP_201_CREATED,
    summary="Gộp nhiều hóa đơn chưa thu của cùng bệnh nhân thành 1 hóa đơn tổng để thu hoặc đối soát SePay"
)
async def merge_invoices(
    payload: InvoiceMergeRequest,
    current_user: TaiKhoan = Depends(cashier_role_guard),
    db: AsyncSession = Depends(get_db)
):
    merged = await cashier_service.merge_invoices(
        payload=payload,
        thu_ngan_user_id=current_user.nguoi_dung_id,
        db=db,
        actor_account_id=current_user.id,
        actor_role=current_user.vai_tro,
    )
    return ResponseEnvelope.success_response(
        data=_to_invoice_response(merged),
        message=f"Gộp thành công hóa đơn tổng {merged.ma_hoa_don}",
        code=status.HTTP_201_CREATED,
    )


@router.post(
    "/invoices/{invoice_id}/unmerge",
    response_model=ResponseEnvelope[InvoiceResponse],
    summary="Tách lại hóa đơn gộp chưa thanh toán về các hóa đơn lẻ ban đầu"
)
async def unmerge_invoice(
    invoice_id: str,
    current_user: TaiKhoan = Depends(cashier_role_guard),
    db: AsyncSession = Depends(get_db)
):
    unmerged = await cashier_service.unmerge_invoice(
        invoice_id=invoice_id,
        thu_ngan_user_id=current_user.nguoi_dung_id,
        db=db,
        actor_account_id=current_user.id,
        actor_role=current_user.vai_tro,
    )
    return ResponseEnvelope.success_response(
        data=_to_invoice_response(unmerged),
        message=f"Đã tách lại hóa đơn gộp {unmerged.ma_hoa_don}",
    )


@router.get(
    "/invoices/{invoice_id}",
    response_model=ResponseEnvelope[InvoiceResponse],
    summary="Xem chi tiết hóa đơn viện phí"
)
async def get_invoice(
    invoice_id: str,
    current_user: TaiKhoan = Depends(cashier_role_guard),
    db: AsyncSession = Depends(get_db)
):
    invoice = await cashier_service.get_invoice_detail(invoice_id, db)
    items_dto = [
        InvoiceLineItemResponse(
            id=line.id,
            hoa_don_id=line.hoa_don_id,
            loai_muc=line.loai_muc,
            muc_tham_chieu_id=line.muc_tham_chieu_id,
            ten_khoan_thu=line.ten_khoan_thu,
            so_luong=line.so_luong,
            don_gia=line.don_gia,
            thanh_tien=line.thanh_tien,
            ghi_chu=line.ghi_chu,
        )
        for line in (invoice.chi_tiet_hoa_don or [])
    ]
    resp = InvoiceResponse(
        id=invoice.id,
        ma_hoa_don=invoice.ma_hoa_don,
        luot_kham_id=invoice.luot_kham_id,
        benh_nhan_id=invoice.benh_nhan_id,
        thu_ngan_id=invoice.thu_ngan_id,
        tong_tien=invoice.tong_tien,
        mien_giam=invoice.mien_giam,
        thuc_thu=invoice.thuc_thu,
        phuong_thuc_thanh_toan=invoice.phuong_thuc_thanh_toan,
        trang_thai=invoice.trang_thai,
        so_hoa_don_in=invoice.so_hoa_don_in,
        ghi_chu=invoice.ghi_chu,
        ngay_thanh_toan=invoice.ngay_thanh_toan,
        created_at=invoice.created_at,
        chi_tiet_hoa_don=items_dto,
        **invoice_receipt_fields(invoice),
    )
    return ResponseEnvelope.success_response(
        data=resp,
        message="Lấy thông tin hóa đơn thành công"
    )


@router.post(
    "/invoices/{invoice_id}/pay",
    response_model=ResponseEnvelope[InvoiceResponse],
    summary="Thu tiền viện phí và xác nhận hoàn tất thanh toán"
)
async def pay_invoice(
    invoice_id: str,
    payload: InvoicePayRequest,
    current_user: TaiKhoan = Depends(cashier_role_guard),
    db: AsyncSession = Depends(get_db)
):
    invoice = await cashier_service.pay_invoice(
        invoice_id=invoice_id,
        payload=payload,
        thu_ngan_user_id=current_user.nguoi_dung_id,
        db=db,
        actor_account_id=current_user.id,
        actor_role=current_user.vai_tro,
    )
    items_dto = [
        InvoiceLineItemResponse(
            id=line.id,
            hoa_don_id=line.hoa_don_id,
            loai_muc=line.loai_muc,
            muc_tham_chieu_id=line.muc_tham_chieu_id,
            ten_khoan_thu=line.ten_khoan_thu,
            so_luong=line.so_luong,
            don_gia=line.don_gia,
            thanh_tien=line.thanh_tien,
            ghi_chu=line.ghi_chu,
        )
        for line in (invoice.chi_tiet_hoa_don or [])
    ]
    resp = InvoiceResponse(
        id=invoice.id,
        ma_hoa_don=invoice.ma_hoa_don,
        luot_kham_id=invoice.luot_kham_id,
        benh_nhan_id=invoice.benh_nhan_id,
        thu_ngan_id=invoice.thu_ngan_id,
        tong_tien=invoice.tong_tien,
        mien_giam=invoice.mien_giam,
        thuc_thu=invoice.thuc_thu,
        phuong_thuc_thanh_toan=invoice.phuong_thuc_thanh_toan,
        trang_thai=invoice.trang_thai,
        so_hoa_don_in=invoice.so_hoa_don_in,
        ghi_chu=invoice.ghi_chu,
        ngay_thanh_toan=invoice.ngay_thanh_toan,
        created_at=invoice.created_at,
        chi_tiet_hoa_don=items_dto,
        **invoice_receipt_fields(invoice),
    )
    return ResponseEnvelope.success_response(
        data=resp,
        message=f"Thanh toán thành công hóa đơn {invoice.ma_hoa_don}"
    )


@router.post(
    "/invoices/{invoice_id}/cancel",
    response_model=ResponseEnvelope[InvoiceResponse],
    summary="Hủy hóa đơn viện phí chưa thu tiền"
)
async def cancel_invoice(
    invoice_id: int,
    ly_do: str = Query(..., min_length=5, max_length=500, description="Lý do hủy hóa đơn"),
    current_user: TaiKhoan = Depends(cashier_role_guard),
    db: AsyncSession = Depends(get_db)
):
    invoice = await cashier_service.cancel_invoice(
        invoice_id=invoice_id,
        ly_do=ly_do,
        thu_ngan_user_id=current_user.nguoi_dung_id,
        db=db,
        actor_account_id=current_user.id,
        actor_role=current_user.vai_tro,
    )
    return ResponseEnvelope.success_response(
        data=invoice,
        message=f"Hủy hóa đơn {invoice.ma_hoa_don} thành công"
    )


@router.get(
    "/shift-summary",
    response_model=ResponseEnvelope[ShiftSummaryResponse],
    summary="Báo cáo tổng kết doanh thu và số lượng phiếu thu trong ca trực"
)
async def get_shift_summary(
    current_user: TaiKhoan = Depends(cashier_role_guard),
    db: AsyncSession = Depends(get_db)
):
    result = await cashier_service.get_shift_summary(current_user.nguoi_dung_id, db)
    return ResponseEnvelope.success_response(
        data=result,
        message="Lấy báo cáo tổng kết ca trực thành công"
    )


@router.get(
    "/shift-closings",
    response_model=ResponseEnvelope[List[ShiftClosingItem]],
    summary="Lịch sử khóa sổ ca thu ngân (Admin xem tất cả, nhân viên xem của mình)"
)
async def list_shift_closings(
    limit: int = Query(30, ge=1, le=100, description="Số bản ghi gần nhất"),
    current_user: TaiKhoan = Depends(cashier_role_guard),
    db: AsyncSession = Depends(get_db)
):
    result = await cashier_service.list_shift_closings(
        thu_ngan_user_id=current_user.nguoi_dung_id,
        include_all=current_user.vai_tro == VaiTroEnum.ADMIN.value,
        limit=limit,
        db=db,
    )
    return ResponseEnvelope.success_response(
        data=result,
        message=f"Lấy {len(result)} lần khóa sổ ca thành công"
    )


@router.get(
    "/sepay-unmatched",
    response_model=ResponseEnvelope[List[dict]],
    summary="Chuyển khoản SePay chưa khớp hóa đơn, cần thu ngân đối soát thủ công"
)
async def list_sepay_unmatched_transfers(
    limit: int = Query(50, ge=1, le=200),
    current_user: TaiKhoan = Depends(cashier_role_guard),
    db: AsyncSession = Depends(get_db)
):
    result = await cashier_service.list_sepay_unmatched(db, limit=limit)
    return ResponseEnvelope.success_response(
        data=result,
        message=f"Có {len(result)} chuyển khoản SePay cần đối soát"
    )


@router.post(
    "/close-shift",
    response_model=ResponseEnvelope[CloseShiftResponse],
    summary="Khóa sổ ca trực thu ngân"
)
async def close_shift(
    payload: CloseShiftRequest,
    current_user: TaiKhoan = Depends(cashier_role_guard),
    db: AsyncSession = Depends(get_db)
):
    result = await cashier_service.close_shift(
        thu_ngan_user_id=current_user.nguoi_dung_id,
        ghi_chu=payload.ghi_chu,
        tien_mat_thuc_te=payload.tien_mat_thuc_te,
        db=db
    )
    return ResponseEnvelope.success_response(
        data=result,
        message="Khóa sổ ca trực thành công"
    )


@router.post(
    "/refund",
    response_model=ResponseEnvelope[RefundInvoiceResponse],
    summary="Hoàn tiền viện phí và lập phiếu chi trả lại bệnh nhân (FC-16)"
)
async def refund_invoice(
    payload: RefundInvoiceRequest,
    current_user: TaiKhoan = Depends(require_roles([
        VaiTroEnum.LE_TAN,
        VaiTroEnum.THU_NGAN,
        VaiTroEnum.ADMIN,
    ])),
    db: AsyncSession = Depends(get_db)
):
    result = await cashier_service.refund_invoice(
        payload=payload,
        thu_ngan_user_id=current_user.nguoi_dung_id,
        db=db,
        actor_account_id=current_user.id,
        actor_role=current_user.vai_tro,
    )
    return ResponseEnvelope.success_response(
        data=result,
        message=f"Hoàn tiền thành công {result.so_tien_hoan:,.0f}đ cho hóa đơn {result.ma_hoa_don}"
    )


@router.post(
    "/webhook/sepay",
    response_model=ResponseEnvelope[SepayWebhookResponse],
    summary="Webhook SePay"
)
async def sepay_webhook(
    payload: SepayWebhookPayload,
    authorization: Optional[str] = Header(None),
    db: AsyncSession = Depends(get_db)
):
    result = await cashier_service.process_sepay_webhook(
        payload=payload,
        authorization_header=authorization,
        db=db
    )
    return ResponseEnvelope.success_response(
        data=result,
        message=result.message
    )
