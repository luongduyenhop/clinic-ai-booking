import { useState, useEffect, useMemo } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { Link } from 'react-router-dom'
import { getDashboardStatsAsync } from '../../redux/actions/admin/adminAction'
import { clinicalEventBridge, CLINICAL_EVENTS } from '../../services/clinicalEventBridge'
import { mapDoctorPerformanceItems } from '../../utils/helpers/doctorPerformanceMapping'
import { formatUnifiedDoctorName } from '../../utils/helpers/doctorNameHelper'
import { getOffsetIsoDate, getTodayIsoDate } from '../../utils/helpers/quickBookingHelpers'
import { adminService } from '../../services/admin/AdminService'
import { auditService } from '../../services/admin/AuditService'
import { exportToExcel } from '../../utils/helpers/exportUtils'
import { AppToast } from '../../components/common/AppNotification'
import {
    StatusBadge,
    DownloadSimple,
    ArrowsClockwise,
    WarningCircle,
} from '../../components/common/ClinicIcon'

const OPERATIONAL_PORTAL_LINKS = [
    {
        role: 'Lễ tân, tiếp đón',
        title: 'Cổng tiếp đón và điều phối hàng chờ',
        path: '/reception/dashboard',
    },
    {
        role: 'Bác sĩ khám bệnh',
        title: 'Cổng khám lâm sàng và kê đơn điện tử',
        path: '/doctor',
    },
    {
        role: 'Kỹ thuật viên CLS',
        title: 'Cổng xét nghiệm và chẩn đoán hình ảnh',
        path: '/staff/paraclinical-work',
    },
    {
        role: 'Thu ngân viện phí',
        title: 'Cổng thu viện phí và đối soát ca',
        path: '/reception/cashier',
    },
]

const ROLE_LABEL_MAP = {
    ADMIN: 'Quản trị',
    SYSTEM: 'Hệ thống',
    BAC_SI: 'Bác sĩ',
    LE_TAN: 'Lễ tân',
    THU_NGAN: 'Thu ngân',
    DUOC_SI: 'Dược sĩ',
    KY_THUAT_VIEN: 'Kỹ thuật viên',
    KTV_CLS: 'Kỹ thuật viên',
    BENH_NHAN: 'Bệnh nhân',
}

const ACTION_LABEL_MAP = {
    VIEW: 'Xem hồ sơ y tế',
    EDIT: 'Cập nhật hồ sơ y tế',
    SIGN_PRESCRIPTION: 'Ký số đơn thuốc',
    UPLOAD_DICOM_CLS: 'Tải lên kết quả CĐHA',
    BLOCK_ASSIGNMENT_EXPIRED_LICENSE: 'Chặn phân công (Quá hạn CCHN)',
    CREATE_REGISTRATION: 'Tiếp đón bệnh nhân',
    QUEUE_CALL: 'Gọi số vào khám',
    CLOSE_SHIFT: 'Khóa sổ ca trực',
    REFUND_INVOICE: 'Hoàn tiền viện phí',
    CANCEL_INVOICE: 'Hủy hóa đơn',
    COLLECT_FEE: 'Thu viện phí',
    CREATE_STAFF_CREDENTIAL: 'Thêm hồ sơ CCHN',
    UPDATE_STAFF_CREDENTIAL: 'Cập nhật CCHN',
    LOCK_EMR_RECORD: 'Khóa bệnh án điện tử',
    AMEND_EMR_RECORD: 'Lập biên bản đính chính',
}

function resolveRoleLabel(role) {
    const key = String(role || '').trim().toUpperCase()
    return ROLE_LABEL_MAP[key] || role || 'Hệ thống'
}

function resolveActionLabel(action) {
    const key = String(action || '').trim().toUpperCase()
    return ACTION_LABEL_MAP[key] || action || ''
}

function extractIsoDate(value) {
    const raw = String(value || '').trim()
    const isoMatch = raw.match(/^(\d{4}-\d{2}-\d{2})/)
    if (isoMatch) return isoMatch[1]
    const vnMatch = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})/)
    if (vnMatch) return `${vnMatch[3]}-${vnMatch[2]}-${vnMatch[1]}`
    return ''
}

function isDateWithinRange(value, tuNgay, denNgay) {
    const iso = extractIsoDate(value)
    if (!iso) return false
    return iso >= tuNgay && iso <= denNgay
}

function normalizeSpecialtyLabel(raw) {
    const cleaned = String(raw || '').trim()
    if (!cleaned) return 'Khám đa khoa'
    if (/^khoa\s+/i.test(cleaned)) return cleaned
    if (/^(nội|ngoại|tai|răng|mắt|sản|nhi|da liễu|cơ xương khớp|tim mạch|tiêu hóa)/i.test(cleaned)) {
        return `Khoa ${cleaned}`
    }
    return cleaned
}

function isLicenseAttentionRequired(staff, thresholdIso) {
    const status = String(staff?.trangThaiCCHN || '').trim().toUpperCase()
    if (status === 'EXPIRED' || status === 'EXPIRING_SOON' || status === 'REVOKED') return true
    const expiryIso = extractIsoDate(staff?.ngayHetHanCCHN)
    return Boolean(expiryIso && expiryIso <= thresholdIso)
}

export default function DashboardAdminPage() {
    const dispatch = useDispatch()
    const {
        clinicData,
        stats,
        loading: statsLoading = false,
        error: statsError = null,
    } = useSelector((state) => state.app.admin)

    const [activeViewTab, setActiveViewTab] = useState('DIEU_HANH')
    const [timeFilter, setTimeFilter] = useState('week')
    const [refreshTick, setRefreshTick] = useState(0)

    const timeRange = useMemo(() => {
        const denNgay = getTodayIsoDate()
        if (timeFilter === 'today') {
            return { tuNgay: denNgay, denNgay, periodLabel: 'Hôm nay' }
        }
        if (timeFilter === 'month') {
            return { tuNgay: getOffsetIsoDate(-29), denNgay, periodLabel: '30 ngày gần nhất' }
        }
        return { tuNgay: getOffsetIsoDate(-6), denNgay, periodLabel: '7 ngày gần nhất' }
    }, [timeFilter])

    const [topDiseases, setTopDiseases] = useState([])
    const [topServices, setTopServices] = useState([])
    const [topMedicines, setTopMedicines] = useState([])
    const [doctorPerformance, setDoctorPerformance] = useState(null)
    const [roomWorkload, setRoomWorkload] = useState([])
    const [recentAuditLogs, setRecentAuditLogs] = useState([])
    const [analyticsLoading, setAnalyticsLoading] = useState(false)
    const [analyticsError, setAnalyticsError] = useState(null)
    const [exportingExcel, setExportingExcel] = useState(false)

    const handleManualRefresh = () => {
        dispatch(getDashboardStatsAsync({ tuNgay: timeRange.tuNgay, denNgay: timeRange.denNgay }))
        setRefreshTick((prev) => prev + 1)
    }

    const handleExportBiExcel = async () => {
        setExportingExcel(true)
        try {
            const data = await adminService.exportBiExcel()
            const list = data?.danh_muc || data?.danh_sach_dich_vu || data?.items || []
            if (!list.length) {
                AppToast.info('Không có dữ liệu để xuất báo cáo')
                return
            }
            const headers = [
                'Mã dịch vụ',
                'Tên dịch vụ kỹ thuật',
                'Chuyên khoa',
                'Đơn giá',
                'Đơn vị tính',
                'Mã nhóm BYT',
                'Phòng thực hiện',
                'Thời gian trả KQ (phút)',
                'Trạng thái',
            ]
            const rows = list.map((item) => [
                item.ma_dich_vu || '',
                item.ten_dich_vu || '',
                item.chuyen_khoa || '',
                Number(item.don_gia) || 0,
                item.don_vi_tinh || 'Lần',
                item.ma_nhom_byt || '',
                item.phong_thuc_hien || '',
                Number(item.thoi_gian_tra_ket_qua_phut) || 0,
                item.is_active ? 'Đang hoạt động' : 'Tạm ngưng',
            ])
            await exportToExcel({
                filename: `bao-cao-tong-quan-danh-muc-dich-vu_${new Date().toISOString().slice(0, 10)}.xlsx`,
                sheetName: 'Báo cáo Tổng quan',
                title: 'BÁO CÁO THỐNG KÊ QUẢN TRỊ VÀ DANH MỤC DỊCH VỤ',
                subtitle: `Phân hệ Quản trị · Ngày xuất: ${new Date().toLocaleDateString('vi-VN')} · Tổng số: ${rows.length} dịch vụ`,
                headers,
                rows,
                signOff: true,
            })
            AppToast.success(`Đã xuất báo cáo (${rows.length} dịch vụ)`)
        } catch {
            AppToast.error('Lỗi khi xuất báo cáo ra file Excel')
        } finally {
            setExportingExcel(false)
        }
    }

    useEffect(() => {
        const rangeParams = { tuNgay: timeRange.tuNgay, denNgay: timeRange.denNgay }
        const refreshStats = () => {
            dispatch(getDashboardStatsAsync(rangeParams))
        }

        refreshStats()
        const timer = setInterval(refreshStats, 30000)

        const unsubCheckIn = clinicalEventBridge.on(CLINICAL_EVENTS.PATIENT_CHECKED_IN, refreshStats)
        const unsubApptCreated = clinicalEventBridge.on(CLINICAL_EVENTS.APPOINTMENT_CREATED, refreshStats)
        const unsubApptUpdated = clinicalEventBridge.on(CLINICAL_EVENTS.APPOINTMENT_UPDATED, refreshStats)
        const unsubRegCreated = clinicalEventBridge.on(CLINICAL_EVENTS.REGISTRATION_CREATED, refreshStats)
        const unsubEncounter = clinicalEventBridge.on(CLINICAL_EVENTS.ENCOUNTER_COMPLETED, refreshStats)
        const unsubBill = clinicalEventBridge.on(CLINICAL_EVENTS.BILL_PAID, refreshStats)
        window.addEventListener('focus', refreshStats)

        return () => {
            clearInterval(timer)
            unsubCheckIn()
            unsubApptCreated()
            unsubApptUpdated()
            unsubRegCreated()
            unsubEncounter()
            unsubBill()
            window.removeEventListener('focus', refreshStats)
        }
    }, [dispatch, timeRange.tuNgay, timeRange.denNgay])

    useEffect(() => {
        let cancelled = false
        const rangeParams = { tuNgay: timeRange.tuNgay, denNgay: timeRange.denNgay }
        const fetchAnalytics = async () => {
            setAnalyticsLoading(true)
            setAnalyticsError(null)
            try {
                const [diseasesRes, servicesRes, docPerfRes, roomRes, medRes, auditRes] = await Promise.allSettled([
                    adminService.getTopIcd10Diseases(rangeParams),
                    adminService.getTopServicesAnalytics(rangeParams),
                    adminService.getDoctorPerformanceAnalytics(rangeParams),
                    adminService.getRoomWorkloadAnalytics(rangeParams),
                    adminService.getTopMedicinesAnalytics(rangeParams),
                    auditService.getAuditLogs({ page: 1, page_size: 5 }, { __skipGlobalLoading: true, __skipRefresh: true }),
                ])
                if (cancelled) return

                const hasValue = (res) => res.status === 'fulfilled' && res.value !== null && res.value !== undefined
                const failedCoreCount = [diseasesRes, servicesRes, docPerfRes, roomRes, medRes].filter(
                    (res) => !hasValue(res)
                ).length

                if (hasValue(diseasesRes)) {
                    setTopDiseases(diseasesRes.value?.items ?? diseasesRes.value?.danh_sach_benh ?? [])
                } else {
                    setTopDiseases([])
                }
                if (hasValue(servicesRes)) {
                    setTopServices(servicesRes.value?.items ?? servicesRes.value?.danh_sach_dich_vu ?? [])
                } else {
                    setTopServices([])
                }
                if (hasValue(medRes)) {
                    setTopMedicines(medRes.value?.items ?? [])
                } else {
                    setTopMedicines([])
                }
                const doctorItems = hasValue(docPerfRes)
                    ? mapDoctorPerformanceItems(docPerfRes.value)
                    : null
                setDoctorPerformance(doctorItems)
                if (hasValue(roomRes)) {
                    setRoomWorkload(roomRes.value?.items ?? roomRes.value?.danh_sach_tai_trong ?? [])
                } else {
                    setRoomWorkload([])
                }
                if (auditRes.status === 'fulfilled') {
                    const auditPayload = auditRes.value?.data?.data
                    const auditItems = Array.isArray(auditPayload) ? auditPayload : (auditPayload?.items || [])
                    setRecentAuditLogs(auditItems)
                }

                if (failedCoreCount === 5) {
                    setAnalyticsError('Không thể tải dữ liệu phân tích điều hành.')
                } else if (failedCoreCount > 0) {
                    setAnalyticsError('Một số nguồn dữ liệu phân tích chưa phản hồi.')
                }
            } catch {
                if (!cancelled) {
                    setAnalyticsError('Không thể tải dữ liệu phân tích điều hành.')
                }
            } finally {
                if (!cancelled) {
                    setAnalyticsLoading(false)
                }
            }
        }
        fetchAnalytics()
        return () => {
            cancelled = true
        }
    }, [timeRange.tuNgay, timeRange.denNgay, refreshTick])

    const registrations = clinicData?.registrations || []
    const staffList = clinicData?.staffList || []
    const vouchers = clinicData?.vouchers || []

    const paidVouchers = useMemo(
        () =>
            vouchers.filter(
                (v) =>
                    v.daThu &&
                    !String(v.loaiPhieu || '').toLowerCase().includes('chi') &&
                    isDateWithinRange(v.ngayThu, timeRange.tuNgay, timeRange.denNgay)
            ),
        [vouchers, timeRange.tuNgay, timeRange.denNgay]
    )

    const paidVouchersRevenue = useMemo(
        () => paidVouchers.reduce((sum, v) => sum + (Number(v.tongTien) || 0), 0),
        [paidVouchers]
    )

    const liveRevenue = Number(stats?.tong_doanh_thu_trong_ngay ?? paidVouchersRevenue)

    const paymentBreakdown = useMemo(() => {
        if (paidVouchers.length > 0) {
            const total = paidVouchers.reduce((sum, v) => sum + (Number(v.tongTien) || 0), 0)
            const grouped = new Map()
            paidVouchers.forEach((v) => {
                const method = v.hinhThuc || 'Tiền mặt'
                grouped.set(method, (grouped.get(method) || 0) + (Number(v.tongTien) || 0))
            })
            return Array.from(grouped.entries()).map(([hinhThuc, soTien]) => ({
                hinhThuc,
                soTien,
                tyLe: total > 0 ? Math.round((soTien / total) * 100) : 0,
            }))
        }
        return []
    }, [paidVouchers])

    const specialtyDistribution = useMemo(() => {
        const scoped = registrations.filter((reg) =>
            isDateWithinRange(reg.ngayDangKy || reg.ngayKham, timeRange.tuNgay, timeRange.denNgay)
        )
        const source = scoped.length > 0 ? scoped : registrations
        if (source.length === 0) return []
        const counts = new Map()
        source.forEach((reg) => {
            const label = normalizeSpecialtyLabel(reg.chuyenKhoa || reg.tenChuyenKhoa)
            counts.set(label, (counts.get(label) || 0) + 1)
        })
        const total = source.length
        return Array.from(counts.entries())
            .map(([name, count]) => ({
                name,
                count,
                percent: Math.round((count / total) * 100),
            }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 5)
    }, [registrations, timeRange.tuNgay, timeRange.denNgay])

    const expiredOrSoonLicenses = useMemo(() => {
        const thresholdIso = getOffsetIsoDate(60)
        const fromStaff = staffList.filter((s) => isLicenseAttentionRequired(s, thresholdIso)).length
        const fromCompliance =
            Number(stats?.doctor_licenses_expired || 0) + Number(stats?.doctor_licenses_expiring_soon || 0)
        return Math.max(fromStaff, fromCompliance)
    }, [staffList, stats?.doctor_licenses_expired, stats?.doctor_licenses_expiring_soon])

    const visibleRoomWorkload = useMemo(() => {
        const realRooms = roomWorkload.filter((room) => {
            const code = String(room.ma_phong || '').trim().toUpperCase()
            const name = String(room.ten_phong || '')
            return !code.startsWith('DEMO_') && !/\(demo\)/i.test(name)
        })
        return realRooms.length > 0 ? realRooms : roomWorkload
    }, [roomWorkload])

    const highLoadRooms = useMemo(
        () =>
            visibleRoomWorkload.filter(
                (room) => Number(room.cong_suat_su_dung_pct ?? room.ty_le_su_dung_phan_tram ?? 0) >= 85
            ),
        [visibleRoomWorkload]
    )

    const statsFailed = Boolean(
        statsError || (!statsLoading && stats && Object.keys(stats).length === 0)
    )
    const isRefreshing = Boolean(statsLoading || analyticsLoading)
    const combinedErrors = Array.from(
        new Set(
            [
                statsError,
                statsFailed && !statsError ? 'Không thể tải số liệu tổng quan phòng khám.' : null,
                analyticsError,
            ].filter(Boolean)
        )
    )

    const executiveTabs = [
        { id: 'DIEU_HANH', label: 'Điều hành' },
        { id: 'TAI_CHINH_DUOC', label: 'Tài chính và dược' },
        { id: 'DICH_TE_TUAN_THU', label: 'Dịch tễ và tuân thủ' },
    ]

    const timeFilters = [
        { id: 'today', label: 'Hôm nay' },
        { id: 'week', label: 'Tuần này' },
        { id: 'month', label: 'Tháng này' },
    ]

    const auditRows = (recentAuditLogs.length > 0 ? recentAuditLogs : (clinicData?.auditLogs || [])).slice(0, 5)
    const getWorkloadBarClass = (percent) => {
        if (percent >= 85) return 'bg-clinic-warning'
        if (percent >= 50) return 'bg-clinic-success'
        return 'bg-clinic-cta'
    }

    const activeDoctorsCount = stats?.tong_bac_si_hoat_dong ?? staffList.length
    const checkInTotal = stats?.so_ca_da_check_in ?? registrations.length
    const completedTotal =
        stats?.so_ca_hoan_tat_kham ?? registrations.filter((r) => r.trangThai === 'Đã khám').length

    const operationsKpis = [
        {
            label: 'Tổng lượt tiếp nhận',
            value: statsFailed ? '—' : checkInTotal,
            to: '/admin/bao-cao',
            linkText: 'Xem lưu lượng',
        },
        {
            label: 'Hoàn tất khám và kê đơn',
            value: statsFailed ? '—' : completedTotal,
            to: '/admin/tuan-thu?tab=DON_THUOC',
            linkText: 'Liên thông đơn thuốc',
        },
        {
            label: 'Bác sĩ đang làm việc',
            value: statsFailed ? '—' : activeDoctorsCount,
            to: '/admin/nhan-vien',
            linkText: 'Quản lý CCHN',
            badge: !statsFailed && expiredOrSoonLicenses > 0 ? `${expiredOrSoonLicenses} cần gia hạn` : null,
        },
        {
            label: `Doanh thu (${timeRange.periodLabel})`,
            value: statsFailed ? '—' : `${Number(liveRevenue).toLocaleString('vi-VN')} đ`,
            onClick: () => setActiveViewTab('TAI_CHINH_DUOC'),
            linkText: 'Phân tích tài chính',
        },
    ]

    const financeKpis = [
        {
            label: 'Doanh thu khám lâm sàng',
            value: statsFailed ? '—' : `${Number(stats?.doanh_thu_kham_lam_sang ?? 0).toLocaleString('vi-VN')} đ`,
            note: 'Công khám đa chuyên khoa',
            tone: 'text-clinic-text',
        },
        {
            label: 'Cận lâm sàng và kỹ thuật',
            value: statsFailed ? '—' : `${Number(stats?.doanh_thu_can_lam_sang ?? 0).toLocaleString('vi-VN')} đ`,
            note: 'X-Quang, Siêu âm, Xét nghiệm',
            tone: 'text-clinic-accent',
        },
        {
            label: 'Dịch vụ kỹ thuật chuyên sâu',
            value: statsFailed ? '—' : `${Number(stats?.doanh_thu_goi_dich_vu ?? 0).toLocaleString('vi-VN')} đ`,
            note: 'Thủ thuật và tầm soát định kỳ',
            tone: 'text-clinic-success',
        },
        {
            label: 'Tổng thực thu hệ thống',
            value: statsFailed ? '—' : `${Number(liveRevenue).toLocaleString('vi-VN')} đ`,
            note: 'Đã quyết toán qua Thu ngân',
            tone: 'text-clinic-text',
        },
    ]

    const activeKpis = activeViewTab === 'TAI_CHINH_DUOC' ? financeKpis : operationsKpis
    const hasCriticalAlerts = expiredOrSoonLicenses > 0 || highLoadRooms.length > 0

    return (
        <div className="space-y-3">
            <section className="bg-clinic-surface border border-clinic-border rounded-md overflow-hidden">
                <div className="px-4 py-2 border-b border-clinic-border flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-1 -mb-2">
                        {executiveTabs.map((tab) => {
                            const isActive = activeViewTab === tab.id
                            return (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => setActiveViewTab(tab.id)}
                                    className={`min-h-9 px-3 pb-2 text-label transition-colors cursor-pointer whitespace-nowrap border-b-2 ${
                                        isActive
                                            ? 'border-clinic-accent text-clinic-navy font-semibold'
                                            : 'border-transparent text-clinic-text-secondary hover:text-clinic-text font-medium'
                                    }`}
                                >
                                    {tab.label}
                                </button>
                            )
                        })}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
                        <div className="inline-flex items-center gap-0.5 bg-clinic-surface-subtle p-0.5 rounded-sm border border-clinic-border">
                            {timeFilters.map((tf) => (
                                <button
                                    key={tf.id}
                                    type="button"
                                    onClick={() => setTimeFilter(tf.id)}
                                    className={`px-2.5 py-1 rounded-sm text-caption font-medium transition-colors cursor-pointer ${
                                        timeFilter === tf.id
                                            ? 'bg-clinic-surface text-clinic-navy font-semibold'
                                            : 'text-clinic-text-secondary hover:text-clinic-text'
                                    }`}
                                >
                                    {tf.label}
                                </button>
                            ))}
                        </div>
                        <button
                            type="button"
                            onClick={handleManualRefresh}
                            disabled={isRefreshing}
                            className="medpro-btn-secondary !py-1.5 !px-2.5 text-caption inline-flex items-center gap-1.5 cursor-pointer"
                        >
                            <ArrowsClockwise size={14} weight="regular" />
                            <span>{isRefreshing ? 'Đang tải...' : 'Làm mới'}</span>
                        </button>
                        <button
                            type="button"
                            onClick={handleExportBiExcel}
                            disabled={exportingExcel}
                            className="medpro-btn-primary !py-1.5 !px-3 text-caption inline-flex items-center gap-1.5 cursor-pointer"
                        >
                            <DownloadSimple size={14} weight="regular" />
                            <span>{exportingExcel ? 'Đang xuất...' : 'Xuất Excel'}</span>
                        </button>
                    </div>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-clinic-border tabular-nums">
                    {activeKpis.map((item) => (
                        <div key={item.label} className="px-4 py-2.5 flex flex-col justify-between">
                            <span className="text-caption text-clinic-text-secondary truncate">{item.label}</span>
                            <div className="flex items-baseline justify-between gap-2 mt-1 flex-wrap">
                                <div className="flex items-baseline gap-2 min-w-0">
                                    <span
                                        className={`text-heading font-semibold ${
                                            statsFailed ? 'text-clinic-text-muted' : (item.tone || 'text-clinic-text')
                                        }`}
                                    >
                                        {item.value}
                                    </span>
                                    {item.badge && (
                                        <span className="status-badge status-badge-warning shrink-0">
                                            {item.badge}
                                        </span>
                                    )}
                                </div>
                                {item.to ? (
                                    <Link
                                        to={item.to}
                                        className="text-caption font-medium text-clinic-accent hover:underline shrink-0"
                                    >
                                        {item.linkText}
                                    </Link>
                                ) : item.onClick ? (
                                    <button
                                        type="button"
                                        onClick={item.onClick}
                                        className="text-caption font-medium text-clinic-accent hover:underline cursor-pointer shrink-0"
                                    >
                                        {item.linkText}
                                    </button>
                                ) : item.note ? (
                                    <span className="text-caption text-clinic-text-muted truncate">{item.note}</span>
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
                        onClick={handleManualRefresh}
                        disabled={isRefreshing}
                        className="medpro-btn-secondary !py-1 !px-2.5 text-caption shrink-0 whitespace-nowrap cursor-pointer"
                    >
                        {isRefreshing ? 'Đang tải...' : 'Thử lại'}
                    </button>
                </div>
            )}

            {hasCriticalAlerts ? (
                <section className="bg-clinic-surface border border-clinic-border rounded-md overflow-hidden">
                    <div className="px-4 py-2 border-b border-clinic-border bg-clinic-warning-bg text-clinic-warning flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-label font-semibold">
                            <WarningCircle size={16} weight="regular" className="shrink-0" />
                            <span>Cảnh báo tuân thủ và vận hành cần rà soát</span>
                        </div>
                        <Link
                            to="/admin/tuan-thu"
                            className="text-caption font-medium text-clinic-navy hover:underline shrink-0"
                        >
                            Bảng điều khiển pháp lý
                        </Link>
                    </div>
                    <div className="divide-y divide-clinic-border text-body">
                        {expiredOrSoonLicenses > 0 && (
                            <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                                <div className="min-w-0 flex-1 leading-snug tabular-nums">
                                    <span className="status-badge status-badge-danger mr-2">Chứng chỉ hành nghề</span>
                                    <span className="font-medium text-clinic-text">
                                        {expiredOrSoonLicenses} nhân sự y tế có CCHN hết hạn hoặc sắp hết hạn (&lt; 60 ngày)
                                    </span>
                                    <span className="text-caption text-clinic-text-secondary ml-2">
                                        Cần rà soát trước khi phân lịch (TT 26/2025/TT-BYT, NĐ 96/2023/NĐ-CP)
                                    </span>
                                </div>
                                <Link
                                    to="/admin/nhan-vien"
                                    className="text-caption font-medium text-clinic-accent hover:underline shrink-0 whitespace-nowrap"
                                >
                                    Quản lý chứng chỉ
                                </Link>
                            </div>
                        )}
                        {highLoadRooms.map((room, idx) => {
                            const usagePct = Number(room.cong_suat_su_dung_pct ?? room.ty_le_su_dung_phan_tram ?? 0)
                            return (
                                <div
                                    key={`hl-${room.ma_phong || idx}`}
                                    className="px-4 py-2.5 flex items-center justify-between gap-3 tabular-nums"
                                >
                                    <div className="min-w-0 flex-1 leading-snug">
                                        <span className="status-badge status-badge-warning mr-2">Công suất cao</span>
                                        <span className="font-medium text-clinic-text">
                                            {room.ma_phong} · {room.ten_phong}
                                        </span>
                                        <span className="text-caption text-clinic-text-secondary ml-2">
                                            Đang đạt {usagePct}% công suất phân bổ
                                        </span>
                                    </div>
                                    <Link
                                        to="/admin/danh-muc/khoa-phong"
                                        className="text-caption font-medium text-clinic-accent hover:underline shrink-0 whitespace-nowrap"
                                    >
                                        Cấu hình buồng
                                    </Link>
                                </div>
                            )
                        })}
                    </div>
                </section>
            ) : !statsFailed ? (
                <div className="px-4 py-2 bg-clinic-surface border border-clinic-border rounded-md flex flex-wrap items-center justify-between gap-2 text-caption text-clinic-text-secondary">
                    <div className="flex items-center gap-2">
                        <span className="status-dot bg-clinic-success" />
                        <span>
                            Tuân thủ pháp lý ổn định: chưa ghi nhận CCHN hết hạn hoặc sắp hết hạn (&lt; 60 ngày) theo TT 26/2025/TT-BYT và NĐ 96/2023/NĐ-CP.
                        </span>
                    </div>
                    <Link to="/admin/tuan-thu" className="font-medium text-clinic-accent hover:underline shrink-0">
                        Bảng điều khiển pháp lý
                    </Link>
                </div>
            ) : null}

            {activeViewTab === 'DIEU_HANH' && (
                <section className="bg-clinic-surface border border-clinic-border rounded-md overflow-hidden grid grid-cols-1 lg:grid-cols-12">
                    <div className="lg:col-span-6 flex flex-col min-w-0">
                        <div className="px-4 py-2.5 border-b border-clinic-border flex items-center justify-between gap-3">
                            <div>
                                <h2 className="text-subheading text-clinic-text">
                                    Hiệu suất bác sĩ ({timeRange.periodLabel})
                                </h2>
                                <p className="text-caption text-clinic-text-muted mt-0.5">
                                    Công khám ước tính theo ca hoàn tất (chưa gồm cận lâm sàng)
                                </p>
                            </div>
                            <Link to="/admin/nhan-vien" className="text-caption font-medium text-clinic-accent hover:underline shrink-0">
                                Quản lý
                            </Link>
                        </div>

                        {analyticsLoading && doctorPerformance === null ? (
                            <div className="py-8 text-center text-body text-clinic-text-muted">
                                Đang tải dữ liệu hiệu suất bác sĩ...
                            </div>
                        ) : doctorPerformance === null ? (
                            <div className="py-8 px-4 text-center space-y-2">
                                <p className="text-body text-clinic-danger">Không thể tải dữ liệu hiệu suất bác sĩ.</p>
                                <button
                                    type="button"
                                    onClick={handleManualRefresh}
                                    className="text-caption font-medium text-clinic-accent hover:underline cursor-pointer"
                                >
                                    Thử lại
                                </button>
                            </div>
                        ) : doctorPerformance.length === 0 ? (
                            <div className="py-8 text-center text-body text-clinic-text-muted">
                                Chưa có ca khám hoàn tất trong kỳ thống kê này.
                            </div>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="medpro-table w-full [&_th]:!px-3 [&_td]:!px-3 text-xs tabular-nums">
                                    <thead>
                                        <tr>
                                            <th>Bác sĩ</th>
                                            <th>Chuyên khoa</th>
                                            <th className="text-right whitespace-nowrap">Hoàn tất</th>
                                            <th className="text-right whitespace-nowrap">Công ước tính</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {doctorPerformance.map((doc) => {
                                            const fullName = formatUnifiedDoctorName(doc.name, doc.degree) || `Bác sĩ #${doc.id}`
                                            return (
                                                <tr key={doc.id}>
                                                    <td className="font-medium text-clinic-text" title={fullName}>
                                                        {fullName}
                                                    </td>
                                                    <td className="text-clinic-text-secondary">
                                                        {doc.specialty || 'Chuyên khoa khám bệnh'}
                                                    </td>
                                                    <td className="text-right whitespace-nowrap">
                                                        {doc.completedCases} ca
                                                    </td>
                                                    <td className="text-right font-medium text-clinic-text whitespace-nowrap">
                                                        {doc.revenue.toLocaleString('vi-VN')} đ
                                                    </td>
                                                </tr>
                                            )
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>

                    <div className="lg:col-span-6 border-t lg:border-t-0 lg:border-l border-clinic-border flex flex-col min-w-0">
                        <div className="px-4 py-2.5 border-b border-clinic-border flex items-center justify-between gap-3">
                            <h2 className="text-subheading text-clinic-text">
                                Tải trọng công suất buồng khám ({visibleRoomWorkload.length})
                            </h2>
                            <Link to="/admin/danh-muc/khoa-phong" className="text-caption font-medium text-clinic-accent hover:underline shrink-0">
                                Cấu hình buồng
                            </Link>
                        </div>

                        {analyticsLoading && visibleRoomWorkload.length === 0 ? (
                            <div className="py-8 text-center text-body text-clinic-text-muted">
                                Đang tải dữ liệu công suất buồng khám...
                            </div>
                        ) : visibleRoomWorkload.length === 0 ? (
                            <div className="py-8 text-center text-body text-clinic-text-muted">
                                {analyticsError ? 'Không thể tải dữ liệu phân bổ buồng khám.' : 'Chưa phát sinh dữ liệu phân bổ buồng khám trong kỳ này.'}
                            </div>
                        ) : (
                            <div className="divide-y divide-clinic-border tabular-nums">
                                {visibleRoomWorkload.slice(0, 8).map((room, idx) => {
                                    const usagePct = Number(room.cong_suat_su_dung_pct ?? room.ty_le_su_dung_phan_tram ?? 0)
                                    const shiftsCount = Number(room.so_ca_truc_phan_cong ?? room.tong_ca_truc_phan_bo ?? 0)
                                    const servedCount = Number(room.so_benh_nhan_da_phuc_vu ?? 0)
                                    return (
                                        <div key={room.ma_phong || idx} className="px-4 py-2 space-y-1">
                                            <div className="flex items-center justify-between gap-2 text-caption font-medium text-clinic-text">
                                                <span className="truncate">{room.ma_phong} · {room.ten_phong}</span>
                                                <span className="text-clinic-text-secondary shrink-0">
                                                    {shiftsCount} ca · {servedCount} lượt · <strong className="text-clinic-text">{usagePct}%</strong>
                                                </span>
                                            </div>
                                            <div className="w-full bg-clinic-bg-muted rounded-sm h-1.5 overflow-hidden">
                                                <div
                                                    className={`h-1.5 rounded-sm ${getWorkloadBarClass(usagePct)}`}
                                                    style={{ width: `${Math.min(100, usagePct)}%` }}
                                                />
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        )}
                    </div>
                </section>
            )}

            {activeViewTab === 'TAI_CHINH_DUOC' && (
                <div className="space-y-3">
                    <section className="bg-clinic-surface border border-clinic-border rounded-md overflow-hidden grid grid-cols-1 lg:grid-cols-12">
                        <div className="lg:col-span-4 flex flex-col min-w-0">
                            <div className="px-4 py-2.5 border-b border-clinic-border flex items-center justify-between gap-3">
                                <h2 className="text-subheading text-clinic-text">
                                    Phương thức thanh toán ({timeRange.periodLabel})
                                </h2>
                                <Link to="/reception/cashier" className="text-caption font-medium text-clinic-accent hover:underline shrink-0 whitespace-nowrap">
                                    Cổng Thu ngân
                                </Link>
                            </div>
                            <div className="p-4 space-y-3 tabular-nums">
                                {paymentBreakdown.length === 0 ? (
                                    <div className="py-6 text-center text-body text-clinic-text-muted">
                                        Chưa có giao dịch thanh toán ghi nhận
                                    </div>
                                ) : (
                                    paymentBreakdown.map((ht, idx) => (
                                        <div key={ht.hinhThuc || idx} className="space-y-1">
                                            <div className="flex justify-between text-caption font-medium text-clinic-text gap-2">
                                                <span>{ht.hinhThuc}</span>
                                                <span className="whitespace-nowrap">
                                                    {ht.tyLe}% · {Number(ht.soTien || 0).toLocaleString('vi-VN')} đ
                                                </span>
                                            </div>
                                            <div className="w-full bg-clinic-bg-muted rounded-sm h-1.5 overflow-hidden">
                                                <div
                                                    className={`h-1.5 rounded-sm ${
                                                        idx === 0 ? 'bg-clinic-cta' : idx === 1 ? 'bg-clinic-warning' : 'bg-clinic-success'
                                                    }`}
                                                    style={{ width: `${ht.tyLe}%` }}
                                                />
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>

                        <div className="lg:col-span-8 border-t lg:border-t-0 lg:border-l border-clinic-border flex flex-col min-w-0">
                            <div className="px-4 py-2.5 border-b border-clinic-border flex items-center justify-between gap-3">
                                <h2 className="text-subheading text-clinic-text">Top thuốc kê đơn ngoại trú phổ biến</h2>
                                <Link to="/admin/danh-muc/thuoc-vat-tu" className="text-caption font-medium text-clinic-accent hover:underline shrink-0">
                                    Danh mục Thuốc BYT
                                </Link>
                            </div>
                            <div className="overflow-x-auto">
                                <table className="medpro-table w-full [&_th]:!px-3 [&_td]:!px-3 text-xs tabular-nums">
                                    <thead>
                                        <tr>
                                            <th>Mã Thuốc</th>
                                            <th>Tên thuốc và hoạt chất</th>
                                            <th>Đơn vị</th>
                                            <th className="text-right whitespace-nowrap">Số đơn kê</th>
                                            <th className="text-right whitespace-nowrap">Tổng số lượng</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {topMedicines.length === 0 ? (
                                            <tr>
                                                <td colSpan={5} className="text-center py-6 text-clinic-text-muted">
                                                    Chưa có dữ liệu thuốc được kê
                                                </td>
                                            </tr>
                                        ) : (
                                            topMedicines.slice(0, 5).map((med, idx) => (
                                                <tr key={med.ma_thuoc || idx}>
                                                    <td className="font-mono text-clinic-text">{med.ma_thuoc || `TH00${idx + 1}`}</td>
                                                    <td className="font-medium text-clinic-text">{med.ten_thuoc}</td>
                                                    <td>{med.don_vi_tinh || 'Viên'}</td>
                                                    <td className="text-right text-clinic-accent">{med.so_luot_ke ?? med.so_don_ke ?? 0} đơn</td>
                                                    <td className="text-right font-medium text-clinic-text">
                                                        {Number(med.tong_so_luong || 0).toLocaleString('vi-VN')}
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </section>

                    <section className="bg-clinic-surface border border-clinic-border rounded-md overflow-hidden">
                        <div className="px-4 py-2.5 border-b border-clinic-border flex items-center justify-between gap-3">
                            <h2 className="text-subheading text-clinic-text">
                                Top dịch vụ kỹ thuật và cận lâm sàng doanh thu cao nhất
                            </h2>
                            <Link to="/admin/danh-muc/dich-vu" className="text-caption font-medium text-clinic-accent hover:underline shrink-0">
                                Quản lý Bảng giá Dịch vụ
                            </Link>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="medpro-table w-full [&_th]:!px-3 [&_td]:!px-3 text-xs tabular-nums">
                                <thead>
                                    <tr>
                                        <th>Mã DV</th>
                                        <th>Tên dịch vụ kỹ thuật</th>
                                        <th>Nhóm dịch vụ</th>
                                        <th className="text-right whitespace-nowrap">Đơn giá niêm yết</th>
                                        <th className="text-right whitespace-nowrap">Số lượt chỉ định</th>
                                        <th className="text-right whitespace-nowrap">Tổng doanh thu</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {topServices.length === 0 ? (
                                        <tr>
                                            <td colSpan={6} className="text-center py-6 text-clinic-text-muted">
                                                Chưa có dữ liệu dịch vụ kỹ thuật
                                            </td>
                                        </tr>
                                    ) : (
                                        topServices.map((srv, sIdx) => (
                                            <tr key={srv.ma_dich_vu || sIdx}>
                                                <td className="font-mono text-clinic-text whitespace-nowrap">{srv.ma_dich_vu}</td>
                                                <td className="font-medium text-clinic-text">{srv.ten_dich_vu}</td>
                                                <td className="whitespace-nowrap">
                                                    <span className="medpro-badge-info">
                                                        {srv.ma_nhom_byt || srv.nhom_dich_vu || 'Dịch vụ'}
                                                    </span>
                                                </td>
                                                <td className="text-right text-clinic-text-secondary whitespace-nowrap">
                                                    {Number(srv.don_gia || 0).toLocaleString('vi-VN')} đ
                                                </td>
                                                <td className="text-right text-clinic-text whitespace-nowrap">
                                                    {srv.so_luong_chi_dinh || 0} lượt
                                                </td>
                                                <td className="text-right font-medium text-clinic-success whitespace-nowrap">
                                                    {Number(srv.tong_doanh_thu || 0).toLocaleString('vi-VN')} đ
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </section>
                </div>
            )}

            {activeViewTab === 'DICH_TE_TUAN_THU' && (
                <div className="space-y-3">
                    <div className="px-4 py-2 rounded-md bg-clinic-surface-alt border border-clinic-info-border text-caption text-clinic-text-secondary">
                        Giám sát phân luồng chuyên khoa và mô hình bệnh tật ICD-10 phục vụ báo cáo Sở Y tế.
                        <span className="text-clinic-danger font-medium ml-1">
                            Hệ thống chỉ hỗ trợ gợi ý chuyên khoa, bác sĩ chịu trách nhiệm chẩn đoán chuyên môn theo Luật KCB.
                        </span>
                    </div>

                    <section className="bg-clinic-surface border border-clinic-border rounded-md overflow-hidden grid grid-cols-1 lg:grid-cols-12">
                        <div className="lg:col-span-4 flex flex-col min-w-0">
                            <div className="px-4 py-2.5 border-b border-clinic-border">
                                <h2 className="text-subheading text-clinic-text">Phân bổ chuyên khoa tiếp nhận</h2>
                            </div>
                            <div className="p-4 space-y-2.5 tabular-nums">
                                {specialtyDistribution.length === 0 ? (
                                    <div className="py-6 text-center text-body text-clinic-text-muted">
                                        Chưa có dữ liệu phân luồng chuyên khoa trong kỳ
                                    </div>
                                ) : (
                                    specialtyDistribution.map((item, idx) => (
                                        <div key={item.name || idx}>
                                            <div className="flex justify-between text-caption font-medium text-clinic-text mb-1 gap-2">
                                                <span className="truncate">{item.name}</span>
                                                <span className="shrink-0">{item.percent}% ({item.count} ca)</span>
                                            </div>
                                            <div className="w-full bg-clinic-bg-muted rounded-sm h-1.5 overflow-hidden">
                                                <div
                                                    className={`h-1.5 rounded-sm ${idx === 0 ? 'bg-clinic-cta' : idx === 1 ? 'bg-clinic-warning' : 'bg-clinic-success'}`}
                                                    style={{ width: `${item.percent}%` }}
                                                />
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>

                        <div className="lg:col-span-8 border-t lg:border-t-0 lg:border-l border-clinic-border flex flex-col min-w-0">
                            <div className="px-4 py-2.5 border-b border-clinic-border flex items-center justify-between gap-3">
                                <h2 className="text-subheading text-clinic-text">Mô hình bệnh tật ICD-10 phổ biến</h2>
                                <Link to="/admin/danh-muc/benh" className="text-caption font-medium text-clinic-accent hover:underline shrink-0">
                                    Danh mục ICD-10
                                </Link>
                            </div>
                            <div className="overflow-x-auto">
                                <table className="medpro-table w-full [&_th]:!px-2.5 [&_td]:!px-2.5 text-xs tabular-nums">
                                    <thead>
                                        <tr>
                                            <th className="whitespace-nowrap">Mã ICD-10</th>
                                            <th>Tên bệnh lý</th>
                                            <th>Chương bệnh</th>
                                            <th className="text-right whitespace-nowrap">Số ca</th>
                                            <th className="text-right whitespace-nowrap">Tỷ lệ</th>
                                            <th className="whitespace-nowrap">Phân loại</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {topDiseases.length === 0 ? (
                                            <tr>
                                                <td colSpan={6} className="text-center py-6 text-clinic-text-muted">
                                                    Chưa có dữ liệu mô hình bệnh tật
                                                </td>
                                            </tr>
                                        ) : (
                                            topDiseases.map((b, idx) => (
                                                <tr key={b.ma_icd10 || idx}>
                                                    <td className="font-mono text-clinic-text whitespace-nowrap">{b.ma_icd10}</td>
                                                    <td className="font-medium text-clinic-text">{b.ten_benh}</td>
                                                    <td className="text-clinic-text-secondary">{b.chuong_benh || 'Ngoại trú'}</td>
                                                    <td className="text-clinic-accent text-right whitespace-nowrap">
                                                        {b.so_ca_mac ?? b.so_ca ?? 0} ca
                                                    </td>
                                                    <td className="text-right text-clinic-text-secondary whitespace-nowrap">
                                                        {b.ty_le_pct ?? b.ty_le_phan_tram ?? 0}%
                                                    </td>
                                                    <td className="whitespace-nowrap">
                                                        {b.truyen_nhiem ? (
                                                            <span className="medpro-badge-danger">Nhóm B</span>
                                                        ) : (
                                                            <span className="medpro-badge-success">Ngoại trú</span>
                                                        )}
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </section>
                </div>
            )}

            <section className="bg-clinic-surface border border-clinic-border rounded-md overflow-hidden">
                <div className="px-4 py-2.5 border-b border-clinic-border flex items-center justify-between gap-3">
                    <h2 className="text-subheading text-clinic-text">Nhật ký kiểm toán hoạt động hệ thống</h2>
                    <Link to="/admin/lich-su-hoat-dong" className="text-caption font-medium text-clinic-accent hover:underline shrink-0">
                        Xem toàn bộ nhật ký
                    </Link>
                </div>
                <div className="overflow-x-auto">
                    <table className="medpro-table w-full [&_th]:!px-3 [&_td]:!px-3 text-xs tabular-nums">
                        <thead>
                            <tr>
                                <th>Mã Log</th>
                                <th>Thời gian</th>
                                <th>Người thực hiện</th>
                                <th>Vai trò</th>
                                <th>Hành động</th>
                                <th>Đối tượng tác động</th>
                                <th>Kết quả</th>
                            </tr>
                        </thead>
                        <tbody>
                            {auditRows.length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="text-center py-6 text-clinic-text-muted">
                                        Chưa có nhật ký kiểm toán được ghi nhận.
                                    </td>
                                </tr>
                            ) : (
                                auditRows.map((log) => (
                                    <tr key={log.id}>
                                        <td className="font-mono text-clinic-text whitespace-nowrap">{log.id}</td>
                                        <td className="text-clinic-text-secondary whitespace-nowrap">{log.thoiGian || log.timestamp}</td>
                                        <td className="font-medium text-clinic-text">{String(log.nguoiDung || log.actor || '').replace(/\s*\(INT-\d+\)/g, '')}</td>
                                        <td className="whitespace-nowrap text-clinic-text-secondary">
                                            {resolveRoleLabel(log.vaiTro || log.role)}
                                        </td>
                                        <td className="text-clinic-text">{resolveActionLabel(log.hanhDong || log.action)}</td>
                                        <td>{log.doiTuong || log.resource_type}</td>
                                        <td className="whitespace-nowrap">
                                            <StatusBadge status={log.ketQua || 'SUCCESS'} compact />
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </section>

            <div className="px-4 py-2.5 bg-clinic-surface border border-clinic-border rounded-md flex flex-wrap items-center justify-between gap-2 text-caption">
                <span className="font-medium text-clinic-text-secondary">Chuyển nhanh phân hệ tác nghiệp:</span>
                <div className="flex flex-wrap items-center gap-2">
                    {OPERATIONAL_PORTAL_LINKS.map((item) => (
                        <Link
                            key={item.path}
                            to={item.path}
                            title={item.title}
                            className="px-2.5 py-1 rounded-sm border border-clinic-border bg-clinic-surface-subtle hover:border-clinic-accent text-clinic-navy font-medium transition-colors whitespace-nowrap"
                        >
                            {item.role}
                        </Link>
                    ))}
                </div>
            </div>
        </div>
    )
}
