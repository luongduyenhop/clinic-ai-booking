import test from 'node:test'
import assert from 'node:assert/strict'
import {
    doesAppointmentMatchPatient,
    getAppointmentStatusMeta,
    isEligibleCheckInAppointment,
    isWaitlistQuotaError,
    normalizePatient,
} from '../src/utils/helpers/checkInHelpers.js'

test('normalizePatient maps Vietnamese snake_case and camelCase fields', () => {
    const normalized = normalizePatient({
        id: 12,
        ho_ten: 'Trần Văn An',
        so_dien_thoai: '0912345678',
        ma_dinh_danh_y_te: 'BN-0012',
        gioi_tinh: 'Nam',
        diem_tin_nhiem: 95,
        is_blocked_booking: 1,
    })

    assert.equal(normalized.id, 12)
    assert.equal(normalized.fullName, 'Trần Văn An')
    assert.equal(normalized.phone, '0912345678')
    assert.equal(normalized.patientCode, 'BN-0012')
    assert.equal(normalized.gender, 'Nam')
    assert.equal(normalized.bloodType, '')
    assert.equal(normalizePatient({ id: 13, nhom_mau: 'A+' }).bloodType, 'A+')
    assert.equal(normalized.creditScore, 95)
    assert.equal(normalized.isBlockedBooking, true)
    assert.equal(normalizePatient(null), null)
})

test('getAppointmentStatusMeta distinguishes checked-in, no-show, cancelled, and waiting states', () => {
    const checkedIn = getAppointmentStatusMeta({ trang_thai: 'da_tiep_nhan', so_thu_tu_kham: 5 })
    assert.equal(checkedIn.type, 'CHECKED_IN')
    assert.equal(checkedIn.label, 'Đã check-in (#05)')
    assert.equal(checkedIn.canCheckIn, false)

    const noShow = getAppointmentStatusMeta({ status: 'NO_SHOW' })
    assert.equal(noShow.type, 'NO_SHOW')
    assert.equal(noShow.canCheckIn, false)

    const cancelled = getAppointmentStatusMeta({ trang_thai_lich: 'da_huy' })
    assert.equal(cancelled.type, 'CANCELLED')
    assert.equal(cancelled.canCheckIn, false)

    const waiting = getAppointmentStatusMeta({ trang_thai: 'da_xac_nhan' })
    assert.equal(waiting.type, 'WAITING_CHECK_IN')
    assert.equal(waiting.canCheckIn, true)
})

test('doesAppointmentMatchPatient and isEligibleCheckInAppointment filter correctly', () => {
    const patient = { id: 42, phone: '0988777666', patientCode: 'BN-042' }

    assert.equal(doesAppointmentMatchPatient({ benh_nhan_id: 42 }, patient), true)
    assert.equal(doesAppointmentMatchPatient({ so_dien_thoai: '0988777666' }, patient), true)
    assert.equal(doesAppointmentMatchPatient({ benh_nhan_id: 99, so_dien_thoai: '0900000000' }, patient), false)

    assert.equal(isEligibleCheckInAppointment({ trang_thai: 'da_xac_nhan' }), true)
    assert.equal(isEligibleCheckInAppointment({ trang_thai: 'da_xac_nhan', da_check_in: true }), false)
    assert.equal(isEligibleCheckInAppointment({ trang_thai: 'da_kham' }), false)
})

test('isWaitlistQuotaError detects Vietnamese quota/waitlist errors and 409 conflicts', () => {
    assert.deepEqual(isWaitlistQuotaError('Bác sĩ đã hết lượt tiếp nhận trong ca'), {
        errMsg: 'Bác sĩ đã hết lượt tiếp nhận trong ca',
        isFull: true,
    })
    assert.deepEqual(isWaitlistQuotaError({ message: 'HTTP 409 Conflict' }), {
        errMsg: 'HTTP 409 Conflict',
        isFull: true,
    })
    assert.deepEqual(isWaitlistQuotaError('Lỗi kết nối mạng'), {
        errMsg: 'Lỗi kết nối mạng',
        isFull: false,
    })
})
