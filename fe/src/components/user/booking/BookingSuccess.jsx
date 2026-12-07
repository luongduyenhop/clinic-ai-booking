import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, CheckCircle, Copy } from '../../common/ClinicIcon'

export default function BookingSuccess({
    booking,
    onBookAnother,
    specialties = [],
    doctors = [],
    isAuthenticated = false,
}) {
    const [copied, setCopied] = useState(false)
    const specialty = specialties.find((item) => item.id === booking.specialtyId)
    const doctor = doctors.find((item) => item.id === booking.doctorId)
    const formattedDate = booking.appointmentDate
        ? new Intl.DateTimeFormat('vi-VN').format(new Date(`${booking.appointmentDate}T00:00:00`))
        : ''

    const handleCopyCode = async () => {
        const code = String(booking.appointmentCode || '').trim()
        if (!code) return
        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(code)
            } else {
                const textarea = document.createElement('textarea')
                textarea.value = code
                textarea.setAttribute('readonly', '')
                textarea.style.position = 'fixed'
                textarea.style.opacity = '0'
                document.body.appendChild(textarea)
                textarea.select()
                document.execCommand('copy')
                document.body.removeChild(textarea)
            }
            setCopied(true)
            window.setTimeout(() => setCopied(false), 2500)
        } catch {
            setCopied(false)
        }
    }

    return (
        <div className="max-w-xl mx-auto medpro-card p-6 sm:p-8">
            <div className="flex items-start gap-3">
                <CheckCircle size={28} weight="fill" className="shrink-0 text-clinic-success" />
                <div>
                    <h1 className="text-title text-clinic-text">Đã đặt lịch</h1>
                    <p className="mt-1 text-body text-clinic-text-secondary">
                        Đọc mã hẹn này ở quầy lễ tân tầng 1 khi bạn đến.
                    </p>
                </div>
            </div>

            <div className="mt-6 rounded-lg border border-clinic-border bg-clinic-surface-subtle px-4 py-4 text-center">
                <p className="text-caption text-clinic-text-muted">Mã hẹn</p>
                <div className="mt-1 flex flex-wrap items-center justify-center gap-2.5">
                    <p className="font-mono text-metric text-clinic-text">{booking.appointmentCode}</p>
                    <button
                        type="button"
                        onClick={handleCopyCode}
                        className="medpro-btn-secondary min-h-9 px-3 py-1.5 text-xs"
                        aria-label={copied ? 'Đã sao chép mã hẹn' : 'Sao chép mã hẹn'}
                    >
                        {copied ? <Check size={14} weight="regular" className="text-clinic-success" /> : <Copy size={14} weight="regular" />}
                        <span>{copied ? 'Đã sao chép' : 'Sao chép'}</span>
                    </button>
                </div>
                <span className="sr-only" aria-live="polite">
                    {copied ? `Đã sao chép mã hẹn ${booking.appointmentCode}` : ''}
                </span>
            </div>

            <dl className="mt-6 divide-y divide-clinic-border border-y border-clinic-border">
                <Info label="Chuyên khoa" value={specialty?.name || booking.specialtyName || 'Chuyên khoa'} />
                <Info label="Bác sĩ" value={doctor?.name || booking.doctorName || 'Bác sĩ phụ trách'} />
                <Info label="Ngày khám" value={formattedDate} />
                <Info label="Giờ khám" value={booking.timeSlot} />
                <Info
                    label="Người khám"
                    value={`${booking.patientName || 'Bệnh nhân'}${booking.patientPhone ? ` · ${booking.patientPhone}` : ''}`}
                />
            </dl>

            <p className="mt-6 text-body text-clinic-text-secondary">
                Bạn đến trước giờ hẹn 15 phút và mang theo căn cước công dân hoặc VNeID.
            </p>

            <div className="mt-6 flex flex-col-reverse sm:flex-row sm:flex-wrap sm:justify-end gap-3">
                <Link to="/" className={isAuthenticated ? 'medpro-btn-ghost' : 'medpro-btn-secondary'}>
                    Về trang chủ
                </Link>
                <button
                    type="button"
                    onClick={onBookAnother}
                    className={isAuthenticated ? 'medpro-btn-secondary' : 'medpro-btn-primary'}
                >
                    Đặt thêm lịch khác
                </button>
                {isAuthenticated && (
                    <Link to="/benh-nhan/lich-hen" className="medpro-btn-primary">
                        Xem lịch hẹn của tôi
                    </Link>
                )}
            </div>
        </div>
    )
}

function Info({ label, value }) {
    return (
        <div className="flex items-baseline justify-between gap-4 py-3">
            <dt className="text-body text-clinic-text-secondary shrink-0">{label}</dt>
            <dd className="text-body font-medium text-clinic-text text-right tabular-nums">{value}</dd>
        </div>
    )
}
