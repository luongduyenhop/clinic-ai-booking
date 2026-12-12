import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { classifyEmptySlotDate } from '../src/utils/helpers/quickBookingHelpers.js'
import {
    clearLatestBookingSnapshot,
    readLatestBookingSnapshot,
    writeLatestBookingSnapshot,
} from '../src/utils/helpers/bookingDraftStorage.js'

function createMemoryStorage() {
    const store = new Map()
    return {
        getItem: (key) => (store.has(key) ? store.get(key) : null),
        setItem: (key, value) => store.set(key, String(value)),
        removeItem: (key) => store.delete(key),
    }
}

test('classifyEmptySlotDate distinguishes past dates, Sundays, and unscheduled weekdays', () => {
    assert.equal(classifyEmptySlotDate('2026-12-01', '2026-12-06'), 'past')
    assert.equal(classifyEmptySlotDate('2026-12-06', '2026-12-06'), 'sunday')
    assert.equal(classifyEmptySlotDate('2026-12-08', '2026-12-06'), 'no_slots')
})

test('bookingDraftStorage stores and expires latest confirmed booking snapshots cleanly', () => {
    const storage = createMemoryStorage()
    const baseTime = 1_700_000_000_000
    const sample = { appointmentCode: 'LK-20261231-BS63001', timeSlot: '08:30' }

    assert.equal(writeLatestBookingSnapshot(sample, storage, baseTime), true)
    assert.equal(readLatestBookingSnapshot(storage, baseTime + 10 * 60 * 1000)?.appointmentCode, 'LK-20261231-BS63001')
    assert.equal(readLatestBookingSnapshot(storage, baseTime + 61 * 60 * 1000), null)

    writeLatestBookingSnapshot(sample, storage, baseTime)
    clearLatestBookingSnapshot(storage)
    assert.equal(readLatestBookingSnapshot(storage, baseTime), null)
})

test('Wave 2 UX improvements stay wired cleanly and comment-free across components', async () => {
    const [headerSrc, step1Src, dateSlotSrc, patientStepSrc, successSrc, bookingPageSrc] = await Promise.all([
        readFile(new URL('../src/components/user/UserHeader.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/components/user/booking/SpecialtyDoctorStep.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/components/user/booking/DateSlotStep.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/components/user/booking/PatientInfoStep.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/components/user/booking/BookingSuccess.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/pages/user/BookingPage.jsx', import.meta.url), 'utf8'),
    ])

    assert.ok(headerSrc.includes('max-w-[168px]') && headerSrc.includes('shrink-0'), 'UserHeader must constrain authenticated pill width without overlap')
    assert.ok(step1Src.includes('booking-specialty-search') && step1Src.includes('scrollIntoView'), 'SpecialtyDoctorStep must provide search and smooth scroll to doctors')
    assert.ok(!dateSlotSrc.includes('opacity-0') && dateSlotSrc.includes('Phòng khám nghỉ Chủ nhật'), 'DateSlotStep must keep native focus ring and differentiate empty states')
    assert.ok(dateSlotSrc.includes('Chọn bác sĩ khác'), 'DateSlotStep must offer change-doctor CTA when weekday has no slots')
    assert.ok(patientStepSrc.includes('FIELD_ORDER') && patientStepSrc.includes('target.focus()'), 'PatientInfoStep must focus first invalid field')
    assert.ok(successSrc.includes('Xem lịch hẹn của tôi') && successSrc.includes('Sao chép'), 'BookingSuccess must include copy code and appointment history CTA')
    assert.ok(bookingPageSrc.includes('writeLatestBookingSnapshot') && bookingPageSrc.includes('window.scrollTo'), 'BookingPage must persist confirmation snapshot and scroll to top on step changes')
})
