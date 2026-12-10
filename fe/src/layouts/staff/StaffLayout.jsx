import { useEffect } from 'react'
import { useResponsiveSidebar } from '../../hooks/useResponsiveSidebar'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useSelector, useDispatch } from 'react-redux'
import StaffSidebar from './StaffSidebar'
import { getStaffRoleConfig, normalizeStaffRole } from '../../utils/constants/staffRoles'
import { loadClinicDataAsync } from '../../redux/actions/admin/adminAction'
import { logoutUserAsync } from '../../redux/actions/user/authAction'
import { SignOut } from '../../components/common/ClinicIcon'
import { getAvatarInitials, stripDemoTag } from '../../utils/helpers/doctorNameHelper'
import {
    WORKBENCH_HEADER,
    WORKBENCH_TITLE,
    WORKBENCH_MAIN,
    HEADER_CHIP,
    HEADER_AVATAR,
    HEADER_ICON_BUTTON_DANGER,
} from '../navStyles'

const ROUTE_TITLES = {
    '/staff': 'Tổng quan Cổng Nhân Viên',
    '/staff/dashboard': 'Tổng quan HIS Phòng Khám',
    '/staff/reception-dashboard': 'Tổng quan Tiếp Đón',
    '/staff/doctor-dashboard': 'Tổng quan Bàn Khám Bác Sĩ',
    '/staff/reception': 'Đăng ký Khám & Tiếp đón',
    '/staff/check-in': 'Tiếp nhận bệnh nhân & Check-in',
    '/staff/queue': 'Điều phối Hàng chờ thông minh',
    '/staff/appointments': 'Quản lý Lịch hẹn khám',
    '/staff/patients': 'Hồ sơ Bệnh nhân',
    '/staff/exam-workstation': 'Bàn khám lâm sàng và kê đơn',
    '/staff/specialty-exam': 'Khám Chuyên khoa Lâm sàng',
    '/staff/paraclinical-work': 'Bàn làm việc Cận lâm sàng & Kết quả',
    '/staff/paraclinical': 'Chỉ định CLS & PT-TT',
    '/staff/cashier': 'Thu ngân - Viện phí & Quyết toán VietQR',
    '/staff/schedule': 'Lịch trực Phòng khám & Sức chứa',
    '/staff/catalogs': 'Quản lý Danh mục Y tế',
    '/staff/permissions': 'Phân quyền Vai trò & Nhân sự',
    '/staff/templates': 'Quản lý Mẫu in & Biểu mẫu',
    '/staff/compliance': 'Tuân thủ Pháp lý & Nhật ký EMR',
    '/staff/service-packages': 'Gói Dịch vụ & Liệu trình',
    '/staff/settings': 'Cấu hình & Cài đặt Phòng khám',
    '/staff/reports': 'Báo cáo & Thống kê Nghiệp vụ',
}

export default function StaffLayout() {
    const location = useLocation()
    const navigate = useNavigate()
    const dispatch = useDispatch()

    const { user, role: authRole, isLoggingOut } = useSelector((state) => state.app.auth)

    const [isCollapsed, setIsCollapsed] = useResponsiveSidebar()

    useEffect(() => {
        dispatch(loadClinicDataAsync())
    }, [dispatch, authRole, user?.id])

    const realRole = authRole || user?.role
    const effectiveRole = normalizeStaffRole(realRole)
    const currentRoleConfig = getStaffRoleConfig(effectiveRole)

    const currentTitle =
        effectiveRole === 'KTV_XET_NGHIEM' && location.pathname === '/staff/paraclinical-work'
            ? 'Bàn làm việc Xét nghiệm LIS · Huyết học - Sinh hóa'
            : ROUTE_TITLES[location.pathname] || 'Cổng Nhân Viên Phòng Khám'

    const handleLogout = async () => {
        const result = await dispatch(logoutUserAsync())
        if (result.payload?.sessionChanged || result.meta.condition) return
        navigate('/staff/login')
    }

    const cleanStaffName = stripDemoTag(user?.fullName || user?.username || 'Nhân viên')
    const staffInitials = getAvatarInitials(cleanStaffName, 'NV')

    return (
        <div className="h-screen h-[100dvh] flex bg-clinic-canvas text-clinic-text overflow-hidden">
            <StaffSidebar
                activeRole={effectiveRole}
                realRole={realRole}
                isCollapsed={isCollapsed}
                onToggleCollapse={() => setIsCollapsed(!isCollapsed)}
            />

            <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
                <header className={WORKBENCH_HEADER}>
                    <h1 className={WORKBENCH_TITLE}>
                        {currentTitle}
                    </h1>

                    <div className="flex items-center gap-3 shrink-0">
                        <span className={`hidden sm:inline-flex ${HEADER_CHIP}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${currentRoleConfig.dotColor}`} />
                            <span>{currentRoleConfig.label}</span>
                        </span>

                        <div className="flex items-center gap-2 pl-3 border-l border-clinic-border">
                            <div className={HEADER_AVATAR}>
                                {staffInitials}
                            </div>
                            <div className="hidden md:block text-left min-w-0">
                                <span className="block text-label text-clinic-text truncate max-w-[200px]">
                                    {cleanStaffName}
                                </span>
                                <span className="block text-caption text-clinic-text-muted truncate">
                                    {user?.email || realRole}
                                </span>
                            </div>

                            <button
                                type="button"
                                onClick={handleLogout}
                                disabled={isLoggingOut}
                                aria-busy={isLoggingOut || undefined}
                                title="Đăng xuất khỏi hệ thống"
                                aria-label="Đăng xuất"
                                className={`${HEADER_ICON_BUTTON_DANGER} ml-1`}
                            >
                                <SignOut size={18} weight="regular" />
                            </button>
                        </div>
                    </div>
                </header>

                <main className={WORKBENCH_MAIN}>
                    <Outlet />
                </main>
            </div>
        </div>
    )
}
