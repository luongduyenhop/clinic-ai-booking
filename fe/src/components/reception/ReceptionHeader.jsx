import { useState, useRef, useEffect } from 'react'
import { useLocation, Link, useNavigate } from 'react-router-dom'
import { useSelector, useDispatch } from 'react-redux'
import {
    LockKey,
    Bell,
    ArrowsOut,
    ArrowsIn,
    CaretDown,
    SignOut,
    MagnifyingGlass,
    ArrowRight,
    ShieldCheck,
} from '../common/ClinicIcon'
import { readAuthFromStorage } from '../../utils/auth/authStorage'
import { logoutUserAsync } from '../../redux/actions/user/authAction'
import { isIncidentResolved } from '../../redux/slices/reception/receptionSlice'
import { getAvatarInitials, stripDemoTag } from '../../utils/helpers/doctorNameHelper'

import {
    WORKBENCH_HEADER,
    WORKBENCH_TITLE,
    HEADER_ICON_BUTTON,
    HEADER_AVATAR,
    HEADER_COUNT_BADGE,
    HEADER_COUNT_BADGE_WARNING,
    HEADER_MENU_PANEL,
    HEADER_MENU_ITEM,
    HEADER_MENU_ITEM_DANGER,
} from '../../layouts/navStyles'

const ROUTE_NAMES = {
    '/reception/dashboard': 'Tổng quan lễ tân',
    '/reception/check-in': 'Tiếp nhận',
    '/reception/queue': 'Hàng đợi phòng khám',
    '/reception/cashier': 'Thu viện phí',
    '/reception/billing-audit': 'Đối soát viện phí',
    '/reception/appointments': 'Lịch hẹn khám',
    '/reception/patients': 'Hồ sơ bệnh nhân',
    '/reception/schedule': 'Lịch trực bác sĩ',
    '/reception/administration': 'Thủ tục hành chính',
    '/reception/tasks': 'Sự cố cần xử lý',
    '/reception/reports': 'Lịch sử thao tác',
}

export default function ReceptionHeader() {
    const location = useLocation()
    const navigate = useNavigate()
    const dispatch = useDispatch()

    const {
        tasks = [],
        doctorAbsences = [],
        resolvedIncidentKeys = [],
        patients = [],
    } = useSelector((state) => state.reception || {})
    const { user: authUser, role: authRole } = useSelector((state) => state.app?.auth || {})
    const storedAuth = !authUser ? readAuthFromStorage() : null
    const currentUser = authUser || storedAuth?.user
    const role = authRole || storedAuth?.role

    const [isUserMenuOpen, setIsUserMenuOpen] = useState(false)
    const [isFullscreen, setIsFullscreen] = useState(false)
    const [searchQuery, setSearchQuery] = useState('')
    const [isSearchOpen, setIsSearchOpen] = useState(false)

    const headerRef = useRef(null)
    const searchRef = useRef(null)

    useEffect(() => {
        function handleClickOutside(e) {
            if (headerRef.current && !headerRef.current.contains(e.target)) {
                setIsUserMenuOpen(false)
            }
            if (searchRef.current && !searchRef.current.contains(e.target)) {
                setIsSearchOpen(false)
            }
        }
        function handleEscape(e) {
            if (e.key !== 'Escape') return
            setIsUserMenuOpen(false)
            setIsSearchOpen(false)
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

    const toggleFullscreen = () => {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(() => {})
        } else {
            document.exitFullscreen().catch(() => {})
        }
    }

    const handleLogout = async () => {
        setIsUserMenuOpen(false)
        await dispatch(logoutUserAsync())
        navigate('/staff/login')
    }

    const pageTitle = ROUTE_NAMES[location.pathname] || 'Cổng lễ tân'
    const pendingIncidentsCount = doctorAbsences.filter((inc) => !isIncidentResolved(inc, resolvedIncidentKeys)).length
    const pendingTasksCount = tasks.filter((t) => t.status === 'PENDING').length + pendingIncidentsCount

    const staffName = stripDemoTag(
        currentUser?.fullName ||
            currentUser?.ho_ten ||
            currentUser?.name ||
            currentUser?.username ||
            'Nhân viên Tiếp đón'
    )

    const roleNameMap = {
        LE_TAN: 'Lễ tân tiếp đón',
        RECEPTIONIST: 'Lễ tân tiếp đón',
        THU_NGAN: 'Thu ngân viện phí',
        CASHIER: 'Thu ngân viện phí',
        DIEU_DUONG: 'Điều dưỡng',
        ADMIN: 'Quản trị viên',
        BAC_SI: 'Bác sĩ',
    }

    const normalizedRoleKey = String(role || currentUser?.vai_tro || '').trim().toUpperCase()
    const staffRole =
        roleNameMap[normalizedRoleKey] ||
        (currentUser?.vai_tro && !['Lễ tân chính', 'Lễ tân kiêm thu ngân'].includes(currentUser.vai_tro)
            ? currentUser.vai_tro
            : 'Lễ tân tiếp đón')

    const staffInitials = getAvatarInitials(staffName, 'LT')

    const filteredPatients = searchQuery.trim()
        ? patients
              .filter(
                  (p) =>
                      p.fullName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
                      p.patientCode?.toLowerCase().includes(searchQuery.toLowerCase()) ||
                      p.phone?.includes(searchQuery)
              )
              .slice(0, 5)
        : []

    return (
        <header
            ref={headerRef}
            className={WORKBENCH_HEADER}
        >
            <div className="flex items-center gap-3 min-w-0">
                <h1 className={`${WORKBENCH_TITLE} whitespace-nowrap`}>
                    {pageTitle}
                </h1>
            </div>

            {location.pathname !== '/reception/check-in' && (
                <div className="hidden md:flex flex-1 max-w-sm mx-4 relative" ref={searchRef}>
                    <div className="relative w-full">
                        <MagnifyingGlass
                            size={16}
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-clinic-text-placeholder pointer-events-none"
                        />
                        <input
                            type="text"
                            aria-label="Tìm nhanh bệnh nhân theo tên, số điện thoại hoặc mã"
                            value={searchQuery}
                            onChange={(e) => {
                                setSearchQuery(e.target.value)
                                setIsSearchOpen(true)
                            }}
                            onFocus={() => setIsSearchOpen(true)}
                            placeholder="Tra nhanh bệnh nhân (SĐT, tên, mã BN)..."
                            className="medpro-input h-9 py-0 pl-9 bg-clinic-surface-subtle focus:bg-clinic-surface"
                        />
                    </div>

                    {isSearchOpen && searchQuery.trim() && (
                        <div className={`${HEADER_MENU_PANEL} left-0 w-full max-h-72 overflow-y-auto origin-top`}>
                            <div className="px-3 py-1.5 text-caption text-clinic-text-muted tabular-nums">
                                Kết quả bệnh nhân ({filteredPatients.length})
                            </div>
                            {filteredPatients.length === 0 ? (
                                <div className="px-3 py-3 text-body text-clinic-text-secondary text-center">
                                    Không tìm thấy hồ sơ khớp từ khóa
                                </div>
                            ) : (
                                filteredPatients.map((p) => (
                                    <Link
                                        key={p.id}
                                        to={`/reception/check-in?search=${encodeURIComponent(p.phone || p.fullName)}`}
                                        onClick={() => {
                                            setIsSearchOpen(false)
                                            setSearchQuery('')
                                        }}
                                        className="flex items-center justify-between gap-3 px-3 h-10 hover:bg-clinic-surface-subtle transition-colors duration-150"
                                    >
                                        <div className="min-w-0 truncate">
                                            <span className="text-label text-clinic-text">{p.fullName}</span>
                                            <span className="ml-2 font-mono text-caption text-clinic-text-muted">{p.patientCode}</span>
                                        </div>
                                        <span className="text-caption text-clinic-text-secondary tabular-nums shrink-0">{p.phone}</span>
                                    </Link>
                                ))
                            )}
                            <div className="border-t border-clinic-border mt-1 pt-1">
                                <Link
                                    to={`/reception/check-in?search=${encodeURIComponent(searchQuery)}`}
                                    onClick={() => {
                                        setIsSearchOpen(false)
                                        setSearchQuery('')
                                    }}
                                    className="flex items-center gap-1.5 px-3 h-9 text-label text-clinic-accent hover:bg-clinic-surface-subtle hover:text-clinic-accent-hover transition-colors duration-150"
                                >
                                    <span>Mở tiếp nhận với từ khóa này</span>
                                    <ArrowRight size={14} weight="regular" />
                                </Link>
                            </div>
                        </div>
                    )}
                </div>
            )}

            <div className="flex items-center gap-1 shrink-0">
                <Link
                    to="/reception/tasks"
                    className={HEADER_ICON_BUTTON}
                    title={`${pendingTasksCount} sự cố cần xử lý`}
                    aria-label={`${pendingTasksCount} sự cố cần xử lý`}
                >
                    <Bell size={18} weight="regular" />
                    {pendingIncidentsCount > 0 ? (
                        <span className={HEADER_COUNT_BADGE}>
                            {pendingIncidentsCount}
                        </span>
                    ) : pendingTasksCount > 0 ? (
                        <span className={HEADER_COUNT_BADGE_WARNING}>
                            {pendingTasksCount}
                        </span>
                    ) : null}
                </Link>

                <button
                    type="button"
                    aria-label={isFullscreen ? 'Thu nhỏ cửa sổ' : 'Toàn màn hình'}
                    onClick={toggleFullscreen}
                    className={`${HEADER_ICON_BUTTON} max-sm:hidden`}
                    title={isFullscreen ? 'Thu nhỏ cửa sổ' : 'Toàn màn hình (F11)'}
                >
                    {isFullscreen ? <ArrowsIn size={18} weight="regular" /> : <ArrowsOut size={18} weight="regular" />}
                </button>

                <div className="relative pl-2 ml-1 border-l border-clinic-border shrink-0">
                    <button
                        type="button"
                        onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
                        aria-expanded={isUserMenuOpen}
                        className="flex items-center gap-2 h-10 px-1.5 rounded-md hover:bg-clinic-surface-subtle transition-colors duration-150 cursor-pointer shrink-0 whitespace-nowrap"
                    >
                        <div className={HEADER_AVATAR}>
                            {staffInitials}
                        </div>
                        <div className="text-left hidden lg:block shrink-0 whitespace-nowrap">
                            <div className="text-label text-clinic-text max-w-[140px] truncate">
                                {staffName}
                            </div>
                            <div className="text-caption text-clinic-text-muted">
                                {staffRole}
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
                                <div className="text-label text-clinic-text">
                                    {staffName}
                                </div>
                                <div className="text-caption text-clinic-text-muted mt-0.5">
                                    Bàn Tiếp Đón &amp; Lễ Tân · {staffRole}
                                </div>
                                <div className="text-caption text-clinic-success mt-1 inline-flex items-center gap-1.5">
                                    <span className="w-1.5 h-1.5 rounded-full bg-clinic-success" />
                                    <span>Ca trực đang hoạt động</span>
                                </div>
                            </div>
                            <div className="py-1">
                                <Link
                                    to="/reception/tasks"
                                    onClick={() => setIsUserMenuOpen(false)}
                                    className={HEADER_MENU_ITEM}
                                >
                                    <ShieldCheck size={16} weight="regular" className="text-clinic-text-secondary" />
                                    <span>Sự cố cần giải quyết <span className="tabular-nums text-clinic-text-muted">({pendingTasksCount})</span></span>
                                </Link>
                            </div>
                            <div className="border-t border-clinic-border pt-1">
                                <button
                                    type="button"
                                    onClick={handleLogout}
                                    className={HEADER_MENU_ITEM_DANGER}
                                >
                                    <SignOut size={16} weight="regular" />
                                    <span>Đăng xuất tài khoản</span>
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </div>

        </header>
    )
}
