import { useMemo } from 'react'
import { useResponsiveSidebar } from '../hooks/useResponsiveSidebar'
import { Outlet, Link, useLocation } from 'react-router-dom'
import { useSelector } from 'react-redux'
import DoctorHeaderProfile from '../components/doctor/DoctorHeaderProfile'
import { clinicalService } from '../services/doctor/ClinicalService'
import {
    CalendarCheck,
    CaretLeft,
    CaretRight,
    ClipboardText,
    Microscope,
    Stethoscope,
} from '../components/common/ClinicIcon'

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
    SIDEBAR_STATUS_DOT,
    WORKBENCH_HEADER,
    WORKBENCH_TITLE,
    WORKBENCH_MAIN,
    HEADER_CHIP,
} from './navStyles'

export default function DoctorTemplate() {
    const location = useLocation()
    const { user } = useSelector((state) => state.app.auth)
    const { queue = [] } = useSelector((state) => state.doctor?.clinical || {})
    const [isCollapsed, setIsCollapsed] = useResponsiveSidebar()

    const searchParams = new URLSearchParams(location.search)
    const activeTabParam = (searchParams.get('tab') || '').toLowerCase()
    const isClsPage = location.pathname.startsWith('/doctor/can-lam-sang')
    const isScheduleTab = !isClsPage && activeTabParam === 'schedule'
    const isHistoryTab = !isClsPage && activeTabParam === 'history'
    const isExamTab = !isClsPage && !isScheduleTab && !isHistoryTab

    const pageTitle = isClsPage
        ? 'Bàn làm việc Cận lâm sàng'
        : isScheduleTab
          ? 'Lịch trực và ca làm việc'
          : isHistoryTab
            ? 'Hồ sơ bệnh nhân đã khám'
            : 'Bàn khám lâm sàng'

    const activeQueueCount = useMemo(() => {
        const allEncounters = clinicalService.getAllEncountersSync()
        return queue.filter((t) => {
            if (t.trang_thai === 'da_kham') return false
            const enc = allEncounters[t.encounter_id] || allEncounters[String(t.encounter_id)]
            return !enc?.is_locked
        }).length
    }, [queue])

    const menuSections = [
        {
            id: 'doctor_clinical',
            title: 'Lâm sàng và ca trực',
            items: [
                {
                    to: '/doctor',
                    label: 'Bàn khám lâm sàng',
                    icon: Stethoscope,
                    active: isExamTab,
                    badge: activeQueueCount > 0 ? String(activeQueueCount) : null,
                },
                {
                    to: '/doctor?tab=schedule',
                    label: 'Lịch trực và ca làm việc',
                    icon: CalendarCheck,
                    active: isScheduleTab,
                },
                {
                    to: '/doctor?tab=history',
                    label: 'Hồ sơ bệnh nhân đã khám',
                    icon: ClipboardText,
                    active: isHistoryTab,
                },
            ],
        },
        {
            id: 'doctor_cls',
            title: 'Cận lâm sàng',
            items: [
                {
                    to: '/doctor/can-lam-sang',
                    label: 'Bàn làm việc Cận lâm sàng',
                    icon: Microscope,
                    active: isClsPage,
                },
            ],
        },
    ]

    const roomDisplay = user?.room || 'Phòng Khám Nội Tổng Quát 1'

    return (
        <div className="h-screen h-[100dvh] flex bg-clinic-canvas text-clinic-text overflow-hidden">
            <aside className={sidebarAsideClass(isCollapsed)}>
                <div className={SIDEBAR_BRAND_ROW}>
                    <Link to="/doctor" className={SIDEBAR_BRAND_LINK}>
                        <span className={SIDEBAR_BRAND_MARK}>
                            <Stethoscope size={SIDEBAR_ICON_SIZE} weight="bold" />
                        </span>
                        {!isCollapsed && (
                            <div className="min-w-0">
                                <div className={SIDEBAR_BRAND_TITLE}>
                                    CLINIC<span className="text-clinic-cyan">-AI</span> HIS
                                </div>
                                <div className={SIDEBAR_BRAND_SUBTITLE}>
                                    Bác Sĩ · Bàn Khám Lâm Sàng
                                </div>
                            </div>
                        )}
                    </Link>
                </div>

                <nav className={SIDEBAR_NAV}>
                    {menuSections.map((section, sIdx) => (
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
                                    <Link
                                        key={item.to}
                                        to={item.to}
                                        title={isCollapsed ? item.label : undefined}
                                        aria-current={item.active ? 'page' : undefined}
                                        className={sidebarItemClass(item.active, isCollapsed)}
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
                        <div className={SIDEBAR_FOOTER_ROW}>
                            <span>Trạng thái máy chủ</span>
                            <span className={SIDEBAR_STATUS}>
                                <span className={SIDEBAR_STATUS_DOT} />
                                Trực tuyến
                            </span>
                        </div>
                    )}
                </div>
            </aside>

            <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
                <header className={WORKBENCH_HEADER}>
                    <h1 className={WORKBENCH_TITLE}>
                        {pageTitle}
                    </h1>

                    <div className="flex items-center gap-3 shrink-0">
                        <span className={`hidden xl:inline-flex ${HEADER_CHIP}`}>
                            <span className="w-1.5 h-1.5 rounded-full bg-clinic-success shrink-0" />
                            <span>{roomDisplay}</span>
                        </span>

                        <DoctorHeaderProfile />
                    </div>
                </header>

                <main className={WORKBENCH_MAIN}>
                    <Outlet />
                </main>
            </div>
        </div>
    )
}
