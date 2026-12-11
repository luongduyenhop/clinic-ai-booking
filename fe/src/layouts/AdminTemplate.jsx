import { useEffect, useState } from 'react'
import { useResponsiveSidebar } from '../hooks/useResponsiveSidebar'
import { Outlet, Link, useLocation } from 'react-router-dom'
import { useDispatch, useSelector } from 'react-redux'
import AdminHeader from '../components/admin/AdminHeader'
import { loadClinicDataAsync } from '../redux/actions/admin/adminAction'
import { clinicalEventBridge, CLINICAL_EVENTS } from '../services/clinicalEventBridge'
import { getNavigationConfig } from '../utils/helpers/clinicConfigHelpers'
import { CLINIC_BRAND } from '../utils/constants/clinicBrand'
import {
    ClinicIcon,
    CaretDown,
    CaretLeft,
    CaretRight,
    Hospital,
    GlobeHemisphereWest,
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
    sidebarGroupClass,
    SIDEBAR_SUBLIST,
    sidebarSubItemClass,
    SIDEBAR_ITEM_LABEL,
    SIDEBAR_BADGE,
    SIDEBAR_FOOTER,
    SIDEBAR_FOOTER_BUTTON,
    WORKBENCH_MAIN,
    formatSectionTitle,
} from './navStyles'

export default function AdminTemplate() {
    const location = useLocation()
    const dispatch = useDispatch()
    const { clinicData } = useSelector((state) => state.app.admin)
    const { sidebarSections = [], sidebarMenus = [] } = getNavigationConfig(clinicData)

    const [isCollapsed, setIsCollapsed] = useResponsiveSidebar()
    const [openGroups, setOpenGroups] = useState({
        catalogs: true,
        users: true,
        compliance: false,
        templates: false,
    })

    useEffect(() => {
        const syncClinicData = () => {
            dispatch(loadClinicDataAsync())
        }

        syncClinicData()
        const timer = setInterval(syncClinicData, 30000)

        const unsubCheckIn = clinicalEventBridge.on(CLINICAL_EVENTS.PATIENT_CHECKED_IN, syncClinicData)
        const unsubApptCreated = clinicalEventBridge.on(CLINICAL_EVENTS.APPOINTMENT_CREATED, syncClinicData)
        const unsubApptUpdated = clinicalEventBridge.on(CLINICAL_EVENTS.APPOINTMENT_UPDATED, syncClinicData)
        const unsubRegCreated = clinicalEventBridge.on(CLINICAL_EVENTS.REGISTRATION_CREATED, syncClinicData)
        const unsubEncounterCompleted = clinicalEventBridge.on(CLINICAL_EVENTS.ENCOUNTER_COMPLETED, syncClinicData)
        const unsubBillPaid = clinicalEventBridge.on(CLINICAL_EVENTS.BILL_PAID, syncClinicData)

        const handleFocus = () => syncClinicData()
        window.addEventListener('focus', handleFocus)

        return () => {
            clearInterval(timer)
            unsubCheckIn()
            unsubApptCreated()
            unsubApptUpdated()
            unsubRegCreated()
            unsubEncounterCompleted()
            unsubBillPaid()
            window.removeEventListener('focus', handleFocus)
        }
    }, [dispatch])

    const toggleGroup = (id) => {
        setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }))
    }

    const isPathActive = (path) => {
        if (!path) return false
        if (path === '/admin') return location.pathname === '/admin'

        const [itemBase, itemQuery] = path.split('?')
        const currentParams = new URLSearchParams(location.search)

        if (itemQuery) {
            const itemParams = new URLSearchParams(itemQuery)
            const itemTab = itemParams.get('tab')
            const currentTab = currentParams.get('tab')
            if (itemTab) {
                return location.pathname === itemBase && currentTab === itemTab
            }
            return (
                location.pathname === itemBase &&
                (location.pathname + location.search) === path
            )
        }

        const currentTab = currentParams.get('tab')
        if (currentTab && location.pathname === itemBase) {
            return false
        }

        return location.pathname === itemBase || (itemBase !== '/admin' && location.pathname.startsWith(`${itemBase}/`))
    }

    const isGroupActive = (group) => {
        if (group.path) return isPathActive(group.path)
        return (group.children || []).some((child) => isPathActive(child.path))
    }

    const getBreadcrumbTitle = () => {
        const p = location.pathname
        if (p === '/admin') return 'Tổng quan'
        if (p.includes('/danh-muc/chuyen-khoa')) return 'Quản trị danh mục chuyên khoa'
        if (p.includes('/danh-muc/khoa-phong')) return 'Quản trị khoa phòng và buồng khám'
        if (p.includes('/danh-muc/dich-vu')) return 'Quản trị dịch vụ kỹ thuật và giá niêm yết'
        if (p.includes('/danh-muc/thuoc-vat-tu')) return 'Quản trị danh mục thuốc kê đơn'
        if (p.includes('/danh-muc/benh')) return 'Quản trị danh mục bệnh ICD-10'
        if (p.includes('/danh-muc/dia-chi')) return 'Quản trị danh mục địa chỉ hành chính'
        if (p.includes('/danh-muc')) return 'Quản trị danh mục y tế nền tảng'
        if (p.includes('/quan-ly-mau')) return 'Quản trị biểu mẫu và mẫu in y tế'
        if (p.includes('/nghi-phep') || location.search.includes('tab=nghi-phep')) return 'Phê duyệt nghỉ phép bác sĩ và điều phối ca trực'
        if (p.includes('/nhan-vien')) return 'Quản trị nhân sự, bác sĩ và chứng chỉ hành nghề'
        if (p.includes('/phan-quyen')) return 'Phân quyền vai trò người dùng'
        if (p.includes('/benh-nhan')) return 'Tra cứu hồ sơ bệnh nhân toàn viện'
        if (p.includes('/tuan-thu') || p.includes('/don-thuoc-quoc-gia')) return 'Tuân thủ pháp lý và liên thông đơn thuốc'
        if (p.includes('/lich-su-hoat-dong')) return 'Nhật ký kiểm toán truy cập dữ liệu y tế'
        if (p.includes('/cai-dat') || p.includes('/setting')) return 'Cấu hình phòng khám và cổng kết nối'
        if (p.includes('/bao-cao')) return 'Báo cáo thống kê và phân tích vận hành'
        if (p.includes('/tin-tuc') || p.includes('/danh-muc-tin-tuc')) return 'Quản trị tin tức y tế'
        if (p.includes('/huong-dan') || p.includes('/hoi-dap')) return 'Hướng dẫn khám và hỏi đáp'
        if (p.includes('/kham-doan') || p.includes('/dang-ky-doan') || p.includes('/dangkydoan')) return 'Khám sức khỏe đoàn doanh nghiệp'
        if (p.includes('/goi-dich-vu') || p.includes('/goidichvu')) return 'Quản lý gói dịch vụ khám'
        if (p.includes('/lieu-trinh') || p.includes('/lieutrinh')) return 'Quản lý liệu trình điều trị'
        if (p.includes('/giadinh-benhnhan')) return 'Quản lý hồ sơ gia đình và người bệnh'
        return 'Quản trị phòng khám'
    }

    return (
        <div className="h-screen h-[100dvh] flex bg-clinic-canvas text-clinic-text overflow-hidden">
            <aside className={sidebarAsideClass(isCollapsed)}>
                <div className={SIDEBAR_BRAND_ROW}>
                    <Link to="/admin" className={SIDEBAR_BRAND_LINK}>
                        <span className={SIDEBAR_BRAND_MARK}>
                            <Hospital size={SIDEBAR_ICON_SIZE} weight="fill" />
                        </span>
                        {!isCollapsed && (
                            <div className="min-w-0">
                                <div className={SIDEBAR_BRAND_TITLE}>
                                    {CLINIC_BRAND.hisName}
                                </div>
                                <div className={SIDEBAR_BRAND_SUBTITLE}>
                                    Quản trị hệ thống
                                </div>
                            </div>
                        )}
                    </Link>
                </div>

                <nav className={`${SIDEBAR_NAV} pb-6`}>
                    {(sidebarSections.length > 0 ? sidebarSections : [{ id: 'default', menus: sidebarMenus }]).map((section, sIdx) => (
                        <div key={section.id} className={SIDEBAR_SECTION}>
                            {!isCollapsed && section.title && (
                                <div className={SIDEBAR_SECTION_LABEL}>
                                    {formatSectionTitle(section.title)}
                                </div>
                            )}
                            {isCollapsed && section.title && sIdx > 0 && (
                                <div className={SIDEBAR_SECTION_DIVIDER} />
                            )}

                            {section.menus.map((item) => {
                                const active = isGroupActive(item)
                                if (!Array.isArray(item.children) || item.children.length === 0) {
                                    return (
                                        <Link
                                            key={item.id}
                                            to={item.path}
                                            title={isCollapsed ? item.title : undefined}
                                            aria-current={active ? 'page' : undefined}
                                            className={sidebarItemClass(active, isCollapsed)}
                                        >
                                            <ClinicIcon
                                                name={item.icon}
                                                size={SIDEBAR_ICON_SIZE}
                                                weight="regular"
                                                className="shrink-0"
                                            />
                                            {!isCollapsed && (
                                                <div className={SIDEBAR_ITEM_LABEL}>
                                                    <span className="truncate">{item.title}</span>
                                                    {item.badge && (
                                                        <span className={SIDEBAR_BADGE}>
                                                            {item.badge}
                                                        </span>
                                                    )}
                                                </div>
                                            )}
                                        </Link>
                                    )
                                }

                                const isOpen = openGroups[item.id] !== undefined ? Boolean(openGroups[item.id]) : active
                                return (
                                    <div key={item.id} className="space-y-0.5">
                                        <button
                                            type="button"
                                            onClick={() => toggleGroup(item.id)}
                                            title={isCollapsed ? item.title : undefined}
                                            aria-expanded={isOpen}
                                            className={sidebarGroupClass(active, isCollapsed)}
                                        >
                                            <span className="flex items-center gap-3 min-w-0">
                                                <ClinicIcon
                                                    name={item.icon}
                                                    size={SIDEBAR_ICON_SIZE}
                                                    weight="regular"
                                                    className="shrink-0"
                                                />
                                                {!isCollapsed && <span className="truncate">{item.title}</span>}
                                            </span>
                                            {!isCollapsed && (
                                                <CaretDown
                                                    size={14}
                                                    weight="regular"
                                                    className={`shrink-0 transition-transform duration-150 ${isOpen ? 'rotate-180' : 'rotate-0'}`}
                                                />
                                            )}
                                        </button>

                                        {!isCollapsed && isOpen && (
                                            <div className={SIDEBAR_SUBLIST}>
                                                {item.children.map((sub) => {
                                                    const subActive = isPathActive(sub.path)
                                                    return (
                                                        <Link
                                                            key={sub.path}
                                                            to={sub.path}
                                                            aria-current={subActive ? 'page' : undefined}
                                                            className={sidebarSubItemClass(subActive)}
                                                        >
                                                            <span className="truncate">{sub.label}</span>
                                                        </Link>
                                                    )
                                                })}
                                            </div>
                                        )}
                                    </div>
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
                        <Link to="/" className={SIDEBAR_FOOTER_BUTTON}>
                            <GlobeHemisphereWest size={16} weight="regular" />
                            <span>Cổng đặt lịch bệnh nhân</span>
                        </Link>
                    )}
                </div>
            </aside>

            <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
                <AdminHeader pageTitle={getBreadcrumbTitle()} />

                <main className={WORKBENCH_MAIN}>
                    <Outlet />
                </main>
            </div>
        </div>
    )
}
