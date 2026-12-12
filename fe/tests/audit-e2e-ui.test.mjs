import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
    installMessageDedupe,
    markErrorNotified,
    wasErrorRecentlyNotified,
} from '../src/utils/helpers/errorNotificationDedupe.js'
import { getPatientCancelState, PATIENT_CANCEL_MIN_HOURS } from '../src/utils/helpers/patientAppointmentHelpers.js'

test('antd message.error is skipped when the interceptor already toasted the same text', () => {
    const shown = []
    const api = { error: (c) => shown.push(['error', c]), warning: (c) => shown.push(['warning', c]), success: (c) => shown.push(['success', c]) }
    installMessageDedupe(api)
    installMessageDedupe(api)
    markErrorNotified('Bệnh nhân với số điện thoại 0977123456 đã tồn tại')
    api.error('Bệnh nhân với số điện thoại 0977123456 đã tồn tại')
    api.error({ content: 'Bệnh nhân với số điện thoại 0977123456 đã tồn tại' })
    api.error('Lỗi khác chưa được toast')
    api.success('Thành công')
    assert.deepEqual(shown, [['error', 'Lỗi khác chưa được toast'], ['success', 'Thành công']])
    assert.equal(wasErrorRecentlyNotified(''), false)
})

test('dedupe window expires so a repeated user action still shows its error later', () => {
    markErrorNotified('Hết hạn')
    assert.equal(wasErrorRecentlyNotified('Hết hạn', 60000), true)
    assert.equal(wasErrorRecentlyNotified('Hết hạn', -1), false)
})

test('patients can cancel online only for pending/confirmed bookings at least 2 hours ahead', () => {
    const now = new Date('2026-12-01T01:00:00+07:00')
    const base = { realId: 9, appointmentDate: '2026-12-01', status: 'CONFIRMED' }
    assert.equal(PATIENT_CANCEL_MIN_HOURS, 2)
    assert.deepEqual(getPatientCancelState({ ...base, timeSlot: '09:30' }, now), { visible: true, allowed: true, reason: '' })
    const soon = getPatientCancelState({ ...base, timeSlot: '02:30' }, now)
    assert.equal(soon.visible, true)
    assert.equal(soon.allowed, false)
    assert.match(soon.reason, /2 tiếng/)
    assert.equal(getPatientCancelState({ ...base, timeSlot: '00:30' }, now).allowed, false)
    assert.equal(getPatientCancelState({ ...base, status: 'CANCELLED', timeSlot: '09:30' }, now).visible, false)
    assert.equal(getPatientCancelState({ ...base, realId: null, timeSlot: '09:30' }, now).visible, false)
})
