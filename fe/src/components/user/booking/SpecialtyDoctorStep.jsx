import { useRef, useState } from 'react'
import { CheckCircle, Info, MagnifyingGlass, Stethoscope, X } from '../../common/ClinicIcon'
import {
    findBookableSpecialtyMatch,
    formatConsultFee,
    formatDoctorHeading,
    normalizeSpecialtyLabel,
} from '../../../utils/helpers/quickBookingHelpers'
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
    const [specialtyQuery, setSpecialtyQuery] = useState('')
    const doctorSectionRef = useRef(null)
    const bookableSpecialties = specialties.filter((item) => Number(item.doctorCount || 0) > 0)
    const normalizedQuery = normalizeSpecialtyLabel(specialtyQuery)
    const visibleSpecialties = normalizedQuery
        ? bookableSpecialties.filter((item) => {
              const label = normalizeSpecialtyLabel(item.name)
              const roomLabel = normalizeSpecialtyLabel(item.room)
              return (
                  label.includes(normalizedQuery) ||
                  roomLabel.includes(normalizedQuery) ||
                  String(item.name || '').toLowerCase().includes(specialtyQuery.trim().toLowerCase())
              )
          })
        : bookableSpecialties
    const selectedSpecialty = specialties.find((item) => item.id === values.specialtyId) || null
    const selectedIsEmpty = Boolean(selectedSpecialty && Number(selectedSpecialty.doctorCount || 0) === 0)
    const alternativeSpecialty = selectedIsEmpty
        ? findBookableSpecialtyMatch(bookableSpecialties, { specialtyName: selectedSpecialty.name })
        : null
    const filteredDoctors = doctors.filter((doctor) => doctor.specialtyId === values.specialtyId)

    const handleSelectSpecialty = (specialtyId) => {
        onChange({ specialtyId, doctorId: '' })
        if (typeof window !== 'undefined' && window.innerWidth < 768) {
            window.requestAnimationFrame(() => {
                doctorSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            })
        }
    }

    return (
        <div className="min-w-0">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <h2 className="booking-title">Chọn chuyên khoa</h2>
                {bookableSpecialties.length > 6 && (
                    <div className="relative w-full sm:w-64">
                        <label htmlFor="booking-specialty-search" className="sr-only">
                            Tìm nhanh chuyên khoa
                        </label>
                        <MagnifyingGlass
                            size={16}
                            weight="regular"
                            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-clinic-text-muted"
                        />
                        <input
                            id="booking-specialty-search"
                            type="search"
                            value={specialtyQuery}
                            onChange={(event) => setSpecialtyQuery(event.target.value)}
                            placeholder="Tìm chuyên khoa..."
                            className="medpro-input min-h-10 pl-9 pr-9 text-label"
                        />
                        {specialtyQuery && (
                            <button
                                type="button"
                                onClick={() => setSpecialtyQuery('')}
                                aria-label="Xóa từ khóa tìm chuyên khoa"
                                className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-md text-clinic-text-muted hover:bg-clinic-surface-subtle hover:text-clinic-text cursor-pointer"
                            >
                                <X size={14} weight="regular" />
                            </button>
                        )}
                    </div>
                )}
            </div>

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

            {selectedIsEmpty && (
                <div role="alert" className="mt-4 clinic-callout clinic-callout-warning flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-2 min-w-0 flex-1">
                        <Info size={18} weight="regular" className="shrink-0 mt-0.5" />
                        <span className="min-w-0">
                            Chuyên khoa <strong className="font-medium">{selectedSpecialty.name}</strong> hiện chưa có bác sĩ nhận lịch trực tuyến. Vui lòng chọn chuyên khoa đang hoạt động bên dưới.
                        </span>
                    </div>
                    {alternativeSpecialty && Number(alternativeSpecialty.doctorCount || 0) > 0 && (
                        <button
                            type="button"
                            onClick={() => handleSelectSpecialty(alternativeSpecialty.id)}
                            className="medpro-btn-secondary shrink-0 text-xs min-h-9 px-3 py-1.5"
                        >
                            Chuyển sang {alternativeSpecialty.name}
                        </button>
                    )}
                </div>
            )}

            {!loading && !error && bookableSpecialties.length === 0 ? (
                <EmptyState
                    className="mt-4"
                    icon={Stethoscope}
                    title="Chưa có chuyên khoa nhận lịch trực tuyến"
                    description="Bạn gọi 1900 6868 để được đặt lịch qua tổng đài."
                />
            ) : !loading && !error && visibleSpecialties.length === 0 ? (
                <EmptyState
                    className="mt-4"
                    icon={Stethoscope}
                    title="Không tìm thấy chuyên khoa phù hợp"
                    description="Thử từ khóa ngắn hơn hoặc xóa bộ lọc để xem toàn bộ chuyên khoa đang mở lịch."
                    actions={
                        <button
                            type="button"
                            onClick={() => setSpecialtyQuery('')}
                            className="medpro-btn-secondary"
                        >
                            Xóa từ khóa
                        </button>
                    }
                />
            ) : (
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 min-w-0" role="group" aria-label="Chuyên khoa">
                    {visibleSpecialties.map((item) => {
                        const isSelected = values.specialtyId === item.id
                        return (
                            <button
                                type="button"
                                key={item.id}
                                aria-pressed={isSelected}
                                onClick={() => handleSelectSpecialty(item.id)}
                                className="clinic-choice min-w-0 p-4"
                            >
                                <span className="block pr-6 text-subheading text-clinic-text break-words">{item.name}</span>
                                <span className="mt-1 block text-caption text-clinic-text-muted tabular-nums truncate">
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
                <div ref={doctorSectionRef} className="mt-8 pt-6 border-t border-clinic-border min-w-0 scroll-mt-24">
                    <h2 className="booking-title">Chọn bác sĩ</h2>
                    {filteredDoctors.length ? (
                        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3 min-w-0" role="group" aria-label="Bác sĩ">
                            {filteredDoctors.map((doctor) => {
                                const isSelected = values.doctorId === doctor.id
                                return (
                                    <button
                                        type="button"
                                        key={doctor.id}
                                        aria-pressed={isSelected}
                                        onClick={() => onChange({ doctorId: doctor.id })}
                                        className="clinic-choice min-w-0 max-w-full overflow-hidden flex items-center gap-3 p-3.5 sm:p-4"
                                    >
                                        <DoctorAvatar
                                            name={doctor.name}
                                            initials={doctor.initials}
                                            specialty={doctor.specialty}
                                            specialtyCode={doctor.specialtyCode}
                                            size="sm"
                                        />
                                        <span className="flex-1 min-w-0 overflow-hidden">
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
