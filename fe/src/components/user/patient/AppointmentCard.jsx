import { Link } from 'react-router-dom'
import { CalendarCheck, Clock, Stethoscope } from '../../common/ClinicIcon'
import {
    getPatientCancelState,
    getPatientRescheduleState,
    normalizeAppointmentStatus,
} from '../../../utils/helpers/patientAppointmentHelpers'
import { buildQuickBookingPath } from '../../../utils/helpers/quickBookingHelpers'

const STATUS = {
    PENDING: ['Chờ xác nhận', 'medpro-badge-warning'],
    CONFIRMED: ['Đã xác nhận', 'medpro-badge-success'],
    CHECKED_IN: ['Đã tiếp nhận', 'medpro-badge-info'],
    IN_PROGRESS: ['Đang khám', 'medpro-badge-info'],
    COMPLETED: ['Đã khám', 'medpro-badge-info'],
    CANCELLED: ['Đã hủy', 'medpro-badge-danger'],
    NO_SHOW: ['Không đến', 'medpro-badge-neutral'],
    RESCHEDULED: ['Đã đổi lịch', 'medpro-badge-info'],
}

const formatDate = (value) =>
    new Intl.DateTimeFormat('vi-VN').format(new Date(`${value}T00:00:00`))

export default function AppointmentCard({ appointment, onCancel, onReschedule }) {
    const normalizedStatus = normalizeAppointmentStatus(appointment.status)
    const status = STATUS[normalizedStatus] || [appointment.status || 'Chờ xác nhận', 'medpro-badge-neutral']
    const cancelState = onCancel ? getPatientCancelState(appointment) : { visible: false }
    const rescheduleState = onReschedule ? getPatientRescheduleState(appointment) : { visible: false }
    const showActions = Boolean(cancelState.visible || rescheduleState.visible)
    const actionHint = (!rescheduleState.allowed && rescheduleState.reason) || (!cancelState.allowed && cancelState.reason) || ''
    const rebookPath = appointment.doctorId
        ? buildQuickBookingPath({ doctorId: appointment.doctorId })
        : '/dat-lich'
    return (
        <article className="medpro-card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <p className="font-mono text-xs font-bold text-clinic-cta tabular-nums">
                        {appointment.appointmentCode}
                    </p>
                    <h2 className="mt-1 font-display text-base font-bold text-clinic-navy">
                        {appointment.specialtyName}
                    </h2>
                </div>
                <span className={status[1]}>{status[0]}</span>
            </div>
            <div className="mt-4 grid gap-2 text-xs text-clinic-text-secondary sm:grid-cols-2">
                <p className="flex items-center gap-2">
                    <Stethoscope size={17} className="text-clinic-cta shrink-0" />
                    <span>{appointment.doctorName}</span>
                </p>
                <p className="flex items-center gap-2 tabular-nums">
                    <CalendarCheck size={17} className="text-clinic-cta shrink-0" />
                    <span>{formatDate(appointment.appointmentDate)}</span>
                </p>
                <p className="flex items-center gap-2 tabular-nums">
                    <Clock size={17} className="text-clinic-cta shrink-0" />
                    <span>{appointment.timeSlot}</span>
                </p>
                <p className="truncate">
                    Lý do: {appointment.reason || appointment.patient?.reason || 'Khám theo lịch hẹn'}
                </p>
            </div>
            {showActions && (
                <div className="mt-4 flex flex-wrap items-center gap-3">
                    {rescheduleState.visible && (
                        <button
                            type="button"
                            disabled={!rescheduleState.allowed}
                            onClick={() => onReschedule(appointment)}
                            className="medpro-btn-outline min-h-9 text-xs text-clinic-navy disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            Đổi lịch hẹn
                        </button>
                    )}
                    {cancelState.visible && (
                        <button
                            type="button"
                            disabled={!cancelState.allowed}
                            onClick={() => onCancel(appointment)}
                            className="medpro-btn-outline min-h-9 text-xs !text-clinic-danger disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            Hủy lịch hẹn
                        </button>
                    )}
                    {actionHint && (
                        <span className="text-xs text-clinic-text-secondary">{actionHint}</span>
                    )}
                </div>
            )}
            {normalizedStatus === 'CANCELLED' && (
                <Link
                    to={rebookPath}
                    className="mt-4 inline-flex min-h-10 items-center text-xs font-bold text-clinic-cta hover:underline"
                >
                    Đặt lại lịch
                </Link>
            )}
        </article>
    )
}
