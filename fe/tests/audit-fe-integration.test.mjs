import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
    mapCashierInvoiceToReception,
    mapCashierInvoiceList,
    toBackendPaymentMethod,
    computeCashDiff,
    resolveInvoicePatient,
} from '../src/utils/helpers/receptionInvoiceMapping.js'
import { isPlaceholderBankAccount } from '../src/utils/helpers/cashierInvoiceHelpers.js'
import { toFriendlyErrorMessage } from '../src/utils/helpers/clientErrorHelper.js'
import { canAccessPortalPath } from '../src/utils/route/portalAccess.js'

test('payment methods sent to /cashier/invoices/{id}/pay follow the backend whitelist', () => {
    assert.equal(toBackendPaymentMethod('CASH'), 'tien_mat')
    assert.equal(toBackendPaymentMethod('VIETQR'), 'chuyen_khoan')
    assert.equal(toBackendPaymentMethod('card'), 'the_pos')
    assert.equal(toBackendPaymentMethod('EWALLET'), 'vi_dien_tu')
    assert.equal(toBackendPaymentMethod(undefined), 'tien_mat')
    assert.equal(toBackendPaymentMethod('TIEN_AO'), 'tien_mat')
})

test('cashier invoice from the API maps to the reception administration shape', () => {
    const mapped = mapCashierInvoiceToReception({
        id: 12,
        ma_hoa_don: 'HD-261130-ABC123',
        luot_kham_id: 7,
        benh_nhan: { mabn: 'BN-1', ho_ten: 'Nguyễn A', so_dien_thoai: '0912000000' },
        tong_tien: '300000.00',
        mien_giam: '0.00',
        thuc_thu: '300000.00',
        trang_thai: 'hoan_tien_mot_phan',
        created_at: '2026-11-30T03:00:00Z',
        cac_khoan_thu: [{ ten_khoan_thu: 'Công khám', thanh_tien: '300000.00' }],
    })
    assert.equal(mapped.invoiceCode, 'HD-261130-ABC123')
    assert.equal(mapped.amountToPay, 300000)
    assert.equal(mapped.status, 'PARTIALLY_REFUNDED')
    assert.equal(mapped.backendStatus, 'hoan_tien_mot_phan')
    assert.deepEqual(mapped.services, [{ name: 'Công khám', price: 300000 }])
    assert.equal(resolveInvoicePatient(mapped, []).fullName, 'Nguyễn A')
    assert.equal(mapCashierInvoiceList({ items: [{ id: 1, trang_thai: 'chua_thu' }], total: 1 })[0].status, 'UNPAID')
    assert.deepEqual(mapCashierInvoiceList(null), [])
})

test('close-shift cash difference uses the system net cash when nothing is typed', () => {
    assert.equal(computeCashDiff(300000, null), 0)
    assert.equal(computeCashDiff(300000, 250000), -50000)
    assert.equal(computeCashDiff('300000.00', '300500'), 500)
})

test('placeholder bank account never renders a payable QR', () => {
    assert.equal(isPlaceholderBankAccount('0901234567'), true)
    assert.equal(isPlaceholderBankAccount(''), true)
    assert.equal(isPlaceholderBankAccount('1903123456789'), false)
})

test('422 validation errors surface the offending field instead of a generic message', () => {
    const err = {
        response: {
            status: 422,
            data: {
                message: 'Dữ liệu đầu vào không hợp lệ',
                errors: [{ field: 'body -> so_tien_khach_tra', detail: 'Field required' }],
            },
        },
    }
    assert.equal(toFriendlyErrorMessage(err, 'x'), 'Dữ liệu đầu vào không hợp lệ: so_tien_khach_tra - Field required')
    const conflict = { response: { status: 409, data: { message: 'Hóa đơn đã được thanh toán trước đó!' } } }
    assert.equal(toFriendlyErrorMessage(conflict, 'x'), 'Hóa đơn đã được thanh toán trước đó!')
})

test('cashier navigation never offers reception pages the backend forbids for thu_ngan', () => {
    assert.equal(canAccessPortalPath('THU_NGAN', '/reception/administration'), true)
    assert.equal(canAccessPortalPath('THU_NGAN', '/reception/appointments'), false)
    assert.equal(canAccessPortalPath('LE_TAN', '/reception/appointments'), true)
})
