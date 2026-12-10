import { useMemo } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { getStaffRoleConfig, normalizeStaffRole } from '../../utils/constants/staffRoles'
import { getRoleDefaultPath } from '../../utils/constants/System'
import { canAccessPortalPath } from '../../utils/route/portalAccess'
import {
    Hospital,
    HouseLine,
    Users,
    IdentificationCard,
    CalendarCheck,
    CalendarPlus,
    ClipboardText,
    Stethoscope,
    Microscope,
    Receipt,
    ChartBar,
    Folders,
    ShieldCheck,
    LockKey,
    Buildings,
    Clock,
    CaretLeft,
    CaretRight,
} from '../../components/common/ClinicIcon'
import {
    SIDEBAR_ICON_SIZE,
    sidebarAsideClass,
    SIDEBAR_BRAND_ROW,
    SIDEBAR_BRAND_LINK,
    SIDEBAR_BRAND_MARK,
    SIDEBAR_BRAND_TITLE,
    SIDEBAR_BRAND_SUBTITLE,
    SIDEBAR_NAV,
    SIDEBAR_SECTION,
    SIDEBAR_SECTION_LABEL,
    SIDEBAR_SECTION_DIVIDER,
    sidebarItemClass,
    SIDEBAR_ITEM_LABEL,
    SIDEBAR_BADGE,
    SIDEBAR_FOOTER,
    SIDEBAR_FOOTER_BUTTON,
    SIDEBAR_FOOTER_ROW,
    SIDEBAR_STATUS,
} from '../navStyles'
import { CLINIC_BRAND } from '../../utils/constants/clinicBrand'

export const getStaffMenuForRole = (role) => {
    const normalizedRole = normalizeStaffRole(role)

    if (normalizedRole === 'BAC_SI' || normalizedRole === 'DOCTOR') {
        return [
            {
                group: 'Lâm sàng & Bàn khám',
                items: [
                    { to: '/staff/doctor-dashboard', label: 'Tổng quan ca trực', icon: HouseLine },
                    { to: '/staff/exam-workstation', label: 'Bàn khám lâm sàng', icon: Stethoscope },
                ],
            },
            {
                group: 'Cận lâm sàng & Kết quả',
                items: [
                    { to: '/staff/paraclinical-work', label: 'Kết quả CLS & CĐHA', icon: Microscope },
                ],
            },
            {
                group: 'Lịch hẹn & Bệnh nhân',
                items: [
                    { to: '/staff/appointments', label: 'Danh sách bệnh nhân hẹn', icon: CalendarCheck },
                    { to: '/staff/patients', label: 'Hồ sơ bệnh nhân', icon: Users },
                ],
            },
        ]
    }

    if (normalizedRole === 'LE_TAN' || normalizedRole === 'RECEPTIONIST' || normalizedRole === 'RECEPTION_SUPERVISOR' || normalizedRole === 'THU_NGAN' || normalizedRole === 'CASHIER') {
        return [
            {
                group: 'Tiếp đón, Hàng chờ & Thu ngân',
                items: [
                    { to: '/reception/dashboard', label: 'Tổng quan tiếp đón', icon: HouseLine },
                    { to: '/reception/check-in', label: 'Tiếp đón & Check-in', icon: IdentificationCard },
                    { to: '/reception/queue', label: 'Điều phối hàng chờ', icon: Clock },
                    { to: '/reception/cashier', label: 'Thu viện phí & Quyết toán', icon: Receipt },
                    { to: '/reception/appointments', label: 'Quản lý lịch hẹn', icon: CalendarCheck },
                ],
            },
            {
                group: 'Dữ liệu & Lịch trực',
                items: [
                    { to: '/reception/patients', label: 'Hồ sơ bệnh nhân', icon: Users },
                    { to: '/reception/schedule', label: 'Lịch trực phòng khám', icon: CalendarPlus },
                    { to: '/reception/reports', label: 'Báo cáo ca trực & Doanh thu', icon: ChartBar },
                ],
            },
        ]
    }

    if (
        normalizedRole === 'KTV_XET_NGHIEM' ||
        normalizedRole === 'LAB_TECH' ||
        normalizedRole === 'ROLE-LAB-TECH' ||
        normalizedRole === 'KTV_CLS' ||
        normalizedRole === 'TECHNICIAN'
    ) {
        return [
            {
                group: 'Phân hệ Kỹ thuật viên (LIS & PACS)',
                items: [
                    { to: '/staff/paraclinical-work', label: 'Bàn làm việc CLS & Ký duyệt', icon: Microscope },
                    { to: '/staff/paraclinical', label: 'Khoảng tham chiếu & Danh mục kỹ thuật', icon: ClipboardText },
                ],
            },
        ]
    }

    if (normalizedRole === 'BENH_NHAN' || normalizedRole === 'CUSTOMER' || normalizedRole === 'PATIENT' || normalizedRole === 'USER') {
        return [
            {
                group: 'Cổng bệnh nhân',
                items: [
                    { to: '/', label: 'Trang chủ đặt lịch', icon: HouseLine },
                    { to: '/login', label: 'Đăng nhập / Tài khoản', icon: Users },
                ],
            },
        ]
    }

    if (normalizedRole !== 'ADMIN') return []

    return [
        {
            group: 'Điều hành và thống kê',
            items: [
                { to: '/staff/dashboard', label: 'Tổng quan', icon: HouseLine },
                { to: '/staff/reports', label: 'Báo cáo và thống kê', icon: ChartBar },
            ],
        },
        {
            group: 'Danh mục y tế',
            items: [
                { to: '/staff/catalogs/khoa-phong', label: 'Khoa phòng và buồng khám', icon: Buildings },
                { to: '/staff/catalogs/dich-vu', label: 'Dịch vụ và giá niêm yết', icon: Stethoscope },
                { to: '/staff/catalogs/thuoc-vat-tu', label: 'Danh mục thuốc BYT', icon: Folders },
                { to: '/staff/catalogs/benh', label: 'Danh mục bệnh ICD-10', icon: ClipboardText },
                { to: '/staff/templates/mau-in', label: 'Biểu mẫu và mẫu in', icon: ClipboardText },
            ],
        },
        {
            group: 'Nhân sự và phân quyền',
            items: [
                { to: '/staff/permissions', label: 'Nhân sự, CCHN và phân quyền', icon: ShieldCheck },
                { to: '/admin/phan-lich', label: 'Phân lịch trực và ca làm việc', icon: CalendarPlus },
                { to: '/admin/nghi-phep', label: 'Duyệt nghỉ phép bác sĩ', icon: CalendarCheck },
                { to: '/staff/patients', label: 'Hồ sơ bệnh nhân', icon: Users },
            ],
        },
        {
            group: 'Tuân thủ và cấu hình',
            items: [
                { to: '/staff/compliance', label: 'Tuân thủ pháp lý và kiểm toán', icon: LockKey },
                { to: '/staff/compliance?tab=DINH_CHINH', label: 'Duyệt đính chính EMR', icon: ShieldCheck },
                { to: '/staff/settings', label: 'Cấu hình phòng khám', icon: Buildings },
            ],
        },
    ]
}

export default function StaffSidebar({
    activeRole,
    realRole,
    isCollapsed,
    onToggleCollapse,
}) {
    const location = useLocation()

    const effectiveRole = normalizeStaffRole(realRole || activeRole)
    const roleConfig = getStaffRoleConfig(effectiveRole)
    const homePath = getRoleDefaultPath(realRole || activeRole)

    const menuSections = useMemo(
        () =>
            getStaffMenuForRole(effectiveRole)
                .map((section) => ({
                    ...section,
                    items: (section.items || []).filter(
                        (item) => !item.to || canAccessPortalPath(effectiveRole, item.to.split('?')[0])
                    ),
                }))
                .filter((section) => section.items.length > 0),
        [effectiveRole]
    )

    const isPathActive = (to) => {
        if (!to) return false
        const cleanTo = to.split('?')[0]
        if (cleanTo === '/staff/dashboard') {
            return location.pathname === '/staff' || location.pathname === '/staff/' || location.pathname === '/staff/dashboard'
        }
        return location.pathname === cleanTo || location.pathname.startsWith(`${cleanTo}/`)
    }

    return (
        <aside className={sidebarAsideClass(isCollapsed)}>
            <div className={SIDEBAR_BRAND_ROW}>
                <Link to={homePath} className={SIDEBAR_BRAND_LINK}>
                    <span className={SIDEBAR_BRAND_MARK}>
                        <Hospital size={SIDEBAR_ICON_SIZE} weight="fill" />
                    </span>
                    {!isCollapsed && (
                        <div className="min-w-0">
                            <div className={SIDEBAR_BRAND_TITLE}>
                                {CLINIC_BRAND.hisName}
                            </div>
                            <div className={SIDEBAR_BRAND_SUBTITLE}>
                                {roleConfig.label}
                            </div>
                        </div>
                    )}
                </Link>
            </div>

            <nav className={SIDEBAR_NAV}>
                {menuSections.map((section, sIdx) => (
                    <div key={sIdx} className={SIDEBAR_SECTION}>
                        {!isCollapsed && section.group && (
                            <div className={SIDEBAR_SECTION_LABEL}>
                                {section.group}
                            </div>
                        )}
                        {isCollapsed && section.group && sIdx > 0 && (
                            <div className={SIDEBAR_SECTION_DIVIDER} />
                        )}
                        {section.items.map((item, iIdx) => {
                            const IconComponent = item.icon || HouseLine
                            const active = isPathActive(item.to)

                            return (
                                <Link
                                    key={iIdx}
                                    to={item.to}
                                    title={isCollapsed ? item.label : undefined}
                                    aria-current={active ? 'page' : undefined}
                                    className={sidebarItemClass(active, isCollapsed)}
                                >
                                    <IconComponent size={SIDEBAR_ICON_SIZE} weight="regular" className="shrink-0" />

                                    {!isCollapsed && (
                                        <div className={SIDEBAR_ITEM_LABEL}>
                                            <span className="truncate">{item.label}</span>
                                            {item.badge && (
                                                <span className={SIDEBAR_BADGE}>
                                                    {item.badge}
                                                </span>
                                            )}
                                        </div>
                                    )}
                                </Link>
                            )
                        })}
                    </div>
                ))}
            </nav>

            <div className={SIDEBAR_FOOTER}>
                <button
                    type="button"
                    onClick={onToggleCollapse}
                    className={SIDEBAR_FOOTER_BUTTON}
                    title={isCollapsed ? 'Mở rộng thanh menu' : 'Thu gọn thanh menu'}
                >
                    {isCollapsed ? (
                        <CaretRight size={16} weight="regular" />
                    ) : (
                        <>
                            <CaretLeft size={16} weight="regular" />
                            <span>Thu gọn menu</span>
                        </>
                    )}
                </button>

                {!isCollapsed && (
                    <div className={SIDEBAR_FOOTER_ROW}>
                        <span>Vai trò</span>
                        <span className={`${SIDEBAR_STATUS} truncate max-w-[140px]`}>
                            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${roleConfig.dotColor}`} />
                            <span className="truncate">{roleConfig.label}</span>
                        </span>
                    </div>
                )}
            </div>
        </aside>
    )
}
