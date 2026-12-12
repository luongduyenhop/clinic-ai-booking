import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
import { patientPortalService } from '../../services/user/PatientPortalService'
import { createPatientBookingAsync, fetchAvailableSlotsAsync } from '../../redux/actions/user/bookingAction'
import { clearLatestBooking } from '../../redux/slices/user/userSlice'
import {
    findBookableSpecialtyMatch,
    getTodayIsoDate,
    isValidFutureOrTodayIsoDate,
    resolveBookingPrefill,
} from '../../utils/helpers/quickBookingHelpers'
import {
    clearBookingDraft,
    clearLatestBookingSnapshot,
    readBookingDraft,
    readLatestBookingSnapshot,
    writeBookingDraft,
    writeLatestBookingSnapshot,
} from '../../utils/helpers/bookingDraftStorage'
import { ArrowLeft, ArrowRight, Info, ShieldCheck } from '../../components/common/ClinicIcon'
import { ErrorState, LoadingRegion, Skeleton } from '../../components/common/ClinicStates'
import { reloadPage } from '../../utils/helpers/reloadPage'

const PHONE_REGEX = new RegExp('^0\\d{9}$')

function clampStepForBooking(rawStep, bookingState) {
    const requested = Number(rawStep)
    const hasDoctor = Boolean(bookingState?.specialtyId && bookingState?.doctorId)
    const hasSlot = Boolean(hasDoctor && bookingState?.appointmentDate && bookingState?.timeSlot)
    if (requested >= 3 && hasSlot) return 3
    if (requested >= 2 && hasDoctor) return 2
    return 1
}

export default function BookingPage() {
    const [searchParams, setSearchParams] = useSearchParams()
    const location = useLocation()
    const [initialDraft] = useState(() => readBookingDraft())
    const [persistedBooking, setPersistedBooking] = useState(() => readLatestBookingSnapshot())
    const aiRecommendation = location.state?.aiRecommendation || initialDraft?.aiRecommendation || null
    const [initialReason] = useState(
        () => location.state?.aiRecommendation?.symptoms || initialDraft?.reason || ''
    )
    const { specialties, doctors, loading: catalogLoading, error: catalogError } = useMedicalCatalog()
    const dispatch = useDispatch()
    const { user, isAuthenticated } = useSelector((state) => state.app.auth)
    const { availableSlots, slotsLoading, slotsError, loading, bookingError, latestBooking, portalData } = useSelector((state) => state.user.user)
    const [contactPhone, setContactPhone] = useState('')
    const [familyMembers, setFamilyMembers] = useState([])
    const requestedSpecialty = searchParams.get('specialty') || ''
    const requestedDoctor = searchParams.get('doctor') || ''
    const requestedDate = searchParams.get('date') || ''
    const requestedSlot = searchParams.get('slot') || ''
    const requestedStepParam = searchParams.get('step')
    const bookedCodeParam = searchParams.get('booked') || ''
    const [step, setStep] = useState(1)
    const [booking, setBooking] = useState({ specialtyId: '', doctorId: '', appointmentDate: '', timeSlot: '' })
    const [slotConflict, setSlotConflict] = useState(null)
    const hydratedRef = useRef(false)
    const lastPrefillSigRef = useRef(null)
    const prevStepRef = useRef(1)
    const bookingRef = useRef(booking)

    useEffect(() => {
        bookingRef.current = booking
    }, [booking])

    const commitBooking = useCallback((nextOrUpdater) => {
        setBooking((current) => {
            const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(current) : nextOrUpdater
            bookingRef.current = next
            return next
        })
    }, [])

    const goToStep = useCallback((nextStep, { replace = false, bookingState = bookingRef.current } = {}) => {
        const clamped = clampStepForBooking(nextStep, bookingState)
        setStep(clamped)
        setSearchParams((prev) => {
            const nextParams = new URLSearchParams(prev)
            nextParams.delete('booked')
            if (clamped <= 1) {
                nextParams.delete('step')
            } else {
                nextParams.set('step', String(clamped))
            }
            return nextParams
        }, { replace })
    }, [setSearchParams])

    useEffect(() => {
        if (catalogLoading || catalogError) return
        const hasQueryPrefill = Boolean(requestedSpecialty || requestedDoctor || requestedDate || requestedSlot)
        const prefillSig = `${requestedSpecialty}|${requestedDoctor}|${requestedDate}|${requestedSlot}`
        const currentUrlStep = new URLSearchParams(location.search).get('step')
        if (hasQueryPrefill) {
            if (hydratedRef.current && lastPrefillSigRef.current === prefillSig) return
            const resolved = resolveBookingPrefill({
                specialties,
                doctors,
                requestedSpecialty,
                requestedDoctor,
                requestedDate,
                requestedSlot,
            })
            const nextStep = clampStepForBooking(currentUrlStep || resolved.initialStep, resolved.booking)
            lastPrefillSigRef.current = prefillSig
            commitBooking(resolved.booking)
            setStep(nextStep)
            prevStepRef.current = nextStep
            hydratedRef.current = true
            return
        }
        if (!hydratedRef.current) {
            const draftBooking = initialDraft?.booking
            let restored = { specialtyId: '', doctorId: '', appointmentDate: '', timeSlot: '' }
            if (draftBooking?.specialtyId && specialties.some((s) => s.id === draftBooking.specialtyId)) {
                const doctorValid =
                    draftBooking.doctorId &&
                    doctors.some((d) => d.id === draftBooking.doctorId && d.specialtyId === draftBooking.specialtyId)
                const validDate =
                    doctorValid && isValidFutureOrTodayIsoDate(draftBooking.appointmentDate)
                        ? draftBooking.appointmentDate
                        : ''
                restored = {
                    specialtyId: draftBooking.specialtyId,
                    doctorId: doctorValid ? draftBooking.doctorId : '',
                    appointmentDate: validDate,
                    timeSlot: validDate && draftBooking.timeSlot ? draftBooking.timeSlot : '',
                }
            }
            const targetStep = clampStepForBooking(currentUrlStep || initialDraft?.step || 1, restored)
            lastPrefillSigRef.current = prefillSig
            commitBooking(restored)
            setStep(targetStep)
            prevStepRef.current = targetStep
            hydratedRef.current = true
        }
    }, [
        catalogLoading,
        catalogError,
        specialties,
        doctors,
        requestedSpecialty,
        requestedDoctor,
        requestedDate,
        requestedSlot,
        location.search,
        initialDraft,
        commitBooking,
    ])

    useEffect(() => {
        if (!hydratedRef.current) return
        const urlStep = requestedStepParam ? Number(requestedStepParam) : 1
        const clamped = clampStepForBooking(urlStep, bookingRef.current)
        setStep(clamped)
    }, [requestedStepParam])

    useEffect(() => {
        if (!hydratedRef.current) return
        if (prevStepRef.current !== step) {
            prevStepRef.current = step
            window.scrollTo({ top: 0, behavior: 'smooth' })
        }
    }, [step])

    useEffect(() => {
        if (!isAuthenticated) return undefined
        let alive = true
        Promise.allSettled([
            patientPortalService.getProfile(),
            patientPortalService.getFamilyMembers(),
        ]).then(([profileResult, familyResult]) => {
            if (!alive) return
            if (profileResult.status === 'fulfilled') {
                const profile = profileResult.value?.data?.data || {}
                const phone = profile.so_dien_thoai || profile.phone || ''
                if (phone) setContactPhone(phone)
            }
            if (familyResult.status === 'fulfilled') {
                const list = familyResult.value?.data?.data
                if (Array.isArray(list)) setFamilyMembers(list)
            }
        })
        return () => {
            alive = false
        }
    }, [isAuthenticated])

    useEffect(() => () => { dispatch(clearLatestBooking()) }, [dispatch])
    useEffect(() => {
        if (booking.doctorId && booking.appointmentDate) {
            dispatch(fetchAvailableSlotsAsync({ doctorId: booking.doctorId, appointmentDate: booking.appointmentDate }))
        }
    }, [booking.doctorId, booking.appointmentDate, dispatch])

    const validationSchema = useMemo(() => {
        const todayIso = getTodayIsoDate()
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
                    return value <= todayIso
                }),
            guestGender: Yup.string().oneOf(['Nam', 'Nữ', 'Khác']),
        })
    }, [isAuthenticated])

    const resolvedFamilyMembers = useMemo(
        () => (familyMembers.length ? familyMembers : portalData?.familyMembers || []),
        [familyMembers, portalData?.familyMembers]
    )
    const resolvedContactPhone = contactPhone || user?.so_dien_thoai || user?.phone || ''

    const formik = useFormik({
        enableReinitialize: true,
        initialValues: {
            guestFullName: initialDraft?.guestFullName || '',
            guestPhone: initialDraft?.guestPhone || '',
            guestDob: initialDraft?.guestDob || '',
            guestGender: initialDraft?.guestGender || 'Khác',
            familyMemberId: '',
            reason: initialReason,
            accepted: false,
        },
        validationSchema,
        onSubmit: async (patient) => {
            if (slotsLoading || !availableSlots.some((slot) => slot.available && slot.value === booking.timeSlot)) {
                goToStep(2)
                return
            }
            const selectedFamilyMember =
                isAuthenticated && patient.familyMemberId
                    ? resolvedFamilyMembers.find((item) => String(item.id) === String(patient.familyMemberId)) || null
                    : null
            const result = await dispatch(
                createPatientBookingAsync({
                    ...booking,
                    patient,
                    selectedFamilyMember,
                    aiRecommendation,
                    isGuest: !isAuthenticated,
                })
            )
            if (createPatientBookingAsync.fulfilled.match(result)) {
                clearBookingDraft()
                writeLatestBookingSnapshot(result.payload)
                setPersistedBooking(result.payload)
                setSearchParams({ booked: result.payload.appointmentCode }, { replace: true })
                window.scrollTo(0, 0)
            } else if (result.payload?.status === 409) {
                setSlotConflict({ date: booking.appointmentDate, timeSlot: booking.timeSlot })
                updateBooking({ timeSlot: '' })
                goToStep(2)
                dispatch(fetchAvailableSlotsAsync({ doctorId: booking.doctorId, appointmentDate: booking.appointmentDate }))
            }
        },
    })

    const activeSuccessBooking = useMemo(() => {
        if (latestBooking) return latestBooking
        if (bookedCodeParam && persistedBooking?.appointmentCode === bookedCodeParam) {
            return persistedBooking
        }
        return null
    }, [latestBooking, bookedCodeParam, persistedBooking])

    useEffect(() => {
        if (activeSuccessBooking) {
            window.scrollTo(0, 0)
        }
    }, [activeSuccessBooking])

    const persistDraftNow = useCallback((stepOverride) => {
        if (!hydratedRef.current || activeSuccessBooking) return
        writeBookingDraft({
            booking: bookingRef.current,
            step: stepOverride ?? step,
            reason: formik.values.reason,
            guestFullName: formik.values.guestFullName,
            guestPhone: formik.values.guestPhone,
            guestDob: formik.values.guestDob,
            guestGender: formik.values.guestGender,
            aiRecommendation,
        })
    }, [
        activeSuccessBooking,
        step,
        formik.values.reason,
        formik.values.guestFullName,
        formik.values.guestPhone,
        formik.values.guestDob,
        formik.values.guestGender,
        aiRecommendation,
    ])

    useEffect(() => {
        persistDraftNow()
    }, [persistDraftNow, booking])

    const updateBooking = (patch) => commitBooking((current) => {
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

    const recommendedSpecialty = useMemo(() => {
        if (!aiRecommendation) return null
        return findBookableSpecialtyMatch(specialties, {
            specialtyId: aiRecommendation.recommendedSpecialtyId,
            specialtyName: aiRecommendation.specialtyName,
        })
    }, [aiRecommendation, specialties])

    const selectedSpecialty = useMemo(
        () => specialties.find((item) => item.id === booking.specialtyId) || null,
        [specialties, booking.specialtyId]
    )

    if (activeSuccessBooking) return (
        <section className="bg-clinic-canvas py-10 sm:py-16 px-4 min-h-[calc(100vh-72px)]">
            <BookingSuccess
                booking={activeSuccessBooking}
                specialties={specialties}
                doctors={doctors}
                isAuthenticated={isAuthenticated}
                onBookAnother={() => {
                    clearBookingDraft()
                    clearLatestBookingSnapshot()
                    setPersistedBooking(null)
                    const resetBooking = { specialtyId: '', doctorId: '', appointmentDate: '', timeSlot: '' }
                    commitBooking(resetBooking)
                    setStep(1)
                    prevStepRef.current = 1
                    setSearchParams({}, { replace: true })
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

    const recommendedName = recommendedSpecialty?.name || aiRecommendation?.specialtyName
    const switchedAwayFromRecommendation = Boolean(
        aiRecommendation && selectedSpecialty && recommendedSpecialty && selectedSpecialty.id !== recommendedSpecialty.id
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
                        <div className="mt-4 clinic-callout clinic-callout-info flex-wrap items-center justify-between gap-2">
                            <div className="flex items-start gap-2 min-w-0 flex-1">
                                <Info size={18} weight="regular" className="shrink-0 mt-0.5 text-clinic-accent" />
                                <span>
                                    {switchedAwayFromRecommendation ? (
                                        <>
                                            Gợi ý theo triệu chứng là <strong className="font-medium">{recommendedName}</strong>. Bạn đang chọn khám tại <strong className="font-medium">{selectedSpecialty.name}</strong>.
                                        </>
                                    ) : (
                                        <>
                                            Theo triệu chứng bạn mô tả, nên khám <strong className="font-medium">{recommendedName}</strong>. Chuyên khoa này đã được chọn sẵn.
                                        </>
                                    )}
                                </span>
                            </div>
                            {switchedAwayFromRecommendation && Number(recommendedSpecialty?.doctorCount || 0) > 0 && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        const nextBooking = {
                                            specialtyId: recommendedSpecialty.id,
                                            doctorId: '',
                                            appointmentDate: '',
                                            timeSlot: '',
                                        }
                                        commitBooking(nextBooking)
                                        goToStep(1, { bookingState: nextBooking })
                                    }}
                                    className="text-label text-clinic-accent hover:underline shrink-0 cursor-pointer"
                                >
                                    Về khoa gợi ý
                                </button>
                            )}
                        </div>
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
                                        onClick={() => goToStep(2)}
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
                                    onChangeDoctor={() => goToStep(1)}
                                    retryLabel="Tải lại khung giờ"
                                />
                                <div className="mt-6 flex flex-col-reverse gap-3 border-t border-clinic-border pt-5 sm:flex-row sm:justify-between">
                                    <button type="button" className="medpro-btn-secondary w-full sm:w-auto" onClick={() => goToStep(1)}>
                                        <ArrowLeft size={16} weight="regular" />
                                        <span>Quay lại</span>
                                    </button>
                                    <button
                                        type="button"
                                        className="medpro-btn-primary w-full sm:w-auto"
                                        disabled={!canContinueToPatient}
                                        onClick={() => goToStep(3)}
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
                                contactPhone={resolvedContactPhone}
                                familyMembers={resolvedFamilyMembers}
                                isAuthenticated={isAuthenticated}
                                loading={loading}
                                error={bookingError}
                                onBack={() => goToStep(2)}
                                onBeforeLogin={() => persistDraftNow(3)}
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
