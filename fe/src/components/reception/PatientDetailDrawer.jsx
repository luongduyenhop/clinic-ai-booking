import { useState, useEffect } from 'react'
import { Drawer, Tag, Tabs, Descriptions, Button, Alert, Spin } from 'antd'
import { useSelector, useDispatch } from 'react-redux'
import {
    UserOutlined,
    CalendarOutlined,
    HistoryOutlined,
    EditOutlined,
    PlusOutlined,
    WarningOutlined,
    ClockCircleOutlined,
} from '../common/ClinicIcon'
import dayjs from 'dayjs'
import { APPOINTMENT_STATUS_LABELS, QUEUE_STATUS_LABELS } from '../../utils/constants/receptionConstants'
import {
    getPatientDetailAsync,
    fetchPatientHistorySummaryAsync,
    fetchFlowBoardAsync,
} from '../../redux/actions/reception/receptionAction'
import { clearSelectedPatientDetail } from '../../redux/slices/reception/receptionSlice'
import { receptionService } from '../../services/reception/receptionService'
import { unwrapApi } from '../../utils/helpers/apiHelper'

export default function PatientDetailDrawer({ patientId, open, onClose, onEditClick, onNewAppointmentClick }) {
    const dispatch = useDispatch()
    const {
        patients = [],
        selectedPatientDetail,
        patientDetailLoading,
        appointments = [],
        queueEntries = [],
        departments = [],
        doctors = [],
        services = [],
        patientHistorySummary,
    } = useSelector((state) => state.reception)

    const [patientSpecificAppointments, setPatientSpecificAppointments] = useState([])
    const [loadingAppointments, setLoadingAppointments] = useState(false)

    useEffect(() => {
        if (patientId && open) {
            dispatch(getPatientDetailAsync(patientId))
            dispatch(fetchPatientHistorySummaryAsync(patientId))
            dispatch(fetchFlowBoardAsync())
        } else if (!open) {
            dispatch(clearSelectedPatientDetail())
            setPatientSpecificAppointments([])
        }
    }, [dispatch, patientId, open])

    const patientInList = patients.find((p) => p.id === patientId)
    const patient = selectedPatientDetail || patientInList || {}

    useEffect(() => {
        if (!open || !patientId) return
        const targetKw = patient.phone || patient.so_dien_thoai || patient.patientCode || patient.ma_dinh_danh_y_te
        if (!targetKw) return

        let isMounted = true
        setLoadingAppointments(true)
        receptionService.getAppointments({ search: targetKw, page_size: 50 })
            .then((res) => {
                if (!isMounted) return
                const data = unwrapApi(res)
                const list = data?.items || (Array.isArray(data) ? data : [])
                setPatientSpecificAppointments(list)
            })
            .catch(() => {
                if (isMounted) setPatientSpecificAppointments([])
            })
            .finally(() => {
                if (isMounted) setLoadingAppointments(false)
            })

        return () => {
            isMounted = false
        }
    }, [open, patientId, patient.phone, patient.so_dien_thoai, patient.patientCode, patient.ma_dinh_danh_y_te])

    if (!patientId) return null

    const patientAppointments = patientSpecificAppointments.length > 0
        ? patientSpecificAppointments
        : appointments.filter(
            (a) => (a.patientId && a.patientId === patientId) ||
                   (a.benh_nhan_id && a.benh_nhan_id === patientId) ||
                   (patient.phone && a.so_dien_thoai === patient.phone) ||
                   (patient.patientCode && a.patientCode === patient.patientCode)
        )

    const patientQueue = queueEntries.filter(
        (q) => (q.patientId && q.patientId === patientId) ||
               (q.benh_nhan_id && q.benh_nhan_id === patientId) ||
               (patient.phone && q.phone === patient.phone) ||
               (patient.patientCode && q.patientCode === patient.patientCode)
    )
    const clinicalHistory = patientHistorySummary?.lich_su_kham_gan_day || []
    const isBlocked = Boolean(patient.isBlockedBooking || patientHistorySummary?.is_blocked_booking)

    const patientCode = patient.patientCode || patient.ma_dinh_danh_y_te || `BN-${patientId}`
    const fullName = patient.fullName || patient.ho_ten || 'Người bệnh'
    const phone = patient.phone || patient.so_dien_thoai || 'Chưa có SĐT'
    const genderText = patient.gender === 'MALE' || patient.gioi_tinh === 'Nam' ? 'Nam' : (patient.gender === 'FEMALE' || patient.gioi_tinh === 'Nữ' ? 'Nữ' : 'Khác')
    const dobText = patient.dob || patient.ngay_sinh ? dayjs(patient.dob || patient.ngay_sinh).format('DD/MM/YYYY') : 'N/A'
    const bloodType = patient.bloodType || patient.nhom_mau || ''
    const allergies = patient.allergies || patient.di_ung_thuoc || ''
    const medicalHistory = patient.medicalHistory || patient.tien_su_benh || ''
    const cccd = patient.identityCard || patient.cccd_so || ''
    const email = patient.email || ''
    const address = patient.address || patient.dia_chi || ''
    const creditScore = patient.creditScore ?? 100
    const noShowCount = patient.noShowCount ?? patientHistorySummary?.so_lan_no_show ?? 0
    const noShowRate = patientHistorySummary?.ti_le_no_show ?? 0

    return (
        <Drawer
            title={
                <div className="flex items-center justify-between pr-4">
                    <div className="flex items-center gap-2">
                        <span className="font-bold text-clinic-navy">Hồ sơ bệnh nhân: {patientCode}</span>
                        {patient.isDuplicateSuspect && (
                            <Tag color="red" icon={<WarningOutlined />}>
                                Nghi vấn trùng
                            </Tag>
                        )}
                        {isBlocked && (
                            <Tag color="error" className="font-bold">
                                Bị khóa đặt hẹn
                            </Tag>
                        )}
                    </div>
                </div>
            }
            open={open}
            onClose={onClose}
            size={780}
            extra={
                <div className="flex gap-2">
                    <Button
                        size="small"
                        icon={<EditOutlined />}
                        onClick={() => {
                            if (onEditClick) onEditClick(patient)
                        }}
                    >
                        Sửa hồ sơ
                    </Button>
                    <Button
                        size="small"
                        type="primary"
                        className="medpro-btn-primary"
                        icon={<PlusOutlined />}
                        onClick={() => {
                            if (onNewAppointmentClick) onNewAppointmentClick(patientId)
                        }}
                    >
                        Đặt lịch mới
                    </Button>
                </div>
            }
        >
            <Spin spinning={patientDetailLoading}>
                <div className="space-y-4">
                    {isBlocked && (
                        <Alert
                            title="Cảnh báo tiếp đón (Vi phạm No-show)"
                            description="Tài khoản bệnh nhân này đã bị hệ thống tạm khóa tính năng tự đặt lịch trực tuyến do vượt quá số lần vắng mặt không báo trước."
                            type="error"
                            showIcon
                        />
                    )}

                    <div className="p-4 rounded-[6px] bg-clinic-surface-alt border border-clinic-info-border flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h3 className="text-lg font-bold text-clinic-navy leading-tight">{fullName}</h3>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-clinic-text-secondary mt-1 tabular-nums">
                                <span>Giới tính: <strong>{genderText}</strong></span>
                                <span>·</span>
                                <span>Ngày sinh: <strong>{dobText}</strong></span>
                                <span>·</span>
                                <span>SĐT: <strong className="font-mono">{phone}</strong></span>
                            </div>
                        </div>
                        <div className="text-right tabular-nums">
                            <span className="text-xs text-clinic-text-secondary block font-medium">Vắng mặt (No-show)</span>
                            <span className="text-base font-black text-clinic-danger">
                                {noShowCount} <span className="text-xs font-normal text-clinic-text-muted">({noShowRate}%)</span>
                            </span>
                        </div>
                    </div>

                    <Tabs
                        defaultActiveKey="info"
                        size="middle"
                        items={[
                            {
                                key: 'info',
                                label: (
                                    <span>
                                        <UserOutlined /> Hành chính
                                    </span>
                                ),
                                children: (
                                    <div className="space-y-4">
                                        <Descriptions bordered size="small" column={1} labelStyle={{ width: '160px', fontWeight: 600 }}>
                                            <Descriptions.Item label="Mã định danh BN">
                                                <span className="font-mono font-bold text-clinic-cta tabular-nums">{patientCode}</span>
                                            </Descriptions.Item>
                                            <Descriptions.Item label="Mã CCCD / Định danh">
                                                {cccd ? (
                                                    <span className="font-mono font-semibold tabular-nums">{cccd}</span>
                                                ) : (
                                                    <span className="text-clinic-text-muted">Chưa có thông tin</span>
                                                )}
                                            </Descriptions.Item>
                                            <Descriptions.Item label="Nhóm máu">
                                                {bloodType ? (
                                                    <Tag color="magenta" className="font-bold">{bloodType}</Tag>
                                                ) : (
                                                    <span className="text-clinic-text-muted">Chưa cập nhật</span>
                                                )}
                                            </Descriptions.Item>
                                            <Descriptions.Item label="Email">
                                                {email ? (
                                                    <span className="text-clinic-text">{email}</span>
                                                ) : (
                                                    <span className="text-clinic-text-muted">Chưa cập nhật</span>
                                                )}
                                            </Descriptions.Item>
                                            <Descriptions.Item label="Địa chỉ thường trú">
                                                {address || <span className="text-clinic-text-muted">Chưa cập nhật</span>}
                                            </Descriptions.Item>
                                            <Descriptions.Item label="Tiền sử dị ứng">
                                                {allergies ? (
                                                    <span className="text-clinic-danger font-bold bg-clinic-danger-bg px-2 py-0.5 rounded-[4px] border border-clinic-danger-border">
                                                        {allergies}
                                                    </span>
                                                ) : (
                                                    <span className="text-clinic-success">Không ghi nhận dị ứng</span>
                                                )}
                                            </Descriptions.Item>
                                            <Descriptions.Item label="Tiền sử bệnh lý">
                                                {medicalHistory || <span className="text-clinic-text-muted">Không có ghi nhận đặc biệt</span>}
                                            </Descriptions.Item>
                                        </Descriptions>
                                    </div>
                                ),
                            },
                            {
                                key: 'appointments_and_history',
                                label: (
                                    <span>
                                        <CalendarOutlined /> Lịch hẹn &amp; Khám ({patientAppointments.length || clinicalHistory.length})
                                    </span>
                                ),
                                children: (
                                    <Spin spinning={loadingAppointments}>
                                        <div className="space-y-4">
                                            <div className="space-y-2.5">
                                                <div className="text-xs font-bold uppercase tracking-wider text-clinic-text-secondary">
                                                    Lịch hẹn ({patientAppointments.length})
                                                </div>
                                                {patientAppointments.length === 0 ? (
                                                    <div className="text-center py-4 text-clinic-text-muted text-xs bg-clinic-bg rounded-[6px] border border-clinic-border">
                                                        Chưa có lịch hẹn nào
                                                    </div>
                                                ) : (
                                                    patientAppointments.map((app) => {
                                                        const dep = departments.find((d) => d.id === (app.departmentId || app.chuyen_khoa_id))
                                                        const doc = doctors.find((d) => d.id === (app.doctorId || app.bac_si_id))
                                                        const status = APPOINTMENT_STATUS_LABELS[app.status] || {
                                                            label: app.trang_thai_lich || app.trang_thai || app.status,
                                                            color: 'default',
                                                        }
                                                        return (
                                                            <div key={app.id} className="p-3 rounded-[6px] bg-clinic-bg border border-clinic-border text-xs space-y-1 tabular-nums">
                                                                <div className="flex items-center justify-between">
                                                                    <span className="font-bold text-clinic-navy">
                                                                        {app.appointmentCode || app.ma_lich_kham || `APT-${app.id}`}
                                                                    </span>
                                                                    <Tag color={status.color}>{status.label}</Tag>
                                                                </div>
                                                                <div className="text-clinic-text-secondary">
                                                                    {app.appointmentDate || app.ngay_kham} ({app.timeSlot || app.gio_kham}) · {app.ten_chuyen_khoa || dep?.name || 'Chuyên khoa'}
                                                                </div>
                                                                <div className="text-clinic-text-muted text-xs">Bác sĩ: {app.ten_bac_si || doc?.name}</div>
                                                            </div>
                                                        )
                                                    })
                                                )}
                                            </div>

                                            <div className="space-y-2.5 pt-2 border-t border-clinic-border">
                                                <div className="text-xs font-bold uppercase tracking-wider text-clinic-text-secondary flex items-center gap-1.5">
                                                    <HistoryOutlined />
                                                    <span>Lịch sử khám &amp; Chẩn đoán ({clinicalHistory.length})</span>
                                                </div>
                                                {clinicalHistory.length === 0 ? (
                                                    <div className="text-center py-4 text-clinic-text-muted text-xs bg-clinic-bg rounded-[6px] border border-clinic-border">
                                                        Chưa có dữ liệu lịch sử khám bệnh trước đây
                                                    </div>
                                                ) : (
                                                    clinicalHistory.map((item, idx) => (
                                                        <div
                                                            key={item.lich_kham_id || idx}
                                                            className="p-3 rounded-[6px] bg-clinic-bg border border-clinic-border text-xs space-y-1.5"
                                                        >
                                                            <div className="flex items-center justify-between">
                                                                <span className="font-bold text-clinic-navy">
                                                                    {item.chuyen_khoa || 'Khám chuyên khoa'}
                                                                </span>
                                                                <Tag color="cyan">
                                                                    {item.trang_thai || 'Hoàn thành'}
                                                                </Tag>
                                                            </div>
                                                            <div className="text-clinic-text-secondary flex justify-between tabular-nums">
                                                                <span>Bác sĩ: <strong className="text-clinic-navy">{item.bac_si || 'N/A'}</strong></span>
                                                                <span className="text-clinic-text-muted">{item.ngay_kham}</span>
                                                            </div>
                                                            <div className="pt-1 border-t border-clinic-border text-clinic-text">
                                                                <span className="text-clinic-text-secondary font-medium">Chẩn đoán: </span>
                                                                <strong className="text-clinic-navy">{item.chan_doan || 'Không có ghi chú chẩn đoán'}</strong>
                                                            </div>
                                                        </div>
                                                    ))
                                                )}
                                            </div>
                                        </div>
                                    </Spin>
                                ),
                            },
                            {
                                key: 'encounters',
                                label: (
                                    <span>
                                        <ClockCircleOutlined /> Tiếp nhận ({patientQueue.length})
                                    </span>
                                ),
                                children: (
                                    <div className="space-y-2.5">
                                        {patientQueue.length === 0 ? (
                                            <div className="text-center py-6 text-clinic-text-muted text-xs">Chưa có lượt tiếp nhận nào</div>
                                        ) : (
                                            patientQueue.map((q) => {
                                                const srv = services.find((s) => s.id === q.serviceId)
                                                const st = QUEUE_STATUS_LABELS[q.status] || { label: q.status, color: 'default' }
                                                return (
                                                    <div key={q.id} className="p-3 rounded-[6px] bg-clinic-bg border border-clinic-border text-xs space-y-1 tabular-nums">
                                                        <div className="flex items-center justify-between">
                                                            <span className="font-extrabold text-clinic-cta">Số vé: {q.ticketNumber || q.so_thu_tu_kham}</span>
                                                            <Tag color={st.color}>{st.label}</Tag>
                                                        </div>
                                                        <div className="text-clinic-text-secondary">
                                                            Phòng: {q.roomName || q.phong_kham || 'N/A'} · Giờ check-in: {q.checkInTime || q.gio_tiep_nhan || 'N/A'}
                                                        </div>
                                                        {srv && <div className="text-clinic-text-muted text-xs">Dịch vụ: {srv.name}</div>}
                                                    </div>
                                                )
                                            })
                                        )}
                                    </div>
                                ),
                            },
                        ]}
                    />
                </div>
            </Spin>
        </Drawer>
    )
}
