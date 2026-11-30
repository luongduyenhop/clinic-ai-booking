export const BE_TO_FE_INVOICE_STATUS = {
    chua_thu: 'UNPAID',
    da_thu: 'PAID',
    hoan_tien_mot_phan: 'PARTIALLY_REFUNDED',
    da_hoan_tien: 'REFUNDED',
    da_huy: 'CANCELLED',
}

export const FE_TO_BE_INVOICE_STATUS = Object.fromEntries(
    Object.entries(BE_TO_FE_INVOICE_STATUS).map(([be, fe]) => [fe, be])
)

const PAYMENT_METHOD_MAP = {
    CASH: 'tien_mat',
    TIEN_MAT: 'tien_mat',
    VIETQR: 'chuyen_khoan',
    QR: 'chuyen_khoan',
    TRANSFER: 'chuyen_khoan',
    BANK_TRANSFER: 'chuyen_khoan',
    CHUYEN_KHOAN: 'chuyen_khoan',
    CARD: 'the_pos',
    POS: 'the_pos',
    THE_POS: 'the_pos',
    EWALLET: 'vi_dien_tu',
    E_WALLET: 'vi_dien_tu',
    VI_DIEN_TU: 'vi_dien_tu',
}

export function toBackendPaymentMethod(method) {
    const key = String(method || 'CASH').trim().toUpperCase()
    return PAYMENT_METHOD_MAP[key] || 'tien_mat'
}

const toNumber = (v) => {
    const n = Number(v)
    return Number.isFinite(n) ? n : 0
}

const formatDateTime = (iso) => {
    if (!iso) return ''
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return ''
    return d.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })
}

export function mapCashierInvoiceToReception(item) {
    if (!item || typeof item !== 'object') return null
    const bn = item.benh_nhan || {}
    return {
        id: item.id,
        invoiceCode: item.ma_hoa_don || `#${item.id}`,
        encounterId: item.luot_kham_id ?? null,
        patientId: null,
        patientName: bn.ho_ten || '',
        patientPhone: bn.so_dien_thoai || '',
        patientCode: bn.mabn || '',
        totalAmount: toNumber(item.tong_tien),
        discount: toNumber(item.mien_giam),
        amountToPay: toNumber(item.thuc_thu),
        status: BE_TO_FE_INVOICE_STATUS[item.trang_thai] || item.trang_thai,
        backendStatus: item.trang_thai,
        paymentMethod: item.phuong_thuc_thanh_toan || null,
        paidAt: formatDateTime(item.ngay_thanh_toan),
        createdAt: formatDateTime(item.created_at),
        receiptNumber: item.so_hoa_don_in || null,
        services: (item.cac_khoan_thu || item.chi_tiet_hoa_don || []).map((line) => ({
            name: line.ten_khoan_thu,
            price: toNumber(line.thanh_tien ?? line.don_gia),
        })),
    }
}

export function resolveInvoicePatient(inv, patients = []) {
    const pat = (patients || []).find((p) => p.id === inv?.patientId)
    return {
        fullName: pat?.fullName || inv?.patientName || '',
        phone: pat?.phone || inv?.patientPhone || '',
        patientCode: pat?.patientCode || inv?.patientCode || '',
    }
}

export function computeCashDiff(systemCash, actualCash) {
    const sys = Number(systemCash) || 0
    const act = actualCash == null || actualCash === '' ? sys : Number(actualCash)
    return Math.round((act - sys) * 100) / 100
}

export function mapCashierInvoiceList(data) {
    const items = Array.isArray(data) ? data : data?.items
    return (Array.isArray(items) ? items : []).map(mapCashierInvoiceToReception).filter(Boolean)
}
