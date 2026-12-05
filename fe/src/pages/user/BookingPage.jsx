import { useEffect, useMemo, useState } from 'react'
import { useFormik } from 'formik'
import * as Yup from 'yup'
import { useDispatch, useSelector } from 'react-redux'
import { useLocation, useSearchParams } from 'react-router-dom'
import BookingStepper from '../../components/user/booking/BookingStepper'
import SpecialtyDoctorStep from '../../components/user/booking/SpecialtyDoctorStep'
import DateSlotStep from '../../components/user/booking/DateSlotStep'
import PatientInfoStep from '../../components/user/booking/PatientInfoStep'
import BookingSummary from '../../components/user/booking/BookingSummary'
import BookingSuccess from '../../components/user/booking/BookingSuccess'
import { useMedicalCatalog } from '../../services/user/MedicalCatalogService'
import { createPatientBookingAsync, fetchAvailableSlotsAsync } from '../../redux/actions/user/bookingAction'
import { clearLatestBooking } from '../../redux/slices/user/userSlice'
import { resolveBookingPrefill } from '../../utils/helpers/quickBookingHelpers'
import { ArrowLeft, ArrowRight, Info, ShieldCheck } from '../../components/common/ClinicIcon'
import { ErrorState, LoadingRegion, Skeleton } from '../../components/common/ClinicStates'
import { reloadPage } from '../../utils/helpers/reloadPage'

const PHONE_REGEX = new RegExp('^0\\d{9}$')

export default function BookingPage() {
    const [searchParams] = useSearchParams()
    const location = useLocation()
    const aiRecommendation = location.state?.aiRecommendation || null
    const { specialties, doctors, loading: catalogLoading, error: catalogError } = useMedicalCatalog()
    const dispatch = useDispatch()
    const { user, isAuthenticated } = useSelector((state) => state.app.auth)
    const { availableSlots, slotsLoading, slotsError, loading, bookingError, latestBooking } = useSelector((state) => state.user.user)
    const requestedSpecialty = searchParams.get('specialty') || ''
    const requestedDoctor = searchParams.get('doctor') || ''
    const requestedDate = searchParams.get('date') || ''
    const requestedSlot = searchParams.get('slot') || ''
    const [step, setStep] = useState(1)
    const [booking, setBooking] = useState({ specialtyId: '', doctorId: '', appointmentDate: '', timeSlot: '' })
    const [slotConflict, setSlotConflict] = useState(null)

    useEffect(() => {
        if (catalogLoading || catalogError) return
        const resolved = resolveBookingPrefill({
            specialties,
            doctors,
            requestedSpecialty,
            requestedDoctor,
            requestedDate,
            requestedSlot,
        })
        setBooking(resolved.booking)
        setStep(resolved.initialStep)
    }, [catalogLoading, catalogError, specialties, doctors, requestedSpecialty, requestedDoctor, requestedDate, requestedSlot])

    useEffect(() => () => { dispatch(clearLatestBooking()) }, [dispatch])
    useEffect(() => {
        if (booking.doctorId && booking.appointmentDate) dispatch(fetchAvailableSlotsAsync({ doctorId: booking.doctorId, appointmentDate: booking.appointmentDate }))
    }, [booking.doctorId, booking.appointmentDate, dispatch])

    const validationSchema = useMemo(() => {
        const baseFields = {
            reason: Yup.string().max(500, 'Nội dung tối đa 500 ký tự'),
            accepted: Yup.boolean().oneOf([true], 'Bạn cần đồng ý với chính sách bảo mật'),
        }
        if (isAuthenticated) {
            return Yup.object(baseFields)
        }
        return Yup.object({
            ...baseFields,
            guestFullName: Yup.string()
                .trim()
                .min(2, 'Họ và tên tối thiểu 2 ký tự')
                .max(100, 'Họ và tên tối đa 100 ký tự')
                .required('Vui lòng nhập họ và tên người khám'),
            guestPhone: Yup.string()
                .trim()
                .matches(PHONE_REGEX, 'Số điện thoại gồm 10 chữ số và bắt đầu bằng số 0')
                .required('Vui lòng nhập số điện thoại liên hệ'),
            guestDob: Yup.string()
                .nullable()
                .test('valid-dob', 'Ngày sinh không được vượt quá ngày hiện tại', (value) => {
                    if (!value) return true
                    return value <= new Date().toISOString().slice(0, 10)
                }),
            guestGender: Yup.string().oneOf(['Nam', 'Nữ', 'Khác']),
        })
    }, [isAuthenticated])

    const formik = useFormik({
        enableReinitialize: true,
        initialValues: {
            guestFullName: '',
            guestPhone: '',
            guestDob: '',
            guestGender: 'Khác',
            reason: '',
            accepted: false,
        },
        validationSchema,
        onSubmit: async (patient) => {
            if (slotsLoading || !availableSlots.some((slot) => slot.available && slot.value === booking.timeSlot)) {
                setStep(2)
                return
            }
            const result = await dispatch(
                createPatientBookingAsync({
                    ...booking,
                    patient,
                    aiRecommendation,
                    isGuest: !isAuthenticated,
                })
            )
            if (createPatientBookingAsync.fulfilled.match(result)) window.scrollTo({ top: 0, behavior: 'smooth' })
            else if (result.payload?.status === 409) {
                setSlotConflict({ date: booking.appointmentDate, timeSlot: booking.timeSlot })
                updateBooking({ timeSlot: '' })
                setStep(2)
                dispatch(fetchAvailableSlotsAsync({ doctorId: booking.doctorId, appointmentDate: booking.appointmentDate }))
            }
        },
    })

    const updateBooking = (patch) => setBooking((current) => {
        const next = { ...current, ...patch }
        const specialtyChanged = 'specialtyId' in patch && patch.specialtyId !== current.specialtyId
        const doctorChanged = 'doctorId' in patch && patch.doctorId !== current.doctorId
        if (specialtyChanged || doctorChanged) {
            if (current.timeSlot || (doctorChanged && current.doctorId)) {
                next.appointmentDate = ''
            }
            next.timeSlot = ''
        }
        return next
    })
    const validSlot = !slotsLoading && availableSlots.some((slot) => slot.available && slot.value === booking.timeSlot)
    const canContinueToSlots = Boolean(booking.specialtyId && booking.doctorId)
    const canContinueToPatient = Boolean(booking.appointmentDate && booking.timeSlot && validSlot)

    if (latestBooking) return (
        <section className="bg-clinic-canvas py-10 sm:py-16 px-4 min-h-[calc(100vh-72px)]">
            <BookingSuccess
                booking={latestBooking}
                specialties={specialties}
                doctors={doctors}
                onBookAnother={() => {
                    setBooking({ specialtyId: '', doctorId: '', appointmentDate: '', timeSlot: '' })
                    setStep(1)
                    formik.resetForm()
                    dispatch(clearLatestBooking())
                }}
            />
        </section>
    )

    if (catalogLoading) return (
        <section className="bg-clinic-canvas py-8 sm:py-12 min-h-[calc(100vh-72px)]">
            <div className="public-container">
                <LoadingRegion label="Đang tải chuyên khoa và bác sĩ">
                    <Skeleton className="h-7 w-64" />
                    <Skeleton className="mt-3 h-4 w-80 max-w-full" />
                    <div className="mt-8 grid lg:grid-cols-[1fr_320px] gap-6 items-start">
                        <div className="medpro-card p-5 sm:p-6">
                            <div className="grid grid-cols-3 gap-3">
                                {[0, 1, 2].map((key) => (
                                    <Skeleton key={key} className="h-8" />
                                ))}
                            </div>
                            <div className="mt-8 grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
                                {[0, 1, 2, 3, 4, 5].map((key) => (
                                    <Skeleton key={key} className="h-20 rounded-lg" />
                                ))}
                            </div>
                        </div>
                        <div className="medpro-card p-5 space-y-4">
                            {[0, 1, 2, 3].map((key) => (
                                <Skeleton key={key} className="h-9" />
                            ))}
                        </div>
                    </div>
                </LoadingRegion>
            </div>
        </section>
    )

    if (catalogError) return (
        <section className="bg-clinic-canvas py-12 min-h-[calc(100vh-72px)]">
            <div className="public-container max-w-2xl">
                <ErrorState
                    title="Chưa mở được trang đặt lịch"
                    description={catalogError}
                    onRetry={reloadPage}
                />
            </div>
        </section>
    )

    return (
        <section className="bg-clinic-canvas py-8 sm:py-12 min-h-[calc(100vh-72px)]">
            <div className="public-container">
                <div className="max-w-2xl">
                    <h1 className="text-title text-clinic-text">Đặt lịch khám</h1>
                    <p className="mt-1 text-body text-clinic-text-secondary">
                        Chọn bác sĩ, giờ khám và để lại thông tin liên hệ. Mã hẹn hiện ngay khi đặt xong.
                    </p>
                    {aiRecommendation && (
                        <p className="mt-4 clinic-callout clinic-callout-info">
                            <Info size={18} weight="regular" className="shrink-0 mt-0.5 text-clinic-accent" />
                            <span>
                                Theo triệu chứng bạn mô tả, nên khám <strong className="font-medium">{aiRecommendation.specialtyName}</strong>. Chuyên khoa này đã được chọn sẵn.
                            </span>
                        </p>
                    )}
                </div>

                <div className="mt-8 grid lg:grid-cols-[1fr_320px] gap-6 items-start">
                    <div className="medpro-card min-w-0 p-5 sm:p-6">
                        <BookingStepper currentStep={step} />
                        <div className="my-6 border-t border-clinic-border" />

                        {step === 1 && (
                            <>
                                <SpecialtyDoctorStep
                                    values={booking}
                                    onChange={updateBooking}
                                    specialties={specialties}
                                    doctors={doctors}
                                    loading={catalogLoading}
                                    error={catalogError}
                                />
                                <div className="mt-6 flex justify-end border-t border-clinic-border pt-5">
                                    <button
                                        type="button"
                                        className="medpro-btn-primary w-full sm:w-auto"
                                        disabled={!canContinueToSlots || catalogLoading}
                                        onClick={() => setStep(2)}
                                    >
                                        <span>Chọn ngày giờ</span>
                                        <ArrowRight size={16} weight="regular" />
                                    </button>
                                </div>
                            </>
                        )}

                        {step === 2 && (
                            <>
                                <DateSlotStep
                                    appointmentDate={booking.appointmentDate}
                                    timeSlot={booking.timeSlot}
                                    slots={availableSlots}
                                    loading={slotsLoading}
                                    error={slotsError}
                                    slotConflict={slotConflict}
                                    onDateChange={(appointmentDate) => {
                                        if (appointmentDate !== slotConflict?.date) setSlotConflict(null)
                                        updateBooking({ appointmentDate, timeSlot: '' })
                                    }}
                                    onSlotChange={(timeSlot) => updateBooking({ timeSlot })}
                                    onRetry={() => {
                                        updateBooking({ timeSlot: '' })
                                        dispatch(fetchAvailableSlotsAsync({ doctorId: booking.doctorId, appointmentDate: booking.appointmentDate }))
                                    }}
                                    retryLabel="Tải lại khung giờ"
                                />
                                <div className="mt-6 flex flex-col-reverse gap-3 border-t border-clinic-border pt-5 sm:flex-row sm:justify-between">
                                    <button type="button" className="medpro-btn-secondary w-full sm:w-auto" onClick={() => setStep(1)}>
                                        <ArrowLeft size={16} weight="regular" />
                                        <span>Quay lại</span>
                                    </button>
                                    <button
                                        type="button"
                                        className="medpro-btn-primary w-full sm:w-auto"
                                        disabled={!canContinueToPatient}
                                        onClick={() => setStep(3)}
                                    >
                                        <span>Nhập thông tin</span>
                                        <ArrowRight size={16} weight="regular" />
                                    </button>
                                </div>
                            </>
                        )}

                        {step === 3 && (
                            <PatientInfoStep
                                formik={formik}
                                user={user}
                                isAuthenticated={isAuthenticated}
                                loading={loading}
                                error={bookingError}
                                onBack={() => setStep(2)}
                            />
                        )}
                    </div>

                    <div className="space-y-3 lg:sticky lg:top-24">
                        <BookingSummary booking={booking} specialties={specialties} doctors={doctors} />
                        <p className="flex items-start gap-2 px-1 text-caption text-clinic-text-muted">
                            <ShieldCheck size={16} weight="regular" className="shrink-0 mt-px" />
                            <span>Thông tin của bạn chỉ dùng để xác nhận và phục vụ lịch hẹn này.</span>
                        </p>
                    </div>
                </div>
            </div>
        </section>
    )
}
