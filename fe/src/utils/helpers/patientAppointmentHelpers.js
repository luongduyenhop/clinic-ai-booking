export const PATIENT_CANCEL_MIN_HOURS = 2

const CANCELLABLE_STATUSES = ['PENDING', 'CONFIRMED']

const APPOINTMENT_STATUS_MAP = {
    cho_xac_nhan: 'PENDING',
    pending: 'PENDING',
    da_xac_nhan: 'CONFIRMED',
    confirmed: 'CONFIRMED',
    da_tiep_nhan: 'CHECKED_IN',
    checked_in: 'CHECKED_IN',
    dang_kham: 'IN_PROGRESS',
    in_progress: 'IN_PROGRESS',
    da_kham: 'COMPLETED',
    completed: 'COMPLETED',
    da_huy: 'CANCELLED',
    tu_dong_huy: 'CANCELLED',
    cancelled: 'CANCELLED',
    no_show: 'NO_SHOW',
    da_doi_lich: 'RESCHEDULED',
    rescheduled: 'RESCHEDULED',
}

export function normalizeAppointmentStatus(status) {
    const raw = String(status || '').trim()
    if (!raw) return 'PENDING'
    return APPOINTMENT_STATUS_MAP[raw.toLowerCase()] || raw.toUpperCase()
}

export function appointmentStartTime(appointment) {
    if (!appointment?.appointmentDate) return null
    const time = String(appointment.timeSlot || '00:00').slice(0, 5)
    const at = new Date(`${appointment.appointmentDate}T${time}:00+07:00`)
    return Number.isNaN(at.getTime()) ? null : at
}

export function getPatientCancelState(appointment, now = new Date()) {
    const normalizedStatus = normalizeAppointmentStatus(appointment?.status)
    if (!CANCELLABLE_STATUSES.includes(normalizedStatus) || !appointment?.realId) {
        return { visible: false, allowed: false, reason: '' }
    }
    const start = appointmentStartTime(appointment)
    if (!start) return { visible: true, allowed: true, reason: '' }
    const hoursLeft = (start.getTime() - now.getTime()) / 3600000
    if (hoursLeft <= 0) {
        return { visible: true, allowed: false, reason: 'Đã tới hoặc đã qua giờ khám.' }
    }
    if (hoursLeft < PATIENT_CANCEL_MIN_HOURS) {
        return {
            visible: true,
            allowed: false,
            reason: `Chỉ hủy trực tuyến trước giờ khám ít nhất ${PATIENT_CANCEL_MIN_HOURS} tiếng. Vui lòng gọi tổng đài để được hỗ trợ.`,
        }
    }
    return { visible: true, allowed: true, reason: '' }
}

export function getPatientRescheduleState(appointment, now = new Date()) {
    const normalizedStatus = normalizeAppointmentStatus(appointment?.status)
    if (!CANCELLABLE_STATUSES.includes(normalizedStatus) || !appointment?.realId || !appointment?.doctorId) {
        return { visible: false, allowed: false, reason: '' }
    }
    const start = appointmentStartTime(appointment)
    if (!start) return { visible: true, allowed: true, reason: '' }
    const hoursLeft = (start.getTime() - now.getTime()) / 3600000
    if (hoursLeft <= 0) {
        return { visible: true, allowed: false, reason: 'Đã tới hoặc đã qua giờ khám.' }
    }
    if (hoursLeft < PATIENT_CANCEL_MIN_HOURS) {
        return {
            visible: true,
            allowed: false,
            reason: `Chỉ đổi lịch trực tuyến trước giờ khám ít nhất ${PATIENT_CANCEL_MIN_HOURS} tiếng. Vui lòng liên hệ tổng đài hoặc lễ tân.`,
        }
    }
    return { visible: true, allowed: true, reason: '' }
}
