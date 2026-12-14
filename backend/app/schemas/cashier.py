from datetime import date, datetime
from decimal import Decimal
from typing import List, Optional
from pydantic import BaseModel, ConfigDict, Field


class InvoiceLineItemCreate(BaseModel):
    loai_muc: str = Field(..., description="loai_muc: cong_kham, can_lam_sang, thuoc, vat_tu, khac")
    muc_tham_chieu_id: Optional[int] = Field(None, description="ID tham chiếu của dịch vụ hoặc đơn thuốc")
    ten_khoan_thu: str = Field(..., description="Tên khoản thu")
    so_luong: int = Field(1, ge=1, description="Số lượng")
    don_gia: Decimal = Field(..., ge=0, description="Đơn giá")
    ghi_chu: Optional[str] = None


class InvoiceLineItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    hoa_don_id: int
    loai_muc: str
    muc_tham_chieu_id: Optional[int] = None
    ten_khoan_thu: str
    so_luong: int
    don_gia: Decimal
    thanh_tien: Decimal
    ghi_chu: Optional[str] = None


class InvoiceTransactionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    ma_giao_dich: str
    loai_giao_dich: str
    so_tien: Decimal
    phuong_thuc: str
    nguon_tao_giao_dich: str
    ma_tham_chieu_cong_thanh_toan: Optional[str] = None
    trang_thai: str
    thoi_gian_giao_dich: datetime


class InvoiceCreateRequest(BaseModel):
    luot_kham_id: int = Field(..., description="ID lượt khám cần xuất viện phí")
    mien_giam: Decimal = Field(Decimal("0.00"), ge=0, description="Số tiền miễn giảm nếu có")
    ghi_chu: Optional[str] = None
    include_cong_kham: Optional[bool] = None
    chi_dinh_ids: Optional[List[int]] = None


class InvoiceMergeRequest(BaseModel):
    invoice_ids: List[int] = Field(..., min_length=2, description="Danh sách ID hóa đơn chưa thu cần gộp")
    ghi_chu: Optional[str] = None


class InvoicePayRequest(BaseModel):
    phuong_thuc_thanh_toan: str = Field("tien_mat", description="tien_mat, chuyen_khoan, the_pos, vi_dien_tu")
    so_tien_khach_tra: Decimal = Field(..., ge=0, description="Số tiền người bệnh thanh toán")
    ghi_chu: Optional[str] = None


class InvoiceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    ma_hoa_don: str
    luot_kham_id: Optional[int] = None
    benh_nhan_id: int
    thu_ngan_id: Optional[int] = None
    tong_tien: Decimal
    mien_giam: Decimal
    thuc_thu: Decimal
    phuong_thuc_thanh_toan: str
    trang_thai: str
    so_hoa_don_in: Optional[str] = None
    ghi_chu: Optional[str] = None
    ngay_thanh_toan: Optional[datetime] = None
    created_at: datetime
    chi_tiet_hoa_don: List[InvoiceLineItemResponse] = []
    ten_thu_ngan: Optional[str] = None
    giao_dich: List[InvoiceTransactionResponse] = []


class PatientBrief(BaseModel):
    mabn: Optional[str] = None
    ho_ten: str
    so_dien_thoai: Optional[str] = None


class PendingBillItem(BaseModel):
    id: int
    ma_hoa_don: str
    luot_kham_id: Optional[int] = None
    benh_nhan: PatientBrief
    tong_tien: Decimal
    mien_giam: Decimal
    thuc_thu: Decimal
    trang_thai: str
    phuong_thuc_thanh_toan: Optional[str] = None
    ngay_thanh_toan: Optional[datetime] = None
    so_hoa_don_in: Optional[str] = None
    ghi_chu: Optional[str] = None
    created_at: datetime
    cac_khoan_thu: List[InvoiceLineItemResponse] = []
    ten_thu_ngan: Optional[str] = None
    giao_dich: List[InvoiceTransactionResponse] = []


class PendingBillsListResponse(BaseModel):
    items: List[PendingBillItem]
    total: int


class ShiftSummaryResponse(BaseModel):
    thu_ngan_id: int
    ten_thu_ngan: str
    tong_hoa_don: int
    tong_tien_mat: Decimal
    tong_chuyen_khoan: Decimal
    tong_the_pos: Decimal
    tong_vi_dien_tu: Decimal = Decimal("0.00")
    tong_tien_hoan: Decimal = Decimal("0.00")
    tong_doanh_thu: Decimal
    so_phieu_thu: int
    so_phieu_chi: int
    tong_sepay_trong_ngay: Decimal = Decimal("0.00")
    so_giao_dich_sepay_trong_ngay: int = 0


class CloseShiftRequest(BaseModel):
    tien_mat_thuc_te: Optional[Decimal] = Field(None, ge=0, description="Số tiền mặt thực tế kiểm đếm trong két. Mặc định bằng tổng tiền mặt hệ thống.")
    ghi_chu: Optional[str] = None


class CloseShiftResponse(BaseModel):
    ok: bool
    ma_khoa_so: Optional[str] = None
    thoi_gian_dong_so: datetime
    tien_mat_thuc_te: Optional[Decimal] = None
    chenh_lech_tien_mat: Optional[Decimal] = None
    khoa_so_id: Optional[int] = None
    tong_ket: ShiftSummaryResponse


class ShiftClosingItem(BaseModel):
    khoa_so_id: int
    ma_khoa_so: str
    ngay_khoa_so: date
    ca_lam_viec: str
    thoi_gian_dong_so: datetime
    thu_ngan_id: int
    ten_thu_ngan: Optional[str] = None
    tong_tien_mat_he_thong: Decimal
    tong_chuyen_khoan_he_thong: Decimal
    tong_the_pos_he_thong: Decimal
    tien_mat_thuc_te: Decimal
    chenh_lech_tien_mat: Decimal
    tong_so_phieu_thu: int
    tong_so_phieu_chi: int
    trang_thai: str
    ghi_chu: Optional[str] = None


class RefundInvoiceRequest(BaseModel):
    invoice_id: int = Field(..., description="ID hóa đơn cần hoàn tiền")
    so_tien_hoan: Optional[Decimal] = Field(None, gt=0, description="Số tiền hoàn lại (None nếu hoàn 100% thực thu)")
    ly_do: str = Field(..., min_length=5, max_length=500, description="Lý do hoàn tiền (bệnh nhân bỏ về, hủy dịch vụ CLS, v.v.)")
    phuong_thuc: str = Field("tien_mat", description="tien_mat, chuyen_khoan, the_pos, vi_dien_tu")


class RefundInvoiceResponse(BaseModel):
    ma_phieu_chi: str
    phieu_chi_id: int
    hoa_don_id: int
    ma_hoa_don: str
    so_tien_hoan: Decimal
    trang_thai_hoa_don_moi: str
    thoi_gian: datetime
    nguoi_thuc_hien_id: int
    ly_do: str


class UnbilledEncounterItem(BaseModel):
    luot_kham_id: int
    ma_kcb: Optional[str] = None
    benh_nhan: PatientBrief
    bac_si_kham: Optional[str] = None
    ngay_kham: Optional[str] = None
    so_chi_dinh: int = 0
    so_thuoc: int = 0
    tam_tinh: Decimal = Decimal("0.00")
    thoi_gian_bat_dau: Optional[datetime] = None
    is_locked: bool = False
    canh_bao_gia: Optional[str] = None


class InvoicePreviewLine(BaseModel):
    loai_muc: str
    muc_tham_chieu_id: Optional[int] = None
    ten_khoan_thu: str
    so_luong: int
    don_gia: Decimal
    thanh_tien: Decimal
    ghi_chu: Optional[str] = None


class InvoicePreviewResponse(BaseModel):
    luot_kham_id: int
    ma_kcb: Optional[str] = None
    benh_nhan: PatientBrief
    bac_si_kham: Optional[str] = None
    ngay_kham: Optional[str] = None
    cac_khoan_thu: List[InvoicePreviewLine] = []
    tong_tien: Decimal
    mien_giam: Decimal = Decimal("0.00")
    thuc_thu_du_kien: Decimal


class UnbilledEncountersListResponse(BaseModel):
    items: List[UnbilledEncounterItem]
    total: int


class SepayWebhookPayload(BaseModel):
    id: Optional[int] = None
    gateway: Optional[str] = None
    transactionDate: Optional[str] = None
    accountNumber: Optional[str] = None
    code: Optional[str] = None
    content: Optional[str] = None
    transferType: Optional[str] = None
    transferAmount: Optional[Decimal] = None
    accumulated: Optional[Decimal] = None
    subAccount: Optional[str] = None
    referenceCode: Optional[str] = None
    description: Optional[str] = None


class SepayWebhookResponse(BaseModel):
    success: bool
    message: str
    invoice_id: Optional[int] = None
    ma_hoa_don: Optional[str] = None
    amount_paid: Optional[Decimal] = None
