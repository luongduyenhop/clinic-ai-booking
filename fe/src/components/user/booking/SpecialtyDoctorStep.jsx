import { CheckCircle, Stethoscope } from '../../common/ClinicIcon'
import { formatConsultFee, formatDoctorHeading } from '../../../utils/helpers/quickBookingHelpers'
import DoctorAvatar from '../../common/DoctorAvatar'
import { EmptyState } from '../../common/ClinicStates'

export default function SpecialtyDoctorStep({
    values = {},
    onChange = () => {},
    specialties = [],
    doctors = [],
    loading = false,
    error = '',
}) {
    const filteredDoctors = doctors.filter((doctor) => doctor.specialtyId === values.specialtyId)

    return (
        <div>
            <h2 className="booking-title">Chọn chuyên khoa</h2>

            {loading && (
                <p role="status" className="mt-4 text-body text-clinic-text-secondary">
                    Đang tải chuyên khoa và bác sĩ...
                </p>
            )}
            {error && (
                <p role="alert" className="mt-4 clinic-callout clinic-callout-danger">
                    {error}
                </p>
            )}

            {!loading && !error && specialties.length === 0 ? (
                <EmptyState
                    className="mt-4"
                    icon={Stethoscope}
                    title="Chưa có chuyên khoa nhận lịch trực tuyến"
                    description="Bạn gọi 1900 6868 để được đặt lịch qua tổng đài."
                />
            ) : (
                <div className="mt-4 grid sm:grid-cols-2 xl:grid-cols-3 gap-3" role="group" aria-label="Chuyên khoa">
                    {specialties.map((item) => {
                        const isSelected = values.specialtyId === item.id
                        return (
                            <button
                                type="button"
                                key={item.id}
                                aria-pressed={isSelected}
                                onClick={() => onChange({ specialtyId: item.id, doctorId: '' })}
                                className="clinic-choice p-4"
                            >
                                <span className="block pr-6 text-subheading text-clinic-text">{item.name}</span>
                                <span className="mt-1 block text-caption text-clinic-text-muted tabular-nums">
                                    {item.room || 'Khu khám ngoại trú'} · {item.doctorCount} bác sĩ
                                </span>
                                {isSelected && (
                                    <CheckCircle size={18} weight="fill" className="absolute right-3 top-3 text-clinic-accent" />
                                )}
                            </button>
                        )
                    })}
                </div>
            )}

            {values.specialtyId && (
                <div className="mt-8 pt-6 border-t border-clinic-border">
                    <h2 className="booking-title">Chọn bác sĩ</h2>
                    {filteredDoctors.length ? (
                        <div className="mt-4 grid md:grid-cols-2 gap-3" role="group" aria-label="Bác sĩ">
                            {filteredDoctors.map((doctor) => {
                                const isSelected = values.doctorId === doctor.id
                                return (
                                    <button
                                        type="button"
                                        key={doctor.id}
                                        aria-pressed={isSelected}
                                        onClick={() => onChange({ doctorId: doctor.id })}
                                        className="clinic-choice flex items-center gap-3 p-4"
                                    >
                                        <DoctorAvatar
                                            name={doctor.name}
                                            initials={doctor.initials}
                                            specialty={doctor.specialty}
                                            specialtyCode={doctor.specialtyCode}
                                            size="sm"
                                        />
                                        <span className="flex-1 min-w-0">
                                            <span className="block text-subheading text-clinic-text truncate">
                                                {formatDoctorHeading(doctor)}
                                            </span>
                                            <span className="mt-0.5 block text-caption text-clinic-text-muted truncate">
                                                {doctor.room || doctor.experience || 'Khu khám ngoại trú'}
                                            </span>
                                        </span>
                                        <span className="text-label text-clinic-text tabular-nums shrink-0">
                                            {formatConsultFee(doctor.fee)}
                                        </span>
                                    </button>
                                )
                            })}
                        </div>
                    ) : (
                        <EmptyState
                            className="mt-4"
                            icon={Stethoscope}
                            title="Chuyên khoa này chưa có bác sĩ nhận lịch trực tuyến"
                            description="Bạn chọn chuyên khoa khác, hoặc gọi 1900 6868 để được xếp lịch."
                        />
                    )}
                </div>
            )}
        </div>
    )
}
