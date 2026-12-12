import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildCompactTransferContent, formatClinicDateTimeVn, formatCountdownSeconds, groupVouchersByPatient, parseClinicTimestamp, resolveCheckoutQrAmount, resolveQrDisplayInvoiceCode } from '../src/utils/helpers/cashierInvoiceHelpers.js'
import {
    SUPPORTED_VIETQR_BANKS,
    resolveSepayBankCode,
    resolveVietQrBankBin,
    validateBankQrConfig,
} from '../src/utils/constants/paymentConfig.js'
import { mapUnbilledEncounterToVoucher } from '../src/utils/helpers/cashierVoucherMappers.js'

test('resolveCheckoutQrAmount never yields 0 for unpaid invoices with tong_tien > 0', () => {
    assert.equal(
        resolveCheckoutQrAmount({
            id: 18,
            maPhieu: 'HD-261205-E5A05D',
            trang_thai: 'chua_thu',
            thuc_thu: 0,
            tong_tien: 150000,
        }),
        150000
    )

    assert.equal(
        resolveCheckoutQrAmount(
            { id: 18, thuc_thu: 0 },
            { id: 18, tongTien: 350000, daThu: false }
        ),
        350000
    )

    assert.equal(
        resolveCheckoutQrAmount({
            id: 16,
            trang_thai: 'da_thu',
            thuc_thu: 550000,
            tong_tien: 550000,
        }),
        550000
    )
})

test('parseClinicTimestamp and formatClinicDateTimeVn render GMT+7 Vietnam time reliably', () => {
    assert.equal(formatClinicDateTimeVn('2026-12-06T11:21:49Z'), '18:21:49 06/12/2026')
    assert.equal(formatClinicDateTimeVn('2026-12-06 11:21:49'), '18:21:49 06/12/2026')
    assert.equal(formatClinicDateTimeVn('bad-timestamp'), '')
    assert.equal(parseClinicTimestamp(''), null)
})

test('resolveQrDisplayInvoiceCode, buildCompactTransferContent and formatCountdownSeconds format cleanly', () => {
    assert.equal(
        resolveQrDisplayInvoiceCode({ id: 18, maPhieu: 'HD-261205-E5A05D' }),
        'HD-261205-E5A05D'
    )
    assert.equal(
        resolveQrDisplayInvoiceCode({ invoiceId: 23, maPhieu: 'DỰ KIẾN LẬP HÓA ĐƠN' }),
        'HD-23'
    )

    const memo = buildCompactTransferContent({
        id: 23,
        maPhieu: 'HD-261205-C6367C',
        maBN: 'BN-TEST-bn_a-ffa100b3',
    })
    assert.ok(memo.length <= 40, `Transfer memo exceeded 40 chars: ${memo}`)
    assert.match(memo, /^CLINIC HD261205C6367C/)

    const combinedMemo = buildCompactTransferContent({
        isCombined: true,
        maBN: 'BN-TEST-bn_a-ffa100b3',
    })
    assert.equal(combinedMemo, 'CLINIC GOP TBNAFFA100B3')

    assert.equal(formatCountdownSeconds(900), '15:00')
    assert.equal(formatCountdownSeconds(65), '01:05')
    assert.equal(formatCountdownSeconds(-5), '00:00')
})

test('Cashier checkout redesign enforces P0/P1 safety fixes and removes raw env leaks', async () => {
    const [hookSrc, qrSrc, formSrc, receiptSrc, pageSrc, groupsSrc, mappersSrc, closingSrc] = await Promise.all([
        readFile(new URL('../src/hooks/useCashierPageLogic.js', import.meta.url), 'utf8'),
        readFile(new URL('../src/components/common/VietQrModal.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/components/cashier/VoucherEditorForm.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/components/common/ReceiptModal.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/pages/admin/CashierManagementPage.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/components/cashier/PatientVoucherGroups.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/utils/helpers/cashierVoucherMappers.js', import.meta.url), 'utf8'),
        readFile(new URL('../src/components/cashier/CashierClosingTab.jsx', import.meta.url), 'utf8'),
    ])

    assert.ok(hookSrc.includes('resolveCheckoutQrAmount'), 'useCashierPageLogic must resolve payable QR amount')
    assert.ok(hookSrc.includes('submitLockRef'), 'useCashierPageLogic must enforce submitLockRef concurrency guard')
    assert.ok(hookSrc.includes('useSearchParams'), 'useCashierPageLogic must sync invoiceId and modal=qr in URL')

    assert.ok(!qrSrc.includes('VITE_SEPAY_ACCOUNT_NUMBER'), 'VietQrModal must not leak env var names')
    assert.ok(!qrSrc.includes('Thẻ POS') && !qrSrc.includes('thẻ POS'), 'VietQrModal must not mention unsupported POS cards')
    assert.ok(qrSrc.includes('onSwitchToCash'), 'VietQrModal must offer Cash fallback')
    assert.ok(qrSrc.includes('formatCountdownSeconds'), 'VietQrModal must show session countdown')

    assert.ok(!mappersSrc.includes("{ value: 'Thẻ POS'"), 'PAYMENT_METHOD_OPTIONS must exclude unused POS option')
    assert.ok(!formSrc.includes('Thẻ POS'), 'VoucherEditorForm must not show unsupported POS card method')
    assert.ok(!formSrc.includes('Chưa thu, chỉ lập hóa đơn'), 'VoucherEditorForm must replace inverted checkbox copy')
    assert.ok(!formSrc.includes('Chế độ xử lý'), 'VoucherEditorForm must remove redundant mode selector block')
    assert.ok(formSrc.includes('Ghi chú thu ngân'), 'VoucherEditorForm must provide editable cashier note input')
    assert.ok(formSrc.includes('Thanh toán thành công'), 'VoucherEditorForm must show post-payment completion card')

    assert.ok(receiptSrc.includes('max-h-[92vh]') && receiptSrc.includes('formatClinicDateTimeVn'), 'ReceiptModal must fit viewport and show VN time')
    assert.ok(pageSrc.includes('lg:h-[calc(100vh-132px)]') && pageSrc.includes('ConfirmCancelInvoiceModal'), 'CashierManagementPage must fix mobile scroll container and confirm cancels')
    assert.ok(!pageSrc.includes('<UnbilledEncounterList'), 'CashierManagementPage must unify unbilled encounters into the patient queue')
    assert.ok(!pageSrc.includes('Phiếu mới'), 'CashierManagementPage must replace manual Phiếu mới button with auto-sync queue')
    assert.ok(!groupsSrc.includes('role="button"'), 'PatientVoucherGroups must not nest buttons inside role=button')
    assert.ok(groupsSrc.includes('Thu nhanh') && groupsSrc.includes('Thu gộp'), 'PatientVoucherGroups must distinguish Thu nhanh vs Thu gộp')
    assert.ok(closingSrc.includes('EmptyState'), 'CashierClosingTab must show empty state when no shift closings exist')
})

test('mapUnbilledEncounterToVoucher and groupVouchersByPatient unify new encounters with patient history and prioritize unpaid groups', () => {
    const paidPatientVoucher = {
        id: 10,
        invoiceId: 10,
        luotKhamId: 10,
        maPhieu: 'HD-PAID-10',
        maBN: 'BN-PAID',
        hoTenBN: 'Nguyễn Đã Thu',
        tongTien: 200000,
        daThu: true,
    }
    const existingPaidForSamePatient = {
        id: 16,
        invoiceId: 16,
        luotKhamId: 18,
        maPhieu: 'HD-261205-FA8FCA',
        maBN: 'BN-888',
        hoTenBN: 'Test BN 888',
        tongTien: 550000,
        daThu: true,
    }
    const newlyIncurredEncounter = mapUnbilledEncounterToVoucher(
        {
            luot_kham_id: 17,
            ma_kcb: 'KCB-000017',
            so_chi_dinh: 2,
            tam_tinh: 350000,
            thoi_gian_bat_dau: '2026-12-06T12:00:00Z',
            benh_nhan: {
                mabn: 'BN-888',
                ho_ten: 'Test BN 888',
                so_dien_thoai: '0909111222',
            },
        },
        'Thu ngân A'
    )

    const groups = groupVouchersByPatient([
        paidPatientVoucher,
        existingPaidForSamePatient,
        newlyIncurredEncounter,
    ])

    assert.equal(groups.length, 2)
    assert.equal(groups[0].maBN, 'BN-888')
    assert.equal(groups[0].unpaidCount, 1)
    assert.equal(groups[0].paidCount, 1)
    assert.equal(groups[0].unpaidAmount, 350000)
    assert.equal(groups[0].totalAmount, 900000)
    assert.equal(groups[0].vouchers[0].isUnbilledEncounter, true)
    assert.equal(groups[0].vouchers[0].trangThai, 'chua_lap_phieu')
    assert.equal(groups[1].maBN, 'BN-PAID')
})

test('resolveVietQrBankBin derives accurate NAPAS BINs, never defaults unknown banks to MBBank, and validates mismatches & combined QR', async () => {
    const expectedPairs = [
        ['Vietcombank - CN Ha Noi', '970436', 'Vietcombank'],
        ['VietinBank', '970415', 'VietinBank'],
        ['BIDV', '970418', 'BIDV'],
        ['Agribank', '970405', 'Agribank'],
        ['MBBank', '970422', 'MBBank'],
        ['Techcombank', '970407', 'Techcombank'],
        ['ACB', '970416', 'ACB'],
        ['VPBank', '970432', 'VPBank'],
        ['TPBank', '970423', 'TPBank'],
        ['Sacombank', '970403', 'Sacombank'],
        ['HDBank', '970437', 'HDBank'],
        ['VIB', '970441', 'VIB'],
        ['OCB', '970448', 'OCB'],
        ['MSB', '970426', 'MSB'],
        ['SHB', '970443', 'SHB'],
        ['Eximbank', '970431', 'Eximbank'],
        ['SeABank', '970440', 'SeABank'],
        ['NamABank', '970428', 'NamABank'],
        ['LPBank', '970449', 'LPBank'],
        ['BVBank', '970454', 'BVBank'],
        ['CAKE by VPBank', '546034', 'CAKE'],
        ['Timo by BVBank', '963388', 'TIMO'],
    ]
    assert.equal(SUPPORTED_VIETQR_BANKS.length, expectedPairs.length)
    for (const [name, bin, code] of expectedPairs) {
        assert.equal(resolveVietQrBankBin(name), bin, `Wrong BIN for ${name}`)
        assert.equal(resolveSepayBankCode(name), code, `Wrong SePay code for ${name}`)
    }

    assert.equal(resolveVietQrBankBin('UnknownBankXYZ'), '')
    assert.equal(resolveSepayBankCode('UnknownBankXYZ'), '')

    const unknownCheck = validateBankQrConfig({ bankName: 'UnknownBankXYZ', accountNumber: '1234567890' })
    assert.equal(unknownCheck.isValid, false)
    assert.equal(unknownCheck.reason, 'UNSUPPORTED_BANK')

    const mismatchCheck = validateBankQrConfig({ bankName: 'Vietcombank', bankBin: '970422', accountNumber: '1234567890' })
    assert.equal(mismatchCheck.isValid, false)
    assert.equal(mismatchCheck.reason, 'BANK_BIN_MISMATCH')

    const placeholderCheck = validateBankQrConfig({ bankName: 'MBBank', bankBin: '970422', accountNumber: '0901234567' })
    assert.equal(placeholderCheck.isValid, false)
    assert.equal(placeholderCheck.reason, 'PLACEHOLDER_OR_MISSING_ACCOUNT')

    const validCheck = validateBankQrConfig({ bankName: 'Vietcombank', accountNumber: '1029384756' })
    assert.equal(validCheck.isValid, true)
    assert.equal(validCheck.effectiveBankBin, '970436')
    assert.equal(validCheck.effectiveSepayCode, 'Vietcombank')

    const qrSrc = await readFile(new URL('../src/components/common/VietQrModal.jsx', import.meta.url), 'utf8')
    assert.ok(qrSrc.includes('resolveVietQrBankBin'), 'VietQrModal must derive effective bankBin from bankName')
    assert.ok(qrSrc.includes('validateBankQrConfig'), 'VietQrModal must validate bank configuration before rendering QR')
    assert.ok(qrSrc.includes('Thu gộp nhiều hóa đơn — Cần đối soát thủ công'), 'VietQrModal must disclose manual reconciliation for combined invoices')
    assert.ok(!qrSrc.includes('Đã đối soát thông tin chuyển khoản'), 'VietQrModal must not fake-confirm payment without backend handler')
})
