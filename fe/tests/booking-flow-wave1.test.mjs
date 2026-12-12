import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
    findBookableSpecialtyMatch,
    resolveBookingPrefill,
    resolveSafeRedirectTarget,
} from '../src/utils/helpers/quickBookingHelpers.js'
import {
    clearBookingDraft,
    readBookingDraft,
    writeBookingDraft,
} from '../src/utils/helpers/bookingDraftStorage.js'

function createMemoryStorage() {
    const store = new Map()
    return {
        getItem: (key) => (store.has(key) ? store.get(key) : null),
        setItem: (key, value) => store.set(key, String(value)),
        removeItem: (key) => store.delete(key),
    }
}

test('findBookableSpecialtyMatch redirects empty AI specialty to active same-name specialty with doctors', () => {
    const specialties = [
        { id: '23', name: 'Tai Mũi Họng', doctorCount: 0 },
        { id: '4', name: 'Khoa Tai Mũi Họng', doctorCount: 2 },
        { id: '1', name: 'Khoa Nội tổng quát', doctorCount: 9 },
    ]
    const matched = findBookableSpecialtyMatch(specialties, {
        specialtyId: '23',
        specialtyName: 'Tai Mũi Họng',
    })
    assert.equal(matched?.id, '4')
    assert.equal(matched?.name, 'Khoa Tai Mũi Họng')
})

test('resolveBookingPrefill resolves doctor and slot into Step 2 when date is future', () => {
    const specialties = [{ id: '4', name: 'Khoa Tai Mũi Họng', doctorCount: 1 }]
    const doctors = [{ id: '12', specialtyId: '4', name: 'BS.CKI Trần A' }]
    const result = resolveBookingPrefill({
        specialties,
        doctors,
        requestedSpecialty: '4',
        requestedDoctor: '12',
        requestedDate: '2026-12-31',
        requestedSlot: '08:30',
        todayIso: '2026-12-06',
    })
    assert.equal(result.initialStep, 2)
    assert.deepEqual(result.booking, {
        specialtyId: '4',
        doctorId: '12',
        appointmentDate: '2026-12-31',
        timeSlot: '08:30',
    })
})

test('resolveSafeRedirectTarget allows internal paths and blocks external or protocol-relative redirects', () => {
    assert.equal(resolveSafeRedirectTarget('/dat-lich?step=3', null, '/benh-nhan'), '/dat-lich?step=3')
    assert.equal(
        resolveSafeRedirectTarget('', { pathname: '/dat-lich', search: '?step=2' }, '/benh-nhan'),
        '/dat-lich?step=2'
    )
    assert.equal(resolveSafeRedirectTarget('//evil.example/phish', null, '/benh-nhan'), '/benh-nhan')
    assert.equal(resolveSafeRedirectTarget('https://evil.example', null, '/benh-nhan'), '/benh-nhan')
})

test('bookingDraftStorage persists, expires after 30 minutes, and clears cleanly', () => {
    const storage = createMemoryStorage()
    const baseTime = 1_700_000_000_000
    writeBookingDraft(
        {
            booking: { specialtyId: '1', doctorId: '63', appointmentDate: '2026-12-31', timeSlot: '08:30' },
            step: 3,
            reason: 'Đau đầu nhẹ',
        },
        storage,
        baseTime
    )
    const restored = readBookingDraft(storage, baseTime + 5 * 60 * 1000)
    assert.equal(restored?.step, 3)
    assert.equal(restored?.booking?.timeSlot, '08:30')
    assert.equal(restored?.reason, 'Đau đầu nhẹ')

    assert.equal(readBookingDraft(storage, baseTime + 31 * 60 * 1000), null)

    writeBookingDraft({ step: 2 }, storage, baseTime)
    clearBookingDraft(storage)
    assert.equal(readBookingDraft(storage, baseTime), null)
})

test('MedicalCatalogService, SpecialtyDoctorStep, and BookingPage guardrails hold for Wave 1 fixes', async () => {
    const [catalogSrc, stepSrc, cssSrc, bookingSrc, patientStepSrc, loginSrc] = await Promise.all([
        readFile(new URL('../src/services/user/MedicalCatalogService.js', import.meta.url), 'utf8'),
        readFile(new URL('../src/components/user/booking/SpecialtyDoctorStep.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/index.css', import.meta.url), 'utf8'),
        readFile(new URL('../src/pages/user/BookingPage.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/components/user/booking/PatientInfoStep.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/pages/user/LoginPage.jsx', import.meta.url), 'utf8'),
    ])

    assert.ok(catalogSrc.includes('meta?.total_pages'), 'MedicalCatalogService must iterate beyond page 1')
    assert.ok(catalogSrc.includes('countsBySpecialty'), 'useMedicalCatalog must sync doctorCount from full doctor list')
    assert.ok(stepSrc.includes('grid-cols-1') && stepSrc.includes('min-w-0 max-w-full overflow-hidden'), 'SpecialtyDoctorStep must constrain mobile doctor cards')
    assert.ok(/\.clinic-choice\s*\{[\s\S]*min-width:\s*0;/.test(cssSrc), '.clinic-choice must set min-width: 0')
    assert.ok(!bookingSrc.includes('//') && !bookingSrc.includes('/*'), 'BookingPage must stay comment-free')
    assert.ok(bookingSrc.includes('goToStep') && bookingSrc.includes('readBookingDraft'), 'BookingPage must sync step URL and restore draft')
    assert.ok(patientStepSrc.includes('redirect=%2Fdat-lich%3Fstep%3D3'), 'Guest login CTA must redirect back to Booking Step 3')
    assert.ok(loginSrc.includes('resolveSafeRedirectTarget'), 'LoginPage must honor safe redirect targets')
})
