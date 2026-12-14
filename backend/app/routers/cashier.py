from datetime import date
from decimal import Decimal
from typing import List, Optional
from fastapi import APIRouter, Depends, Header, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import require_roles
from app.core.response import ResponseEnvelope
from app.models.user import TaiKhoan, VaiTroEnum
from app.routers.billing import require_bank_integration
from app.schemas.cashier import (
    CloseShiftRequest,
    CloseShiftResponse,
    InvoiceCreateRequest,
    InvoiceLineItemResponse,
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
from app.schemas.production_billing import (
    BankWebhookPayload,
    BankWebhookResponse,
    FeeSheetSummary,
    ProdInvoiceCreateRequest,
    ProdInvoiceResponse,
    VietQrGenerateResponse,
)
from app.services.billing.cashier_helpers import invoice_receipt_fields
from app.services.billing.cashier_service import cashier_service
from app.services.billing.production_cashier_service import production_cashier_service

router = APIRouter(prefix="/cashier", tags=["7. Thu Ngân & Quản Lý Viện Phí (Cashier & Billing)"])
cashier_role_guard = require_roles([VaiTroEnum.THU_NGAN, VaiTroEnum.ADMIN, VaiTroEnum.LE_TAN])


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


@router.get(
    "/encounters/{encounter_id}/fee-sheet",
    response_model=ResponseEnvelope[FeeSheetSummary],
    summary="Bảng kê viện phí tự động từ ca khám"
)
async def get_encounter_fee_sheet(
    encounter_id: int,
    discount_amount: Decimal = Query(Decimal("0.00"), ge=0, description="Số tiền miễn giảm"),
    current_user: TaiKhoan = Depends(cashier_role_guard),
    db: AsyncSession = Depends(get_db),
):
    result = await production_cashier_service.calculate_fee_sheet(
        encounter_id=encounter_id,
        discount_amount=discount_amount,
        db=db,
    )
    return ResponseEnvelope.success_response(
        data=result,
        message="Tổng hợp bảng kê viện phí tự động thành công"
    )

@router.post(
    "/encounters/{encounter_id}/create-invoice",
    response_model=ResponseEnvelope[ProdInvoiceResponse],
    status_code=status.HTTP_201_CREATED,
    summary="Khởi tạo hóa đơn viện phí từ bảng kê ca khám"
)
async def create_invoice_from_encounter(
    encounter_id: int,
    payload: ProdInvoiceCreateRequest,
    current_user: TaiKhoan = Depends(cashier_role_guard),
    db: AsyncSession = Depends(get_db),
):
    cashier_id = await production_cashier_service.resolve_cashier_production_id(
        current_user.email,
        current_user.id,
        db,
    )
    invoice = await production_cashier_service.create_invoice(
        encounter_id=encounter_id,
        discount_amount=payload.discount_amount,
        cashier_id=cashier_id,
        db=db,
    )
    return ResponseEnvelope.success_response(
        data=invoice,
        message=f"Lập hóa đơn {invoice.invoice_code} thành công"
    )

@router.post(
    "/invoices/{invoice_id}/generate-vietqr",
    response_model=ResponseEnvelope[VietQrGenerateResponse],
    dependencies=[Depends(require_bank_integration)],
    summary="Sinh mã VietQR động chuẩn Napas 247 cho hóa đơn"
)
async def generate_invoice_vietqr(
    invoice_id: int,
    current_user: TaiKhoan = Depends(cashier_role_guard),
    db: AsyncSession = Depends(get_db),
):
    result = await production_cashier_service.generate_vietqr(invoice_id=invoice_id, db=db)
    return ResponseEnvelope.success_response(
        data=result,
        message=f"Sinh mã VietQR động cho hóa đơn #{invoice_id} thành công"
    )

@router.post(
    "/payments/webhook",
    response_model=ResponseEnvelope[BankWebhookResponse],
    dependencies=[Depends(require_bank_integration)],
    summary="Tiếp nhận Webhook ngân hàng đối soát thanh toán VietQR Napas 247"
)
async def process_cashier_bank_webhook(
    request: Request,
    payload: BankWebhookPayload,
    x_signature: Optional[str] = Header(None, alias="X-Signature"),
    db: AsyncSession = Depends(get_db),
):
    raw_body = await request.body()
    result = await production_cashier_service.process_bank_webhook(
        payload=payload,
        raw_body=raw_body,
        header_signature=x_signature,
        db=db,
    )
    return ResponseEnvelope.success_response(
        data=result,
        message="Đối soát thanh toán Webhook thành công"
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
