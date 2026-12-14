import { exportToExcel, exportToCsv } from '../../utils/helpers/exportUtils'
import { CLINIC_BRAND } from '../../utils/constants/clinicBrand'
import { useState, useEffect } from 'react'
import { useSelector, useDispatch } from 'react-redux'
import { useLocation, useSearchParams, Link } from 'react-router-dom'
import { AppToast } from '../../components/common/AppNotification'
import { updateClinicCollectionAsync } from '../../redux/actions/admin/adminAction'
import { adminService } from '../../services/admin/AdminService'
import { auditService } from '../../services/admin/AuditService'
import AmendmentManagementTab from '../../components/admin/AmendmentManagementTab'
import { useEscapeClose } from '../../hooks/useEscapeClose'
import {
    StatusBadge,
    EmptyState,
    Scales,
    ClipboardText,
    DownloadSimple,
    ShieldCheck,
    Signature,
    LockKey,
    MagnifyingGlass,
    ArrowsClockwise,
    SlidersHorizontal,
    Key,
    CheckCircle,
    FloppyDisk,
    Buildings,
    Eye,
    QrCode,
    ArrowRight,
    X,
    Globe,
} from '../../components/common/ClinicIcon'

const DON_THUOC_QG_URL = ['https:', '', 'donthuocquocgia.vn'].join('/')
const BHYT_PORTAL_URL = ['https:', '', 'gdbhyt.baohiemxahoi.gov.vn'].join('/')
const SYNCABLE_RX_STATES = ['SIGNED', 'ISSUED', 'RETRY_PENDING', 'COMPLETED']

function formatIsoDateTime(val) {
    if (!val) return ''
    const parsed = new Date(val)
    return Number.isNaN(parsed.getTime()) ? String(val) : parsed.toLocaleString('vi-VN')
}

function mapServerRxToRegistrationRow(item) {
    const rawState = String(item.trang_thai || 'DRAFT').toUpperCase()
    const normalizedFsm = rawState === 'COMPLETED' ? 'SIGNED' : rawState
    return {
        id: item.id,
        rxId: item.id,
        maKCB: item.ma_kcb || `KCB-${item.luot_kham_id || item.id}`,
        hoTen: item.ho_ten_benh_nhan || 'Bệnh nhân',
        tenBenhNhan: item.ho_ten_benh_nhan || 'Bệnh nhân',
        maDinhDanhYTe: item.ma_benh_nhan || '',
        bacSi: item.ho_ten_bac_si || 'Bác sĩ điều trị',
        bacSiKham: item.ho_ten_bac_si || 'Bác sĩ điều trị',
        thoiGian: formatIsoDateTime(item.ngay_ke_don),
        clinicalNotes: {
            chanDoanXacDinh: item.chan_doan || '',
        },
        prescription: {
            id: item.id,
            maDon: item.ma_don_thuoc || `DT-${item.id}`,
            trangThaiFSM: normalizedFsm,
            daKySo: SYNCABLE_RX_STATES.includes(rawState) || rawState === 'ACCEPTED',
            maLienThongQuocGia: item.ma_don_quoc_gia || '',
            maDonThuocQG: item.ma_don_quoc_gia || '',
            ngayKy: formatIsoDateTime(item.ngay_ky || item.ngay_ke_don),
            idempotencyKey: item.idempotency_key || '',
            receiptToken: item.bien_nhan_giao_dich || '',
            loiDanBacSi: item.loi_dan_uong_thuoc || '',
            items: (item.danh_sach_thuoc || []).map((drug, idx) => ({
                id: drug.id || idx + 1,
                tenThuoc: drug.ten_thuoc || '',
                hoatChat: [drug.hoat_chat, drug.ham_luong].filter(Boolean).join(' · '),
                soLuong: drug.so_luong || 1,
                dvt: drug.don_vi_tinh || 'Viên',
                lieuDung: drug.cach_dung || '',
            })),
        },
    }
}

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
    return ROLE_LABEL_MAP[key] || role || ''
}

function resolveActionLabel(action) {
    const key = String(action || '').trim().toUpperCase()
    return ACTION_LABEL_MAP[key] || action || ''
}

export default function ComplianceAndAuditPage() {
    const location = useLocation()
    const [searchParams, setSearchParams] = useSearchParams()
    const dispatch = useDispatch()

    const isAuditHistoryOnly = location.pathname.includes('lich-su-hoat-dong')
    const isDonThuocOnly = location.pathname.includes('don-thuoc-quoc-gia') || location.pathname.includes('donthuocquocgia')
    const isSettingOnly = location.pathname.includes('cai-dat') || location.pathname.includes('setting')

    const getInitialTab = () => {
        if (isAuditHistoryOnly) return 'AUDIT'
        if (isDonThuocOnly) return 'DON_THUOC'
        if (isSettingOnly) return 'SETTING'
        const tabParam = searchParams.get('tab')
        if (tabParam && ['OVERVIEW', 'DON_THUOC', 'AUDIT', 'SETTING', 'DINH_CHINH'].includes(tabParam)) {
            return tabParam
        }
        return 'OVERVIEW'
    }

    const [activeTab, setActiveTab] = useState(getInitialTab)
    const [pendingAmendmentCount, setPendingAmendmentCount] = useState(0)

    useEffect(() => {
        const nextTab = getInitialTab()
        setActiveTab(nextTab)
    }, [location.pathname, searchParams])

    const handleSwitchTab = (tabKey) => {
        setActiveTab(tabKey)
        setSearchParams({ tab: tabKey })
    }

    const { clinicData } = useSelector((state) => state.app.admin)
    const obligations = clinicData?.complianceObligations || []
    const staffList = clinicData?.staffList || []
    const rawSettings = clinicData?.clinicSettings || {}
    const [rxRecords, setRxRecords] = useState([])
    const [rxSummary, setRxSummary] = useState({ total: 0, accepted: 0, signed_pending_sync: 0, draft: 0 })
    const configuredClinicName = (rawSettings.tenPhongKham || rawSettings.tenCoSo || CLINIC_BRAND.fullName).toUpperCase()
    const configuredClinicAddress = [
        rawSettings.diaChi || CLINIC_BRAND.fullAddress,
        rawSettings.dienThoai ? `Hotline: ${rawSettings.dienThoai}` : `Hotline: ${CLINIC_BRAND.hotline}`,
        rawSettings.giayPhepHoatDong ? `GPHĐ: ${rawSettings.giayPhepHoatDong}` : `GPHĐ: ${CLINIC_BRAND.licenseNumber}`,
    ].filter(Boolean).join(' | ')

    const getResolvedSettings = (raw = {}) => ({
        tenCoSo: raw.tenCoSo || raw.tenPhongKham || CLINIC_BRAND.fullName,
        maCoSoQG: raw.maCoSoQG || raw.maCoSoKCB || CLINIC_BRAND.licenseCode,
        giayPhepKCB: raw.giayPhepKCB || raw.giayPhepHoatDong || CLINIC_BRAND.licenseNumber,
        ngayCapGP: raw.ngayCapGP || '10/01/2023',
        nguoiChiuTrachNhiemCM: raw.nguoiChiuTrachNhiemCM || raw.nguoiChiuTrachNhiem || CLINIC_BRAND.medicalDirector,
        diaChi: raw.diaChi || CLINIC_BRAND.fullAddress,
        soDienThoai: raw.soDienThoai || raw.dienThoai || CLINIC_BRAND.hotline,
        emailLienHe: raw.emailLienHe || raw.email || CLINIC_BRAND.email,
        donThuocQGToken: raw.donThuocQGToken || raw.congLienThong?.donThuocQuocGiaUrl || '',
        duocQGToken: raw.duocQGToken || raw.congLienThong?.duocQuocGiaUrl || '',
        hsskToken: raw.hsskToken || raw.congLienThong?.maLienThongCoSo || CLINIC_BRAND.gatewayFacilityCode,
    })

    const [searchAudit, setSearchAudit] = useState('')
    const [roleFilter, setRoleFilter] = useState('ALL')
    const [liveAuditLogs, setLiveAuditLogs] = useState([])
    const [auditPagination, setAuditPagination] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 1 })
    const [isLoadingAudit, setIsLoadingAudit] = useState(false)

    const fetchLiveAuditLogs = async (targetPage = 1) => {
        setIsLoadingAudit(true)
        try {
            const params = {
                page: targetPage,
                page_size: 20,
            }
            if (roleFilter && roleFilter !== 'ALL') {
                params.actor = roleFilter
            }
            if (searchAudit && searchAudit.trim()) {
                params.action = searchAudit.trim()
                if (!params.actor) {
                    params.actor = searchAudit.trim()
                }
            }
            const res = await auditService.getAuditLogs(params)
            const payload = res?.data?.data
            const items = Array.isArray(payload) ? payload : (payload?.items || [])
            const total = payload?.total ?? payload?.total_items ?? items.length
            const totalPages = payload?.total_pages ?? Math.max(1, Math.ceil(total / 20))
            setLiveAuditLogs(items)
            setAuditPagination({ page: targetPage, pageSize: 20, total, totalPages })
        } catch {
            setLiveAuditLogs([])
        } finally {
            setIsLoadingAudit(false)
        }
    }

    useEffect(() => {
        if (activeTab === 'AUDIT') {
            fetchLiveAuditLogs(1)
        }
    }, [activeTab, searchAudit, roleFilter])

    const [syncingKey, setSyncingKey] = useState('')

    const [searchRx, setSearchRx] = useState('')
    const [statusFilter, setStatusFilter] = useState('ALL')
    const [selectedRxRecord, setSelectedRxRecord] = useState(null)

    useEscapeClose(Boolean(selectedRxRecord), () => setSelectedRxRecord(null))

    const [isTestingGateway, setIsTestingGateway] = useState(false)
    const [gatewayPingResult, setGatewayPingResult] = useState(null)

    const [settingsForm, setSettingsForm] = useState(() => getResolvedSettings(rawSettings))

    useEffect(() => {
        if (clinicData?.clinicSettings) {
            setSettingsForm(getResolvedSettings(clinicData.clinicSettings))
        }
    }, [clinicData?.clinicSettings])

    const handleSaveSettings = async () => {
        const result = await dispatch(
            updateClinicCollectionAsync({
                collectionKey: 'clinicSettings',
                items: settingsForm,
                auditEntry: {
                    hanhDong: 'UPDATE_CLINIC_SETTINGS',
                    doiTuong: 'Cấu hình Phòng khám & Token Cổng Quốc gia',
                    mucDich: 'Cập nhật tham số kết nối API Y tế Quốc gia',
                },
            })
        )
        if (result.error) {
            AppToast.error(result.payload || 'Không lưu được cấu hình')
            return
        }
        AppToast.success('Đã lưu cấu hình phòng khám & chứng thư kết nối thành công')
    }

    const loadComplianceRecords = async (filterStatus = statusFilter, keyword = searchRx) => {
        const [rxRes] = await Promise.allSettled([
            adminService.getCompliancePrescriptions({ status: filterStatus, q: keyword, limit: 100 }),
        ])
        if (rxRes.status === 'fulfilled' && rxRes.value) {
            const rawItems = Array.isArray(rxRes.value.items) ? rxRes.value.items : []
            setRxRecords(rawItems.map(mapServerRxToRegistrationRow))
            if (rxRes.value.summary) {
                setRxSummary(rxRes.value.summary)
            }
        }
    }

    useEffect(() => {
        loadComplianceRecords(statusFilter, searchRx)
    }, [statusFilter, searchRx])

    const handleTestGatewayConnection = async () => {
        setIsTestingGateway(true)
        try {
            const ping = await adminService.pingGatewayHealth()
            setGatewayPingResult({
                success: Boolean(ping?.connected),
                mode: ping?.mode || 'SANDBOX',
                message: ping?.message || 'Sandbox – không kết nối cổng thật',
                timestamp: new Date().toLocaleTimeString('vi-VN'),
            })
            AppToast.info(ping?.message || 'Sandbox – không kết nối cổng thật')
        } catch (err) {
            setGatewayPingResult({
                success: false,
                latency: 0,
                timestamp: new Date().toLocaleTimeString('vi-VN'),
            })
            AppToast.error(err?.response?.data?.message || 'Không kiểm tra được chế độ Sandbox')
        } finally {
            setIsTestingGateway(false)
        }
    }

    const handleSyncSinglePrescription = async (targetRowOrKcb) => {
        const matched = typeof targetRowOrKcb === 'object'
            ? targetRowOrKcb
            : rxRecords.find((item) => item.maKCB === targetRowOrKcb || String(item.id) === String(targetRowOrKcb))
        const rxId = matched?.rxId || matched?.id
        const syncKeyVal = matched?.maKCB || targetRowOrKcb
        if (!rxId) {
            AppToast.warning('Không tìm thấy mã đơn thuốc hợp lệ để liên thông')
            return
        }
        setSyncingKey(syncKeyVal)
        try {
            const synced = await adminService.syncSinglePrescriptionGateway(rxId)
            await loadComplianceRecords(statusFilter, searchRx)
            AppToast.success(
                `Mô phỏng (Sandbox): đã ghi nhận đơn thuốc ca ${syncKeyVal}, chưa gửi tới Cổng Quốc gia`
            )
        } catch (err) {
            AppToast.error(err?.response?.data?.message || 'Liên thông Cổng Đơn thuốc Quốc gia thất bại')
        } finally {
            setSyncingKey('')
        }
    }

    const handleExportPrescriptionsExcel = () => {
        const headers = ['Mã KCB', 'Họ tên người bệnh', 'Mã ĐD Y tế / CCCD', 'Bác sĩ phụ trách', 'Mã Đơn Quốc Gia', 'Trạng thái FSM', 'Thời gian ký / tạo']
        const rows = (filteredRegistrations || []).map((r) => {
            const p = r.prescription || {}
            const fsmStatus = p.trangThaiFSM === 'ACCEPTED' ? 'Đã ghi nhận (Sandbox)' : p.trangThaiFSM === 'SIGNED' ? 'Đã ký số' : 'Bản nháp'
            return [
                r.maKCB || r.id || '',
                r.tenBenhNhan || r.hoTen || '',
                r.maDinhDanhYTe || r.cccd || '',
                r.bacSiKham || '',
                p.maDonThuocQG || 'Chưa cấp',
                fsmStatus,
                p.ngayKy || r.thoiGian || '',
            ]
        })
        exportToExcel({
            filename: `danh-sach-don-thuoc-quoc-gia_${new Date().toISOString().slice(0, 10)}.xlsx`,
            sheetName: 'Đơn Thuốc QG',
            title: 'BÁO CÁO LIÊN THÔNG CỔNG ĐƠN THUỐC QUỐC GIA (Bộ Y Tế)',
            subtitle: `Cơ sở: ${configuredClinicName} • Ngày xuất: ${new Date().toLocaleDateString('vi-VN')} • Số lượng: ${rows.length} đơn`,
            clinicName: configuredClinicName,
            clinicAddress: configuredClinicAddress,
            headers,
            rows,
            signOff: true,
        })
        AppToast.success(`Đã xuất ${rows.length} đơn thuốc ra file Excel (.xlsx) thành công`)
    }

    const handleSyncAllSignedPrescriptions = async () => {
        setSyncingKey('ALL')
        try {
            const batchResult = await adminService.syncAllPrescriptionsGateway()
            await loadComplianceRecords(statusFilter, searchRx)
            const syncMessage = `Mô phỏng (Sandbox): ${batchResult?.synced_count ?? 0} đơn được ghi nhận, ${batchResult?.failed_count ?? 0} đơn lỗi. Chưa gửi tới Cổng Quốc gia.`
            if (batchResult?.failed_count) AppToast.warning(syncMessage)
            else AppToast.info(syncMessage)
        } catch (err) {
            AppToast.error(err?.response?.data?.message || 'Đồng bộ hàng loạt đơn thuốc thất bại')
        } finally {
            setSyncingKey('')
        }
    }

    const totalPrescriptions = rxSummary.total || 0
    const acceptedPrescriptions = rxSummary.accepted || 0
    const signedPrescriptions = rxSummary.signed_pending_sync || 0
    const draftPrescriptions = rxSummary.draft || 0

    const filteredRegistrations = rxRecords

    return (
        <div className="space-y-4">
            <p role="note" className="text-xs text-clinic-warning bg-clinic-warning-bg border border-clinic-warning-border rounded-md px-3 py-2">
                Chế độ Sandbox (mô phỏng): hệ thống chưa kết nối Cổng Đơn thuốc Quốc gia thật. Mã và biên nhận có tiền tố SANDBOX- chỉ dùng để trình diễn; các đơn ghi nhận trước đây cũng là mô phỏng.
            </p>
            <div className="border-b border-clinic-border pb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-0.5 -mb-2">
                    <Link
                        to="/admin/tuan-thu?tab=OVERVIEW"
                        onClick={() => handleSwitchTab('OVERVIEW')}
                        className={`px-2.5 py-2 text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap border-b-2 ${
                            activeTab === 'OVERVIEW'
                                ? 'border-clinic-accent text-clinic-navy font-semibold'
                                : 'border-transparent text-clinic-text-secondary hover:text-clinic-navy'
                        }`}
                    >
                        <Scales size={14} weight="regular" />
                        <span>Tổng quan pháp lý</span>
                    </Link>
                    <Link
                        to="/admin/tuan-thu?tab=DON_THUOC"
                        onClick={() => handleSwitchTab('DON_THUOC')}
                        className={`px-2.5 py-2 text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap border-b-2 ${
                            activeTab === 'DON_THUOC'
                                ? 'border-clinic-accent text-clinic-navy font-semibold'
                                : 'border-transparent text-clinic-text-secondary hover:text-clinic-navy'
                        }`}
                    >
                        <Signature size={14} weight="regular" />
                        <span>Đơn thuốc QG</span>
                    </Link>
                    <Link
                        to="/admin/tuan-thu?tab=AUDIT"
                        onClick={() => handleSwitchTab('AUDIT')}
                        className={`px-2.5 py-2 text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap tabular-nums border-b-2 ${
                            activeTab === 'AUDIT'
                                ? 'border-clinic-accent text-clinic-navy font-semibold'
                                : 'border-transparent text-clinic-text-secondary hover:text-clinic-navy'
                        }`}
                    >
                        <ClipboardText size={14} weight="regular" />
                        <span>Nhật ký kiểm toán ({auditPagination.total || liveAuditLogs.length})</span>
                    </Link>
                    <Link
                        to="/admin/tuan-thu?tab=SETTING"
                        onClick={() => handleSwitchTab('SETTING')}
                        className={`px-2.5 py-2 text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap border-b-2 ${
                            activeTab === 'SETTING'
                                ? 'border-clinic-accent text-clinic-navy font-semibold'
                                : 'border-transparent text-clinic-text-secondary hover:text-clinic-navy'
                        }`}
                    >
                        <SlidersHorizontal size={14} weight="regular" />
                        <span>Cổng liên thông</span>
                    </Link>
                    <Link
                        to="/admin/tuan-thu?tab=DINH_CHINH"
                        onClick={() => handleSwitchTab('DINH_CHINH')}
                        className={`px-2.5 py-2 text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap border-b-2 ${
                            activeTab === 'DINH_CHINH'
                                ? 'border-clinic-accent text-clinic-navy font-semibold'
                                : 'border-transparent text-clinic-text-secondary hover:text-clinic-navy'
                        }`}
                    >
                        <ShieldCheck size={14} weight="regular" />
                        <span>Đính chính EMR</span>
                        {pendingAmendmentCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded-sm text-xs bg-clinic-danger-solid text-clinic-surface font-semibold tabular-nums">
                                {pendingAmendmentCount}
                            </span>
                        )}
                    </Link>
                </div>

                <button
                    type="button"
                    onClick={() => {
                        const headers = ['Thời gian', 'Người thực hiện', 'Hành động', 'Mô tả', 'Phân hệ', 'Địa chỉ IP']
                        const sourceLogs = liveAuditLogs
                        const rows = (sourceLogs || []).map((l) => [
                            l.timestamp || l.thoiGian || '',
                            ROLE_LABEL_MAP[l.role] || ROLE_LABEL_MAP[l.vaiTro] || l.role || l.vaiTro || l.actor || l.nguoiDung || '',
                            ACTION_LABEL_MAP[l.action] || ACTION_LABEL_MAP[l.hanhDong] || l.action || l.hanhDong || '',
                            l.description || l.moTa || l.doiTuong || '',
                            l.module || l.phanHe || l.loai_nhat_ky || '',
                            l.ip || l.client_ip || '127.0.0.1',
                        ])
                        exportToExcel({
                            filename: `ho-so-thanh-tra-y-te-audit_${new Date().toISOString().slice(0, 10)}.xlsx`,
                            sheetName: 'Nhật Ký Kiểm Toán',
                            title: 'HỒ SƠ THANH TRA Y TẾ & NHẬT KÝ KIỂM TOÁN AN TOÀN DỮ LIỆU',
                            subtitle: `Trích xuất phục vụ đoàn thanh tra y tế • Ngày xuất: ${new Date().toLocaleDateString('vi-VN')} • Tổng số: ${rows.length} bản ghi`,
                            clinicName: configuredClinicName,
                            clinicAddress: configuredClinicAddress,
                            headers,
                            rows,
                            signOff: true,
                        })
                        AppToast.success(`Đã trích xuất ${rows.length} nhật ký kiểm toán phục vụ đoàn thanh tra y tế`)
                    }}
                    className="medpro-btn-primary !py-1.5 !px-3 text-xs shrink-0"
                >
                    <DownloadSimple size={14} weight="regular" />
                    <span>Xuất hồ sơ thanh tra</span>
                </button>
            </div>

            {activeTab === 'OVERVIEW' && (
                <>
                    <div className="bg-clinic-surface rounded-lg border border-clinic-border grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-clinic-border tabular-nums">
                        <div className="p-4">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-clinic-navy">
                                    Chứng chỉ hành nghề (NĐ 96/2023)
                                </span>
                                <ShieldCheck size={17} weight="regular" className="text-clinic-text-muted shrink-0" />
                            </div>
                            <div className="mt-2 flex items-baseline gap-2">
                                <span className="font-display text-2xl font-bold text-clinic-navy">
                                    {staffList.filter((s) => s.trangThaiCCHN === 'ACTIVE').length}/{staffList.length}
                                </span>
                                <span className="text-xs text-clinic-text-secondary">nhân sự đủ điều kiện</span>
                            </div>
                            <div className="mt-1.5 text-xs text-clinic-text-secondary">
                                Tự động chặn phân công khi hết hạn &bull; Cảnh báo trước 60 ngày
                            </div>
                        </div>

                        <div className="p-4">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-clinic-navy">
                                    Liên thông ĐTQG (TT 26/2025)
                                </span>
                                <Signature size={17} weight="regular" className="text-clinic-text-muted shrink-0" />
                            </div>
                            <div className="mt-2 flex items-baseline gap-2">
                                <span className="font-display text-2xl font-bold text-clinic-navy tabular-nums">
                                    {acceptedPrescriptions}/{totalPrescriptions}
                                </span>
                                <span className="text-xs text-clinic-text-secondary">đơn đã ghi nhận ở chế độ Sandbox</span>
                            </div>
                            <div className="mt-1.5 text-xs text-clinic-text-secondary">
                                Khóa chỉnh sửa sau ký số &bull; Hỗ trợ gửi lại chống trùng lặp
                            </div>
                        </div>

                        <div className="p-4">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-clinic-navy">
                                    Hồ sơ bệnh án điện tử (TT 13/2025)
                                </span>
                                <LockKey size={17} weight="regular" className="text-clinic-text-muted shrink-0" />
                            </div>
                            <div className="mt-1.5 text-xs text-clinic-text-secondary">
                                Bệnh án đã khóa chỉ được đính chính qua biên bản lưu bản gốc
                            </div>
                        </div>
                    </div>

                    <div className="medpro-card overflow-hidden">
                        <div className="px-4 py-3 border-b border-clinic-border">
                            <h2 className="text-subheading font-semibold text-clinic-navy">
                                Cổng kết nối y tế quốc gia
                            </h2>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-clinic-border tabular-nums">
                            <div className="p-4 flex items-start justify-between gap-3">
                                <div className="space-y-1 min-w-0">
                                    <div className="text-sm font-semibold text-clinic-navy">Cổng Đơn thuốc Quốc gia</div>
                                    <div className="text-xs">
                                        <a
                                            href={DON_THUOC_QG_URL}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-clinic-cta font-medium hover:underline inline-flex items-center gap-1"
                                        >
                                            <span>donthuocquocgia.vn</span>
                                            <Globe size={12} />
                                        </a>
                                    </div>
                                    <div className="text-xs text-clinic-text-secondary">
                                        {acceptedPrescriptions > 0
                                            ? `Đã đồng bộ ${acceptedPrescriptions}/${totalPrescriptions} đơn thuốc`
                                            : 'Chưa có đơn phát sinh trong kỳ'}
                                    </div>
                                </div>
                                <Link
                                    to="/admin/tuan-thu?tab=DON_THUOC"
                                    onClick={() => handleSwitchTab('DON_THUOC')}
                                    className="medpro-btn-outline !py-1 !px-2.5 text-xs shrink-0"
                                >
                                    Xem đơn
                                </Link>
                            </div>

                            <div className="p-4 flex items-start justify-between gap-3">
                                <div className="space-y-1 min-w-0">
                                    <div className="text-sm font-semibold text-clinic-navy">Cổng Giám định BHYT</div>
                                    <div className="text-xs">
                                        <a
                                            href={BHYT_PORTAL_URL}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-clinic-cta font-medium hover:underline inline-flex items-center gap-1"
                                        >
                                            <span>gdbhyt.baohiemxahoi.gov.vn</span>
                                            <Globe size={12} />
                                        </a>
                                    </div>
                                    <div className="text-xs text-clinic-text-secondary">
                                        Cấu hình liên thông chứng chỉ hành nghề
                                    </div>
                                </div>
                                <Link
                                    to="/admin/tuan-thu?tab=SETTING"
                                    onClick={() => handleSwitchTab('SETTING')}
                                    className="medpro-btn-outline !py-1 !px-2.5 text-xs shrink-0"
                                >
                                    Cấu hình
                                </Link>
                            </div>
                        </div>
                    </div>

                    <div className="medpro-card overflow-hidden">
                        <div className="px-4 py-3 border-b border-clinic-border">
                            <h2 className="text-subheading text-clinic-text">
                                Sổ đăng ký nghĩa vụ pháp lý y tế và điều kiện áp dụng
                            </h2>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="medpro-table [&_th]:!px-3 [&_td]:!px-3 text-xs tabular-nums">
                                <thead>
                                    <tr>
                                        <th>Văn bản pháp quy</th>
                                        <th>Nghĩa vụ kiểm soát trên phần mềm</th>
                                        <th>Phụ trách</th>
                                        <th className="whitespace-nowrap">Thời hạn</th>
                                        <th className="whitespace-nowrap text-right">Trạng thái</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {obligations.map((ob) => (
                                        <tr key={ob.id}>
                                            <td className="align-top">
                                                <div className="font-semibold text-clinic-navy">{ob.maVanBan}</div>
                                                <div className="font-mono text-xs text-clinic-text-muted mt-0.5">{ob.id}</div>
                                            </td>
                                            <td className="font-medium text-clinic-text">{ob.tenNghiaVu}</td>
                                            <td className="text-clinic-text-secondary">{ob.nguoiChiuTrachNhiem}</td>
                                            <td className="whitespace-nowrap text-clinic-text-secondary">{ob.hanApDung}</td>
                                            <td className="whitespace-nowrap text-right">
                                                <StatusBadge status={ob.trangThai} compact />
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </>
            )}

            {activeTab === 'DON_THUOC' && (
                <div className="space-y-4">
                    <div className="medpro-card overflow-hidden">
                        <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 border-b border-clinic-border">
                            <div>
                                <h3 className="text-subheading text-clinic-text">
                                    Quy trình liên thông Đơn thuốc Quốc gia (TT 26/2025/TT-BYT)
                                </h3>
                                <div className="text-xs text-clinic-text-secondary mt-0.5 flex flex-wrap items-center gap-2">
                                    <span>Mô hình 4 bước chuẩn hóa từ kê đơn ngoại trú đến cấp Mã Đơn Quốc gia.</span>
                                    <a
                                        href={DON_THUOC_QG_URL}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-clinic-accent-hover font-medium hover:underline inline-flex items-center gap-1"
                                    >
                                        <span>donthuocquocgia.vn</span>
                                        <Globe size={12} />
                                    </a>
                                </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                <button
                                    type="button"
                                    onClick={handleSyncAllSignedPrescriptions}
                                    disabled={syncingKey === 'ALL' || signedPrescriptions === 0}
                                    className="medpro-btn-primary !py-1.5 !px-3 text-xs"
                                >
                                    <ArrowsClockwise size={14} className={syncingKey === 'ALL' ? 'animate-spin' : ''} />
                                    <span>Đồng bộ đơn đã ký ({signedPrescriptions})</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={handleExportPrescriptionsExcel}
                                    className="medpro-btn-outline !py-1.5 !px-3 text-xs"
                                >
                                    <DownloadSimple size={14} weight="regular" className="text-clinic-accent-hover" />
                                    <span>Xuất Excel Đơn thuốc</span>
                                </button>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-clinic-border">
                            <div className="p-3.5 space-y-1">
                                <div className="text-xs font-medium text-clinic-text-muted">Bước 1 · DRAFT</div>
                                <div className="text-xs font-semibold text-clinic-navy">Kê đơn ngoại trú</div>
                                <p className="text-xs text-clinic-text-secondary">Bác sĩ chỉ định thuốc, liều lượng và đường dùng.</p>
                            </div>
                            <div className="p-3.5 space-y-1">
                                <div className="text-xs font-medium text-clinic-text-muted">Bước 2 · SIGNED</div>
                                <div className="text-xs font-semibold text-clinic-navy">Ký số bảo mật SmartCA</div>
                                <p className="text-xs text-clinic-text-secondary">Khóa bất biến đơn thuốc sau khi bác sĩ phê duyệt.</p>
                            </div>
                            <div className="p-3.5 space-y-1">
                                <div className="text-xs font-medium text-clinic-text-muted">Bước 3 · SUBMITTED</div>
                                <div className="text-xs font-semibold text-clinic-navy">Truyền cổng liên thông</div>
                                <p className="text-xs text-clinic-text-secondary">Gửi dữ liệu kèm khóa Idempotency chống trùng lặp.</p>
                            </div>
                            <div className="p-3.5 space-y-1">
                                <div className="text-xs font-medium text-clinic-success">Bước 4 · ACCEPTED</div>
                                <div className="text-xs font-semibold text-clinic-navy">Cấp mã Đơn thuốc QG</div>
                                <p className="text-xs text-clinic-text-secondary">Sandbox: sinh mã mô phỏng SANDBOX-…, chưa gửi tới Bộ Y tế.</p>
                            </div>
                        </div>
                    </div>

                    <div className="bg-clinic-surface rounded-[6px] border border-clinic-border grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-clinic-border tabular-nums">
                        <div className="p-4">
                            <div className="text-xs font-semibold text-clinic-text-secondary">Tổng số đơn thuốc</div>
                            <div className="text-2xl font-extrabold text-clinic-navy mt-1">{totalPrescriptions}</div>
                            <div className="text-xs text-clinic-text-muted mt-0.5">Đơn thuốc kê tại phòng khám</div>
                        </div>
                        <div className="p-4">
                            <div className="text-xs font-semibold text-clinic-warning">Đã ghi nhận (Sandbox)</div>
                            <div className="text-2xl font-extrabold text-clinic-success mt-1">{acceptedPrescriptions}</div>
                            <div className="text-xs text-clinic-text-muted mt-0.5">Mô phỏng, chưa gửi cổng thật</div>
                        </div>
                        <div className="p-4">
                            <div className="text-xs font-semibold text-clinic-cta">Đã ký số chờ gửi</div>
                            <div className="text-2xl font-extrabold text-clinic-cta mt-1">{signedPrescriptions}</div>
                            <div className="text-xs text-clinic-text-muted mt-0.5">Đã khóa dữ liệu an toàn</div>
                        </div>
                        <div className="p-4">
                            <div className="text-xs font-semibold text-clinic-warning">Bản nháp / Chưa ký</div>
                            <div className="text-2xl font-extrabold text-clinic-warning mt-1">{draftPrescriptions}</div>
                            <div className="text-xs text-clinic-text-muted mt-0.5">Bác sĩ đang hoàn thiện đơn</div>
                        </div>
                    </div>

                    <div className="medpro-card p-4 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-2 flex-1">
                                <div className="relative flex-1 min-w-[240px] max-w-sm">
                                    <MagnifyingGlass size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-clinic-text-muted pointer-events-none" />
                                    <input
                                        type="text"
                                        placeholder="Tìm theo Mã KCB, Mã Đơn, Bệnh nhân, Mã QG..."
                                        value={searchRx}
                                        onChange={(e) => setSearchRx(e.target.value)}
                                        className="medpro-input !py-1.5 h-9 !pl-8 text-xs"
                                    />
                                </div>
                                <div className="flex flex-wrap items-center gap-1 bg-clinic-bg-muted p-1 rounded-[6px] border border-clinic-border tabular-nums">
                                    <button
                                        type="button"
                                        onClick={() => setStatusFilter('ALL')}
                                        className={`px-2.5 py-1 text-xs font-bold rounded-[6px] transition-colors cursor-pointer ${
                                            statusFilter === 'ALL' ? 'bg-clinic-navy text-clinic-surface' : 'text-clinic-text-secondary hover:text-clinic-navy'
                                        }`}
                                    >
                                        Tất cả ({totalPrescriptions})
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setStatusFilter('ACCEPTED')}
                                        className={`px-2.5 py-1 text-xs font-bold rounded-[6px] transition-colors cursor-pointer ${
                                            statusFilter === 'ACCEPTED' ? 'bg-clinic-success text-clinic-surface' : 'text-clinic-text-secondary hover:text-clinic-navy'
                                        }`}
                                    >
                                        Đã ghi nhận Sandbox ({acceptedPrescriptions})
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setStatusFilter('SIGNED')}
                                        className={`px-2.5 py-1 text-xs font-bold rounded-[6px] transition-colors cursor-pointer ${
                                            statusFilter === 'SIGNED' ? 'bg-clinic-cta text-clinic-surface' : 'text-clinic-text-secondary hover:text-clinic-navy'
                                        }`}
                                    >
                                        Đã ký ({signedPrescriptions})
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setStatusFilter('DRAFT')}
                                        className={`px-2.5 py-1 text-xs font-bold rounded-[6px] transition-colors cursor-pointer ${
                                            statusFilter === 'DRAFT' ? 'bg-clinic-warning text-clinic-surface' : 'text-clinic-text-secondary hover:text-clinic-navy'
                                        }`}
                                    >
                                        Bản nháp ({draftPrescriptions})
                                    </button>
                                </div>
                            </div>
                        </div>

                        <div className="overflow-x-auto -mx-4 border-t border-clinic-border">
                            <table className="medpro-table w-full [&_th]:!px-2.5 [&_td]:!px-2.5 text-xs tabular-nums">
                                <thead>
                                    <tr>
                                        <th className="w-9 text-center">STT</th>
                                        <th className="whitespace-nowrap">Mã KCB / Mã đơn</th>
                                        <th>Bệnh nhân / Bác sĩ</th>
                                        <th className="text-center whitespace-nowrap">Thuốc</th>
                                        <th className="whitespace-nowrap">Trạng thái</th>
                                        <th>Mã Đơn QG &amp; Ký số</th>
                                        <th className="whitespace-nowrap">Thao tác</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredRegistrations.map((r, idx) => {
                                        const p = r.prescription || {}
                                        const fsm = p.trangThaiFSM || (p.daKySo ? 'SIGNED' : 'DRAFT')
                                        const currentKcb = r.maKCB || r.id
                                        const drugCount = (p.items || p.danhSachThuoc || []).length
                                        const nationalCode = p.maLienThongQuocGia || p.maDonThuocQG || 'Chưa cấp'
                                        const idempotency = p.idempotencyKey || '—'

                                        return (
                                            <tr key={r.id || idx}>
                                                <td className="font-bold text-center">{idx + 1}</td>
                                                <td className="whitespace-nowrap">
                                                    <div>
                                                        <Link
                                                            to="/admin/kham-benh"
                                                            className="font-mono font-bold text-clinic-cta hover:underline"
                                                            title="Chuyển đến Bàn khám lâm sàng"
                                                        >
                                                            {currentKcb}
                                                        </Link>
                                                    </div>
                                                    <div>
                                                        <button
                                                            type="button"
                                                            onClick={() => setSelectedRxRecord(r)}
                                                            className="font-mono text-xs font-bold text-clinic-navy hover:text-clinic-cta hover:underline cursor-pointer"
                                                            title="Xem chi tiết đơn thuốc"
                                                        >
                                                            {p.maDon || 'Chưa tạo'}
                                                        </button>
                                                    </div>
                                                </td>
                                                <td>
                                                    <div>
                                                        <Link
                                                            to="/admin/benh-nhan"
                                                            className="font-bold text-clinic-navy hover:text-clinic-cta hover:underline"
                                                        >
                                                            {r.hoTen}
                                                        </Link>
                                                    </div>
                                                    <div>
                                                        <Link
                                                            to="/admin/nhan-vien"
                                                            className="text-xs text-clinic-text-secondary hover:text-clinic-cta hover:underline"
                                                        >
                                                            {r.bacSi || 'BS. CKII Nguyễn Minh Hoàng'}
                                                        </Link>
                                                    </div>
                                                </td>
                                                <td className="text-center font-bold whitespace-nowrap">{drugCount} thuốc</td>
                                                <td className="whitespace-nowrap">
                                                    <StatusBadge status={fsm} compact />
                                                </td>
                                                <td className="font-mono text-xs text-clinic-navy">
                                                    <div>
                                                        {nationalCode !== 'Chưa cấp' ? (
                                                            <span className="text-clinic-warning font-bold">{nationalCode}</span>
                                                        ) : (
                                                            <span className="font-sans text-clinic-text-muted font-semibold">Chưa cấp</span>
                                                        )}
                                                    </div>
                                                    <div className="font-sans text-xs text-clinic-text-secondary">
                                                        {p.ngayKy || 'Chưa ký'}
                                                    </div>
                                                    <div className="text-xs text-clinic-text-muted truncate max-w-[165px]" title={idempotency}>
                                                        {idempotency}
                                                    </div>
                                                </td>
                                                <td className="whitespace-nowrap">
                                                    <div className="flex items-center gap-1.5">
                                                        <button
                                                            type="button"
                                                            onClick={() => setSelectedRxRecord(r)}
                                                            className="medpro-btn-outline !py-1 !px-2 text-xs"
                                                        >
                                                            <Eye size={13} />
                                                            <span>Chi tiết</span>
                                                        </button>
                                                        {fsm === 'SIGNED' || fsm === 'RETRY_PENDING' ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => handleSyncSinglePrescription(currentKcb)}
                                                                disabled={syncingKey === currentKcb}
                                                                className="medpro-btn-primary !py-1 !px-2 text-xs"
                                                            >
                                                                <ArrowsClockwise size={12} className={syncingKey === currentKcb ? 'animate-spin' : ''} />
                                                                <span>Ghi nhận Sandbox</span>
                                                            </button>
                                                        ) : fsm === 'ACCEPTED' ? (
                                                            <span className="medpro-badge-warning">
                                                                Sandbox
                                                            </span>
                                                        ) : (
                                                            <span className="text-xs text-clinic-text-muted">Chờ ký</span>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        )
                                    })}
                                    {filteredRegistrations.length === 0 && (
                                        <tr>
                                            <td colSpan={7}>
                                                <EmptyState icon="Signature" title="Không tìm thấy đơn thuốc phù hợp điều kiện lọc" />
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {activeTab === 'AUDIT' && (
                <div className="medpro-card overflow-hidden">
                    <div className="px-4 py-3 border-b border-clinic-border flex flex-wrap items-center justify-between gap-3">
                        <h2 className="text-subheading text-clinic-text">
                            Nhật ký kiểm toán hệ thống y tế (Nghị định 102/2025)
                        </h2>
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="relative">
                                <MagnifyingGlass size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-clinic-text-muted pointer-events-none" />
                                <input
                                    type="text"
                                    placeholder="Tìm theo người dùng, hành động, đối tượng..."
                                    value={searchAudit}
                                    onChange={(e) => setSearchAudit(e.target.value)}
                                    className="medpro-input !py-1.5 h-9 !pl-8 text-xs w-64"
                                />
                            </div>
                            <select
                                value={roleFilter}
                                onChange={(e) => setRoleFilter(e.target.value)}
                                className="medpro-input !py-1.5 h-9 text-xs font-medium truncate w-44"
                            >
                                <option value="ALL">Mọi vai trò</option>
                                <option value="SYSTEM">Hệ thống</option>
                                <option value="ADMIN">Quản trị</option>
                                <option value="BAC_SI">Bác sĩ</option>
                                <option value="KY_THUAT_VIEN">Kỹ thuật viên CLS</option>
                                <option value="LE_TAN">Lễ tân</option>
                                <option value="THU_NGAN">Thu ngân</option>
                            </select>
                        </div>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="medpro-table w-full [&_th]:!px-3 [&_td]:!px-3 text-xs tabular-nums">
                            <thead>
                                <tr>
                                    <th className="whitespace-nowrap">Thời gian (GMT+7)</th>
                                    <th>Người thực hiện</th>
                                    <th>Hành động</th>
                                    <th>Đối tượng và mục đích</th>
                                    <th className="whitespace-nowrap text-right">Kết quả</th>
                                </tr>
                            </thead>
                            <tbody>
                                {liveAuditLogs.map((log) => (
                                    <tr key={log.id}>
                                        <td className="whitespace-nowrap align-top">
                                            <div className="text-clinic-text font-medium">{log.thoiGian || formatIsoDateTime(log.timestamp)}</div>
                                            <div className="font-mono text-xs text-clinic-text-muted mt-0.5">
                                                {log.id}{(log.ip || log.client_ip) ? ` · ${log.ip || log.client_ip}` : ''}
                                            </div>
                                        </td>
                                        <td className="align-top">
                                            <div className="font-semibold text-clinic-navy">
                                                {String(log.nguoiDung || log.actor || '').replace(/\s*\(INT-\d+\)/g, '')}
                                            </div>
                                            <div className="text-xs text-clinic-text-secondary mt-0.5">
                                                {resolveRoleLabel(log.vaiTro || log.role)}
                                            </div>
                                        </td>
                                        <td className="font-medium text-clinic-text align-top">
                                            {resolveActionLabel(log.hanhDong || log.action)}
                                        </td>
                                        <td className="align-top">
                                            <div className="font-medium text-clinic-text">{log.doiTuong || log.resource_type}</div>
                                            {(log.mucDich || log.purpose) && (
                                                <div className="text-xs text-clinic-text-secondary mt-0.5">
                                                    {log.mucDich || log.purpose}
                                                </div>
                                            )}
                                        </td>
                                        <td className="whitespace-nowrap text-right align-top">
                                            <StatusBadge status={log.ketQua || 'SUCCESS'} compact />
                                        </td>
                                    </tr>
                                ))}
                                {liveAuditLogs.length === 0 && (
                                    <tr>
                                        <td colSpan={5}>
                                            <EmptyState icon="ClipboardText" title="Không tìm thấy bản ghi nhật ký kiểm toán" />
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>

                    {auditPagination.totalPages > 1 && (
                        <div className="flex items-center justify-between px-4 py-3 border-t border-clinic-border text-xs tabular-nums">
                            <span className="text-clinic-text-secondary">
                                Hiển thị trang {auditPagination.page} / {auditPagination.totalPages} (Tổng số {auditPagination.total} bản ghi)
                            </span>
                            <div className="flex items-center gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => fetchLiveAuditLogs(auditPagination.page - 1)}
                                    disabled={auditPagination.page <= 1 || isLoadingAudit}
                                    className="medpro-btn-outline !py-1 !px-2.5 text-xs"
                                >
                                    Trang trước
                                </button>
                                <button
                                    type="button"
                                    onClick={() => fetchLiveAuditLogs(auditPagination.page + 1)}
                                    disabled={auditPagination.page >= auditPagination.totalPages || isLoadingAudit}
                                    className="medpro-btn-outline !py-1 !px-2.5 text-xs"
                                >
                                    Trang sau
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {activeTab === 'SETTING' && (
                <div className="medpro-card overflow-hidden">
                    <div className="px-4 py-3 border-b border-clinic-border flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-subheading text-clinic-text">
                            Cấu hình phòng khám, giấy phép hoạt động và khóa liên thông
                        </h2>
                        <div className="flex flex-wrap items-center gap-2">
                            <button
                                type="button"
                                onClick={handleTestGatewayConnection}
                                disabled={isTestingGateway}
                                className="medpro-btn-outline !py-1.5 !px-3 text-xs"
                            >
                                <ArrowsClockwise size={14} className={isTestingGateway ? 'animate-spin' : ''} />
                                <span>{isTestingGateway ? 'Đang kiểm tra...' : 'Kiểm tra chế độ kết nối'}</span>
                            </button>
                            <button type="button" onClick={handleSaveSettings} className="medpro-btn-primary !py-1.5 !px-3 text-xs">
                                <FloppyDisk size={14} weight="regular" />
                                <span>Lưu cấu hình</span>
                            </button>
                        </div>
                    </div>

                    {gatewayPingResult && (
                        <div className="mx-4 mt-4 p-3 rounded-md bg-clinic-warning-bg border border-clinic-warning-border text-xs text-clinic-navy flex items-center justify-between tabular-nums">
                            <div className="flex items-center gap-2">
                                <span>
                                    <strong>Chế độ Sandbox:</strong> {gatewayPingResult.message} (Lúc {gatewayPingResult.timestamp}).
                                </span>
                            </div>
                            <span className="medpro-badge-warning font-medium">Sandbox</span>
                        </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-clinic-border">
                        <section className="p-4 space-y-3">
                            <div className="flex items-center gap-2 text-sm font-semibold text-clinic-navy border-b border-clinic-border pb-2">
                                <Buildings size={15} className="text-clinic-text-muted" />
                                <span>Thông tin cơ sở khám chữa bệnh và giấy phép</span>
                            </div>
                            <div>
                                <label className="medpro-label">Tên Cơ sở Phòng khám *</label>
                                <input
                                    type="text"
                                    value={settingsForm.tenCoSo || ''}
                                    onChange={(e) => setSettingsForm({ ...settingsForm, tenCoSo: e.target.value })}
                                    className="medpro-input font-bold"
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                <div>
                                    <label className="medpro-label">Mã Cơ sở Y tế Quốc gia *</label>
                                    <input
                                        type="text"
                                        value={settingsForm.maCoSoQG || ''}
                                        onChange={(e) => setSettingsForm({ ...settingsForm, maCoSoQG: e.target.value })}
                                        className="medpro-input font-mono font-bold text-clinic-cta"
                                    />
                                </div>
                                <div>
                                    <label className="medpro-label">Số Giấy phép Hoạt động *</label>
                                    <input
                                        type="text"
                                        value={settingsForm.giayPhepKCB || ''}
                                        onChange={(e) => setSettingsForm({ ...settingsForm, giayPhepKCB: e.target.value })}
                                        className="medpro-input font-semibold"
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="medpro-label">Người chịu trách nhiệm Chuyên môn kỹ thuật *</label>
                                <input
                                    type="text"
                                    value={settingsForm.nguoiChiuTrachNhiemCM || ''}
                                    onChange={(e) => setSettingsForm({ ...settingsForm, nguoiChiuTrachNhiemCM: e.target.value })}
                                    className="medpro-input"
                                />
                            </div>
                            <div>
                                <label className="medpro-label">Địa chỉ trụ sở *</label>
                                <input
                                    type="text"
                                    value={settingsForm.diaChi || ''}
                                    onChange={(e) => setSettingsForm({ ...settingsForm, diaChi: e.target.value })}
                                    className="medpro-input"
                                />
                            </div>
                        </section>

                        <section className="p-4 space-y-3">
                            <div className="flex items-center gap-2 text-sm font-semibold text-clinic-navy border-b border-clinic-border pb-2">
                                <Key size={15} className="text-clinic-text-muted" />
                                <span>Khóa bảo mật và chứng thư kết nối Cổng Quốc gia</span>
                            </div>
                            <div>
                                <label className="medpro-label">API Secret Key Cổng Đơn thuốc Quốc gia</label>
                                <input
                                    type="password"
                                    value={settingsForm.donThuocQGToken || ''}
                                    onChange={(e) => setSettingsForm({ ...settingsForm, donThuocQGToken: e.target.value })}
                                    className="medpro-input font-mono"
                                />
                            </div>
                            <div>
                                <label className="medpro-label">Bearer Token CSDL Dược Quốc gia</label>
                                <input
                                    type="password"
                                    value={settingsForm.duocQGToken || ''}
                                    onChange={(e) => setSettingsForm({ ...settingsForm, duocQGToken: e.target.value })}
                                    className="medpro-input font-mono"
                                />
                            </div>
                            <p role="note" className="p-3 rounded-[6px] bg-clinic-warning-bg border border-clinic-warning-border text-xs text-clinic-navy">
                                Chữ ký đơn thuốc là chữ ký điện tử nội bộ; hệ thống chưa tích hợp chứng thư số HSM/SmartCA và chưa kết nối Cổng Đơn thuốc Quốc gia thật (chế độ Sandbox).
                            </p>
                        </section>
                    </div>
                </div>
            )}

            {activeTab === 'DINH_CHINH' && (
                <AmendmentManagementTab onPendingCountChange={setPendingAmendmentCount} />
            )}

            {selectedRxRecord && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-label="Chi tiết đơn thuốc điện tử ngoại trú"
                    className="fixed inset-0 z-50 clinic-overlay flex items-center justify-center p-4"
                >
                    <div className="bg-clinic-surface rounded-[6px] border border-clinic-border shadow-xs max-w-2xl w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto tabular-nums">
                        <div className="flex items-center justify-between border-b border-clinic-border pb-3">
                            <div className="flex items-center gap-2">
                                <Signature size={18} weight="bold" className="text-clinic-cta" />
                                <div>
                                    <h3 className="font-display font-semibold text-sm text-clinic-navy">
                                        Chi tiết đơn thuốc điện tử ngoại trú
                                    </h3>
                                    <div className="text-xs text-clinic-text-secondary">
                                        Mã đơn: <strong className="font-mono text-clinic-cta">{selectedRxRecord.prescription?.maDon || 'Chưa tạo'}</strong> &bull; Mã ca KCB: <strong className="font-mono text-clinic-navy">{selectedRxRecord.maKCB || selectedRxRecord.id}</strong>
                                    </div>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setSelectedRxRecord(null)}
                                className="text-clinic-text-muted hover:text-clinic-navy p-1 rounded-[6px] cursor-pointer"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 bg-clinic-bg rounded-[6px] border border-clinic-border text-xs">
                            <div>
                                <dt className="text-clinic-text-secondary">Bệnh nhân:</dt>
                                <dd>
                                    <Link
                                        to="/admin/benh-nhan"
                                        className="text-clinic-navy text-xs font-bold hover:underline hover:text-clinic-cta"
                                    >
                                        {selectedRxRecord.hoTen}
                                    </Link>
                                </dd>
                            </div>
                            <div>
                                <dt className="text-clinic-text-secondary">Năm sinh / Giới tính:</dt>
                                <dd><strong className="text-clinic-navy">{selectedRxRecord.ngaySinh} ({selectedRxRecord.gioiTinh})</strong></dd>
                            </div>
                            <div>
                                <dt className="text-clinic-text-secondary">Bác sĩ kê đơn:</dt>
                                <dd>
                                    <Link
                                        to="/admin/nhan-vien"
                                        className="text-clinic-cta font-bold hover:underline"
                                    >
                                        {selectedRxRecord.bacSi || 'BS. CKII Nguyễn Minh Hoàng'}
                                    </Link>
                                </dd>
                            </div>
                            <div>
                                <dt className="text-clinic-text-secondary">Trạng thái Cổng QG:</dt>
                                <dd className="mt-0.5">
                                    <StatusBadge status={selectedRxRecord.prescription?.trangThaiFSM || 'DRAFT'} compact />
                                </dd>
                            </div>
                        </dl>

                        {selectedRxRecord.clinicalNotes?.chanDoanXacDinh && (
                            <p role="note" className="p-2.5 rounded-[6px] bg-clinic-surface-alt border border-clinic-info-border text-xs flex items-center justify-between gap-2">
                                <span>
                                    <strong className="text-clinic-navy">Chẩn đoán bệnh (ICD-10): </strong>
                                    <span className="text-clinic-text">{selectedRxRecord.clinicalNotes.chanDoanXacDinh}</span>
                                </span>
                                <Link
                                    to="/admin/kham-benh"
                                    className="text-xs text-clinic-cta font-bold hover:underline shrink-0 inline-flex items-center gap-1"
                                >
                                    <span>Bàn khám</span>
                                    <ArrowRight size={12} weight="bold" />
                                </Link>
                            </p>
                        )}

                        <section>
                            <div className="text-xs font-bold text-clinic-navy uppercase mb-2">
                                Danh mục thuốc kê ({((selectedRxRecord.prescription?.items || selectedRxRecord.prescription?.danhSachThuoc) || []).length} loại)
                            </div>
                            <div className="overflow-x-auto -mx-4 border-t border-clinic-border">
                                <table className="medpro-table text-xs">
                                    <thead>
                                        <tr>
                                            <th>STT</th>
                                            <th>Tên thuốc &amp; Hoạt chất</th>
                                            <th>Số lượng</th>
                                            <th>ĐVT</th>
                                            <th>Liều dùng &amp; Hướng dẫn sử dụng</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {((selectedRxRecord.prescription?.items || selectedRxRecord.prescription?.danhSachThuoc) || []).map((item, i) => (
                                            <tr key={item.id || i}>
                                                <td className="font-bold text-center">{i + 1}</td>
                                                <td>
                                                    <div className="font-bold text-clinic-navy">{item.tenThuoc}</div>
                                                    <div className="text-xs text-clinic-text-secondary">{item.hoatChat}</div>
                                                </td>
                                                <td className="font-bold text-center">{item.soLuong}</td>
                                                <td className="text-center">{item.dvt}</td>
                                                <td className="text-clinic-text-secondary">{item.lieuDung}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </section>

                        {selectedRxRecord.prescription?.loiDanBacSi && (
                            <p role="note" className="p-3 rounded-[6px] bg-clinic-warning-bg border border-clinic-warning-border text-xs text-clinic-navy">
                                <strong className="text-clinic-warning">Lời dặn của Bác sĩ: </strong>
                                <span>{selectedRxRecord.prescription.loiDanBacSi}</span>
                            </p>
                        )}

                        <section className="p-3.5 rounded-[6px] border border-clinic-success-border bg-clinic-success-bg space-y-2">
                            <div className="text-xs font-bold text-clinic-navy uppercase flex flex-wrap items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5">
                                    <QrCode size={15} className="text-clinic-success" />
                                    <span>Thông số liên thông Cổng Đơn thuốc Quốc gia</span>
                                </span>
                                <a
                                    href={DON_THUOC_QG_URL}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-xs text-clinic-cta font-bold hover:underline inline-flex items-center gap-1 normal-case"
                                >
                                    <span>donthuocquocgia.vn</span>
                                    <Globe size={11} />
                                </a>
                            </div>

                            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                                <div>
                                    <dt className="text-clinic-text-secondary">Mã đơn (Sandbox, mô phỏng):</dt>
                                    <dd>
                                        {selectedRxRecord.prescription?.maLienThongQuocGia ? (
                                            <span className="font-mono font-bold text-clinic-warning text-sm">{selectedRxRecord.prescription.maLienThongQuocGia}</span>
                                        ) : (
                                            <span className="text-clinic-text-muted">Chưa có</span>
                                        )}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-clinic-text-secondary">Thời điểm ký:</dt>
                                    <dd className="font-mono text-clinic-navy">
                                        {selectedRxRecord.prescription?.ngayKy || 'Chưa thực hiện ký số'}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-clinic-text-secondary">Mã giao dịch (Idempotency Key):</dt>
                                    <dd className="font-mono text-clinic-text-secondary text-xs">
                                        {selectedRxRecord.prescription?.idempotencyKey || '—'}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-clinic-text-secondary">Biên nhận (Sandbox):</dt>
                                    <dd className="font-mono text-clinic-text-secondary text-xs">
                                        {selectedRxRecord.prescription?.receiptToken || 'Chưa có'}
                                    </dd>
                                </div>
                            </dl>
                        </section>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-clinic-border">
                            <span className="medpro-badge-warning">Sandbox – chưa gửi Cổng Quốc gia thật</span>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setSelectedRxRecord(null)}
                                    className="medpro-btn-outline !py-1.5 !px-3 text-xs"
                                >
                                    Đóng
                                </button>
                                {selectedRxRecord.prescription?.trangThaiFSM === 'SIGNED' && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const currentKcb = selectedRxRecord.maKCB || selectedRxRecord.id
                                            handleSyncSinglePrescription(currentKcb)
                                            setSelectedRxRecord(null)
                                        }}
                                        className="medpro-btn-primary !py-1.5 !px-3 text-xs"
                                    >
                                        <ArrowsClockwise size={13} />
                                        <span>Ghi nhận Sandbox</span>
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}
