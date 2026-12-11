import { useEffect, useState } from 'react'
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
import { AppToast } from '../../../components/common/AppNotification'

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
    const [isOnline, setIsOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))
    const { portalData, portalLoading, portalError } = useSelector((state) => state.user.user)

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
                                <AppointmentCard key={item.id} appointment={item} onCancel={openCancel} />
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
        </>
    )
}
