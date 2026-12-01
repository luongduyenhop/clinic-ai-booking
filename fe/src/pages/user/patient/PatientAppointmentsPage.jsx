import { useState } from 'react'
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
import { CalendarPlus } from '../../../components/common/ClinicIcon'
import { fetchPatientPortalAsync } from '../../../redux/actions/user/patientPortalAction'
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
    const { portalData, portalLoading, portalError } = useSelector((state) => state.user.user)
    if (portalLoading) return <PatientLoading />
    if (portalError) {
        return (
            <PatientError
                message={portalError}
                onRetry={() => dispatch(fetchPatientPortalAsync())}
            />
        )
    }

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
            dispatch(fetchPatientPortalAsync())
        } catch {
            setCancelling(false)
            return
        }
        setCancelling(false)
    }

    const items = portalData.appointments.filter(
        (item) =>
            filter === 'ALL' ||
            (filter === 'UPCOMING'
                ? ['PENDING', 'CONFIRMED'].includes(item.status)
                : item.status === filter)
    )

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
            <div className="mb-5 flex flex-wrap gap-2">
                {filters.map((item) => (
                    <button
                        type="button"
                        key={item.id}
                        onClick={() => setFilter(item.id)}
                        className={`rounded-[6px] border px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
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
                />
            )}
            <Modal
                open={Boolean(cancelTarget)}
                title="Hủy lịch hẹn khám?"
                okText="Xác nhận hủy"
                cancelText="Giữ lịch"
                okButtonProps={{ danger: true, disabled: cancelReason.trim().length < 5 }}
                confirmLoading={cancelling}
                onOk={submitCancel}
                onCancel={() => setCancelTarget(null)}
                destroyOnHidden
            >
                {cancelTarget && (
                    <div className="space-y-2 text-sm">
                        <p>
                            Lịch {cancelTarget.appointmentCode} lúc {cancelTarget.timeSlot} sẽ bị hủy và khung giờ được trả lại cho bệnh nhân khác.
                        </p>
                        <Input.TextArea
                            rows={2}
                            maxLength={255}
                            value={cancelReason}
                            placeholder="Lý do hủy (bắt buộc, tối thiểu 5 ký tự)"
                            onChange={(e) => setCancelReason(e.target.value)}
                        />
                    </div>
                )}
            </Modal>
        </>
    )
}
