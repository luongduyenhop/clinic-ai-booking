import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
    buildInvoiceReceiptHtml,
    escapeReceiptHtml,
    formatInvoiceAmount,
    formatInvoiceDateVn,
} from '../src/utils/helpers/patientInvoiceReceipt.js'

test('formatInvoiceAmount renders 0đ cleanly instead of fee waiver wording', () => {
    assert.equal(formatInvoiceAmount(0), '0đ')
    assert.equal(formatInvoiceAmount(null), '0đ')
    assert.equal(formatInvoiceAmount(150000), '150.000đ')
})

test('formatInvoiceDateVn formats ISO dates to DD/MM/YYYY and handles empty values', () => {
    assert.equal(formatInvoiceDateVn('2026-11-07T10:25:00'), '07/11/2026')
    assert.equal(formatInvoiceDateVn('2026-11-07'), '07/11/2026')
    assert.equal(formatInvoiceDateVn(null), 'Chưa thanh toán')
    assert.equal(formatInvoiceDateVn(''), 'Chưa thanh toán')
})

test('escapeReceiptHtml escapes unsafe HTML entities cleanly', () => {
    const escaped = escapeReceiptHtml('<script>alert("x&y")</script>')
    assert.equal(escaped.includes('<script>'), false)
    assert.ok(escaped.includes('&lt;script&gt;alert(&quot;x&amp;y&quot;)&lt;/script&gt;'))
})

test('buildInvoiceReceiptHtml renders invoice code, Vietnamese date, and itemized lines or fallback', () => {
    const detailedHtml = buildInvoiceReceiptHtml({
        ma_hoa_don: 'HD-PT260922003',
        trang_thai: 'da_thu',
        ngay_thanh_toan: '2026-11-07T09:15:00',
        tong_tien: 350000,
        mien_giam: 50000,
        so_tien_phai_thu: 300000,
        thuc_thu: 300000,
        chi_tiet: [
            {
                id: 1,
                ten_khoan_thu: 'Khám chuyên khoa Tim mạch <ưu tiên>',
                so_luong: 1,
                don_gia: 200000,
                thanh_tien: 200000,
            },
            {
                id: 2,
                ten_khoan_thu: 'Điện tâm đồ ECG',
                so_luong: 1,
                don_gia: 150000,
                thanh_tien: 150000,
            },
        ],
    })

    assert.ok(detailedHtml.includes('HD-PT260922003'))
    assert.ok(detailedHtml.includes('07/11/2026'))
    assert.ok(detailedHtml.includes('Khám chuyên khoa Tim mạch &lt;ưu tiên&gt;'))
    assert.ok(detailedHtml.includes('Điện tâm đồ ECG'))

    const fallbackHtml = buildInvoiceReceiptHtml({
        ma_hoa_don: 'HD-PT260922001',
        trang_thai: 'cho_thu',
        ngay_thanh_toan: null,
        so_tien_phai_thu: 180000,
        thuc_thu: 0,
        chi_tiet: [],
    })

    assert.ok(fallbackHtml.includes('HD-PT260922001'))
    assert.ok(fallbackHtml.includes('Chưa thanh toán'))
    assert.ok(fallbackHtml.includes('Dịch vụ khám và viện phí theo đợt khám'))
})

test('Wave 3 UX fixes stay wired cleanly and preserve guardrails across modified files', async () => {
    const [
        appointmentsSrc,
        billingSrc,
        receiptSrc,
        loadingSrc,
        progressSrc,
        appSrc,
    ] = await Promise.all([
        readFile(new URL('../src/pages/user/patient/PatientAppointmentsPage.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/pages/user/PatientBillingPage.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/utils/helpers/patientInvoiceReceipt.js', import.meta.url), 'utf8'),
        readFile(new URL('../src/components/loading/Loading.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/components/loading/RouteProgressBar.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/App.jsx', import.meta.url), 'utf8'),
    ])

    assert.ok(appointmentsSrc.includes('htmlFor="cancel-appointment-reason"'))
    assert.ok(appointmentsSrc.includes('id="cancel-appointment-reason"'))
    assert.ok(appointmentsSrc.includes('tối thiểu 5 ký tự'))
    assert.ok(appointmentsSrc.includes('/255'))

    const headerIdx = billingSrc.indexOf('<PatientPageHeader')
    const loadingIdx = billingSrc.indexOf('{loading ?')
    const errorIdx = billingSrc.indexOf('error ?')
    assert.ok(headerIdx > 0 && loadingIdx > headerIdx && errorIdx > headerIdx)
    assert.ok(billingSrc.includes('whitespace-nowrap'))
    assert.ok(billingSrc.includes('Xem chi tiết'))
    assert.ok(billingSrc.includes('In / Tải biên lai'))

    assert.ok(appSrc.includes('<Suspense fallback={<Loading forceVisible />}>'))
    assert.ok(appSrc.includes('<RouteProgressBar pathname={pathname} />'))
    assert.ok(loadingSrc.includes('forceVisible = false'))
    assert.ok(loadingSrc.includes('clinic-route-bar-indicator'))
    assert.ok(progressSrc.includes('role="progressbar"'))

    const allSources = [appointmentsSrc, billingSrc, receiptSrc, loadingSrc, progressSrc, appSrc]
    for (const src of allSources) {
        assert.equal(src.includes('\u002F\u002F'), false)
        assert.equal(src.includes('\u002F*'), false)
        assert.equal(src.includes('animate-pulse'), false)
    }
})
