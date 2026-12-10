import { useState, useEffect, useMemo } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { Link } from 'react-router-dom'
import { getDashboardStatsAsync } from '../../redux/actions/admin/adminAction'
import { clinicalEventBridge, CLINICAL_EVENTS } from '../../services/clinicalEventBridge'
import { getNavigationConfig } from '../../utils/helpers/clinicConfigHelpers'
import { mapDoctorPerformanceItems } from '../../utils/helpers/doctorPerformanceMapping'
import { formatUnifiedDoctorName } from '../../utils/helpers/doctorNameHelper'
import { getOffsetIsoDate, getTodayIsoDate } from '../../utils/helpers/quickBookingHelpers'
import { adminService } from '../../services/admin/AdminService'
import { exportToExcel } from '../../utils/helpers/exportUtils'
import { AppToast } from '../../components/common/AppNotification'
import {
    ClinicIcon,
    StatusBadge,
    Scales,
    ShieldCheck,
    Receipt,
    ChartBar,
    DownloadSimple,
} from '../../components/common/ClinicIcon'

const OPERATIONAL_PORTAL_LINKS = [
    {
        role: 'Lễ tân, tiếp đón',
        title: 'Cổng tiếp đón và điều phối hàng chờ',
        desc: 'Tra cứu SĐT/CCCD, check-in lịch hẹn và quản lý hàng chờ trực tiếp',
        path: '/reception/dashboard',
        icon: 'ClipboardText',
    },
    {
        role: 'Bác sĩ khám bệnh',
        title: 'Cổng khám lâm sàng và kê đơn điện tử',
        desc: 'Bàn khám chuyên khoa, sinh hiệu, chẩn đoán ICD-10 và chỉ định CLS',
        path: '/doctor',
        icon: 'Stethoscope',
    },
    {
        role: 'Kỹ thuật viên CLS',
        title: 'Cổng xét nghiệm và chẩn đoán hình ảnh',
        desc: 'Tiếp nhận phiếu chỉ định, nhập kết quả xét nghiệm, siêu âm, X-quang',
        path: '/staff/paraclinical-work',
        icon: 'Microscope',
    },
    {
        role: 'Thu ngân viện phí',
        title: 'Cổng thu viện phí và đối soát ca',
        desc: 'Thanh toán VietQR hoặc tiền mặt, xuất biên lai và khóa sổ ca',
        path: '/staff/cashier',
        icon: 'Receipt',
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
}

const ACTION_LABEL_MAP = {
    SIGN_PRESCRIPTION: 'Ký số đơn thuốc',
    UPLOAD_DICOM_CLS: 'Tải lên kết quả CĐHA',
    BLOCK_ASSIGNMENT_EXPIRED_LICENSE: 'Chặn phân công (Quá hạn CCHN)',
    CREATE_REGISTRATION: 'Tiếp đón bệnh nhân',
    CLOSE_SHIFT: 'Khóa sổ ca trực',
    REFUND_INVOICE: 'Hoàn tiền viện phí',
    COLLECT_FEE: 'Thu viện phí',
    CREATE_STAFF_CREDENTIAL: 'Thêm hồ sơ CCHN',
    UPDATE_STAFF_CREDENTIAL: 'Cập nhật CCHN',
    LOCK_EMR_RECORD: 'Khóa bệnh án điện tử',
    AMEND_EMR_RECORD: 'Lập biên bản đính chính',
}

export default function DashboardAdminPage() {
    const dispatch = useDispatch()
    const { clinicData, stats } = useSelector((state) => state.app.admin)
    const { dashboardQuickModules = [] } = getNavigationConfig(clinicData)

    const [activeViewTab, setActiveViewTab] = useState('DIEU_HANH')
    const [timeFilter, setTimeFilter] = useState('week')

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
    const [analyticsLoading, setAnalyticsLoading] = useState(false)
    const [exportingExcel, setExportingExcel] = useState(false)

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
                subtitle: `Phân hệ Quản trị • Ngày xuất: ${new Date().toLocaleDateString('vi-VN')} • Tổng số: ${rows.length} dịch vụ`,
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
        const rangeParams = { tuNgay: timeRange.tuNgay, denNgay: timeRange.denNgay }
        const fetchAnalytics = async () => {
            setAnalyticsLoading(true)
            try {
                const [diseasesRes, servicesRes, docPerfRes, roomRes, medRes] = await Promise.allSettled([
                    adminService.getTopIcd10Diseases(rangeParams),
                    adminService.getTopServicesAnalytics(rangeParams),
                    adminService.getDoctorPerformanceAnalytics(rangeParams),
                    adminService.getRoomWorkloadAnalytics(rangeParams),
                    adminService.getTopMedicinesAnalytics(rangeParams),
                ])
                if (diseasesRes.status === 'fulfilled' && diseasesRes.value?.danh_sach_benh) {
                    setTopDiseases(diseasesRes.value.danh_sach_benh)
                }
                if (servicesRes.status === 'fulfilled' && servicesRes.value?.danh_sach_dich_vu) {
                    setTopServices(servicesRes.value.danh_sach_dich_vu)
                }
                if (medRes.status === 'fulfilled' && medRes.value?.items) {
                    setTopMedicines(medRes.value.items)
                }
                const doctorItems = docPerfRes.status === 'fulfilled'
                    ? mapDoctorPerformanceItems(docPerfRes.value)
                    : null
                setDoctorPerformance(doctorItems)
                if (roomRes.status === 'fulfilled' && roomRes.value?.danh_sach_tai_trong) {
                    setRoomWorkload(roomRes.value.danh_sach_tai_trong)
                }
            } catch (err) {
                console.warn('Analytics loading error:', err)
            } finally {
                setAnalyticsLoading(false)
            }
        }
        fetchAnalytics()
    }, [timeRange.tuNgay, timeRange.denNgay])

    const registrations = clinicData?.registrations || []
    const staffList = clinicData?.staffList || []
    const vouchers = clinicData?.vouchers || []
    const roleWorkbenches = clinicData?.roleWorkbenches || {}
    const accountantSummary = roleWorkbenches.accountantSummary || {}

    const paidVouchers = useMemo(
        () => vouchers.filter((v) => v.daThu && !String(v.loaiPhieu || '').toLowerCase().includes('chi')),
        [vouchers]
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
                const method = v.hinhThuc || 'Tiền mặt tại quầy'
                grouped.set(method, (grouped.get(method) || 0) + (Number(v.tongTien) || 0))
            })
            return Array.from(grouped.entries()).map(([hinhThuc, soTien]) => ({
                hinhThuc,
                soTien,
                tyLe: total > 0 ? Math.round((soTien / total) * 100) : 0,
            }))
        }
        if (Array.isArray(accountantSummary.hinhThucThu) && accountantSummary.hinhThucThu.length > 0) {
            return accountantSummary.hinhThucThu
        }
        return []
    }, [paidVouchers, accountantSummary.hinhThucThu])

    const specialtyDistribution = useMemo(() => {
        if (registrations.length === 0) return []
        const counts = new Map()
        registrations.forEach((reg) => {
            const label = reg.chuyenKhoa || reg.tenChuyenKhoa || 'Khám đa khoa'
            counts.set(label, (counts.get(label) || 0) + 1)
        })
        const total = registrations.length
        return Array.from(counts.entries())
            .map(([name, count]) => ({
                name,
                count,
                percent: Math.round((count / total) * 100),
            }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 5)
    }, [registrations])

    const expiredOrSoonLicenses = staffList.filter(
        (s) => s.trangThaiCCHN === 'EXPIRED' || s.trangThaiCCHN === 'EXPIRING_SOON'
    ).length

    const executiveTabs = [
        {
            id: 'DIEU_HANH',
            label: 'Điều hành và công suất',
            icon: ShieldCheck,
        },
        {
            id: 'TAI_CHINH_DUOC',
            label: 'Doanh thu, dịch vụ và dược',
            icon: Receipt,
        },
        {
            id: 'DICH_TE_TUAN_THU',
            label: 'Dịch tễ ICD-10 và tuân thủ',
            icon: ChartBar,
        },
    ]

    const timeFilters = [
        { id: 'today', label: 'Hôm nay' },
        { id: 'week', label: 'Tuần này' },
        { id: 'month', label: 'Tháng này' },
    ]

    const getWorkloadBarClass = (percent) => {
        if (percent >= 75) return 'bg-clinic-success'
        if (percent >= 50) return 'bg-clinic-cta'
        return 'bg-clinic-warning'
    }

    return (
        <div className="space-y-4">
            <div className="medpro-card p-2.5 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-1 bg-clinic-bg-muted p-1 rounded-md">
                    {executiveTabs.map((tab) => {
                        const Icon = tab.icon
                        const isActive = activeViewTab === tab.id
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setActiveViewTab(tab.id)}
                                className={`min-h-9 px-3 rounded-md text-label font-medium transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                                    isActive
                                        ? 'bg-clinic-surface text-clinic-text border border-clinic-border'
                                        : 'bg-transparent text-clinic-text-secondary hover:text-clinic-text'
                                }`}
                            >
                                <Icon size={14} weight="regular" />
                                <span>{tab.label}</span>
                            </button>
                        )
                    })}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
                    <div className="inline-flex items-center gap-0.5 bg-clinic-bg-muted p-0.5 rounded-md border border-clinic-border">
                        {timeFilters.map((tf) => (
                            <button
                                key={tf.id}
                                type="button"
                                onClick={() => setTimeFilter(tf.id)}
                                className={`min-h-8 px-2.5 rounded-sm text-label font-medium transition-colors cursor-pointer ${
                                    timeFilter === tf.id
                                        ? 'bg-clinic-surface text-clinic-text'
                                        : 'text-clinic-text-secondary hover:text-clinic-text'
                                }`}
                            >
                                {tf.label}
                            </button>
                        ))}
                    </div>
                    <Link
                        to="/admin/danh-muc/khoa-phong"
                        className="medpro-btn-outline min-h-9 !py-0 !px-3 text-label"
                    >
                        <ClinicIcon name="Folders" size={14} weight="regular" className="text-clinic-text-secondary" />
                        <span>Danh mục</span>
                    </Link>
                    <Link
                        to="/admin/phan-quyen"
                        className="medpro-btn-outline min-h-9 !py-0 !px-3 text-label"
                    >
                        <ShieldCheck size={14} weight="regular" className="text-clinic-text-secondary" />
                        <span>Nhân sự</span>
                    </Link>
                    <button
                        type="button"
                        onClick={handleExportBiExcel}
                        disabled={exportingExcel}
                        className="medpro-btn-primary min-h-9 !py-0 !px-3 text-label"
                    >
                        <DownloadSimple size={14} weight="regular" />
                        <span>{exportingExcel ? 'Đang xuất...' : 'Xuất Excel'}</span>
                    </button>
                </div>
            </div>

            {activeViewTab === 'DIEU_HANH' && (
                <div className="space-y-4">
                    <div className="bg-clinic-surface rounded-md border border-clinic-border grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-clinic-border tabular-nums">
                        <div className="p-4">
                            <span className="text-caption font-medium text-clinic-text-secondary block">
                                Tổng lượt tiếp nhận
                            </span>
                            <div className="text-metric text-clinic-text mt-1 whitespace-nowrap">
                                {stats?.so_ca_da_check_in ?? registrations.length}
                            </div>
                            <Link
                                to="/admin/bao-cao"
                                className="text-caption font-medium text-clinic-accent hover:underline mt-1.5 inline-block"
                            >
                                Xem lưu lượng
                            </Link>
                        </div>

                        <div className="p-4">
                            <span className="text-caption font-medium text-clinic-text-secondary block">
                                Hoàn tất khám và kê đơn
                            </span>
                            <div className="text-metric text-clinic-text mt-1 whitespace-nowrap">
                                {stats?.so_ca_hoan_tat_kham ?? registrations.filter((r) => r.trangThai === 'Đã khám').length}
                            </div>
                            <Link
                                to="/admin/tuan-thu?tab=DON_THUOC"
                                className="text-caption font-medium text-clinic-accent hover:underline mt-1.5 inline-block"
                            >
                                Liên thông đơn thuốc
                            </Link>
                        </div>

                        <div className="p-4">
                            <span className="text-caption font-medium text-clinic-text-secondary block">
                                Bác sĩ đang làm việc
                            </span>
                            <div className="flex items-baseline gap-2 mt-1 flex-wrap">
                                <span className="text-metric text-clinic-text whitespace-nowrap">
                                    {stats?.tong_bac_si_hoat_dong ?? staffList.length}
                                </span>
                                {expiredOrSoonLicenses > 0 && (
                                    <span className="medpro-badge-warning text-caption">
                                        {expiredOrSoonLicenses} cần gia hạn chứng chỉ
                                    </span>
                                )}
                            </div>
                            <Link
                                to="/admin/nhan-vien"
                                className="text-caption font-medium text-clinic-accent hover:underline mt-1.5 inline-block"
                            >
                                Quản lý chứng chỉ
                            </Link>
                        </div>

                        <div className="p-4">
                            <span className="text-caption font-medium text-clinic-text-secondary block">
                                Doanh thu ({timeRange.periodLabel})
                            </span>
                            <div className="text-heading sm:text-metric text-clinic-text mt-1 sm:whitespace-nowrap break-words">
                                {Number(stats?.tong_doanh_thu_trong_ngay ?? liveRevenue).toLocaleString('vi-VN')} đ
                            </div>
                            <button
                                type="button"
                                onClick={() => setActiveViewTab('TAI_CHINH_DUOC')}
                                className="text-caption font-medium text-clinic-accent hover:underline mt-1.5 inline-block cursor-pointer"
                            >
                                Phân tích tài chính
                            </button>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                        <div className="medpro-card p-4">
                            <div className="flex items-center justify-between pb-2.5 border-b border-clinic-border gap-3">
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
                            <div className="divide-y divide-clinic-border tabular-nums">
                                {doctorPerformance === null ? (
                                    <div className="py-6 text-center text-body text-clinic-text-muted">
                                        {analyticsLoading ? 'Đang tải dữ liệu hiệu suất bác sĩ...' : 'Chưa có dữ liệu hiệu suất bác sĩ.'}
                                    </div>
                                ) : doctorPerformance.length === 0 ? (
                                    <div className="py-6 text-center text-body text-clinic-text-muted">
                                        Chưa có ca khám hoàn tất trong kỳ thống kê này.
                                    </div>
                                ) : (
                                    doctorPerformance.map((doc) => (
                                        <div
                                            key={doc.id}
                                            className="py-3 flex items-center justify-between gap-3"
                                        >
                                            <div className="min-w-0">
                                                <div
                                                    className="text-body font-medium text-clinic-text truncate"
                                                    title={formatUnifiedDoctorName(doc.name, doc.degree) || `Bác sĩ #${doc.id}`}
                                                >
                                                    {formatUnifiedDoctorName(doc.name, doc.degree) || `Bác sĩ #${doc.id}`}
                                                </div>
                                                <div className="text-caption text-clinic-text-secondary truncate mt-0.5">
                                                    {doc.specialty || 'Chuyên khoa khám bệnh'}
                                                </div>
                                            </div>
                                            <div className="text-right shrink-0">
                                                <div className="text-body font-medium text-clinic-text whitespace-nowrap">
                                                    {doc.revenue.toLocaleString('vi-VN')} đ
                                                </div>
                                                <div className="text-caption text-clinic-text-secondary">
                                                    {doc.completedCases} ca hoàn tất
                                                </div>
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>

                        <div className="medpro-card p-4">
                            <div className="flex items-center justify-between pb-2.5 border-b border-clinic-border gap-3">
                                <h2 className="text-subheading text-clinic-text">
                                    Tải trọng công suất buồng khám
                                </h2>
                                <Link to="/admin/danh-muc/khoa-phong" className="text-caption font-medium text-clinic-accent hover:underline shrink-0">
                                    Cấu hình buồng khám
                                </Link>
                            </div>
                            <div className="divide-y divide-clinic-border tabular-nums">
                                {roomWorkload.length === 0 ? (
                                    <div className="py-6 text-center text-clinic-text-muted text-body">
                                        Chưa phát sinh dữ liệu phân bổ buồng khám trong kỳ này.
                                    </div>
                                ) : (
                                    roomWorkload.map((room, idx) => (
                                        <div
                                            key={room.ma_phong || idx}
                                            className="py-3 space-y-1.5"
                                        >
                                            <div className="flex justify-between text-body font-medium text-clinic-text">
                                                <span>{room.ma_phong} · {room.ten_phong}</span>
                                                <span className="tabular-nums">{room.ty_le_su_dung_phan_tram}%</span>
                                            </div>
                                            <div className="flex justify-between text-caption text-clinic-text-secondary">
                                                <span>{room.chuyen_khoa || 'Đa khoa'}</span>
                                                <span>{room.tong_ca_truc_phan_bo} ca trực/tuần</span>
                                            </div>
                                            <div className="w-full bg-clinic-bg-muted rounded-sm h-1.5 overflow-hidden">
                                                <div
                                                    className={`h-1.5 rounded-sm ${getWorkloadBarClass(room.ty_le_su_dung_phan_tram)}`}
                                                    style={{ width: `${Math.min(100, room.ty_le_su_dung_phan_tram)}%` }}
                                                />
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>
                    </div>

                    <div className="medpro-card p-4">
                        <div className="medpro-section-title">
                            <span>Cổng giám sát nhanh 4 phân hệ nghiệp vụ</span>
                            <span className="text-caption font-normal text-clinic-text-secondary">
                                Chuyển nhanh sang giao diện tác nghiệp chuẩn của từng bộ phận
                            </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-3">
                            {OPERATIONAL_PORTAL_LINKS.map((item) => (
                                <Link
                                    key={item.path}
                                    to={item.path}
                                    className="p-3.5 rounded-md bg-clinic-bg hover:bg-clinic-surface-tint border border-clinic-border hover:border-clinic-cta transition-colors group flex flex-col justify-between"
                                >
                                    <div>
                                        <div className="flex items-center justify-between mb-1.5">
                                            <span className="text-caption font-medium text-clinic-accent">
                                                {item.role}
                                            </span>
                                            <ClinicIcon name={item.icon} size={16} weight="regular" className="text-clinic-text-secondary" />
                                        </div>
                                        <div className="text-subheading text-clinic-text group-hover:text-clinic-accent transition-colors">
                                            {item.title}
                                        </div>
                                        <p className="text-caption text-clinic-text-secondary mt-1 leading-snug">
                                            {item.desc}
                                        </p>
                                    </div>
                                    <div className="mt-2.5 pt-2 border-t border-clinic-border flex items-center justify-between text-caption font-medium text-clinic-accent">
                                        <span>Mở phân hệ</span>
                                    </div>
                                </Link>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {activeViewTab === 'TAI_CHINH_DUOC' && (
                <div className="space-y-4">
                    <div className="bg-clinic-surface rounded-md border border-clinic-border grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-clinic-border tabular-nums">
                        <div className="p-4">
                            <span className="text-caption font-medium text-clinic-text-secondary block">
                                Doanh thu khám lâm sàng
                            </span>
                            <div className="text-heading sm:text-metric text-clinic-text mt-1 sm:whitespace-nowrap break-words">
                                {Number(stats?.doanh_thu_kham_lam_sang ?? 0).toLocaleString('vi-VN')} đ
                            </div>
                            <div className="text-caption text-clinic-text-muted mt-0.5">Công khám đa chuyên khoa</div>
                        </div>
                        <div className="p-4">
                            <span className="text-caption font-medium text-clinic-text-secondary block">
                                Cận lâm sàng và dịch vụ kỹ thuật
                            </span>
                            <div className="text-heading sm:text-metric text-clinic-accent mt-1 sm:whitespace-nowrap break-words">
                                {Number(stats?.doanh_thu_can_lam_sang ?? 0).toLocaleString('vi-VN')} đ
                            </div>
                            <div className="text-caption text-clinic-text-muted mt-0.5">X-Quang, Siêu âm, Xét nghiệm</div>
                        </div>
                        <div className="p-4">
                            <span className="text-caption font-medium text-clinic-text-secondary block">
                                Dịch vụ kỹ thuật chuyên sâu
                            </span>
                            <div className="text-heading sm:text-metric text-clinic-success mt-1 sm:whitespace-nowrap break-words">
                                {Number(stats?.doanh_thu_goi_dich_vu ?? 0).toLocaleString('vi-VN')} đ
                            </div>
                            <div className="text-caption text-clinic-text-muted mt-0.5">Thủ thuật và tầm soát định kỳ</div>
                        </div>
                        <div className="p-4 bg-clinic-surface-tint">
                            <span className="text-caption font-medium text-clinic-text block">
                                Tổng thực thu hệ thống
                            </span>
                            <div className="text-heading sm:text-metric text-clinic-warning mt-1 sm:whitespace-nowrap break-words">
                                {Number(stats?.tong_doanh_thu_trong_ngay ?? liveRevenue).toLocaleString('vi-VN')} đ
                            </div>
                            <div className="text-caption text-clinic-text-secondary mt-0.5">Đã quyết toán qua Thu ngân</div>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                        <div className="medpro-card p-4">
                            <div className="medpro-section-title">
                                <span>Tỷ trọng phương thức thanh toán</span>
                                <Link to="/staff/cashier" className="text-caption font-medium text-clinic-accent hover:underline shrink-0 whitespace-nowrap">
                                    Cổng Thu ngân
                                </Link>
                            </div>
                            <div className="space-y-3 mt-3 tabular-nums">
                                {paymentBreakdown.length === 0 ? (
                                    <div className="py-8 text-center text-body text-clinic-text-muted">
                                        Chưa có giao dịch thanh toán ghi nhận
                                    </div>
                                ) : (
                                    paymentBreakdown.map((ht, idx) => (
                                        <div key={ht.hinhThuc || idx} className="space-y-1">
                                            <div className="flex justify-between text-caption font-medium text-clinic-text gap-2">
                                                <span>{ht.hinhThuc}</span>
                                                <span className="whitespace-nowrap">{ht.tyLe}% &bull; {Number(ht.soTien || 0).toLocaleString('vi-VN')} đ</span>
                                            </div>
                                            <div className="w-full bg-clinic-bg-muted rounded-sm h-2 overflow-hidden">
                                                <div
                                                    className={`h-2 rounded-sm ${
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

                        <div className="lg:col-span-2 medpro-card p-4">
                            <div className="medpro-section-title">
                                <span>Top thuốc kê đơn ngoại trú phổ biến</span>
                                <Link to="/admin/danh-muc/thuoc-vat-tu" className="text-caption font-medium text-clinic-accent hover:underline">
                                    Danh mục Thuốc BYT
                                </Link>
                            </div>
                            <div className="overflow-x-auto mt-3">
                                <table className="medpro-table text-body">
                                    <thead>
                                        <tr>
                                            <th>Mã Thuốc</th>
                                            <th>Tên thuốc và hoạt chất</th>
                                            <th>Đơn vị</th>
                                            <th className="text-center">Số đơn kê</th>
                                            <th className="text-right">Tổng số lượng kê</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {topMedicines.length === 0 ? (
                                            <tr>
                                                <td colSpan={5} className="text-center py-8 text-clinic-text-muted">
                                                    Chưa có dữ liệu thuốc được kê
                                                </td>
                                            </tr>
                                        ) : (
                                            topMedicines.slice(0, 5).map((med, idx) => (
                                                <tr key={med.ma_thuoc || idx}>
                                                    <td className="font-mono text-clinic-text">{med.ma_thuoc || `TH00${idx + 1}`}</td>
                                                    <td className="font-medium text-clinic-text">{med.ten_thuoc}</td>
                                                    <td>{med.don_vi_tinh || 'Viên'}</td>
                                                    <td className="text-center text-clinic-accent tabular-nums">{med.so_don_ke || 0} đơn</td>
                                                    <td className="text-right text-clinic-success tabular-nums">
                                                        {Number(med.tong_so_luong || 0).toLocaleString('vi-VN')}
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>

                    <div className="medpro-card p-4">
                        <div className="medpro-section-title">
                            <span>Top dịch vụ kỹ thuật và cận lâm sàng doanh thu cao nhất</span>
                            <Link to="/admin/danh-muc/dich-vu" className="text-caption font-medium text-clinic-accent hover:underline">
                                Quản lý Bảng giá Dịch vụ
                            </Link>
                        </div>
                        <div className="overflow-x-auto mt-3">
                            <table className="medpro-table text-body">
                                <thead>
                                    <tr>
                                        <th>Mã DV</th>
                                        <th>Tên dịch vụ kỹ thuật</th>
                                        <th>Nhóm dịch vụ</th>
                                        <th className="text-right">Đơn giá niêm yết</th>
                                        <th className="text-center">Số lượt chỉ định</th>
                                        <th className="text-right">Tổng doanh thu</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {topServices.length === 0 ? (
                                        <tr>
                                            <td colSpan={6} className="text-center py-8 text-clinic-text-muted">
                                                Chưa có dữ liệu dịch vụ kỹ thuật
                                            </td>
                                        </tr>
                                    ) : (
                                        topServices.map((srv, sIdx) => (
                                            <tr key={srv.ma_dich_vu || sIdx}>
                                                <td className="font-mono text-clinic-text">{srv.ma_dich_vu}</td>
                                                <td className="font-medium text-clinic-text">{srv.ten_dich_vu}</td>
                                                <td>
                                                    <span className="medpro-badge-info">
                                                        {srv.nhom_dich_vu || 'Dịch vụ'}
                                                    </span>
                                                </td>
                                                <td className="text-right text-clinic-text-secondary tabular-nums whitespace-nowrap">
                                                    {Number(srv.don_gia || 0).toLocaleString('vi-VN')} đ
                                                </td>
                                                <td className="text-center text-clinic-text tabular-nums">
                                                    {srv.so_luong_chi_dinh || 0} lượt
                                                </td>
                                                <td className="text-right font-medium text-clinic-success tabular-nums whitespace-nowrap">
                                                    {Number(srv.tong_doanh_thu || 0).toLocaleString('vi-VN')} đ
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {activeViewTab === 'DICH_TE_TUAN_THU' && (
                <div className="space-y-4">
                    <div className="p-4 rounded-md bg-clinic-surface-alt border border-clinic-info-border flex items-start gap-3">
                        <span className="w-9 h-9 rounded-md bg-clinic-cta text-clinic-surface flex items-center justify-center shrink-0">
                            <ChartBar size={18} weight="regular" />
                        </span>
                        <div className="space-y-0.5">
                            <h2 className="text-subheading text-clinic-text">
                                Giám sát phân luồng chuyên khoa và mô hình bệnh tật ICD-10
                            </h2>
                            <p className="text-body text-clinic-text-secondary leading-relaxed max-w-4xl">
                                Theo dõi tỷ lệ phân luồng chuyên khoa từ cổng đặt lịch và thống kê mặt bệnh ICD-10 phục vụ báo cáo Sở Y tế.
                                <span className="text-clinic-danger font-medium ml-1">
                                    (Hệ thống chỉ hỗ trợ gợi ý chuyên khoa, bác sĩ chịu trách nhiệm chẩn đoán chuyên môn theo Luật KCB).
                                </span>
                            </p>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                        <div className="medpro-card p-4 space-y-3">
                            <div className="medpro-section-title">
                                <span>Phân bổ chuyên khoa tiếp nhận</span>
                            </div>
                            <div className="space-y-2.5 tabular-nums">
                                {specialtyDistribution.length === 0 ? (
                                    <div className="py-8 text-center text-body text-clinic-text-muted">
                                        Chưa có dữ liệu phân luồng chuyên khoa trong kỳ
                                    </div>
                                ) : (
                                    specialtyDistribution.map((item, idx) => (
                                        <div key={item.name || idx}>
                                            <div className="flex justify-between text-caption font-medium text-clinic-text mb-1">
                                                <span className="truncate">{item.name}</span>
                                                <span className="shrink-0 ml-2">{item.percent}% ({item.count} ca)</span>
                                            </div>
                                            <div className="w-full bg-clinic-bg-muted rounded-sm h-2 overflow-hidden">
                                                <div
                                                    className={`h-2 rounded-sm ${idx === 0 ? 'bg-clinic-cta' : idx === 1 ? 'bg-clinic-warning' : 'bg-clinic-success'}`}
                                                    style={{ width: `${item.percent}%` }}
                                                />
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>

                        <div className="lg:col-span-2 medpro-card p-4">
                            <div className="medpro-section-title">
                                <span>Mô hình bệnh tật ICD-10 phổ biến</span>
                                <Link to="/admin/danh-muc/benh" className="text-caption font-medium text-clinic-accent hover:underline">
                                    Danh mục ICD-10
                                </Link>
                            </div>
                            <div className="overflow-x-auto mt-3">
                                <table className="medpro-table text-body">
                                    <thead>
                                        <tr>
                                            <th>Mã ICD-10</th>
                                            <th>Tên bệnh lý</th>
                                            <th>Chương bệnh</th>
                                            <th className="text-center">Số ca ghi nhận</th>
                                            <th className="text-center">Tỷ lệ (%)</th>
                                            <th>Phân loại dịch tễ</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {topDiseases.length === 0 ? (
                                            <tr>
                                                <td colSpan={6} className="text-center py-8 text-clinic-text-muted">
                                                    Chưa có dữ liệu mô hình bệnh tật
                                                </td>
                                            </tr>
                                        ) : (
                                            topDiseases.map((b, idx) => (
                                                <tr key={b.ma_icd10 || idx}>
                                                    <td className="font-mono text-clinic-text">{b.ma_icd10}</td>
                                                    <td className="font-medium text-clinic-text">{b.ten_benh}</td>
                                                    <td className="text-body text-clinic-text-secondary">{b.chuong_benh || 'Ngoại trú'}</td>
                                                    <td className="text-clinic-accent text-center tabular-nums">
                                                        {b.so_ca || 0} ca
                                                    </td>
                                                    <td className="text-center text-clinic-text-secondary tabular-nums">
                                                        {b.ty_le_phan_tram || 0}%
                                                    </td>
                                                    <td>
                                                        {b.truyen_nhiem ? (
                                                            <span className="medpro-badge-danger">Nhóm B (Báo cáo Sở)</span>
                                                        ) : (
                                                            <span className="medpro-badge-success">Ngoại trú thường</span>
                                                        )}
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            <div className="p-3.5 rounded-md bg-clinic-surface-tint border border-clinic-info-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                    <span className="w-9 h-9 rounded-md bg-clinic-cta text-clinic-surface flex items-center justify-center shrink-0">
                        <Scales size={18} weight="regular" />
                    </span>
                    <div>
                        <div className="text-subheading text-clinic-text">
                            Giám sát tuân thủ pháp lý y tế (TT 26/2025/TT-BYT, TT 13/2025/TT-BYT và NĐ 96/2023/NĐ-CP)
                        </div>
                        <div className="text-caption text-clinic-text-secondary tabular-nums">
                            Phát hiện <strong className="font-semibold text-clinic-danger">{expiredOrSoonLicenses} nhân sự y tế</strong> có Chứng chỉ hành nghề hết hạn hoặc sắp hết hạn (&lt; 60 ngày) cần rà soát trước khi xếp lịch trực.
                        </div>
                    </div>
                </div>
                <Link to="/admin/tuan-thu" className="medpro-btn-primary text-label shrink-0">
                    <span>Bảng điều khiển pháp lý</span>
                </Link>
            </div>

            <div>
                <div className="medpro-section-title">
                    <span>6 phân hệ quản trị hệ thống trọng tâm</span>
                    <span className="text-caption font-normal text-clinic-text-secondary">
                        Truy cập nhanh các phân hệ danh mục, nhân sự, phân quyền và cấu hình phòng khám
                    </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {dashboardQuickModules.map((mod, idx) => (
                        <Link
                            key={mod.path || idx}
                            to={mod.path}
                            className="medpro-card p-4 hover:border-clinic-cta transition-colors group flex flex-col justify-between"
                        >
                            <div>
                                <div className="flex items-center justify-between mb-2">
                                    <span className="w-8 h-8 rounded-md bg-clinic-surface-alt text-clinic-accent border border-clinic-info-border flex items-center justify-center group-hover:bg-clinic-cta group-hover:text-clinic-surface transition-colors">
                                        <ClinicIcon name={mod.icon} size={18} weight="regular" />
                                    </span>
                                    <span className="medpro-badge-info">{mod.step}</span>
                                </div>
                                <h3 className="text-heading text-clinic-text group-hover:text-clinic-accent transition-colors">
                                    {mod.title}
                                </h3>
                                <p className="text-body text-clinic-text-secondary mt-1 leading-relaxed">{mod.desc}</p>
                            </div>
                            <div className="mt-3 pt-2 border-t border-clinic-border flex items-center justify-between text-caption font-medium text-clinic-accent">
                                <span>{mod.badge}</span>
                                <span>Quản trị</span>
                            </div>
                        </Link>
                    ))}
                </div>
            </div>

            <div className="medpro-card p-4">
                <div className="medpro-section-title">
                    <span>Nhật ký kiểm toán hoạt động hệ thống</span>
                    <Link to="/admin/lich-su-hoat-dong" className="text-caption font-medium text-clinic-accent hover:underline">
                        Xem toàn bộ nhật ký
                    </Link>
                </div>
                <div className="overflow-x-auto">
                    <table className="medpro-table">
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
                            {(clinicData?.auditLogs || []).slice(0, 5).map((log) => (
                                <tr key={log.id}>
                                    <td className="font-mono text-clinic-text">{log.id}</td>
                                    <td className="tabular-nums text-clinic-text-secondary">{log.thoiGian}</td>
                                    <td className="font-medium text-clinic-text">{String(log.nguoiDung || '').replace(/\s*\(INT-\d+\)/g, '')}</td>
                                    <td>
                                        <span className="medpro-badge-info">{ROLE_LABEL_MAP[log.vaiTro] || log.vaiTro}</span>
                                    </td>
                                    <td className="text-body text-clinic-text">{ACTION_LABEL_MAP[log.hanhDong] || log.hanhDong}</td>
                                    <td>{log.doiTuong}</td>
                                    <td>
                                        <StatusBadge status={log.ketQua} compact />
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    )
}
