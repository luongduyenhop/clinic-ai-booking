import { Link } from 'react-router-dom'
import { CalendarCheck, Clock, Stethoscope } from '../../common/ClinicIcon'
import { getPatientCancelState } from '../../../utils/helpers/patientAppointmentHelpers'
import { buildQuickBookingPath } from '../../../utils/helpers/quickBookingHelpers'

const STATUS = {
    PENDING: ['Chờ xác nhận', 'medpro-badge-warning'],
    CONFIRMED: ['Đã xác nhận', 'medpro-badge-success'],
    CHECKED_IN: ['Đã tiếp nhận', 'medpro-badge-info'],
    IN_PROGRESS: ['Đang khám', 'medpro-badge-info'],
    COMPLETED: ['Đã khám', 'medpro-badge-info'],
    CANCELLED: ['Đã hủy', 'medpro-badge-danger'],
    NO_SHOW: ['Không đến', 'medpro-badge-neutral'],
    cho_xac_nhan: ['Chờ xác nhận', 'medpro-badge-warning'],
    da_xac_nhan: ['Đã xác nhận', 'medpro-badge-success'],
    da_tiep_nhan: ['Đã tiếp nhận', 'medpro-badge-info'],
    dang_kham: ['Đang khám', 'medpro-badge-info'],
    da_kham: ['Đã khám', 'medpro-badge-info'],
    da_huy: ['Đã hủy', 'medpro-badge-danger'],
    tu_dong_huy: ['Đã hủy', 'medpro-badge-danger'],
    no_show: ['Không đến', 'medpro-badge-neutral'],
}

const formatDate = (value) =>
    new Intl.DateTimeFormat('vi-VN').format(new Date(`${value}T00:00:00`))

export default function AppointmentCard({ appointment, onCancel }) {
    const status = STATUS[appointment.status] || [appointment.status, 'medpro-badge-neutral']
    const cancelState = onCancel ? getPatientCancelState(appointment) : { visible: false }
    const rebookPath = appointment.doctorId
        ? buildQuickBookingPath({ doctorId: appointment.doctorId })
        : '/dat-lich'
    return (
        <article className="medpro-card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <p className="font-mono text-[11px] font-bold text-clinic-cta tabular-nums">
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
            {cancelState.visible && (
                <div className="mt-4 flex flex-wrap items-center gap-3">
                    <button
                        type="button"
                        disabled={!cancelState.allowed}
                        onClick={() => onCancel(appointment)}
                        className="medpro-btn-outline min-h-9 text-xs !text-clinic-danger disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        Hủy lịch hẹn
                    </button>
                    {!cancelState.allowed && cancelState.reason && (
                        <span className="text-[11px] text-clinic-text-secondary">{cancelState.reason}</span>
                    )}
                </div>
            )}
            {appointment.status === 'CANCELLED' && (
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
