import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { getNavigationConfig } from '../src/utils/helpers/clinicConfigHelpers.js'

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

const BATCH2_DESIGN_LOCK_FILES = [
    '../src/pages/user/patient/PatientDashboardPage.jsx',
    '../src/components/doctor/exam/QueuePanel.jsx',
    '../src/components/doctor/exam/WorkstationEmptyState.jsx',
    '../src/components/doctor/clinical/ResultView.jsx',
    '../src/components/doctor/exam/AmendmentModal.jsx',
    '../src/components/reception/ReceptionSidebar.jsx',
    '../src/pages/reception/ReceptionDashboardPage.jsx',
    '../src/pages/admin/DashboardAdminPage.jsx',
    '../src/components/reception/checkin/CheckInQuotaBanner.jsx',
    '../src/components/reception/checkin/CheckInSearchBar.jsx',
    '../src/components/reception/checkin/SelectedPatientCheckInPanel.jsx',
    '../src/components/reception/checkin/TodayWaitingAndQuickWalkIn.jsx',
]

test('Batch 2 Design Lock files ban arbitrary pixel text, faux-bold, uppercase and raw palettes', async () => {
    for (const relPath of BATCH2_DESIGN_LOCK_FILES) {
        const src = await readFile(new URL(relPath, import.meta.url), 'utf8')
        assert.ok(!/\btext-\[\d+(?:\.\d+)?px\]/.test(src), `${relPath} must not use text-[Npx] arbitrary sizes`)
        assert.ok(!/\bfont-(?:extrabold|black)\b/.test(src), `${relPath} must not use font-extrabold or font-black`)
        assert.ok(!/\buppercase\b/.test(src), `${relPath} must not use uppercase transforms`)
        assert.ok(
            !/(?:text|bg|border|ring)-(?:slate|rose|amber|emerald|sky|blue|teal|indigo)-\d+/.test(src),
            `${relPath} must not use raw Tailwind palette classes`,
        )
    }
})

test('Sidebar and layout labels avoid raw ampersands in Vietnamese UI copy', async () => {
    for (const relPath of [
        '../src/components/reception/ReceptionSidebar.jsx',
        '../src/layouts/PatientPortalLayout.jsx',
    ]) {
        const src = await readFile(new URL(relPath, import.meta.url), 'utf8')
        assert.ok(!src.includes(' & ') && !src.includes('&amp;'), `${relPath} must not use raw ampersands in labels`)
    }
})

test('AdminTemplate removes internal acronyms and PatientPortalLayout provides truncated name title', async () => {
    const adminTemplate = await readFile(new URL('../src/layouts/AdminTemplate.jsx', import.meta.url), 'utf8')
    assert.ok(!adminTemplate.includes('Cổng ĐTQG (TT 26)'), 'AdminTemplate must not expose internal Cổng ĐTQG acronym')

    const patientLayout = await readFile(new URL('../src/layouts/PatientPortalLayout.jsx', import.meta.url), 'utf8')
    assert.ok(patientLayout.includes('title={cleanName}'), 'PatientPortalLayout truncated name must expose title attribute')
})

test('getNavigationConfig normalizes legacy Admin seed copy while keeping catalog enrichment', () => {
    const normalized = getNavigationConfig({
        navigationConfig: {
            sidebarSections: [
                {
                    id: 'pillar-executive',
                    title: '1. ĐIỀU HÀNH & THỐNG KÊ BI',
                    menus: [{ id: 'dashboard', title: 'Trung tâm Điều hành BI', path: '/admin' }],
                },
                {
                    id: 'pillar-catalogs',
                    title: '2. QUẢN TRỊ DANH MỤC Y TẾ',
                    menus: [
                        {
                            id: 'catalogs',
                            title: 'Danh mục Nền tảng',
                            children: [
                                { label: 'Khoa phòng & Buồng khám', path: '/admin/danh-muc/khoa-phong' },
                            ],
                        },
                    ],
                },
                {
                    id: 'pillar-iam-hr',
                    title: '3. NHÂN SỰ & PHÂN QUYỀN (IAM)',
                    menus: [
                        {
                            id: 'users',
                            title: 'Nhân sự & Phân quyền',
                            children: [{ label: 'Ma trận Phân quyền RBAC', path: '/admin/phan-quyen' }],
                        },
                    ],
                },
                {
                    id: 'pillar-compliance-settings',
                    title: '4. TUÂN THỦ & CẤU HÌNH HỆ THỐNG',
                    menus: [{ id: 'audit-logs', title: 'Nhật ký Kiểm toán (Audit)', path: '/admin/lich-su-hoat-dong' }],
                },
            ],
        },
    })

    const allLabels = [
        ...normalized.sidebarSections.flatMap((s) => [
            s.title,
            ...(s.menus || []).flatMap((m) => [m.title, ...(m.children || []).map((c) => c.label)]),
        ]),
        ...(normalized.dashboardQuickModules || []).flatMap((mod) => [mod.title, mod.badge]),
    ].filter(Boolean)

    assert.equal(normalized.sidebarSections[0].menus[0].title, 'Tổng quan')
    const catalogMenu = normalized.sidebarSections[1].menus[0]
    assert.equal(catalogMenu.children[0].path, '/admin/danh-muc/chuyen-khoa')

    for (const label of allLabels) {
        assert.ok(!label.includes(' & '), `Admin nav label "${label}" must not contain " & "`)
        assert.ok(!/\bRBAC\b/.test(label), `Admin nav label "${label}" must not expose RBAC acronym`)
    }
})

test('userSlice isolates slotsError from bookingError across BookingPage steps', async () => {
    const sliceSrc = await readFile(new URL('../src/redux/slices/user/userSlice.js', import.meta.url), 'utf8')
    assert.ok(sliceSrc.includes('slotsError: null'), 'userSlice must initialize slotsError separately from bookingError')

    const bookingPageSrc = await readFile(new URL('../src/pages/user/BookingPage.jsx', import.meta.url), 'utf8')
    assert.ok(/<DateSlotStep[\s\S]*error=\{slotsError\}/.test(bookingPageSrc), 'BookingPage must pass slotsError to DateSlotStep')
    assert.ok(/<PatientInfoStep[\s\S]*error=\{bookingError\}/.test(bookingPageSrc), 'BookingPage must pass bookingError to PatientInfoStep')
})
