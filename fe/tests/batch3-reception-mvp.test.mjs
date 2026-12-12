import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { APPOINTMENT_STATUS, APPOINTMENT_STATUS_LABELS } from '../src/utils/constants/receptionConstants.js'
import { getAppointmentStatusMeta } from '../src/utils/helpers/checkInHelpers.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const readSrc = (relPath) => readFileSync(path.resolve(__dirname, '..', 'src', relPath), 'utf8')

test('receptionConstants and checkInHelpers align with backend no_show, tu_dong_huy, da_kham statuses', () => {
    assert.equal(APPOINTMENT_STATUS.NO_SHOW_STATUS, 'no_show')
    assert.equal(APPOINTMENT_STATUS.TU_DONG_HUY, 'tu_dong_huy')
    assert.equal(APPOINTMENT_STATUS.VANG_MAT, undefined)
    assert.ok(APPOINTMENT_STATUS_LABELS.no_show)
    assert.ok(APPOINTMENT_STATUS_LABELS.tu_dong_huy)
    assert.ok(APPOINTMENT_STATUS_LABELS.dang_kham)

    assert.equal(getAppointmentStatusMeta({ trang_thai: 'no_show' }).canCheckIn, false)
    assert.equal(getAppointmentStatusMeta({ trang_thai: 'tu_dong_huy' }).canCheckIn, false)
    assert.equal(getAppointmentStatusMeta({ trang_thai: 'da_kham' }).canCheckIn, false)
    assert.equal(getAppointmentStatusMeta({ trang_thai: 'da_kham' }).label, 'Đã khám')
    assert.equal(getAppointmentStatusMeta({ trang_thai: 'dang_kham' }).canCheckIn, false)
    assert.equal(getAppointmentStatusMeta({ trang_thai: 'da_tiep_nhan' }).canCheckIn, false)
    assert.equal(getAppointmentStatusMeta({ trang_thai: 'da_xac_nhan' }).canCheckIn, true)
})

test('QueueMainTable handles tra_ket_qua and guards mutations by canMutateQueue', () => {
    const src = readSrc('components/reception/queue/QueueMainTable.jsx')
    assert.match(src, /rawType === 'tra_ket_qua'/)
    assert.match(src, /canMutateQueue = true/)
    assert.match(src, /canMutateQueue &&/)
})

test('useQueuePageLogic reports real errors instead of fake success toasts in catch blocks', () => {
    const src = readSrc('hooks/useQueuePageLogic.js')
    assert.doesNotMatch(src, /message\.info\(['"]Đã tiếp nhận lại lượt khám['"]\)/)
    assert.doesNotMatch(src, /message\.info\(['"]Đã cập nhật trạng thái vắng mặt['"]\)/)
    assert.match(src, /tại trình duyệt/)
    assert.match(src, /query_date:\s*(selectedDate|dateToUse|initialDate)/)
})

test('Reception UI gates THU_NGAN write controls and refreshes Dashboard KPIs after modals', () => {
    const appointmentsSrc = readSrc('pages/reception/AppointmentsPage.jsx')
    const detailModalSrc = readSrc('components/reception/AppointmentDetailModal.jsx')
    const dashboardSrc = readSrc('pages/reception/ReceptionDashboardPage.jsx')
    const sliceSrc = readSrc('redux/slices/reception/receptionSlice.js')

    assert.match(appointmentsSrc, /canMutateReception/)
    assert.match(appointmentsSrc, /canMarkNoShow/)
    assert.match(appointmentsSrc, /value:\s*'no_show'/)
    assert.doesNotMatch(appointmentsSrc, /value:\s*'vang_mat'/)
    assert.doesNotMatch(sliceSrc, /'vang_mat'/)
    assert.match(detailModalSrc, /canMutateReception/)
    assert.match(detailModalSrc, /tu_dong_huy/)
    assert.match(dashboardSrc, /canMutateReception/)
    assert.match(dashboardSrc, /onSuccess=\{loadDashboard\}/)
})

test('QueueManagementPage restricts restore, transfer, close, and leave mutations to ADMIN and LE_TAN only', () => {
    const queuePageSrc = readSrc('pages/reception/QueueManagementPage.jsx')
    assert.match(queuePageSrc, /const canMutateQueue = \['ADMIN', 'LE_TAN'\]\.includes\(normalizedRole\)/)
    assert.doesNotMatch(queuePageSrc, /'BAC_SI'\s*\]\.includes\(normalizedRole\).*canMutateQueue/)
    assert.match(queuePageSrc, /canMutateQueue=\{canMutateQueue\}/)
})
