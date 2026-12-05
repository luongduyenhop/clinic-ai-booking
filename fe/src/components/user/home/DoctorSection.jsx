import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMedicalCatalog } from '../../../services/user/MedicalCatalogService'
import { bookingService } from '../../../services/user/BookingService'
import {
    buildQuickBookingPath,
    formatConsultFee,
    formatDoctorHeading,
    formatVietnameseDateLabel,
    getDefaultScheduleDate,
    getOffsetIsoDate,
    getSpecialtyClinicalMetadata,
    getTodayIsoDate,
} from '../../../utils/helpers/quickBookingHelpers'
import { Clock, MagnifyingGlass, Stethoscope } from '../../common/ClinicIcon'
import { EmptyState, ErrorState, LoadingRegion, Skeleton } from '../../common/ClinicStates'
import { reloadPage } from '../../../utils/helpers/reloadPage'
import DoctorAvatar from '../../common/DoctorAvatar'

const MAX_INLINE_SLOTS = 4

export default function DoctorSection({
    embedded = false,
    selectedSpecialtyId: controlledSpecialtyId,
    onSpecialtySelect,
    selectedDate: controlledDate,
    onDateSelect,
}) {
    const { specialties, doctors, loading, error } = useMedicalCatalog()
    const [todayDate] = useState(() => getTodayIsoDate())
    const [tomorrowDate] = useState(() => getOffsetIsoDate(1))
    const [localDate, setLocalDate] = useState(() => getDefaultScheduleDate())
    const [localSpecialtyId, setLocalSpecialtyId] = useState('')
    const [searchTerm, setSearchTerm] = useState('')
    const [slotsByDoctor, setSlotsByDoctor] = useState({})
    const [slotsLoading, setSlotsLoading] = useState(false)

    const selectedSpecialtyId = controlledSpecialtyId !== undefined ? controlledSpecialtyId : localSpecialtyId
    const selectedDate = controlledDate !== undefined ? controlledDate : localDate

    const updateSpecialtyId = (nextId) => {
        if (onSpecialtySelect) onSpecialtySelect(nextId)
        else setLocalSpecialtyId(nextId)
    }

    const updateSelectedDate = (nextDate) => {
        const safeDate = nextDate || todayDate
        if (onDateSelect) onDateSelect(safeDate)
        else setLocalDate(safeDate)
    }

    const filteredDoctors = useMemo(() => {
        const keyword = searchTerm.trim().toLowerCase()
        return doctors.filter((doc) => {
            if (selectedSpecialtyId && doc.specialtyId !== selectedSpecialtyId) {
                return false
            }
            if (!keyword) return true
            const haystack = `${doc.name} ${doc.specialty} ${doc.room} ${doc.degree}`.toLowerCase()
            return haystack.includes(keyword)
        })
    }, [doctors, selectedSpecialtyId, searchTerm])

    useEffect(() => {
        if (!filteredDoctors.length || !selectedDate) {
            setSlotsByDoctor({})
            setSlotsLoading(false)
            return
        }

        let alive = true
        setSlotsLoading(true)
        const targets = filteredDoctors.slice(0, 12)

        Promise.allSettled(
            targets.map((doc) =>
                bookingService
                    .getAvailableSlots({ doctorId: doc.id, appointmentDate: selectedDate })
                    .then((slots) => ({ doctorId: doc.id, slots }))
            )
        ).then((results) => {
            if (!alive) return
            const nextMap = {}
            results.forEach((result) => {
                if (result.status === 'fulfilled') {
                    nextMap[result.value.doctorId] = { slots: result.value.slots, failed: false }
                }
            })
            targets.forEach((doc) => {
                if (!nextMap[doc.id]) {
                    nextMap[doc.id] = { slots: [], failed: true }
                }
            })
            setSlotsByDoctor(nextMap)
            setSlotsLoading(false)
        })

        return () => {
            alive = false
        }
    }, [filteredDoctors, selectedDate])

    const dateLabel = formatVietnameseDateLabel(selectedDate) || selectedDate
    const hasFilter = Boolean(selectedSpecialtyId || searchTerm)

    const resetFilters = () => {
        updateSpecialtyId('')
        setSearchTerm('')
    }

    return (
        <section id="bac-si" className="bg-clinic-canvas py-12 sm:py-16 scroll-mt-20 border-b border-clinic-border">
            <div className="public-container">
                <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                        <h2 className="text-title text-clinic-text">Lịch bác sĩ và giờ còn trống</h2>
                        <p className="mt-1 text-body text-clinic-text-secondary tabular-nums">{dateLabel}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            aria-pressed={selectedDate === todayDate}
                            onClick={() => updateSelectedDate(todayDate)}
                            className="clinic-chip"
                        >
                            Hôm nay
                        </button>
                        <button
                            type="button"
                            aria-pressed={selectedDate === tomorrowDate}
                            onClick={() => updateSelectedDate(tomorrowDate)}
                            className="clinic-chip"
                        >
                            Ngày mai
                        </button>
                        {!embedded && (
                            <input
                                type="date"
                                aria-label="Chọn ngày xem giờ khám"
                                min={todayDate}
                                value={selectedDate}
                                onChange={(event) => updateSelectedDate(event.target.value)}
                                className="medpro-input !w-auto tabular-nums"
                            />
                        )}
                    </div>
                </div>

                {embedded ? (
                    <div className="mt-5 -mx-4 px-4 flex items-center gap-2 overflow-x-auto no-scrollbar sm:mx-0 sm:px-0 sm:flex-wrap sm:overflow-visible" role="group" aria-label="Lọc theo chuyên khoa">
                        <button
                            type="button"
                            aria-pressed={!selectedSpecialtyId}
                            onClick={() => updateSpecialtyId('')}
                            className="clinic-chip"
                        >
                            Tất cả chuyên khoa
                        </button>
                        {specialties.map((item) => (
                            <button
                                key={item.id}
                                type="button"
                                aria-pressed={selectedSpecialtyId === item.id}
                                onClick={() =>
                                    updateSpecialtyId(selectedSpecialtyId === item.id ? '' : item.id)
                                }
                                className="clinic-chip"
                            >
                                {item.name}
                            </button>
                        ))}
                    </div>
                ) : (
                    <div className="mt-5 grid gap-3 md:grid-cols-[1.5fr_1fr]">
                        <div className="relative">
                            <MagnifyingGlass
                                size={16}
                                className="absolute left-3 top-1/2 -translate-y-1/2 text-clinic-text-muted pointer-events-none"
                            />
                            <input
                                type="search"
                                value={searchTerm}
                                onChange={(event) => setSearchTerm(event.target.value)}
                                placeholder="Tên bác sĩ, chuyên khoa hoặc số phòng"
                                aria-label="Tìm theo tên bác sĩ hoặc chuyên khoa"
                                className="medpro-input pl-9"
                            />
                        </div>
                        <select
                            aria-label="Lọc theo chuyên khoa"
                            value={selectedSpecialtyId}
                            onChange={(event) => updateSpecialtyId(event.target.value)}
                            disabled={loading}
                            className="medpro-input"
                        >
                            <option value="">Tất cả chuyên khoa</option>
                            {specialties.map((item) => (
                                <option key={item.id} value={item.id}>
                                    {item.name}
                                </option>
                            ))}
                        </select>
                    </div>
                )}

                {loading && (
                    <LoadingRegion label="Đang tải lịch bác sĩ" className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {[0, 1, 2, 3].map((key) => (
                            <div key={key} className="medpro-card p-5">
                                <div className="flex items-start gap-3">
                                    <Skeleton className="w-12 h-12 rounded-full shrink-0" />
                                    <div className="flex-1 space-y-2 pt-1">
                                        <Skeleton className="h-4 w-1/2" />
                                        <Skeleton className="h-3 w-1/3" />
                                        <Skeleton className="h-3 w-3/4" />
                                    </div>
                                </div>
                                <div className="mt-5 pt-4 border-t border-clinic-border grid grid-cols-4 gap-2">
                                    {[0, 1, 2, 3].map((slotKey) => (
                                        <Skeleton key={slotKey} className="h-9 rounded-md" />
                                    ))}
                                </div>
                            </div>
                        ))}
                    </LoadingRegion>
                )}

                {!loading && error && (
                    <ErrorState
                        className="mt-6"
                        title="Chưa tải được lịch bác sĩ"
                        description={error}
                        onRetry={reloadPage}
                    />
                )}

                {!loading && !error && !filteredDoctors.length && (
                    <EmptyState
                        className="mt-6"
                        icon={selectedSpecialtyId ? Stethoscope : MagnifyingGlass}
                        title={
                            selectedSpecialtyId
                                ? 'Chuyên khoa này chưa có bác sĩ nhận lịch trực tuyến'
                                : 'Không có bác sĩ khớp với từ khóa'
                        }
                        description={
                            selectedSpecialtyId
                                ? 'Bạn vẫn đặt lịch theo chuyên khoa được, lễ tân sẽ xếp phòng khám khi bạn đến.'
                                : 'Thử từ khóa khác hoặc xóa bộ lọc để xem tất cả bác sĩ.'
                        }
                        actions={
                            <>
                                {selectedSpecialtyId && (
                                    <Link
                                        to={buildQuickBookingPath({ specialtyId: selectedSpecialtyId, appointmentDate: selectedDate })}
                                        className="medpro-btn-primary"
                                    >
                                        Đặt lịch theo chuyên khoa
                                    </Link>
                                )}
                                {hasFilter && (
                                    <button type="button" onClick={resetFilters} className="medpro-btn-secondary">
                                        Xem tất cả bác sĩ
                                    </button>
                                )}
                            </>
                        }
                    />
                )}

                {!loading && !error && filteredDoctors.length > 0 && (
                    <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {filteredDoctors.map((doctor) => {
                            const entry = slotsByDoctor[doctor.id]
                            const availableSlots = entry?.slots || []
                            const visibleSlots = availableSlots.slice(0, MAX_INLINE_SLOTS)
                            const specialtyMeta = getSpecialtyClinicalMetadata(doctor.specialtyCode || doctor.specialty)
                            const doctorBookingPath = buildQuickBookingPath({
                                specialtyId: doctor.specialtyId,
                                doctorId: doctor.id,
                                appointmentDate: selectedDate,
                                doctors,
                            })

                            return (
                                <article
                                    key={doctor.id}
                                    className="medpro-card p-5 flex flex-col justify-between gap-4 min-w-0"
                                >
                                    <div className="flex items-start gap-3 min-w-0">
                                        <DoctorAvatar
                                            name={doctor.name}
                                            initials={doctor.initials}
                                            specialty={doctor.specialty}
                                            specialtyCode={doctor.specialtyCode}
                                            size="md"
                                        />
                                        <div className="min-w-0 flex-1">
                                            <h3 className="text-subheading text-clinic-text truncate">
                                                {formatDoctorHeading(doctor)}
                                            </h3>
                                            <p className="text-body text-clinic-text-secondary">
                                                {doctor.specialty || 'Đa khoa'}
                                            </p>
                                            <p className="mt-1 text-caption text-clinic-text-muted line-clamp-2">
                                                {specialtyMeta.services}
                                            </p>
                                            <dl className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-clinic-text-muted">
                                                <div>
                                                    <dt className="sr-only">Phòng</dt>
                                                    <dd className="inline text-clinic-text">
                                                        {doctor.room || specialtyMeta.floor}
                                                    </dd>
                                                </div>
                                                {doctor.experience && (
                                                    <div>
                                                        <dt className="sr-only">Kinh nghiệm</dt>
                                                        <dd className="inline text-clinic-text">{doctor.experience}</dd>
                                                    </div>
                                                )}
                                                <div>
                                                    <dt className="inline">Phí khám </dt>
                                                    <dd className="inline font-medium text-clinic-text tabular-nums">
                                                        {formatConsultFee(doctor.fee || specialtyMeta.fee)}
                                                    </dd>
                                                </div>
                                            </dl>
                                        </div>
                                    </div>

                                    <div className="pt-4 border-t border-clinic-border">
                                        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                                            <span className="inline-flex items-center gap-1.5 text-label text-clinic-text">
                                                <Clock size={16} weight="regular" className="text-clinic-text-muted" />
                                                <span>Giờ còn trống</span>
                                            </span>
                                            <Link
                                                to={doctorBookingPath}
                                                className="inline-flex items-center min-h-11 sm:min-h-9 px-2 -mx-2 text-label text-clinic-accent hover:text-clinic-accent-hover hover:underline tabular-nums shrink-0"
                                            >
                                                {availableSlots.length > MAX_INLINE_SLOTS
                                                    ? `Xem cả ${availableSlots.length} giờ`
                                                    : 'Đặt lịch'}
                                            </Link>
                                        </div>

                                        {slotsLoading && !entry ? (
                                            <LoadingRegion label="Đang tải giờ trống" className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                                {[0, 1, 2, 3].map((slotKey) => (
                                                    <Skeleton key={slotKey} className="h-9 rounded-md" />
                                                ))}
                                            </LoadingRegion>
                                        ) : entry?.failed ? (
                                            <p className="text-caption text-clinic-text-muted">
                                                Chưa tải được giờ trống. Bấm Đặt lịch để xem trên trang đặt lịch.
                                            </p>
                                        ) : availableSlots.length === 0 ? (
                                            <p className="flex flex-wrap items-center gap-x-2 text-caption text-clinic-text-muted">
                                                <span>Hết giờ trống trong ngày này.</span>
                                                {selectedDate !== tomorrowDate && (
                                                    <button
                                                        type="button"
                                                        onClick={() => updateSelectedDate(tomorrowDate)}
                                                        className="text-label text-clinic-accent hover:underline cursor-pointer"
                                                    >
                                                        Xem ngày mai
                                                    </button>
                                                )}
                                            </p>
                                        ) : (
                                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                                {visibleSlots.map((slot, index) => (
                                                    <Link
                                                        key={slot.value}
                                                        to={buildQuickBookingPath({
                                                            specialtyId: doctor.specialtyId,
                                                            doctorId: doctor.id,
                                                            appointmentDate: selectedDate,
                                                            timeSlot: slot.value,
                                                            doctors,
                                                        })}
                                                        className={`clinical-slot-btn ${index === 0 ? 'clinical-slot-btn-featured' : ''}`}
                                                    >
                                                        {slot.value}
                                                    </Link>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </article>
                            )
                        })}
                    </div>
                )}
            </div>
        </section>
    )
}
