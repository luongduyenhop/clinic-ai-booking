import { useState, useEffect, useCallback } from 'react'
import { useSelector, useDispatch } from 'react-redux'
import { Link, useNavigate } from 'react-router-dom'
import AppointmentFormModal from '../../components/reception/AppointmentFormModal'
import AppointmentDetailModal from '../../components/reception/AppointmentDetailModal'
import { APPOINTMENT_STATUS, QUEUE_STATUS } from '../../utils/constants/receptionConstants'
import { formatDoctorName } from '../../utils/doctorHelper'
import {
    fetchShiftDashboardAsync,
    fetchDoctorAbsencesAsync,
} from '../../redux/actions/reception/receptionAction'
import { isIncidentResolved } from '../../redux/slices/reception/receptionSlice'
import {
    ClipboardText,
    CalendarPlus,
    UserList,
    WarningCircle,
    ArrowsClockwise,
} from '../../components/common/ClinicIcon'
import { normalizeStaffRole } from '../../utils/constants/staffRoles'

const ACTION_LABELS = {
    CHECK_IN: 'Tiếp nhận',
    WALK_IN_CREATE: 'Vãng lai',
    QUEUE_CALL: 'Gọi số',
    REASSIGN_ROOM: 'Đổi buồng',
    NO_SHOW: 'Vắng mặt',
    CANCEL: 'Hủy lịch',
    PAYMENT: 'Thu phí',
}

const isDemoRoomRecord = (rm) => {
    const label = `${rm?.ten_phong || ''} ${rm?.ma_phong || ''} ${rm?.ten_bac_si || ''}`
    return /\(demo\)|demo_/i.test(label)
}

const hasAssignedDoctor = (rm) => {
    const doc = String(rm?.ten_bac_si || '').trim()
    return Boolean(doc) && !/chưa gán/i.test(doc)
}

export default function ReceptionDashboardPage() {
    const navigate = useNavigate()
    const dispatch = useDispatch()
    const {
        appointments = [],
        queueEntries = [],
        shiftSummary,
        roomStatus = [],
        doctorAbsences = [],
        resolvedIncidentKeys = [],
        auditLogs = [],
        patients = [],
        loading = false,
        error = null,
        shiftDashboardLoading = false,
        shiftDashboardError = null,
        shiftSummaryFailed = false,
        roomStatusFailed = false,
        doctorAbsencesError = null,
    } = useSelector((state) => state.reception)

    const [isCreateAppOpen, setIsCreateAppOpen] = useState(false)
    const [selectedApp, setSelectedApp] = useState(null)
    const [showAllRooms, setShowAllRooms] = useState(false)
    const [scopeMode, setScopeMode] = useState('all')
    const [currentHour] = useState(() => new Date().getHours())
    const currentShiftCode = currentHour >= 12 ? 'chieu' : 'sang'
    const currentShiftLabel = currentHour >= 12 ? 'Ca chiều (13:00 - 17:30)' : 'Ca sáng (07:30 - 12:00)'
    const activeCaKham = scopeMode === 'all' ? 'all' : currentShiftCode
    const headerScopeLabel = scopeMode === 'all' ? 'Cả ngày (07:30 – 17:30)' : currentShiftLabel

    const authRole = useSelector((state) => state.app?.auth?.role)
    const canViewIncidents = ['ADMIN', 'LE_TAN'].includes(normalizeStaffRole(authRole))
    const canMutateReception = canViewIncidents

    const loadDashboard = useCallback(() => {
        dispatch(fetchShiftDashboardAsync({ caKham: activeCaKham }))
        if (canViewIncidents) dispatch(fetchDoctorAbsencesAsync())
    }, [dispatch, activeCaKham, canViewIncidents])

    useEffect(() => {
        loadDashboard()
    }, [loadDashboard])

    const isDashboardLoading = Boolean(shiftDashboardLoading || loading)
    const combinedErrors = Array.from(new Set([shiftDashboardError, doctorAbsencesError, error].filter(Boolean)))
    const hasPartialOrFullFailure = Boolean(shiftSummaryFailed || roomStatusFailed || doctorAbsencesError)

    const todayAppointmentsCount = shiftSummary?.tong_hen_truoc ?? appointments.length
    const checkedInCount = shiftSummary?.da_check_in ?? queueEntries.length
    const walkInCount = shiftSummary?.vang_lai ?? queueEntries.filter((q) => q.isWalkIn).length
    const waitingCount =
        shiftSummary?.dang_cho_kham ??
        queueEntries.filter((q) => q.status === QUEUE_STATUS.WAITING || q.status === 'cho_kham').length
    const inConsultationCount =
        shiftSummary?.dang_kham ??
        queueEntries.filter((q) => q.status === QUEUE_STATUS.IN_CONSULTATION || q.status === 'dang_kham').length
    const completedCount =
        shiftSummary?.da_kham ??
        queueEntries.filter((q) => q.status === QUEUE_STATUS.COMPLETED || q.status === 'da_kham').length
    const lateOrNoShowCount =
        shiftSummary?.vang_mat !== undefined
            ? (shiftSummary.vang_mat || 0) + (shiftSummary.bo_kham || 0)
            : appointments.filter(
                  (a) => a.status === APPOINTMENT_STATUS.NO_SHOW || a.status === APPOINTMENT_STATUS.CANCELLED
              ).length

    const upcomingAppointments =
        shiftSummary?.lich_hen_sap_toi?.length > 0
            ? shiftSummary.lich_hen_sap_toi
            : appointments
                  .filter(
                      (a) =>
                          a.status === APPOINTMENT_STATUS.BOOKED ||
                          a.status === APPOINTMENT_STATUS.CONFIRMED ||
                          a.status === 'da_xac_nhan'
                  )
                  .slice(0, 5)

    const apiLongWaiting = (shiftSummary?.benh_nhan_cho_lau || [])
        .map((item) => ({
            id: item.ticket_id,
            ticketNumber: item.ma_so_thu_tu,
            patientName: item.ten_benh_nhan,
            waitTimeMinutes: Number(item.thoi_gian_cho_phut) || 0,
            roomName: item.ten_phong || item.ma_phong || 'Phòng khám',
            checkInTime: item.thoi_gian_check_in,
        }))
        .filter((q) => q.waitTimeMinutes > 30)

    const fallbackLongWaiting = queueEntries
        .filter(
            (q) =>
                (q.status === QUEUE_STATUS.WAITING || q.status === 'cho_kham') &&
                Number(q.waitTimeMinutes || 0) > 30
        )
        .map((q) => ({
            id: q.id,
            ticketNumber: q.ticketNumber || q.ma_so_thu_tu,
            patientName: q.patientName || q.ten_benh_nhan,
            waitTimeMinutes: Number(q.waitTimeMinutes || 0),
            roomName: q.roomName || q.phong_kham || 'Phòng khám',
            checkInTime: q.checkInTime || q.thoi_gian_check_in,
        }))

    const longWaitingList = (apiLongWaiting.length > 0 ? apiLongWaiting : fallbackLongWaiting)
        .sort((a, b) => b.waitTimeMinutes - a.waitTimeMinutes)
        .slice(0, 5)

    const unresolvedIncidents = doctorAbsences.filter((inc) => !isIncidentResolved(inc, resolvedIncidentKeys))
    const activeIncidents = unresolvedIncidents.slice(0, 4)

    const realRoomStatus = roomStatus.filter((rm) => !isDemoRoomRecord(rm))
    const sanitizedRoomStatus = realRoomStatus.length > 0 ? realRoomStatus : roomStatus
    const assignedRooms = sanitizedRoomStatus.filter((rm) => hasAssignedDoctor(rm))
    const unassignedRooms = sanitizedRoomStatus.filter((rm) => !hasAssignedDoctor(rm))
    const visibleRoomCards =
        showAllRooms || assignedRooms.length === 0
            ? [...assignedRooms, ...unassignedRooms]
            : assignedRooms

    const overloadedRooms = sanitizedRoomStatus.filter((rm) => (rm.so_benh_nhan_cho ?? rm.so_nguoi_cho ?? 0) > 5)
    const hasCriticalAlerts =
        activeIncidents.length > 0 || overloadedRooms.length > 0 || longWaitingList.length > 0

    const recentLogs =
        shiftSummary?.hoat_dong_gan_day?.length > 0
            ? shiftSummary.hoat_dong_gan_day.map((item) => ({
                  id: item.id,
                  actionType: item.loai_thao_tac,
                  description: item.noi_dung,
                  timestamp: item.thoi_gian,
                  actor: item.nguoi_thuc_hien,
              }))
            : auditLogs.length > 0
            ? auditLogs.slice(0, 5)
            : queueEntries.slice(0, 5).map((q) => ({
                  id: q.id,
                  actionType: q.isWalkIn ? 'WALK_IN_CREATE' : 'CHECK_IN',
                  description: `Bệnh nhân ${q.patientName} (${q.ticketNumber}) tại ${q.roomName || 'Phòng khám'}`,
                  timestamp: q.checkInTime || 'Vừa xong',
                  actor: 'Lễ tân ca trực',
              }))

    const hours = ['07:30', '08:30', '09:30', '10:30', '13:30', '14:30', '15:30']
    const hourlyData =
        shiftSummary?.mat_do_theo_gio?.length > 0
            ? shiftSummary.mat_do_theo_gio.map((d) => ({
                  hour: d.khung_gio,
                  count: d.so_luong,
              }))
            : hours.map((hour, idx) => {
                  const count = queueEntries.filter((q) => {
                      const h = parseInt(q.checkInTime?.split(':')[0] || '7', 10)
                      return h === 7 + idx || (idx > 3 && h === 8 + idx)
                  }).length
                  return { hour, count }
              })
    const maxHourCount = Math.max(...hourlyData.map((d) => d.count), 1)

    const handleDirectCheckIn = (app, patFromModal) => {
        const matchedPat =
            patFromModal || patients.find((p) => p.id === (app.patientId || app.benh_nhan_id)) || app.benh_nhan
        navigate('/reception/check-in', {
            state: {
                preselectAppointmentId: app.id || app.ma_lich_kham,
                appointment: app,
                patient: matchedPat,
            },
        })
    }

    const ledgerColumns = [
        {
            label: 'Lịch hẹn hôm nay',
            value: todayAppointmentsCount,
            tone: 'text-clinic-text',
            to: '/reception/appointments',
            linkText: 'Xem lịch',
        },
        {
            label: 'Đã tiếp nhận',
            value: checkedInCount,
            tone: 'text-clinic-text',
            note: walkInCount > 0 ? `${walkInCount} vãng lai` : null,
            to: '/reception/queue',
            linkText: 'Hàng đợi',
        },
        {
            label: 'Đang chờ khám',
            value: waitingCount,
            tone: waitingCount > 0 ? 'text-clinic-warning' : 'text-clinic-text',
            to: '/reception/queue',
            linkText: 'Điều phối',
        },
        {
            label: 'Đang khám',
            value: inConsultationCount,
            tone: inConsultationCount > 0 ? 'text-clinic-accent' : 'text-clinic-text',
        },
        {
            label: 'Đã hoàn tất',
            value: completedCount,
            tone: completedCount > 0 ? 'text-clinic-success' : 'text-clinic-text',
        },
        {
            label: 'Vắng hoặc trễ hẹn',
            value: lateOrNoShowCount,
            tone: lateOrNoShowCount > 0 ? 'text-clinic-danger' : 'text-clinic-text',
        },
    ]

    const alertCountsText = [
        activeIncidents.length > 0 ? `${unresolvedIncidents.length} bác sĩ nghỉ đột xuất` : null,
        overloadedRooms.length > 0 ? `${overloadedRooms.length} buồng quá tải` : null,
        longWaitingList.length > 0 ? `${longWaitingList.length} chờ trên 30 phút` : null,
    ]
        .filter(Boolean)
        .join(' · ')

    return (
        <div className="space-y-3">
            <section className="bg-clinic-surface border border-clinic-border rounded-md overflow-hidden">
                <div className="px-4 py-2.5 border-b border-clinic-border flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                        <h2 className="text-subheading text-clinic-text whitespace-nowrap">
                            Điều phối ca trực
                        </h2>
                        <span className="status-badge status-badge-neutral tabular-nums">
                            <span className="status-dot bg-clinic-success" />
                            <span>{headerScopeLabel}</span>
                        </span>
                        <div className="inline-flex items-center rounded-sm border border-clinic-border bg-clinic-surface-subtle p-0.5 text-caption">
                            <button
                                type="button"
                                onClick={() => setScopeMode('all')}
                                className={`px-2 py-1 rounded-sm font-medium transition-colors cursor-pointer ${
                                    scopeMode === 'all'
                                        ? 'bg-clinic-surface text-clinic-navy font-semibold'
                                        : 'text-clinic-text-secondary hover:text-clinic-text'
                                }`}
                            >
                                Cả ngày
                            </button>
                            <button
                                type="button"
                                onClick={() => setScopeMode('current')}
                                className={`px-2 py-1 rounded-sm font-medium transition-colors cursor-pointer ${
                                    scopeMode === 'current'
                                        ? 'bg-clinic-surface text-clinic-navy font-semibold'
                                        : 'text-clinic-text-secondary hover:text-clinic-text'
                                }`}
                            >
                                Ca này
                            </button>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                            type="button"
                            onClick={loadDashboard}
                            disabled={isDashboardLoading}
                            className="medpro-btn-secondary !py-1.5 !px-2.5 text-caption inline-flex items-center gap-1.5 cursor-pointer"
                        >
                            <ArrowsClockwise size={14} weight="regular" />
                            <span>{isDashboardLoading ? 'Đang tải...' : 'Làm mới'}</span>
                        </button>
                        {canMutateReception && (
                            <button
                                type="button"
                                onClick={() => setIsCreateAppOpen(true)}
                                className="medpro-btn-secondary !py-1.5 !px-3 text-caption inline-flex items-center gap-1.5 cursor-pointer"
                            >
                                <CalendarPlus size={14} weight="regular" />
                                <span>Đặt lịch</span>
                            </button>
                        )}
                        <Link
                            to="/reception/queue"
                            className="medpro-btn-secondary !py-1.5 !px-3 text-caption inline-flex items-center gap-1.5"
                        >
                            <UserList size={14} weight="regular" />
                            <span>Hàng đợi</span>
                        </Link>
                        <Link
                            to="/reception/check-in"
                            className="medpro-btn-primary !py-1.5 !px-3 text-caption inline-flex items-center gap-1.5"
                        >
                            <ClipboardText size={14} weight="regular" />
                            <span>Tiếp nhận</span>
                        </Link>
                    </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-clinic-border tabular-nums">
                    {ledgerColumns.map((col) => (
                        <div key={col.label} className="px-3.5 py-2.5 flex flex-col justify-between">
                            <span className="text-caption text-clinic-text-secondary truncate">{col.label}</span>
                            <div className="flex items-baseline justify-between gap-2 mt-1">
                                <span
                                    className={`text-heading font-semibold ${
                                        shiftSummaryFailed ? 'text-clinic-text-muted' : col.tone
                                    }`}
                                >
                                    {shiftSummaryFailed ? '—' : col.value}
                                </span>
                                {col.to ? (
                                    <Link
                                        to={col.to}
                                        className="text-caption font-medium text-clinic-accent hover:text-clinic-accent-hover hover:underline shrink-0"
                                    >
                                        {col.linkText}
                                    </Link>
                                ) : !shiftSummaryFailed && col.note ? (
                                    <span className="text-caption text-clinic-text-muted shrink-0">{col.note}</span>
                                ) : null}
                            </div>
                        </div>
                    ))}
                </div>
            </section>

            {combinedErrors.length > 0 && (
                <div className="clinic-callout clinic-callout-danger items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-body min-w-0 flex-1">
                        <WarningCircle size={18} weight="regular" className="shrink-0" />
                        <span className="break-words">{combinedErrors.join(' · ')}</span>
                    </div>
                    <button
                        type="button"
                        onClick={loadDashboard}
                        disabled={isDashboardLoading}
                        className="medpro-btn-secondary !py-1 !px-2.5 text-caption shrink-0 whitespace-nowrap cursor-pointer"
                    >
                        {isDashboardLoading ? 'Đang tải...' : 'Thử lại'}
                    </button>
                </div>
            )}

            {hasCriticalAlerts ? (
                <section className="bg-clinic-surface border border-clinic-border rounded-md overflow-hidden">
                    <div
                        className={`px-4 py-2 border-b border-clinic-border flex flex-wrap items-center justify-between gap-2 ${
                            activeIncidents.length > 0 ? 'bg-clinic-danger-bg text-clinic-danger' : 'bg-clinic-warning-bg text-clinic-warning'
                        }`}
                    >
                        <div className="flex items-center gap-2 text-label font-semibold">
                            <WarningCircle size={16} weight="regular" className="shrink-0" />
                            <span>Cảnh báo cần xử lý ngay</span>
                        </div>
                        <span className="text-caption font-medium tabular-nums">{alertCountsText}</span>
                    </div>

                    <div className="divide-y divide-clinic-border text-body">
                        {activeIncidents.map((inc) => (
                            <div
                                key={`inc-${inc.bac_si_id}`}
                                className="px-4 py-2.5 flex items-center justify-between gap-3"
                            >
                                <div className="min-w-0 flex-1 leading-snug">
                                    <span className="status-badge status-badge-danger mr-2">Bác sĩ nghỉ đột xuất</span>
                                    <span className="font-medium text-clinic-text">{formatDoctorName(inc.ten_bac_si)}</span>
                                    <span className="text-caption text-clinic-text-secondary ml-2 tabular-nums">
                                        {inc.ten_chuyen_khoa} · {inc.so_benh_nhan_bi_anh_huong || 0} bệnh nhân cần điều chuyển
                                    </span>
                                </div>
                                <Link
                                    to="/reception/tasks"
                                    className="medpro-btn-danger !py-1 !px-2.5 text-caption shrink-0 whitespace-nowrap"
                                >
                                    Điều chuyển bệnh nhân
                                </Link>
                            </div>
                        ))}

                        {overloadedRooms.map((rm) => {
                            const waiting = rm.so_benh_nhan_cho ?? rm.so_nguoi_cho ?? 0
                            const doctorLabel = hasAssignedDoctor(rm) ? formatDoctorName(rm.ten_bac_si) : 'Chưa gán bác sĩ'
                            return (
                                <div
                                    key={`ovr-${rm.phong_kham_id || rm.ten_phong}`}
                                    className="px-4 py-2.5 flex items-center justify-between gap-3"
                                >
                                    <div className="min-w-0 flex-1 leading-snug tabular-nums">
                                        <span className="status-badge status-badge-warning mr-2">Quá tải</span>
                                        <span className="font-medium text-clinic-text">{rm.ten_phong}</span>
                                        <span className="text-caption text-clinic-text-secondary ml-2">
                                            {doctorLabel} · Đang chờ {waiting} BN
                                        </span>
                                    </div>
                                    <Link
                                        to="/reception/queue"
                                        className="text-caption font-medium text-clinic-accent hover:underline shrink-0 whitespace-nowrap"
                                    >
                                        Điều phối hàng đợi
                                    </Link>
                                </div>
                            )
                        })}

                        {longWaitingList.map((q) => (
                            <div
                                key={`wait-${q.id}`}
                                className="px-4 py-2.5 flex items-center justify-between gap-3 tabular-nums"
                            >
                                <div className="min-w-0 flex-1 leading-snug">
                                    <span className="status-badge status-badge-warning mr-2">Chờ {q.waitTimeMinutes}p</span>
                                    <span className="font-medium text-clinic-text">
                                        #{q.ticketNumber} · {q.patientName}
                                    </span>
                                    <span className="text-caption text-clinic-text-secondary ml-2">
                                        {q.roomName} · Tiếp nhận {q.checkInTime || '—'}
                                    </span>
                                </div>
                                <Link
                                    to="/reception/queue"
                                    className="text-caption font-medium text-clinic-accent hover:underline shrink-0 whitespace-nowrap"
                                >
                                    Mở hàng đợi
                                </Link>
                            </div>
                        ))}
                    </div>
                </section>
            ) : !hasPartialOrFullFailure ? (
                <div className="px-4 py-2 bg-clinic-surface border border-clinic-border rounded-md flex flex-wrap items-center justify-between gap-2 text-caption text-clinic-text-secondary">
                    <div className="flex items-center gap-2">
                        <span className="status-dot bg-clinic-success" />
                        <span>Không có cảnh báo quá tải buồng khám, bác sĩ nghỉ đột xuất hoặc bệnh nhân chờ trên 30 phút.</span>
                    </div>
                    <Link to="/reception/queue" className="font-medium text-clinic-accent hover:underline shrink-0">
                        Mở hàng đợi
                    </Link>
                </div>
            ) : null}

            <section className="bg-clinic-surface border border-clinic-border rounded-md overflow-hidden grid grid-cols-1 lg:grid-cols-12">
                <div className="lg:col-span-7 flex flex-col min-w-0">
                    <div className="px-4 py-2.5 border-b border-clinic-border flex items-center justify-between gap-3">
                        <h3 className="text-subheading text-clinic-text">
                            Trực ban buồng khám{roomStatusFailed ? '' : ` (${visibleRoomCards.length})`}
                        </h3>
                        {!roomStatusFailed && unassignedRooms.length > 0 && assignedRooms.length > 0 && (
                            <button
                                type="button"
                                onClick={() => setShowAllRooms((prev) => !prev)}
                                className="text-caption font-medium text-clinic-accent hover:text-clinic-accent-hover hover:underline cursor-pointer shrink-0"
                            >
                                {showAllRooms
                                    ? 'Thu gọn buồng trống'
                                    : `Hiện thêm ${unassignedRooms.length} buồng chưa gán bác sĩ`}
                            </button>
                        )}
                    </div>

                    {isDashboardLoading && visibleRoomCards.length === 0 && !roomStatusFailed ? (
                        <div className="py-10 text-center text-body text-clinic-text-muted">
                            Đang tải trạng thái buồng khám...
                        </div>
                    ) : roomStatusFailed ? (
                        <div className="py-10 px-4 text-center space-y-2">
                            <p className="text-body text-clinic-danger">Không thể tải trạng thái buồng khám.</p>
                            <button
                                type="button"
                                onClick={loadDashboard}
                                className="text-caption font-medium text-clinic-accent hover:underline cursor-pointer"
                            >
                                Thử lại
                            </button>
                        </div>
                    ) : visibleRoomCards.length === 0 ? (
                        <div className="py-10 text-center text-body text-clinic-text-muted">
                            Chưa có dữ liệu phân công buồng khám trong ca.
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="medpro-table w-full [&_th]:!px-3 [&_td]:!px-3 text-xs tabular-nums">
                                <thead>
                                    <tr>
                                        <th>Buồng khám</th>
                                        <th>Bác sĩ phụ trách</th>
                                        <th className="text-right whitespace-nowrap">Đang chờ</th>
                                        <th className="whitespace-nowrap">Trạng thái</th>
                                        <th className="text-right whitespace-nowrap">Thao tác</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {visibleRoomCards.map((rm) => {
                                        const waiting = rm.so_benh_nhan_cho ?? rm.so_nguoi_cho ?? 0
                                        const assigned = hasAssignedDoctor(rm)
                                        const isOverloaded = waiting > 5
                                        const doctorLabel = assigned ? formatDoctorName(rm.ten_bac_si) : 'Chưa gán bác sĩ'
                                        const statusBadgeClass = isOverloaded
                                            ? 'status-badge status-badge-warning'
                                            : assigned
                                            ? 'status-badge status-badge-info'
                                            : 'status-badge status-badge-neutral'
                                        const statusLabel = isOverloaded ? 'Quá tải' : assigned ? 'Đang nhận' : 'Chưa gán'

                                        return (
                                            <tr
                                                key={rm.phong_kham_id || rm.ten_phong}
                                                className={isOverloaded ? 'bg-clinic-warning-bg' : undefined}
                                            >
                                                <td className="font-medium text-clinic-text">{rm.ten_phong}</td>
                                                <td className={assigned ? 'text-clinic-text-secondary' : 'text-clinic-text-muted'}>
                                                    {doctorLabel}
                                                </td>
                                                <td
                                                    className={`text-right font-semibold whitespace-nowrap ${
                                                        isOverloaded ? 'text-clinic-warning' : 'text-clinic-text'
                                                    }`}
                                                >
                                                    {waiting} BN
                                                </td>
                                                <td className="whitespace-nowrap">
                                                    <span className={statusBadgeClass}>{statusLabel}</span>
                                                </td>
                                                <td className="text-right whitespace-nowrap">
                                                    <Link
                                                        to="/reception/queue"
                                                        className="font-medium text-clinic-accent hover:underline"
                                                    >
                                                        Hàng đợi
                                                    </Link>
                                                </td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>

                <div className="lg:col-span-5 border-t lg:border-t-0 lg:border-l border-clinic-border flex flex-col min-w-0">
                    <div className="px-4 py-2.5 border-b border-clinic-border flex items-center justify-between gap-3">
                        <h3 className="text-subheading text-clinic-text tabular-nums">
                            Lịch hẹn sắp đến{!shiftSummaryFailed ? ` (${upcomingAppointments.length})` : ''}
                        </h3>
                        <Link
                            to="/reception/appointments"
                            className="text-caption font-medium text-clinic-accent hover:text-clinic-accent-hover hover:underline tabular-nums shrink-0"
                        >
                            {shiftSummaryFailed ? 'Xem tất cả' : `Xem tất cả (${todayAppointmentsCount})`}
                        </Link>
                    </div>

                    {shiftSummaryFailed ? (
                        <div className="py-10 px-4 text-center space-y-2">
                            <p className="text-body text-clinic-danger">Không thể tải danh sách lịch hẹn sắp đến.</p>
                            <button
                                type="button"
                                onClick={loadDashboard}
                                className="text-caption font-medium text-clinic-accent hover:underline cursor-pointer"
                            >
                                Thử lại
                            </button>
                        </div>
                    ) : upcomingAppointments.length === 0 ? (
                        <div className="py-10 px-4 text-center text-body text-clinic-text-muted">
                            Chưa có lịch hẹn sắp đến trong khung giờ tới.
                        </div>
                    ) : (
                        <div className="divide-y divide-clinic-border">
                            {upcomingAppointments.map((app) => {
                                const pat = patients.find((p) => p.id === (app.patientId || app.benh_nhan_id))
                                const patientName = app.ten_benh_nhan || pat?.fullName || 'Bệnh nhân'
                                const appointmentCode = app.ma_lich_kham || app.appointmentCode || `APT-${app.id}`
                                const phone = app.so_dien_thoai || pat?.phone || '—'
                                const timeSlot = app.gio_kham || app.timeSlot || '—'

                                return (
                                    <div
                                        key={app.id}
                                        className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-clinic-surface-subtle transition-colors"
                                    >
                                        <button
                                            type="button"
                                            onClick={() => setSelectedApp(app)}
                                            className="min-w-0 flex-1 text-left cursor-pointer"
                                        >
                                            <div className="text-label font-medium text-clinic-text truncate">
                                                {patientName}
                                            </div>
                                            <div className="text-caption text-clinic-text-secondary truncate tabular-nums mt-0.5">
                                                {appointmentCode} · {phone}
                                            </div>
                                        </button>
                                        <div className="flex items-center gap-2.5 shrink-0">
                                            <span className="status-badge status-badge-info tabular-nums">{timeSlot}</span>
                                            {canMutateReception && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleDirectCheckIn(app, pat)}
                                                    className="text-caption font-medium text-clinic-accent hover:text-clinic-accent-hover hover:underline cursor-pointer whitespace-nowrap"
                                                >
                                                    Tiếp nhận
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    )}
                </div>
            </section>

            <section className="bg-clinic-surface border border-clinic-border rounded-md overflow-hidden grid grid-cols-1 lg:grid-cols-12">
                <div className="lg:col-span-7 flex flex-col min-w-0">
                    <div className="px-4 py-2.5 border-b border-clinic-border flex items-center justify-between gap-3">
                        <h3 className="text-label font-semibold text-clinic-text-secondary">Nhật ký thao tác gần đây</h3>
                        <Link
                            to="/reception/reports"
                            className="text-caption font-medium text-clinic-accent hover:text-clinic-accent-hover hover:underline shrink-0"
                        >
                            Toàn bộ nhật ký
                        </Link>
                    </div>

                    {shiftSummaryFailed ? (
                        <div className="py-6 px-4 text-center text-caption text-clinic-danger">
                            Không thể tải nhật ký thao tác ca trực.
                        </div>
                    ) : recentLogs.length === 0 ? (
                        <div className="py-6 px-4 text-center text-caption text-clinic-text-muted">
                            Chưa có thao tác nào được ghi nhận trong ca.
                        </div>
                    ) : (
                        <div className="divide-y divide-clinic-border text-caption">
                            {recentLogs.map((log) => (
                                <div key={log.id} className="px-4 py-2 flex items-start justify-between gap-3">
                                    <div className="min-w-0 flex items-start gap-2">
                                        <span className="status-badge status-badge-neutral shrink-0">
                                            {ACTION_LABELS[log.actionType] || log.actionType}
                                        </span>
                                        <p className="text-body text-clinic-text leading-snug">{log.description}</p>
                                    </div>
                                    <div className="text-right text-clinic-text-secondary shrink-0 tabular-nums">
                                        <span>{log.timestamp}</span>
                                        <span className="block font-medium text-clinic-text">{log.actor}</span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                <div className="lg:col-span-5 border-t lg:border-t-0 lg:border-l border-clinic-border flex flex-col min-w-0">
                    <div className="px-4 py-2.5 border-b border-clinic-border flex items-center justify-between gap-3">
                        <h3 className="text-label font-semibold text-clinic-text-secondary">
                            Lưu lượng tiếp nhận theo khung giờ
                        </h3>
                        <span className="text-caption text-clinic-text-muted">Hôm nay</span>
                    </div>

                    {shiftSummaryFailed ? (
                        <div className="h-32 px-4 flex items-center justify-center text-caption text-clinic-danger">
                            Không thể tải lưu lượng tiếp nhận theo khung giờ.
                        </div>
                    ) : (
                        <div className="px-4 py-3 h-32 flex items-end justify-between gap-2 tabular-nums">
                            {hourlyData.map((d, i) => {
                                const heightPct = Math.round((d.count / maxHourCount) * 100)
                                return (
                                    <div key={i} className="flex-1 flex flex-col items-center gap-1 group h-full justify-end">
                                        <span
                                            className={`text-caption font-medium text-clinic-text ${
                                                d.count > 0 ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                                            } transition-opacity`}
                                        >
                                            {d.count}
                                        </span>
                                        <div
                                            style={{ height: `${Math.max(heightPct, 6)}%` }}
                                            className="w-full max-w-[28px] bg-clinic-accent hover:bg-clinic-accent-hover rounded-t-sm transition-colors"
                                        />
                                        <span className="text-caption text-clinic-text-secondary whitespace-nowrap">
                                            {d.hour}
                                        </span>
                                    </div>
                                )
                            })}
                        </div>
                    )}
                </div>
            </section>

            <AppointmentFormModal
                open={isCreateAppOpen}
                onClose={() => setIsCreateAppOpen(false)}
                onSuccess={loadDashboard}
            />
            <AppointmentDetailModal
                appointment={selectedApp}
                open={Boolean(selectedApp)}
                onClose={() => setSelectedApp(null)}
                onCheckInClick={canMutateReception ? handleDirectCheckIn : undefined}
                onSuccess={loadDashboard}
            />
        </div>
    )
}
