import { useCallback, useEffect, useState } from 'react'
import { Modal, Input } from 'antd'
import { Link } from 'react-router-dom'
import { useDispatch, useSelector } from 'react-redux'
import PatientPageHeader from '../../../components/user/patient/PatientPageHeader'
import AppointmentCard from '../../../components/user/patient/AppointmentCard'
import {
    PatientEmpty,
    PatientError,
    PatientLoading,
} from '../../../components/user/patient/PatientPageState'
import { CalendarPlus, WarningCircle } from '../../../components/common/ClinicIcon'
import {
    fetchPatientAppointmentsAsync,
    fetchPatientPortalAsync,
} from '../../../redux/actions/user/patientPortalAction'
import { patientPortalService } from '../../../services/user/PatientPortalService'
import { bookingService } from '../../../services/user/BookingService'
import { AppToast } from '../../../components/common/AppNotification'
import { toFriendlyErrorMessage } from '../../../utils/helpers/clientErrorHelper'
import { getTodayIsoDate } from '../../../utils/helpers/quickBookingHelpers'

const filters = [
    { id: 'ALL', label: 'Tất cả' },
    { id: 'UPCOMING', label: 'Sắp tới' },
    { id: 'COMPLETED', label: 'Đã khám' },
    { id: 'CANCELLED', label: 'Đã hủy' },
]

export default function PatientAppointmentsPage() {
    const dispatch = useDispatch()
    const [filter, setFilter] = useState('ALL')
    const [cancelTarget, setCancelTarget] = useState(null)
    const [cancelReason, setCancelReason] = useState('')
    const [cancelling, setCancelling] = useState(false)
    const [rescheduleTarget, setRescheduleTarget] = useState(null)
    const [rescheduleDate, setRescheduleDate] = useState('')
    const [rescheduleSlot, setRescheduleSlot] = useState('')
    const [rescheduleReason, setRescheduleReason] = useState('')
    const [rescheduleSlots, setRescheduleSlots] = useState([])
    const [loadingSlots, setLoadingSlots] = useState(false)
    const [rescheduleError, setRescheduleError] = useState('')
    const [rescheduling, setRescheduling] = useState(false)
    const [isOnline, setIsOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))
    const { portalData, portalLoading, portalError } = useSelector((state) => state.user.user)
    const todayIso = getTodayIsoDate()

    useEffect(() => {
        const handleOnline = () => setIsOnline(true)
        const handleOffline = () => setIsOnline(false)
        window.addEventListener('online', handleOnline)
        window.addEventListener('offline', handleOffline)
        return () => {
            window.removeEventListener('online', handleOnline)
            window.removeEventListener('offline', handleOffline)
        }
    }, [])

    useEffect(() => {
        if (!portalLoading) {
            dispatch(fetchPatientAppointmentsAsync())
        }
    }, [dispatch, portalLoading])

    const openCancel = (appointment) => {
        setCancelReason('')
        setCancelTarget(appointment)
    }

    const loadRescheduleSlots = useCallback(async (target, targetDate) => {
        if (!target?.doctorId || !targetDate) return
        setLoadingSlots(true)
        setRescheduleError('')
        try {
            const slots = await bookingService.getAvailableSlots({
                doctorId: target.doctorId,
                appointmentDate: targetDate,
            })
            const filtered = slots.filter(
                (slot) => !(targetDate === target.appointmentDate && slot.value === target.timeSlot)
            )
            setRescheduleSlots(filtered)
        } catch (err) {
            setRescheduleSlots([])
            setRescheduleError(toFriendlyErrorMessage(err, 'Không thể tải khung giờ trống của bác sĩ. Vui lòng thử lại.'))
        } finally {
            setLoadingSlots(false)
        }
    }, [])

    const openReschedule = (appointment) => {
        const defaultDate =
            appointment.appointmentDate && appointment.appointmentDate >= todayIso
                ? appointment.appointmentDate
                : todayIso
        setRescheduleTarget(appointment)
        setRescheduleDate(defaultDate)
        setRescheduleSlot('')
        setRescheduleReason('')
        setRescheduleError('')
        setRescheduleSlots([])
        loadRescheduleSlots(appointment, defaultDate)
    }

    const handleRescheduleDateChange = (nextDate) => {
        setRescheduleDate(nextDate)
        setRescheduleSlot('')
        if (nextDate && nextDate < todayIso) {
            setRescheduleSlots([])
            setRescheduleError('Không thể đổi lịch sang ngày trong quá khứ.')
            return
        }
        loadRescheduleSlots(rescheduleTarget, nextDate)
    }

    const submitReschedule = async () => {
        if (!rescheduleTarget || !rescheduleDate || !rescheduleSlot) return
        setRescheduling(true)
        setRescheduleError('')
        try {
            await patientPortalService.rescheduleBooking(rescheduleTarget.realId, {
                ngay_kham_moi: rescheduleDate,
                gio_kham_moi: rescheduleSlot.length === 5 ? `${rescheduleSlot}:00` : rescheduleSlot,
                ly_do_doi: rescheduleReason.trim() ? rescheduleReason.trim().slice(0, 255) : undefined,
            })
            AppToast.success(`Đã đổi lịch hẹn ${rescheduleTarget.appointmentCode} sang ${rescheduleSlot} ngày ${rescheduleDate}`)
            setRescheduleTarget(null)
            dispatch(fetchPatientAppointmentsAsync())
        } catch (err) {
            const message = toFriendlyErrorMessage(err, 'Không thể đổi lịch hẹn lúc này. Vui lòng thử lại sau.')
            setRescheduleError(message)
            if (err?.response?.status === 409) {
                setRescheduleSlot('')
                loadRescheduleSlots(rescheduleTarget, rescheduleDate)
            }
        } finally {
            setRescheduling(false)
        }
    }

    const submitCancel = async () => {
        if (!cancelTarget || cancelReason.trim().length < 5) return
        setCancelling(true)
        try {
            await patientPortalService.cancelBooking(cancelTarget.realId, cancelReason.trim())
            AppToast.success(`Đã hủy lịch hẹn ${cancelTarget.appointmentCode}`)
            setCancelTarget(null)
            dispatch(fetchPatientAppointmentsAsync())
        } catch {
            setCancelling(false)
            return
        }
        setCancelling(false)
    }

    const appointmentsList = Array.isArray(portalData?.appointments) ? portalData.appointments : []
    const items = appointmentsList.filter(
        (item) =>
            filter === 'ALL' ||
            (filter === 'UPCOMING'
                ? ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS'].includes(item.status)
                : item.status === filter)
    )
    const trimmedReasonLength = cancelReason.trim().length
    const remainingChars = Math.max(0, 5 - trimmedReasonLength)
    const showSyncWarning = !isOnline || Boolean(portalData?.appointmentsError)

    return (
        <>
            <PatientPageHeader
                title="Lịch hẹn của tôi"
                description="Theo dõi trạng thái các lịch khám đã đăng ký."
                action={
                    <Link to="/dat-lich" className="medpro-btn-primary min-h-11">
                        <CalendarPlus size={18} />
                        Tạo lịch hẹn
                    </Link>
                }
            />
            {portalLoading ? (
                <PatientLoading />
            ) : portalError ? (
                <PatientError
                    message={portalError}
                    onRetry={() => dispatch(fetchPatientPortalAsync())}
                />
            ) : (
                <>
                    {showSyncWarning && (
                        <div
                            role="status"
                            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-clinic-warning-border bg-clinic-warning-bg px-4 py-3 text-xs text-clinic-warning"
                        >
                            <div className="flex items-start gap-2 min-w-0 flex-1">
                                <WarningCircle size={17} className="shrink-0 mt-0.5" />
                                <span>
                                    {!isOnline
                                        ? 'Bạn đang ngoại tuyến. Danh sách lịch hẹn bên dưới có thể chưa cập nhật mới nhất.'
                                        : 'Không thể đồng bộ danh sách lịch hẹn mới nhất. Dữ liệu bên dưới là bản lưu gần nhất.'}
                                </span>
                            </div>
                            <button
                                type="button"
                                onClick={() => dispatch(fetchPatientAppointmentsAsync())}
                                className="rounded-[6px] border border-clinic-warning-border bg-clinic-surface px-3 py-1.5 font-semibold text-clinic-warning hover:bg-clinic-canvas cursor-pointer shrink-0"
                            >
                                Thử lại
                            </button>
                        </div>
                    )}
                    <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Lọc trạng thái lịch hẹn">
                        {filters.map((item) => (
                            <button
                                type="button"
                                key={item.id}
                                aria-pressed={filter === item.id}
                                onClick={() => setFilter(item.id)}
                                className={`min-h-10 rounded-[6px] border px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
                                    filter === item.id
                                        ? 'border-clinic-navy bg-clinic-navy text-clinic-surface'
                                        : 'border-clinic-border bg-clinic-surface text-clinic-text-secondary hover:border-clinic-cta hover:text-clinic-navy'
                                }`}
                            >
                                {item.label}
                            </button>
                        ))}
                    </div>
                    {items.length ? (
                        <div className="grid gap-4">
                            {items.map((item) => (
                                <AppointmentCard
                                    key={item.id}
                                    appointment={item}
                                    onCancel={openCancel}
                                    onReschedule={openReschedule}
                                />
                            ))}
                        </div>
                    ) : (
                        <PatientEmpty
                            icon="CalendarCheck"
                            title="Không có lịch hẹn"
                            description="Chưa có lịch hẹn phù hợp với bộ lọc đang chọn."
                            actions={
                                filter !== 'ALL' ? (
                                    <div className="flex flex-wrap items-center justify-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => setFilter('ALL')}
                                            className="medpro-btn-secondary"
                                        >
                                            Xem tất cả lịch hẹn
                                        </button>
                                        <Link to="/dat-lich" className="medpro-btn-primary">
                                            Đặt lịch mới
                                        </Link>
                                    </div>
                                ) : (
                                    <Link to="/dat-lich" className="medpro-btn-primary">
                                        Đặt lịch khám ngay
                                    </Link>
                                )
                            }
                        />
                    )}
                </>
            )}
            <Modal
                open={Boolean(cancelTarget)}
                title="Hủy lịch hẹn khám?"
                okText="Xác nhận hủy"
                cancelText="Giữ lịch"
                okButtonProps={{ danger: true, disabled: trimmedReasonLength < 5 }}
                confirmLoading={cancelling}
                onOk={submitCancel}
                onCancel={() => setCancelTarget(null)}
                destroyOnHidden
            >
                {cancelTarget && (
                    <div className="space-y-2.5 text-sm">
                        <p className="text-clinic-text-secondary">
                            Lịch <strong className="font-mono text-clinic-navy tabular-nums">{cancelTarget.appointmentCode}</strong> lúc{' '}
                            <span className="font-medium text-clinic-navy tabular-nums">{cancelTarget.timeSlot}</span> sẽ bị hủy và khung giờ được trả lại cho bệnh nhân khác.
                        </p>
                        <div className="space-y-1.5">
                            <label
                                htmlFor="cancel-appointment-reason"
                                className="block text-xs font-semibold text-clinic-navy"
                            >
                                Lý do hủy lịch <span className="text-clinic-danger" aria-hidden="true">*</span>
                            </label>
                            <Input.TextArea
                                id="cancel-appointment-reason"
                                aria-describedby="cancel-appointment-reason-hint"
                                status={trimmedReasonLength > 0 && trimmedReasonLength < 5 ? 'warning' : ''}
                                rows={2}
                                maxLength={255}
                                value={cancelReason}
                                placeholder="Ví dụ: Bận việc đột xuất, muốn đổi sang ngày khác"
                                onChange={(e) => setCancelReason(e.target.value)}
                            />
                            <div
                                id="cancel-appointment-reason-hint"
                                aria-live="polite"
                                className="flex items-center justify-between gap-2 text-xs"
                            >
                                <span
                                    className={
                                        trimmedReasonLength >= 5
                                            ? 'text-clinic-success font-medium'
                                            : trimmedReasonLength > 0
                                              ? 'text-clinic-warning font-medium'
                                              : 'text-clinic-text-secondary'
                                    }
                                >
                                    {trimmedReasonLength === 0
                                        ? 'Vui lòng nhập ít nhất 5 ký tự để mở khóa nút xác nhận.'
                                        : trimmedReasonLength < 5
                                          ? `Cần thêm ${remainingChars} ký tự nữa (tối thiểu 5 ký tự).`
                                          : 'Đủ điều kiện xác nhận hủy'}
                                </span>
                                <span className="shrink-0 tabular-nums text-clinic-text-secondary">
                                    {trimmedReasonLength}/255
                                </span>
                            </div>
                        </div>
                    </div>
                )}
            </Modal>
            <Modal
                open={Boolean(rescheduleTarget)}
                title="Đổi lịch hẹn khám"
                okText="Xác nhận đổi lịch"
                cancelText="Đóng"
                okButtonProps={{
                    disabled: !rescheduleDate || rescheduleDate < todayIso || !rescheduleSlot || loadingSlots,
                }}
                confirmLoading={rescheduling}
                onOk={submitReschedule}
                onCancel={() => setRescheduleTarget(null)}
                destroyOnHidden
            >
                {rescheduleTarget && (
                    <div className="space-y-4 text-sm">
                        <p className="text-clinic-text-secondary">
                            Lịch <strong className="font-mono text-clinic-navy tabular-nums">{rescheduleTarget.appointmentCode}</strong>{' '}
                            với <strong className="text-clinic-navy">{rescheduleTarget.doctorName}</strong> (hiện tại{' '}
                            <span className="tabular-nums">{rescheduleTarget.timeSlot} ngày {rescheduleTarget.appointmentDate}</span>).
                        </p>
                        {rescheduleError && (
                            <p role="alert" className="rounded-[6px] border border-clinic-danger-border bg-clinic-danger-bg px-3 py-2 text-xs text-clinic-danger">
                                {rescheduleError}
                            </p>
                        )}
                        <div>
                            <label htmlFor="reschedule-appointment-date" className="block text-xs font-semibold text-clinic-navy mb-1">
                                Ngày khám mới
                            </label>
                            <input
                                id="reschedule-appointment-date"
                                type="date"
                                min={todayIso}
                                value={rescheduleDate}
                                onChange={(e) => handleRescheduleDateChange(e.target.value)}
                                className="medpro-input tabular-nums"
                            />
                        </div>
                        <div>
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                                <span className="text-xs font-semibold text-clinic-navy">Khung giờ còn trống</span>
                                {loadingSlots && <span className="text-xs text-clinic-text-secondary">Đang tải...</span>}
                            </div>
                            {!loadingSlots && rescheduleSlots.length === 0 ? (
                                <p className="text-xs text-clinic-text-secondary">
                                    Không có khung giờ trống khác trong ngày này. Vui lòng chọn ngày khác.
                                </p>
                            ) : (
                                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                                    {rescheduleSlots.map((slot) => (
                                        <button
                                            key={slot.value}
                                            type="button"
                                            aria-pressed={rescheduleSlot === slot.value}
                                            onClick={() => setRescheduleSlot(slot.value)}
                                            className={`min-h-9 rounded-[6px] border px-2 py-1.5 text-xs font-semibold tabular-nums cursor-pointer ${
                                                rescheduleSlot === slot.value
                                                    ? 'border-clinic-navy bg-clinic-navy text-clinic-surface'
                                                    : 'border-clinic-border bg-clinic-surface text-clinic-text-secondary hover:border-clinic-cta'
                                            }`}
                                        >
                                            {slot.value}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                        <div>
                            <label htmlFor="reschedule-appointment-reason" className="block text-xs font-semibold text-clinic-navy mb-1">
                                Lý do đổi lịch <span className="font-normal text-clinic-text-secondary">(không bắt buộc)</span>
                            </label>
                            <Input.TextArea
                                id="reschedule-appointment-reason"
                                rows={2}
                                maxLength={255}
                                showCount
                                value={rescheduleReason}
                                placeholder="Ví dụ: Muốn chuyển sang buổi chiều cho thuận tiện"
                                onChange={(e) => setRescheduleReason(e.target.value)}
                            />
                        </div>
                    </div>
                )}
            </Modal>
        </>
    )
}
