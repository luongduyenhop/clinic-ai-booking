import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

const CUSTOM_MODAL_FILES = [
    '../src/components/admin/AmendmentManagementTab.jsx',
    '../src/components/admin/catalog/ExportServiceModal.jsx',
    '../src/components/admin/catalog/PriceHistoryModal.jsx',
    '../src/components/admin/DoctorLeaveManagementTab.jsx',
    '../src/components/admin/DoctorScheduleManagementTab.jsx',
    '../src/components/common/ReceiptModal.jsx',
    '../src/components/common/VietQrModal.jsx',
    '../src/components/doctor/DoctorCertificateModal.jsx',
    '../src/components/doctor/DoctorEditProfileModal.jsx',
    '../src/components/doctor/DoctorShiftRequestModal.jsx',
    '../src/components/doctor/exam/StepPrescription.jsx',
    '../src/components/doctor/ExaminedHistoryTab.jsx',
    '../src/components/doctor/PrescriptionPrintAndCopyModal.jsx',
    '../src/layouts/PatientPortalLayout.jsx',
    '../src/pages/admin/ComplianceAndAuditPage.jsx',
    '../src/pages/admin/CorporateHealthPage.jsx',
    '../src/pages/admin/ServicePackagesPage.jsx',
    '../src/pages/user/PatientMedicalRecordsPage.jsx',
]

const DOCTOR_MODAL_FILES = [
    '../src/components/doctor/DoctorCertificateModal.jsx',
    '../src/components/doctor/DoctorEditProfileModal.jsx',
    '../src/components/doctor/DoctorShiftRequestModal.jsx',
    '../src/components/doctor/exam/StepPrescription.jsx',
    '../src/components/doctor/ExaminedHistoryTab.jsx',
    '../src/components/doctor/PrescriptionPrintAndCopyModal.jsx',
]

test('All custom overlay modals enforce role="dialog", aria-modal="true", and Escape handler', async () => {
    for (const relPath of CUSTOM_MODAL_FILES) {
        const src = await readFile(new URL(relPath, import.meta.url), 'utf8')
        assert.ok(src.includes('role="dialog"'), `${relPath} must set role="dialog"`)
        assert.ok(src.includes('aria-modal="true"'), `${relPath} must set aria-modal="true"`)
        assert.ok(src.includes('useEscapeClose') || src.includes('Escape'), `${relPath} must handle Escape key`)
    }
})

test('Doctor modals do not use backdrop-blur', async () => {
    for (const relPath of DOCTOR_MODAL_FILES) {
        const src = await readFile(new URL(relPath, import.meta.url), 'utf8')
        assert.ok(!src.includes('backdrop-blur'), `${relPath} must not use backdrop-blur`)
    }
})

test('CheckInSearchBar wraps action buttons cleanly and labels search input', async () => {
    const src = await readFile(new URL('../src/components/reception/checkin/CheckInSearchBar.jsx', import.meta.url), 'utf8')
    assert.ok(src.includes('flex-wrap'), 'CheckInSearchBar actions must wrap on mobile 390px')
    assert.ok(src.includes('aria-label='), 'CheckInSearchBar search input must declare aria-label')
    assert.ok(src.includes('onActivateKeyDown'), 'CheckInSearchBar search results must support keyboard activation')
})

test('ReceptionDashboardPage renders no duplicate <h1> and doctor inputs retain visible focus rings', async () => {
    const recDash = await readFile(new URL('../src/pages/reception/ReceptionDashboardPage.jsx', import.meta.url), 'utf8')
    assert.ok(!/<h1\b/.test(recDash), 'ReceptionDashboardPage must not render a duplicate <h1>')

    for (const relPath of [
        '../src/components/doctor/exam/ClinicalRail.jsx',
        '../src/components/doctor/exam/StepClinical.jsx',
        '../src/components/doctor/ExaminedHistoryTab.jsx',
    ]) {
        const src = await readFile(new URL(relPath, import.meta.url), 'utf8')
        assert.ok(!/\boutline-none\b/.test(src), `${relPath} must not strip focus outline with bare outline-none`)
    }
})
