import { formatClinicDateTimeVn, resolveInvoicePayableAmount, resolveVoucherShift } from './cashierInvoiceHelpers.js'

export const DEFAULT_CASHIER_NAME = 'Thu ngân phòng khám'
export const CASHIER_TABS = ['THU_CHI', 'KHOA_SO']

export const PAYMENT_METHOD_OPTIONS = [
    { value: 'Tiền mặt', label: 'Tiền mặt' },
    { value: 'Chuyển khoản', label: 'Chuyển khoản QR (SePay / VietQR)' },
]

const METHOD_LABEL_BY_API_VALUE = {
    tien_mat: 'Tiền mặt',
    chuyen_khoan: 'Chuyển khoản',
    vietqr: 'Chuyển khoản',
    qr: 'Chuyển khoản',
    the_pos: 'Thẻ POS',
}

const METHOD_API_VALUE_BY_LABEL = {
    'Tiền mặt': 'tien_mat',
    'Chuyển khoản': 'chuyen_khoan',
    'Chuyển khoản QR (SePay / VietQR)': 'chuyen_khoan',
    'Thẻ POS': 'the_pos',
}

export const toApiPaymentMethod = (label) => METHOD_API_VALUE_BY_LABEL[label] || 'tien_mat'

const toMethodLabel = (apiValue) => {
    const key = String(apiValue || 'tien_mat').toLowerCase()
    return METHOD_LABEL_BY_API_VALUE[key] || 'Tiền mặt'
}

const nowText = () => new Date().toLocaleString('vi-VN')

export const mapInvoiceLineToItem = (line, id = `LINE-${line.id}`) => ({
    id,
    muc_tham_chieu_id: line.muc_tham_chieu_id,
    loai_muc: line.loai_muc,
    tenKhoan: line.ten_khoan_thu,
    soTien: Number(line.thanh_tien),
    ghiChu: line.loai_muc === 'cong_kham' ? 'Công khám' : 'Cận lâm sàng',
})

export const sumItemAmounts = (items = []) =>
    items.reduce((sum, item) => sum + (Number(item.soTien) || 0), 0)

export const findVoucherByRef = (vouchers, ref) =>
    vouchers.find((voucher) => String(voucher.invoiceId) === String(ref) || String(voucher.id) === String(ref))

export const findInvoiceById = (invoices, id) =>
    (invoices || []).find((invoice) => String(invoice.id) === String(id))

export const mapInvoiceToVoucher = (inv, defaultCashier) => {
    const rawTime = inv.ngay_thanh_toan || inv.created_at
    const amount = resolveInvoicePayableAmount(inv)
    const patientName = inv.benh_nhan?.ho_ten || 'Chưa rõ'
    const isPaid = inv.trang_thai === 'da_thu'
    return {
        id: inv.id,
        invoiceId: inv.id,
        luotKhamId: inv.luot_kham_id || null,
        maPhieu: inv.ma_hoa_don,
        loaiPhieu: 'Phiếu thu',
        maKCB: inv.luot_kham_id ? `KCB-${inv.luot_kham_id}` : '',
        maBN: inv.benh_nhan?.mabn || '',
        hoTenBN: patientName,
        soDienThoai: inv.benh_nhan?.so_dien_thoai || '',
        tongTien: amount,
        thuc_thu: isPaid ? (Number(inv.thuc_thu) || amount) : 0,
        daThu: isPaid,
        trangThai: inv.trang_thai,
        ngayThu: rawTime ? formatClinicDateTimeVn(rawTime) : '',
        rawTimestamp: rawTime || null,
        ngayThanhToan: inv.ngay_thanh_toan || null,
        createdAt: inv.created_at || null,
        caThu: resolveVoucherShift(rawTime),
        nguoiThu: isPaid ? inv.ten_thu_ngan || 'Chưa rõ người thu' : defaultCashier || DEFAULT_CASHIER_NAME,
        soBienLai: isPaid ? inv.so_hoa_don_in || '' : '',
        giaoDich: Array.isArray(inv.giao_dich) ? inv.giao_dich : [],
        hinhThuc: toMethodLabel(inv.phuong_thuc_thanh_toan),
        tenPhieu: inv.luot_kham_id
            ? `Viện phí ca khám #${inv.luot_kham_id} - BN ${patientName}`
            : inv.ghi_chu || `Phiếu thu ${inv.ma_hoa_don}`,
        ghiChu: inv.ghi_chu || '',
        items: (inv.cac_khoan_thu || []).map((line) => mapInvoiceLineToItem(line)),
        daKhoaSo: false,
    }
}

export const mapUnbilledEncounterToVoucher = (encounter, defaultCashier) => {
    const patientName = encounter.benh_nhan?.ho_ten || 'Chưa rõ'
    const rawTime = encounter.thoi_gian_bat_dau || null
    const kcbCode = encounter.ma_kcb || `KCB-${encounter.luot_kham_id}`
    return {
        id: `UNBILLED-${encounter.luot_kham_id}`,
        invoiceId: null,
        luotKhamId: encounter.luot_kham_id,
        isUnbilledEncounter: true,
        maPhieu: kcbCode,
        loaiPhieu: 'Phiếu thu',
        maKCB: kcbCode,
        maBN: encounter.benh_nhan?.mabn || '',
        hoTenBN: patientName,
        soDienThoai: encounter.benh_nhan?.so_dien_thoai || '',
        tongTien: Number(encounter.tam_tinh || 0),
        thuc_thu: 0,
        daThu: false,
        trangThai: 'chua_lap_phieu',
        soChiDinh: Number(encounter.so_chi_dinh || 0),
        soThuoc: Number(encounter.so_thuoc || 0),
        canhBaoGia: encounter.canh_bao_gia || null,
        ngayThu: rawTime ? formatClinicDateTimeVn(rawTime) : '',
        rawTimestamp: rawTime,
        ngayThanhToan: null,
        createdAt: rawTime,
        caThu: resolveVoucherShift(rawTime),
        nguoiThu: defaultCashier || DEFAULT_CASHIER_NAME,
        hinhThuc: 'Tiền mặt',
        tenPhieu: `Viện phí ${kcbCode} - BN ${patientName}`,
        ghiChu: '',
        items: [],
        daKhoaSo: false,
    }
}

export const buildEmptyVoucherFor = (cashierName) => ({
    id: '',
    invoiceId: null,
    luotKhamId: null,
    maPhieu: 'HỆ THỐNG TỰ SINH',
    loaiPhieu: 'Phiếu thu',
    tenPhieu: '',
    maBN: '',
    hoTenBN: '',
    ngayThu: nowText(),
    nguoiThu: cashierName,
    hinhThuc: 'Tiền mặt',
    daThu: false,
    ghiChu: '',
    items: [],
    tongTien: 0,
})

export const buildPreviewVoucher = (emptyVoucher, preview, encounter) => {
    const lines = preview.cac_khoan_thu || preview.items || []
    const maKCB = preview.ma_kcb || encounter.ma_kcb
    const hoTenBN = preview.benh_nhan?.ho_ten || encounter.benh_nhan?.ho_ten || ''
    return {
        ...emptyVoucher,
        id: null,
        invoiceId: null,
        luotKhamId: encounter.luot_kham_id,
        maPhieu: 'DỰ KIẾN LẬP HÓA ĐƠN',
        maKCB,
        maBN: preview.benh_nhan?.mabn || encounter.benh_nhan?.mabn || '',
        hoTenBN,
        tenPhieu: `Thu viện phí BN ${hoTenBN} (Mã KCB: ${maKCB})`,
        items: lines.map((line, index) => mapInvoiceLineToItem(line, `PREV-${index}`)),
        tongTien: Number(preview.thuc_thu_du_kien ?? preview.tong_tien ?? 0),
        daThu: true,
        hinhThuc: 'Tiền mặt',
    }
}

export const buildCombinedVoucher = ({ group, vouchers, items, cashierName }) => {
    const allPaid = vouchers.every((voucher) => voucher.daThu)
    return {
        id: `GOP-${group.key}`,
        isCombined: true,
        combinedVouchers: vouchers,
        combinedVoucherIds: vouchers.map((voucher) => voucher.id),
        combinedPaid: allPaid,
        combinedInvoiceIds: vouchers.map((voucher) => voucher.invoiceId).filter(Boolean),
        combinedUnbilledEncounterIds: vouchers
            .filter((voucher) => !voucher.invoiceId && voucher.luotKhamId)
            .map((voucher) => voucher.luotKhamId),
        maPhieu: vouchers.length === 1 ? vouchers[0].maPhieu : `GOP-${group.maBN || 'BN'}-${vouchers.length}HD`,
        maBN: group.maBN,
        hoTenBN: group.hoTenBN,
        soDienThoai: group.soDienThoai,
        tenPhieu: `Thu gộp toàn bộ dịch vụ BN ${group.hoTenBN} (${vouchers.length} khoản)`,
        items,
        tongTien: vouchers.reduce((sum, voucher) => sum + Number(voucher.tongTien || 0), 0),
        daThu: allPaid,
        hinhThuc: 'Tiền mặt',
        nguoiThu: cashierName,
        ngayThu: nowText(),
        ghiChu: `Gom thanh toán ${vouchers.length} hóa đơn cho bệnh nhân ${group.hoTenBN}`,
    }
}

export const buildInvoiceCreatePayload = (voucher, ghiChu) => {
    const items = voucher.items || []
    const payload = {
        luot_kham_id: voucher.luotKhamId,
        mien_giam: 0,
        include_cong_kham: items.some((item) => item.loai_muc === 'cong_kham'),
        chi_dinh_ids: items
            .filter((item) => item.loai_muc === 'can_lam_sang' && item.muc_tham_chieu_id)
            .map((item) => item.muc_tham_chieu_id),
    }
    if (ghiChu !== undefined) {
        payload.ghi_chu = ghiChu
    }
    return payload
}

export const buildClosingRecord = (response, cashierName) => {
    const summary = response?.tong_ket
    const fallbackCode = `KS-${Date.now()}`
    return {
        id: response?.khoa_so_id || fallbackCode,
        maKyKhoaSo: response?.ma_khoa_so || fallbackCode,
        ngayKhoaSo: response?.thoi_gian_dong_so
            ? new Date(response.thoi_gian_dong_so).toLocaleString('vi-VN')
            : nowText(),
        nguoiKhoaSo: summary?.ten_thu_ngan || cashierName,
        tongThuDichVu: Number(summary?.tong_doanh_thu || 0),
        tongChi: Number(summary?.tong_tien_hoan || 0),
        tonQuyCuoiNgay: Number(response?.tien_mat_thuc_te ?? summary?.tong_tien_mat ?? 0),
        chenhLech: Number(response?.chenh_lech_tien_mat || 0),
        cheDo: 'Chốt ca trực tiếp',
        trangThai: 'Đã khóa sổ (Hợp lệ)',
    }
}

export const mapShiftClosingToRecord = (row) => ({
    id: row.khoa_so_id,
    maKyKhoaSo: row.ma_khoa_so,
    ngayKhoaSo: formatClinicDateTimeVn(row.thoi_gian_dong_so),
    nguoiKhoaSo: row.ten_thu_ngan || 'Chưa rõ',
    tongThuDichVu:
        Number(row.tong_tien_mat_he_thong || 0) +
        Number(row.tong_chuyen_khoan_he_thong || 0) +
        Number(row.tong_the_pos_he_thong || 0),
    tongChi: 0,
    tonQuyCuoiNgay: Number(row.tien_mat_thuc_te || 0),
    chenhLech: Number(row.chenh_lech_tien_mat || 0),
    cheDo: row.ca_lam_viec === 'CHIEU' ? 'Chốt ca chiều' : 'Chốt ca sáng',
    trangThai: 'Đã khóa sổ (Hợp lệ)',
})

export const collectPatients = (vouchers, unbilledEncounters) => {
    const byCode = new Map()
    vouchers.forEach((voucher) => {
        if (voucher.maBN && !byCode.has(voucher.maBN)) {
            byCode.set(voucher.maBN, { id: voucher.maBN, maBN: voucher.maBN, hoTen: voucher.hoTenBN })
        }
    })
    unbilledEncounters.forEach((encounter) => {
        const code = encounter.benh_nhan?.mabn
        if (code && !byCode.has(code)) {
            byCode.set(code, { id: code, maBN: code, hoTen: encounter.benh_nhan?.ho_ten || 'Bệnh nhân' })
        }
    })
    return Array.from(byCode.values())
}

export const matchesVoucherSearch = (voucher, searchText) => {
    if (!searchText) return true
    const keyword = searchText.toLowerCase()
    return [voucher.maPhieu, voucher.maBN, voucher.hoTenBN, voucher.tenPhieu].some((field) =>
        field?.toLowerCase().includes(keyword)
    )
}

export const matchesVoucherStatus = (voucher, statusFilter) =>
    statusFilter === 'ALL' ||
    (statusFilter === 'PAID' && voucher.daThu) ||
    (statusFilter === 'PENDING' && !voucher.daThu)

export const patientGroupKeyOf = (voucher) =>
    (voucher.maBN ? voucher.maBN.trim() : '') || (voucher.hoTenBN ? voucher.hoTenBN.trim().toLowerCase() : '')
