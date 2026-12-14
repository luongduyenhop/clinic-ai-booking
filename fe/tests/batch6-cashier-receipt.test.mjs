import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
    buildInvoiceReceiptHtml,
    resolveReceiptAction,
} from '../src/utils/helpers/patientInvoiceReceipt.js'
import { mapInvoiceToVoucher, mapShiftClosingToRecord } from '../src/utils/helpers/cashierVoucherMappers.js'

const paidInvoice = {
    ma_hoa_don: 'HD-261214-AB12CD',
    trang_thai: 'da_thu',
    ngay_thanh_toan: '2026-12-14T02:30:00+00:00',
    tong_tien: 150000,
    mien_giam: 0,
    so_tien_phai_thu: 150000,
    thuc_thu: 150000,
    so_hoa_don_in: 'BL-2026-000042',
    phuong_thuc_thanh_toan: 'tien_mat',
    nguoi_thu: 'Nguyễn Thảo Vy',
    chi_tiet: [{ id: 1, ten_khoan_thu: 'Công khám', so_luong: 1, don_gia: 150000, thanh_tien: 150000 }],
}

test('patient receipt action depends on invoice status', () => {
    assert.equal(resolveReceiptAction({ trang_thai: 'da_thu' }), 'RECEIPT')
    assert.equal(resolveReceiptAction({ trang_thai: 'hoan_tien_mot_phan' }), 'RECEIPT')
    assert.equal(resolveReceiptAction({ trang_thai: 'chua_thu' }), 'STATEMENT')
    assert.equal(resolveReceiptAction({ trang_thai: 'da_huy' }), 'NONE')
})

test('paid patient receipt shows receipt number, method, time and collector', () => {
    const html = buildInvoiceReceiptHtml(paidInvoice)
    assert.ok(html.includes('BIÊN LAI VIỆN PHÍ ĐIỆN TỬ'))
    assert.ok(html.includes('BL-2026-000042'))
    assert.ok(html.includes('Tiền mặt'))
    assert.ok(html.includes('Nguyễn Thảo Vy'))
    assert.ok(html.includes('09:30:00 14/12/2026'))
    assert.ok(html.includes('Chưa bao gồm tiền thuốc'))
})

test('unpaid patient invoice prints a statement, never a receipt', () => {
    const html = buildInvoiceReceiptHtml({ ...paidInvoice, trang_thai: 'chua_thu', ngay_thanh_toan: null, thuc_thu: 0 })
    assert.ok(html.includes('BẢNG KÊ CHI PHÍ'))
    assert.equal(html.includes('BIÊN LAI VIỆN PHÍ ĐIỆN TỬ'), false)
    assert.equal(html.includes('Số biên lai'), false)
    assert.ok(html.includes('chưa phải biên lai'))
})

test('cashier voucher uses the real collector and receipt number once paid', () => {
    const paid = mapInvoiceToVoucher(
        {
            id: 7,
            ma_hoa_don: 'HD-261214-AB12CD',
            trang_thai: 'da_thu',
            thuc_thu: 150000,
            ngay_thanh_toan: '2026-12-14T02:30:00+00:00',
            so_hoa_don_in: 'BL-2026-000007',
            ten_thu_ngan: 'Cổng SePay',
            giao_dich: [{ ma_giao_dich: 'GD-1', nguon_tao_giao_dich: 'CONG_SEPAY' }],
        },
        'Người đang đăng nhập'
    )
    assert.equal(paid.nguoiThu, 'Cổng SePay')
    assert.equal(paid.soBienLai, 'BL-2026-000007')
    assert.equal(paid.giaoDich.length, 1)

    const pending = mapInvoiceToVoucher({ id: 8, ma_hoa_don: 'HD-2', trang_thai: 'chua_thu' }, 'Người đang đăng nhập')
    assert.equal(pending.nguoiThu, 'Người đang đăng nhập')
    assert.equal(pending.soBienLai, '')
})

test('shift closing history row maps from the API record', () => {
    const record = mapShiftClosingToRecord({
        khoa_so_id: 3,
        ma_khoa_so: 'KS-261214-ABC123',
        thoi_gian_dong_so: '2026-12-14T09:00:00+00:00',
        ca_lam_viec: 'CHIEU',
        ten_thu_ngan: 'Nguyễn Thảo Vy',
        tong_tien_mat_he_thong: 300000,
        tong_chuyen_khoan_he_thong: 150000,
        tong_the_pos_he_thong: 0,
        tien_mat_thuc_te: 300000,
        chenh_lech_tien_mat: 0,
    })
    assert.equal(record.maKyKhoaSo, 'KS-261214-ABC123')
    assert.equal(record.tongThuDichVu, 450000)
    assert.equal(record.nguoiKhoaSo, 'Nguyễn Thảo Vy')
    assert.equal(record.cheDo, 'Chốt ca chiều')
})

test('quick collect is cash-only and asks for confirmation; receipt has no hardcoded cashier', async () => {
    const [hookSrc, receiptSrc] = await Promise.all([
        readFile(new URL('../src/hooks/useCashierPageLogic.js', import.meta.url), 'utf8'),
        readFile(new URL('../src/components/common/ReceiptModal.jsx', import.meta.url), 'utf8'),
    ])
    const payAll = hookSrc.slice(hookSrc.indexOf('const handlePayAllForPatient'), hookSrc.indexOf('const handleAddLineItem'))
    assert.ok(payAll.includes('confirmQuickCashCollection'))
    assert.ok(payAll.includes("const method = 'tien_mat'"))
    assert.equal(payAll.includes('form?.hinhThuc'), false)
    assert.equal(receiptSrc.includes('Phạm Thu Trang'), false)
})
