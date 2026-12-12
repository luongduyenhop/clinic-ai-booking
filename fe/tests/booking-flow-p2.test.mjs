import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
    clearMedicalCatalogCache,
    loadSharedMedicalCatalog,
} from '../src/utils/helpers/medicalCatalogCache.js'

test('loadSharedMedicalCatalog deduplicates concurrent requests and caches synced counts', async () => {
    clearMedicalCatalogCache()
    let specialtiesCalls = 0
    let doctorsCalls = 0
    const fakeCatalogApi = {
        getSpecialties: async () => {
            specialtiesCalls += 1
            return [
                { id: '1', name: 'Nội tổng quát', doctorCount: 0 },
                { id: '2', name: 'Mắt', doctorCount: 0 },
            ]
        },
        getDoctors: async () => {
            doctorsCalls += 1
            return [
                { id: '11', name: 'BS An', specialtyId: '1' },
                { id: '12', name: 'BS Bình', specialtyId: '1' },
            ]
        },
    }

    const [first, second, third] = await Promise.all([
        loadSharedMedicalCatalog({ catalogApi: fakeCatalogApi }),
        loadSharedMedicalCatalog({ catalogApi: fakeCatalogApi }),
        loadSharedMedicalCatalog({ catalogApi: fakeCatalogApi }),
    ])

    assert.equal(specialtiesCalls, 1)
    assert.equal(doctorsCalls, 1)
    assert.equal(first.specialties[0].doctorCount, 2)
    assert.equal(first.specialties[1].doctorCount, 0)
    assert.equal(second, first)
    assert.equal(third, first)

    const cachedFollowUp = await loadSharedMedicalCatalog({ catalogApi: fakeCatalogApi })
    assert.equal(specialtiesCalls, 1)
    assert.equal(cachedFollowUp, first)

    clearMedicalCatalogCache()
})

test('P2 UX improvements stay wired cleanly and comment-free across touched files', async () => {
    const [
        headerSrc,
        portalLayoutSrc,
        indexCss,
        cardSrc,
        patientStepSrc,
        bookingPageSrc,
        bookingSvcSrc,
        appointmentsSrc,
        portalActionSrc,
        userSliceSrc,
        catalogCacheSrc,
    ] = await Promise.all([
        readFile(new URL('../src/components/user/UserHeader.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/layouts/PatientPortalLayout.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/index.css', import.meta.url), 'utf8'),
        readFile(new URL('../src/components/user/patient/AppointmentCard.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/components/user/booking/PatientInfoStep.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/pages/user/BookingPage.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/services/user/BookingService.js', import.meta.url), 'utf8'),
        readFile(new URL('../src/pages/user/patient/PatientAppointmentsPage.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/redux/actions/user/patientPortalAction.js', import.meta.url), 'utf8'),
        readFile(new URL('../src/redux/slices/user/userSlice.js', import.meta.url), 'utf8'),
        readFile(new URL('../src/utils/helpers/medicalCatalogCache.js', import.meta.url), 'utf8'),
    ])

    assert.ok(headerSrc.includes('Đăng ký tài khoản'))
    assert.equal(headerSrc.includes('Hồ sơ bệnh nhân'), false)

    assert.equal(portalLayoutSrc.includes('<main'), false)
    assert.ok(portalLayoutSrc.includes('title={cleanName}'))
    assert.ok(portalLayoutSrc.includes('line-clamp-2'))

    assert.ok(indexCss.includes('min-height: 40px;'))

    assert.ok(cardSrc.includes('buildQuickBookingPath'))
    assert.ok(cardSrc.includes('to={rebookPath}'))

    assert.ok(patientStepSrc.includes('SĐT nhận thông báo'))
    assert.equal(patientStepSrc.includes('booking-family-member'), false)
    assert.ok(bookingPageSrc.includes('patientPortalService.getProfile()'))
    assert.equal(bookingPageSrc.includes('patientPortalService.getFamilyMembers()'), false)
    assert.equal(bookingSvcSrc.includes('[Đặt hộ:'), false)

    assert.ok(appointmentsSrc.includes('fetchPatientAppointmentsAsync'))
    assert.ok(appointmentsSrc.includes('aria-pressed={filter === item.id}'))
    assert.ok(appointmentsSrc.includes('min-h-10'))
    assert.ok(appointmentsSrc.includes('Xem tất cả lịch hẹn'))
    assert.ok(appointmentsSrc.includes('đang ngoại tuyến'))

    assert.ok(portalActionSrc.includes('fetchPatientAppointmentsAsync'))
    assert.ok(userSliceSrc.includes('setPortalAppointments'))

    const checkedJsFiles = [
        headerSrc,
        portalLayoutSrc,
        cardSrc,
        patientStepSrc,
        bookingPageSrc,
        bookingSvcSrc,
        appointmentsSrc,
        portalActionSrc,
        userSliceSrc,
        catalogCacheSrc,
    ]
    for (const src of checkedJsFiles) {
        assert.equal(src.includes('\u002F\u002F'), false)
        assert.equal(src.includes('\u002F*'), false)
        assert.equal(src.includes('animate-pulse'), false)
    }
})
