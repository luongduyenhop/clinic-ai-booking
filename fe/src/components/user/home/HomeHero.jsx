import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMedicalCatalog } from '../../../services/user/MedicalCatalogService'
import {
    buildQuickBookingPath,
    formatDoctorHeading,
    getDefaultScheduleDate,
    getTodayIsoDate,
} from '../../../utils/helpers/quickBookingHelpers'
import { CalendarCheck, WarningCircle } from '../../common/ClinicIcon'

function formatIsoToVnShort(isoDate = '') {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || '').trim())
    if (!match) return isoDate
    return `${match[3]}/${match[2]}/${match[1]}`
}

export default function HomeHero({
    selectedSpecialtyId,
    onSpecialtySelect,
    selectedDate,
    onDateSelect,
}) {
    const navigate = useNavigate()
    const { specialties, doctors, loading, error } = useMedicalCatalog()
    const [todayDate] = useState(() => getTodayIsoDate())
    const [localSpecialtyId, setLocalSpecialtyId] = useState('')
    const [doctorId, setDoctorId] = useState('')
    const [localDate, setLocalDate] = useState(() => getDefaultScheduleDate())
    const [heroWebpFailed, setHeroWebpFailed] = useState(false)

    const specialtyId = selectedSpecialtyId !== undefined ? selectedSpecialtyId : localSpecialtyId
    const appointmentDate = selectedDate !== undefined ? selectedDate : localDate

    const updateSpecialty = (nextId) => {
        if (onSpecialtySelect) onSpecialtySelect(nextId)
        else setLocalSpecialtyId(nextId)
    }

    const updateDate = (nextDate) => {
        if (onDateSelect) onDateSelect(nextDate)
        else setLocalDate(nextDate)
    }

    const filteredDoctors = useMemo(() => {
        if (!specialtyId) return doctors
        return doctors.filter((doc) => doc.specialtyId === specialtyId)
    }, [doctors, specialtyId])

    const handleSpecialtyChange = (event) => {
        const nextSpecialtyId = event.target.value
        updateSpecialty(nextSpecialtyId)
        if (doctorId && nextSpecialtyId) {
            const currentDoctor = doctors.find((doc) => doc.id === doctorId)
            if (currentDoctor && currentDoctor.specialtyId !== nextSpecialtyId) {
                setDoctorId('')
            }
        }
    }

    const handleDoctorChange = (event) => {
        const nextDoctorId = event.target.value
        setDoctorId(nextDoctorId)
        if (nextDoctorId && !specialtyId) {
            const selectedDoctor = doctors.find((doc) => doc.id === nextDoctorId)
            if (selectedDoctor?.specialtyId) {
                updateSpecialty(selectedDoctor.specialtyId)
            }
        }
    }

    const handleQuickBookSubmit = (event) => {
        event.preventDefault()
        navigate(
            buildQuickBookingPath({
                specialtyId,
                doctorId,
                appointmentDate,
                doctors,
            })
        )
    }

    return (
        <section className="bg-clinic-canvas">
            <div className="relative bg-clinic-chrome overflow-hidden">
                <picture className="absolute inset-0 w-full h-full">
                    {!heroWebpFailed && (
                        <source srcSet="/images/hospital-corridor.webp" type="image/webp" />
                    )}
                    <img
                        src="/images/hospital-corridor.jpg"
                        width={1376}
                        height={768}
                        fetchPriority="high"
                        decoding="async"
                        onError={() => setHeroWebpFailed(true)}
                        alt="Hành lang khu khám ngoại trú của phòng khám Clinic-AI"
                        className="w-full h-full hero-photo-position"
                    />
                </picture>
                <div className="hero-clinic-scrim absolute inset-0" aria-hidden="true" />

                <div className="public-container relative z-10">
                    <div className="max-w-2xl pt-12 pb-20 sm:pt-16 sm:pb-24 lg:pt-20 lg:pb-28">
                        <h1 className="text-title sm:text-display text-clinic-on-chrome text-balance">
                            Đặt lịch khám với bác sĩ chuyên khoa
                        </h1>

                        <p className="mt-4 max-w-lg text-body-lg text-clinic-on-chrome-muted text-pretty">
                            Chọn bác sĩ và giờ khám còn trống, nhận mã hẹn ngay sau khi đặt. Chưa rõ nên khám khoa nào thì trả lời vài câu hỏi về triệu chứng để được gợi ý.
                        </p>

                        <div className="mt-6">
                            <Link
                                to="/khao-sat-trieu-chung"
                                className="hero-clinic-secondary inline-flex items-center min-h-11 px-4 text-label"
                            >
                                Gợi ý chuyên khoa theo triệu chứng
                            </Link>
                        </div>
                    </div>
                </div>
            </div>

            <div className="public-container relative z-10 -mt-10 sm:-mt-12 pb-4">
                <form
                    onSubmit={handleQuickBookSubmit}
                    aria-label="Thanh đặt lịch nhanh"
                    className="medpro-card p-4 sm:p-5"
                >
                    {error && (
                        <p role="alert" className="mb-4 flex items-start gap-2 text-caption text-clinic-danger">
                            <WarningCircle size={16} weight="regular" className="shrink-0 mt-px" />
                            <span>{error}</span>
                        </p>
                    )}

                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1.15fr_1.25fr_0.9fr_auto] items-end">
                        <div>
                            <label htmlFor="hero-specialty" className="medpro-label">
                                Chuyên khoa
                            </label>
                            <select
                                id="hero-specialty"
                                value={specialtyId}
                                onChange={handleSpecialtyChange}
                                disabled={loading}
                                className="medpro-input"
                            >
                                <option value="">
                                    {loading ? 'Đang tải...' : 'Tất cả chuyên khoa'}
                                </option>
                                {specialties.map((item) => (
                                    <option key={item.id} value={item.id}>
                                        {item.name}{item.room ? ` (${item.room})` : ''}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label htmlFor="hero-doctor" className="medpro-label">
                                Bác sĩ
                            </label>
                            <select
                                id="hero-doctor"
                                value={doctorId}
                                onChange={handleDoctorChange}
                                disabled={loading}
                                className="medpro-input"
                            >
                                <option value="">
                                    {loading ? 'Đang tải...' : 'Bác sĩ nào cũng được'}
                                </option>
                                {filteredDoctors.map((doc) => (
                                    <option key={doc.id} value={doc.id}>
                                        {formatDoctorHeading(doc)}
                                        {!specialtyId && doc.specialty ? ` — ${doc.specialty}` : ''}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label htmlFor="hero-date" className="medpro-label">
                                Ngày khám
                            </label>
                            <div className="relative">
                                <div className="medpro-input flex items-center justify-between gap-2 tabular-nums pointer-events-none">
                                    <span>{formatIsoToVnShort(appointmentDate)}</span>
                                    <CalendarCheck size={16} className="text-clinic-text-muted shrink-0" />
                                </div>
                                <input
                                    id="hero-date"
                                    type="date"
                                    min={todayDate}
                                    value={appointmentDate}
                                    onClick={(event) => event.currentTarget.showPicker?.()}
                                    onChange={(event) => updateDate(event.target.value)}
                                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                />
                            </div>
                        </div>

                        <button type="submit" className="medpro-btn-primary sm:col-span-2 lg:col-span-1">
                            Tìm giờ khám
                        </button>
                    </div>
                </form>
            </div>
        </section>
    )
}
