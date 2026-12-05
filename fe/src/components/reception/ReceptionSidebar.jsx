import { useResponsiveSidebar } from '../../hooks/useResponsiveSidebar'
import { NavLink, Link } from 'react-router-dom'
import { useSelector } from 'react-redux'
import { canAccessPortalPath } from '../../utils/route/portalAccess'
import {
    Hospital,
    CaretLeft,
    CaretRight,
    GlobeHemisphereWest,
    HouseLine,
    ClipboardText,
    UserList,
    CalendarCheck,
    Users,
    Stethoscope,
    WarningCircle,
    ChartBar,
    Receipt,
} from '../common/ClinicIcon'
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
    SIDEBAR_BADGE_DANGER,
    SIDEBAR_FOOTER,
    SIDEBAR_FOOTER_BUTTON,
    SIDEBAR_FOOTER_ROW,
    SIDEBAR_STATUS,
    SIDEBAR_STATUS_DOT,
} from '../../layouts/navStyles'

export default function ReceptionSidebar() {
    const [isCollapsed, setIsCollapsed] = useResponsiveSidebar()
    const { queueEntries = [], tasks = [] } = useSelector((state) => state.reception || {})
    const authRole = useSelector((state) => state.app?.auth?.role)

    const waitingCount = queueEntries.filter((q) => q.status === 'WAITING' || q.status === 'cho_kham').length
    const pendingTasksCount = tasks.filter((t) => t.status === 'PENDING').length

    const sections = [
        {
            id: 'reception_core',
            title: 'Tiếp đón & Thu ngân',
            items: [
                {
                    to: '/reception/dashboard',
                    label: 'Tổng quan',
                    icon: HouseLine,
                },
                {
                    to: '/reception/check-in',
                    label: 'Tiếp nhận bệnh nhân',
                    icon: ClipboardText,
                },
                {
                    to: '/reception/queue',
                    label: 'Điều phối hàng đợi',
                    icon: UserList,
                },
                {
                    to: '/reception/cashier',
                    label: 'Thu viện phí & VietQR',
                    icon: Receipt,
                },
                {
                    to: '/reception/appointments',
                    label: 'Quản lý lịch hẹn',
                    icon: CalendarCheck,
                },
            ],
        },
        {
            id: 'reception_operations',
            title: 'Hồ sơ & Vận hành',
            items: [
                {
                    to: '/reception/patients',
                    label: 'Hồ sơ bệnh nhân',
                    icon: Users,
                },
                {
                    to: '/reception/schedule',
                    label: 'Lịch trực & Nguồn lực',
                    icon: Stethoscope,
                },
            ],
        },
        {
            id: 'reception_audit',
            title: 'Giám sát & Báo cáo',
            items: [
                {
                    to: '/reception/tasks',
                    label: 'Sự cố cần xử lý',
                    icon: WarningCircle,
                    badge: pendingTasksCount > 0 ? `${pendingTasksCount} vụ` : null,
                    tone: 'danger',
                },
                {
                    to: '/reception/reports',
                    label: 'Lịch sử & Báo cáo',
                    icon: ChartBar,
                },
            ],
        },
    ]

    return (
        <aside className={sidebarAsideClass(isCollapsed)}>
            <div className={SIDEBAR_BRAND_ROW}>
                <Link to="/reception/dashboard" className={SIDEBAR_BRAND_LINK}>
                    <span className={SIDEBAR_BRAND_MARK}>
                        <Hospital size={SIDEBAR_ICON_SIZE} weight="fill" />
                    </span>
                    {!isCollapsed && (
                        <div className="min-w-0">
                            <div className={SIDEBAR_BRAND_TITLE}>
                                CLINIC<span className="text-clinic-cyan">-AI</span> HIS
                            </div>
                            <div className={SIDEBAR_BRAND_SUBTITLE}>
                                Lễ Tân · Tiếp Đón &amp; Thu Ngân
                            </div>
                        </div>
                    )}
                </Link>
            </div>

            <nav className={SIDEBAR_NAV}>
                {sections
                    .map((section) => ({
                        ...section,
                        items: section.items.filter((item) => !item.to || canAccessPortalPath(authRole, item.to)),
                    }))
                    .filter((section) => section.items.length > 0)
                    .map((section, sIdx) => (
                    <div key={section.id} className={SIDEBAR_SECTION}>
                        {!isCollapsed && section.title && (
                            <div className={SIDEBAR_SECTION_LABEL}>
                                {section.title}
                            </div>
                        )}
                        {isCollapsed && section.title && sIdx > 0 && (
                            <div className={SIDEBAR_SECTION_DIVIDER} />
                        )}

                        {section.items.map((item) => {
                            const IconComponent = item.icon
                            return (
                                <NavLink
                                    key={item.to}
                                    to={item.to}
                                    title={isCollapsed ? item.label : undefined}
                                    className={({ isActive }) => sidebarItemClass(isActive, isCollapsed)}
                                >
                                    <IconComponent size={SIDEBAR_ICON_SIZE} weight="regular" className="shrink-0" />
                                    {!isCollapsed && (
                                        <div className={SIDEBAR_ITEM_LABEL}>
                                            <span className="truncate">{item.label}</span>
                                            {item.badge && (
                                                <span className={item.tone === 'danger' ? SIDEBAR_BADGE_DANGER : SIDEBAR_BADGE}>
                                                    {item.badge}
                                                </span>
                                            )}
                                        </div>
                                    )}
                                </NavLink>
                            )
                        })}
                    </div>
                ))}
            </nav>

            <div className={SIDEBAR_FOOTER}>
                <button
                    type="button"
                    onClick={() => setIsCollapsed(!isCollapsed)}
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
                    <>
                        <div className={SIDEBAR_FOOTER_ROW}>
                            <span>Cổng ĐTQG (TT 26)</span>
                            <span className={SIDEBAR_STATUS}>
                                <span className={SIDEBAR_STATUS_DOT} />
                                Trực tuyến
                            </span>
                        </div>
                        <Link to="/" className={SIDEBAR_FOOTER_BUTTON}>
                            <GlobeHemisphereWest size={16} weight="regular" />
                            <span>Cổng Đặt Lịch Bệnh Nhân</span>
                        </Link>
                    </>
                )}
            </div>
        </aside>
    )
}
