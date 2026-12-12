import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
    readBookingDraft,
    writeBookingDraft,
    readLatestBookingSnapshot,
    writeLatestBookingSnapshot,
} from '../src/utils/helpers/bookingDraftStorage.js'
import {
    getPatientRescheduleState,
    normalizeAppointmentStatus,
} from '../src/utils/helpers/patientAppointmentHelpers.js'
import { mapMedicalRecords } from '../src/utils/helpers/patientMedicalMapping.js'
import { mapLabResults, mapPrescriptions } from '../src/utils/helpers/patientResultMapping.js'

function createMemoryStorage() {
    const store = new Map()
    return {
        getItem: (key) => (store.has(key) ? store.get(key) : null),
        setItem: (key, val) => store.set(key, String(val)),
        removeItem: (key) => store.delete(key),
    }
}

test('bookingDraftStorage isolates drafts and booking snapshots across accounts', () => {
    const storage = createMemoryStorage()
    const now = 1_700_000_000_000

    writeBookingDraft({ step: 2, booking: { doctorId: '10' } }, storage, now, 'user:1')
    assert.equal(readBookingDraft(storage, now + 1000, 'user:1')?.booking?.doctorId, '10')
    assert.equal(readBookingDraft(storage, now + 1000, 'user:2'), null)
    assert.equal(readBookingDraft(storage, now + 1000, 'user:1'), null)

    writeLatestBookingSnapshot({ appointmentCode: 'LK-101' }, storage, now, 'user:1')
    assert.equal(readLatestBookingSnapshot(storage, now + 1000, 'guest'), null)
})

test('patientAppointmentHelpers normalizes statuses and blocks reschedule after DA_TIEP_NHAN', () => {
    assert.equal(normalizeAppointmentStatus('da_doi_lich'), 'RESCHEDULED')
    assert.equal(normalizeAppointmentStatus('DA_TIEP_NHAN'), 'CHECKED_IN')

    const now = new Date('2026-12-20T08:00:00+07:00')
    const futureConfirmed = {
        realId: 10,
        doctorId: '5',
        status: 'CONFIRMED',
        appointmentDate: '2026-12-20',
        timeSlot: '11:30',
    }
    assert.deepEqual(getPatientRescheduleState(futureConfirmed, now), {
        visible: true,
        allowed: true,
        reason: '',
    })

    const checkedIn = { ...futureConfirmed, status: 'CHECKED_IN' }
    assert.deepEqual(getPatientRescheduleState(checkedIn, now), {
        visible: false,
        allowed: false,
        reason: '',
    })

    const underTwoHours = { ...futureConfirmed, timeSlot: '09:00' }
    assert.equal(getPatientRescheduleState(underTwoHours, now).allowed, false)
})

test('mapMedicalRecords maps feedback, re-examination IDs, and abnormal low/critical flags', () => {
    const [mapped] = mapMedicalRecords([
        {
            luot_kham_id: 42,
            ngay_kham: '2026-12-10',
            chuyen_khoa_id: 3,
            chuyen_khoa: 'Nội tổng quát',
            bac_si_id: 9,
            bac_si_ho_ten: 'Nguyễn Văn A',
            bac_si_hoc_vi: 'BS',
            ngay_hen_tai_kham: '2026-12-25',
            danh_gia: { so_sao_bac_si: 5, nhan_xet: 'Rất hài lòng', created_at: '2026-12-10T10:00:00Z' },
            chi_dinh_cls: [
                {
                    id: 77,
                    ten_dich_vu: 'Công thức máu',
                    chi_so: {
                        HGB: { gia_tri: '95', khoang_tham_chieu: '120-150', danh_gia: 'THAP' },
                    },
                    tep_dinh_kem: [],
                },
            ],
        },
    ])

    assert.equal(mapped.chuyenKhoaId, 3)
    assert.equal(mapped.bacSiId, 9)
    assert.equal(mapped.taiKham.ngayHenIso, '2026-12-25')
    assert.equal(mapped.danhGia?.diemSo, 5)
    assert.equal(mapped.danhGia?.nhanXet, 'Rất hài lòng')
    assert.equal(mapped.canLamSang[0].chiTiet[0].trangThai, 'low')
})

test('mapPrescriptions hides DRAFT/VALIDATED and mapLabResults deduplicates by unique ID', () => {
    const rxList = mapPrescriptions([
        { id: 1, trang_thai: 'DRAFT', danh_sach_thuoc: [] },
        { id: 2, trang_thai: 'VALIDATED', danh_sach_thuoc: [] },
        { id: 3, trang_thai: 'SIGNED', da_ky_so: true, danh_sach_thuoc: [] },
    ])
    assert.equal(rxList.length, 1)
    assert.equal(rxList[0].id, 'rx-3')
    assert.equal(rxList[0].statusBadge, 'medpro-badge-success')

    const labList = mapLabResults([
        { id: 101, ma_dich_vu: 'XN_GLU', ten_dich_vu: 'Glucose máu', ngay_tra_ket_qua: '2026-12-10', trang_thai: 'DA_DUYET' },
        { id: 102, ma_dich_vu: 'XN_GLU', ten_dich_vu: 'Glucose máu', ngay_tra_ket_qua: '2026-12-10', trang_thai: 'da_co_ket_qua' },
        { id: 102, ma_dich_vu: 'XN_GLU', ten_dich_vu: 'Glucose máu', ngay_tra_ket_qua: '2026-12-10', trang_thai: 'da_co_ket_qua' },
    ])
    assert.equal(labList.length, 2)
    assert.deepEqual(labList.map((i) => i.id), ['lab-101', 'lab-102'])
})

test('Family UI is removed while Change Password OTP and Reschedule UI stay wired cleanly', async () => {
    const [
        dashboardSrc,
        profileSrc,
        recordsSrc,
        bookingPageSrc,
        bookingSvcSrc,
        patientApptsSrc,
        appSrc,
        seedSrc,
        mgmtSrc,
    ] = await Promise.all([
        readFile(new URL('../src/pages/user/patient/PatientDashboardPage.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/pages/user/PatientProfilePage.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/pages/user/PatientMedicalRecordsPage.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/pages/user/BookingPage.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/services/user/BookingService.js', import.meta.url), 'utf8'),
        readFile(new URL('../src/pages/user/patient/PatientAppointmentsPage.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/App.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/services/admin/seed/clinicSeed.json', import.meta.url), 'utf8'),
        readFile(new URL('../src/pages/admin/PatientManagementPage.jsx', import.meta.url), 'utf8'),
    ])

    assert.equal(dashboardSrc.includes('addFamilyMemberAsync'), false)
    assert.equal(dashboardSrc.includes('Sổ sức khỏe người thân'), false)

    assert.equal(profileSrc.includes('getFamilyMembers'), false)
    assert.ok(profileSrc.includes('requestChangePasswordOtp'))
    assert.ok(profileSrc.includes('updateAuthUser'))

    const authSliceSrc = await readFile(new URL('../src/redux/slices/authSlice.js', import.meta.url), 'utf8')
    assert.ok(authSliceSrc.includes('nextUser.shortName'))

    assert.equal(recordsSrc.includes('activeFamilyMember'), false)
    assert.equal(recordsSrc.includes('familyMembers'), false)

    assert.ok(bookingPageSrc.includes('draftOwnerKey'))
    assert.ok(bookingPageSrc.includes('clearBookingError'))
    assert.equal(bookingSvcSrc.includes('[Đặt hộ:'), false)

    assert.ok(patientApptsSrc.includes('rescheduleBooking'))
    assert.ok(patientApptsSrc.includes('reschedule-appointment-reason'))

    assert.equal(appSrc.includes('giadinh-benhnhan'), false)
    assert.equal(seedSrc.includes('tab=GIA_DINH'), false)
    assert.equal(mgmtSrc.includes('familyHouseholds'), false)
})
