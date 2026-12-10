import { useState, useRef, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useDispatch, useSelector } from 'react-redux'
import { logoutUserAsync } from '../../redux/actions/user/authAction'
import { resetClinicDemoDataAsync } from '../../redux/actions/admin/adminAction'
import { AppToast } from '../common/AppNotification'
import { getAuthSeed } from '../../utils/helpers/clinicConfigHelpers'
import { getAvatarInitials, stripDemoTag } from '../../utils/helpers/doctorNameHelper'
import {
    ClinicIcon,
    ArrowsClockwise,
    SignOut,
    ShieldCheck,
    CaretDown,
    Bell,
    ArrowsOut,
    ArrowsIn,
    Globe,
} from '../common/ClinicIcon'

import {
    WORKBENCH_HEADER,
    WORKBENCH_TITLE,
    HEADER_ICON_BUTTON,
    HEADER_AVATAR,
    HEADER_COUNT_BADGE,
    HEADER_MENU_PANEL,
    HEADER_MENU_HEADING,
    HEADER_MENU_ITEM,
    HEADER_MENU_ITEM_DANGER,
    headerToggleClass,
    headerIconToggleClass,
} from '../../layouts/navStyles'
import { onActivateKeyDown } from '../../utils/helpers/a11yHelpers'

const SPECIALIZED_PORTALS = [
    {
        label: 'Cổng Lễ Tân & Tiếp Đón',
        path: '/reception/dashboard',
        icon: 'ClipboardText',
        badge: 'Lễ tân',
        desc: 'Tiếp đón SĐT/CCCD, hàng chờ & lịch hẹn',
    },
    {
        label: 'Cổng Bác Sĩ Lâm Sàng',
        path: '/doctor',
        icon: 'Stethoscope',
        badge: 'Bác sĩ',
        desc: 'Bàn khám chuyên khoa, ICD-10 & kê đơn',
    },
    {
        label: 'Cổng Kỹ Thuật Viên CLS',
        path: '/staff/paraclinical-work',
        icon: 'Microscope',
        badge: 'KTV CLS',
        desc: 'Xét nghiệm, siêu âm, X-quang & trả kết quả',
    },
    {
        label: 'Cổng Thu Ngân & Viện Phí',
        path: '/staff/cashier',
        icon: 'Receipt',
        badge: 'Thu ngân',
        desc: 'Thu tiền VietQR/Tiền mặt, hóa đơn & khóa sổ',
    },
]

export default function AdminHeader({ pageTitle = 'Tổng quan' }) {
    const navigate = useNavigate()
    const dispatch = useDispatch()
    const { user, isLoggingOut } = useSelector((state) => state.app.auth)
    const { clinicData } = useSelector((state) => state.app.admin)

    const defaultUser = getAuthSeed()?.user || {}
    const systemNotifications = clinicData?.systemNotifications || []

    const [isPortalMenuOpen, setIsPortalMenuOpen] = useState(false)
    const [isNotifOpen, setIsNotifOpen] = useState(false)
    const [isUserMenuOpen, setIsUserMenuOpen] = useState(false)
    const [isFullscreen, setIsFullscreen] = useState(false)
    const [currentLang, setCurrentLang] = useState('VIE')
    const [notifications, setNotifications] = useState(systemNotifications)

    const headerRef = useRef(null)

    useEffect(() => {
        if (systemNotifications.length > 0) {
            setNotifications(systemNotifications)
        }
    }, [systemNotifications])

    const unreadCount = notifications.filter((n) => n.unread).length

    useEffect(() => {
        function handleClickOutside(e) {
            if (headerRef.current && !headerRef.current.contains(e.target)) {
                setIsPortalMenuOpen(false)
                setIsNotifOpen(false)
                setIsUserMenuOpen(false)
            }
        }
        function handleEscape(e) {
            if (e.key !== 'Escape') return
            setIsPortalMenuOpen(false)
            setIsNotifOpen(false)
            setIsUserMenuOpen(false)
        }
        document.addEventListener('mousedown', handleClickOutside)
        document.addEventListener('keydown', handleEscape)
        return () => {
            document.removeEventListener('mousedown', handleClickOutside)
            document.removeEventListener('keydown', handleEscape)
        }
    }, [])

    useEffect(() => {
        function handleFullscreenChange() {
            setIsFullscreen(Boolean(document.fullscreenElement))
        }
        document.addEventListener('fullscreenchange', handleFullscreenChange)
        return () => document.removeEventListener('fullscreenchange', handleFullscreenChange)
    }, [])

    const toggleLanguage = () => {
        const nextLang = currentLang === 'VIE' ? 'ENG' : 'VIE'
        setCurrentLang(nextLang)
        AppToast.info(`Đã chuyển ngôn ngữ sang: ${nextLang === 'VIE' ? 'Tiếng Việt' : 'English'}`)
    }

    const toggleFullscreen = () => {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(() => {})
        } else {
            document.exitFullscreen().catch(() => {})
        }
    }

    const handleResetDemo = async () => {
        await dispatch(resetClinicDemoDataAsync())
        AppToast.success('Đã đồng bộ lại dữ liệu cấu hình chuẩn từ máy chủ')
    }

    const handleLogout = async () => {
        const result = await dispatch(logoutUserAsync())
        if (result.payload?.sessionChanged || result.meta.condition) return
        navigate('/staff/login')
    }

    const handleMarkAllNotifsRead = () => {
        setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })))
        AppToast.success('Đã đánh dấu tất cả thông báo là đã đọc')
    }

    const handleNotificationClick = (notif) => {
        setNotifications((prev) =>
            prev.map((n) => (n.id === notif.id ? { ...n, unread: false } : n))
        )
        setIsNotifOpen(false)
        if (notif.link) {
            navigate(notif.link)
        }
    }

    const displayName = stripDemoTag(user?.shortName || user?.fullName || defaultUser.shortName || 'Quản trị viên HIS')
    const fullName = stripDemoTag(user?.fullName || defaultUser.fullName || 'Quản trị viên Hệ thống')
    const adminInitials = getAvatarInitials(fullName, 'QT')

    return (
        <header
            ref={headerRef}
            className={WORKBENCH_HEADER}
        >
            <div className="flex items-center gap-2 min-w-0">
                <h1 className={WORKBENCH_TITLE}>
                    {pageTitle}
                </h1>
            </div>

            <div className="flex items-center gap-1 shrink-0">
                <div className="relative hidden md:block mr-1">
                    <button
                        type="button"
                        onClick={() => {
                            setIsNotifOpen(false)
                            setIsUserMenuOpen(false)
                            setIsPortalMenuOpen(!isPortalMenuOpen)
                        }}
                        aria-expanded={isPortalMenuOpen}
                        className={headerToggleClass(isPortalMenuOpen)}
                    >
                        <ClinicIcon name="Buildings" size={16} weight="regular" />
                        <span>Cổng nghiệp vụ</span>
                        <CaretDown
                            size={12}
                            weight="regular"
                            className={`transition-transform duration-150 ${isPortalMenuOpen ? 'rotate-180' : 'rotate-0'}`}
                        />
                    </button>

                    {isPortalMenuOpen && (
                        <div className={`${HEADER_MENU_PANEL} w-80`}>
                            <div className={HEADER_MENU_HEADING}>
                                <span>Chuyển phân hệ tác nghiệp</span>
                                <span className="text-caption text-clinic-text-muted tabular-nums">4 cổng</span>
                            </div>
                            <div className="py-1">
                                {SPECIALIZED_PORTALS.map((portal) => (
                                    <Link
                                        key={portal.path}
                                        to={portal.path}
                                        onClick={() => setIsPortalMenuOpen(false)}
                                        className="flex items-start gap-3 px-3 py-2 hover:bg-clinic-surface-subtle transition-colors duration-150"
                                    >
                                        <ClinicIcon name={portal.icon} size={18} weight="regular" className="text-clinic-text-secondary shrink-0 mt-0.5" />
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="text-label text-clinic-text truncate">{portal.label}</span>
                                                <span className="medpro-badge-neutral shrink-0">
                                                    {portal.badge}
                                                </span>
                                            </div>
                                            <div className="text-caption text-clinic-text-muted truncate mt-0.5">
                                                {portal.desc}
                                            </div>
                                        </div>
                                    </Link>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                <button
                    type="button"
                    onClick={handleResetDemo}
                    className={HEADER_ICON_BUTTON}
                    title="Đồng bộ lại dữ liệu cấu hình chuẩn"
                    aria-label="Đồng bộ lại dữ liệu cấu hình chuẩn"
                >
                    <ArrowsClockwise size={18} weight="regular" />
                </button>

                <div className="relative">
                    <button
                        type="button"
                        onClick={() => {
                            setIsPortalMenuOpen(false)
                            setIsUserMenuOpen(false)
                            setIsNotifOpen(!isNotifOpen)
                        }}
                        aria-expanded={isNotifOpen}
                        className={headerIconToggleClass(isNotifOpen)}
                        title="Cảnh báo vận hành"
                        aria-label="Cảnh báo vận hành"
                    >
                        <Bell size={18} weight="regular" />
                        {unreadCount > 0 && (
                            <span className={HEADER_COUNT_BADGE}>
                                {unreadCount}
                            </span>
                        )}
                    </button>

                    {isNotifOpen && (
                        <div className={`${HEADER_MENU_PANEL} w-80`}>
                            <div className={HEADER_MENU_HEADING}>
                                <span>
                                    Thông báo hệ thống <span className="text-clinic-text-muted tabular-nums">({unreadCount})</span>
                                </span>
                                {unreadCount > 0 && (
                                    <button
                                        type="button"
                                        onClick={handleMarkAllNotifsRead}
                                        className="text-label text-clinic-accent hover:text-clinic-accent-hover hover:underline cursor-pointer"
                                    >
                                        Đã đọc tất cả
                                    </button>
                                )}
                            </div>
                            <div className="max-h-72 overflow-y-auto divide-y divide-clinic-border">
                                {notifications.length === 0 ? (
                                    <div className="px-3 py-6 text-center text-body text-clinic-text-muted">
                                        Không có thông báo mới
                                    </div>
                                ) : (
                                    notifications.map((notif) => (
                                        <div
                                            key={notif.id}
                                            role="button"
                                            tabIndex={0}
                                            onClick={() => handleNotificationClick(notif)}
                                            onKeyDown={onActivateKeyDown(() => handleNotificationClick(notif))}
                                            className={`px-3 py-2.5 transition-colors duration-150 flex items-start gap-2 cursor-pointer hover:bg-clinic-surface-subtle ${
                                                notif.unread ? 'bg-clinic-accent-subtle' : ''
                                            }`}
                                        >
                                            <span
                                                className={`w-1.5 h-1.5 rounded-full mt-2 shrink-0 ${
                                                    notif.unread ? 'bg-clinic-accent' : 'bg-transparent'
                                                }`}
                                            />
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className={`text-label truncate ${notif.unread ? 'text-clinic-text' : 'text-clinic-text-secondary'}`}>{notif.title}</span>
                                                    <span className="text-caption text-clinic-text-muted shrink-0 tabular-nums">
                                                        {notif.time}
                                                    </span>
                                                </div>
                                                <div className="text-caption text-clinic-text-secondary line-clamp-2 mt-0.5">
                                                    {notif.content}
                                                </div>
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>
                    )}
                </div>

                <span className="hidden sm:inline-flex">
                    <button
                        type="button"
                        onClick={toggleFullscreen}
                        className={HEADER_ICON_BUTTON}
                        title={isFullscreen ? 'Thu nhỏ cửa sổ' : 'Toàn màn hình'}
                        aria-label={isFullscreen ? 'Thu nhỏ cửa sổ' : 'Toàn màn hình'}
                    >
                        {isFullscreen ? <ArrowsIn size={18} weight="regular" /> : <ArrowsOut size={18} weight="regular" />}
                    </button>
                </span>

                <button
                    type="button"
                    onClick={toggleLanguage}
                    className="hidden sm:inline-flex items-center gap-1.5 h-9 px-2 rounded-md text-label text-clinic-text-secondary hover:bg-clinic-surface-subtle hover:text-clinic-text transition-colors duration-150 cursor-pointer"
                    title="Ngôn ngữ giao diện"
                >
                    <Globe size={18} weight="regular" />
                    <span>{currentLang}</span>
                </button>

                <div className="relative pl-2 ml-1 border-l border-clinic-border shrink-0">
                    <button
                        type="button"
                        onClick={() => {
                            setIsPortalMenuOpen(false)
                            setIsNotifOpen(false)
                            setIsUserMenuOpen(!isUserMenuOpen)
                        }}
                        aria-expanded={isUserMenuOpen}
                        className="flex items-center gap-2 h-10 px-1.5 rounded-md hover:bg-clinic-surface-subtle transition-colors duration-150 cursor-pointer shrink-0 whitespace-nowrap"
                    >
                        <div className={HEADER_AVATAR}>
                            {adminInitials}
                        </div>
                        <div className="text-left hidden lg:block shrink-0 whitespace-nowrap">
                            <div className="text-label text-clinic-text max-w-[180px] truncate">
                                {displayName}
                            </div>
                            <div className="text-caption text-clinic-text-muted">
                                Quản trị viên
                            </div>
                        </div>
                        <CaretDown
                            size={12}
                            weight="regular"
                            className={`text-clinic-text-muted transition-transform duration-150 shrink-0 ${isUserMenuOpen ? 'rotate-180' : 'rotate-0'}`}
                        />
                    </button>

                    {isUserMenuOpen && (
                        <div className={`${HEADER_MENU_PANEL} w-64`}>
                            <div className="px-3 py-2 border-b border-clinic-border">
                                <div className="text-label text-clinic-text truncate">
                                    {fullName}
                                </div>
                                <div className="text-caption text-clinic-text-muted mt-0.5">
                                    Phòng Khám Clinic-AI &bull; Vai trò ADMIN
                                </div>
                                <div className="text-caption text-clinic-success mt-1 inline-flex items-center gap-1.5">
                                    <span className="w-1.5 h-1.5 rounded-full bg-clinic-success" />
                                    <span>Toàn quyền điều hành hệ thống</span>
                                </div>
                            </div>
                            <div className="py-1">
                                <Link
                                    to="/admin/cai-dat"
                                    onClick={() => setIsUserMenuOpen(false)}
                                    className={HEADER_MENU_ITEM}
                                >
                                    <ClinicIcon name="SlidersHorizontal" size={16} weight="regular" className="text-clinic-text-secondary" />
                                    <span>Cấu hình phòng khám</span>
                                </Link>
                                <Link
                                    to="/admin/phan-quyen"
                                    onClick={() => setIsUserMenuOpen(false)}
                                    className={HEADER_MENU_ITEM}
                                >
                                    <ShieldCheck size={16} weight="regular" className="text-clinic-text-secondary" />
                                    <span>Phân quyền Vai trò (RBAC)</span>
                                </Link>
                                <Link
                                    to="/admin/nhan-vien"
                                    onClick={() => setIsUserMenuOpen(false)}
                                    className={HEADER_MENU_ITEM}
                                >
                                    <ClinicIcon name="Users" size={16} weight="regular" className="text-clinic-text-secondary" />
                                    <span>Nhân sự &amp; Chứng chỉ CCHN</span>
                                </Link>
                            </div>
                            <div className="border-t border-clinic-border pt-1">
                                <button
                                    type="button"
                                    onClick={handleLogout}
                                    disabled={isLoggingOut}
                                    aria-busy={isLoggingOut || undefined}
                                    className={HEADER_MENU_ITEM_DANGER}
                                >
                                    <SignOut size={16} weight="regular" />
                                    <span>Đăng xuất khỏi hệ thống</span>
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </header>
    )
}
