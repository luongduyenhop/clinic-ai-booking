import { formatConsultFee, formatVietnameseDateLabel } from '../../../utils/helpers/quickBookingHelpers'

export default function BookingSummary({ booking, specialties = [], doctors = [] }) {
    const specialty = specialties.find((item) => item.id === booking.specialtyId)
    const doctor = doctors.find((item) => item.id === booking.doctorId)
    const formattedDate = booking.appointmentDate
        ? formatVietnameseDateLabel(booking.appointmentDate) || booking.appointmentDate
        : ''

    return (
        <aside className="medpro-card p-5">
            <h2 className="text-heading text-clinic-text">Lịch khám của bạn</h2>
            <dl className="mt-4 divide-y divide-clinic-border">
                <Summary label="Chuyên khoa" value={specialty?.name} />
                <Summary label="Bác sĩ" value={doctor?.name} />
                <Summary label="Ngày khám" value={formattedDate} />
                <Summary label="Giờ khám" value={booking.timeSlot} />
            </dl>
            {specialty && (
                <div className="mt-2 pt-4 border-t border-clinic-border flex items-baseline justify-between gap-3">
                    <span className="text-body text-clinic-text-secondary">Phí khám</span>
                    <span className="text-subheading text-clinic-text tabular-nums">{formatConsultFee(doctor?.fee)}</span>
                </div>
            )}
            <p className="mt-4 text-caption text-clinic-text-muted">
                Bạn đến trước giờ hẹn 15 phút để lễ tân kịp xác nhận.
            </p>
        </aside>
    )
}

function Summary({ label, value }) {
    return (
        <div className="flex items-baseline justify-between gap-4 py-2.5 first:pt-0">
            <dt className="text-body text-clinic-text-secondary shrink-0">{label}</dt>
            <dd className={`text-body text-right tabular-nums ${value ? 'text-clinic-text font-medium' : 'text-clinic-text-placeholder'}`}>
                {value || 'Chưa chọn'}
            </dd>
        </div>
    )
}
