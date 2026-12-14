import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { List } from '@phosphor-icons/react'
import { useSelector, useDispatch } from 'react-redux'
import { logoutUserAsync } from '../../redux/actions/user/authAction'
import { Hospital, LockKey, SignOut, UserCheck, X } from '../common/ClinicIcon'
import { getRoleDefaultPath } from '../../utils/constants/System'
import { stripDemoTag } from '../../utils/helpers/doctorNameHelper'
import { CLINIC_BRAND } from '../../utils/constants/clinicBrand'

const PUBLIC_NAV_LINKS = [
    { label: 'Giới thiệu', to: '/#gioi-thieu', isAnchor: true },
    { label: 'Lịch bác sĩ', to: '/#bac-si', isAnchor: true },
    { label: 'Chuyên khoa', to: '/#chuyen-khoa', isAnchor: true },
    { label: 'Hướng dẫn khám', to: '/#huong-dan-kham', isAnchor: true },
    { label: 'Phân luồng triệu chứng', to: '/khao-sat-trieu-chung', isAnchor: false },
    { label: 'Đặt lịch khám', to: '/dat-lich', isAnchor: false },
]

export default function UserHeader() {
    const dispatch = useDispatch()
    const navigate = useNavigate()
    const location = useLocation()
    const { isAuthenticated, user, role, isLoggingOut } = useSelector((state) => state.app.auth)
    const [mobileOpen, setMobileOpen] = useState(false)
    const isPatientPortal = location.pathname.startsWith('/benh-nhan')

    const handleLogout = async () => {
        const result = await dispatch(logoutUserAsync())
        if (result.payload?.sessionChanged || result.meta.condition) return
        navigate('/login')
    }

    const portalUrl = getRoleDefaultPath(role)
    const roleName = user?.role || role || ''
    const isStaff = !['BENH_NHAN', 'PATIENT', 'CUSTOMER', 'USER'].includes(String(roleName).toUpperCase())

    const renderNavLink = (item, className, onClick) => {
        if (item.isAnchor) {
            return (
                <a key={item.to} href={item.to} onClick={onClick} className={className}>
                    {item.label}
                </a>
            )
        }
        return (
            <Link key={item.to} to={item.to} onClick={onClick} className={className}>
                {item.label}
            </Link>
        )
    }

    return (
        <>
            <div className="bg-clinic-chrome text-clinic-on-chrome-muted text-caption">
                <div className="public-container min-h-9 py-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                    <div className="flex items-center gap-2">
                        <span className="text-clinic-on-chrome">{CLINIC_BRAND.fullName}</span>
                        <span className="hidden md:inline text-clinic-on-chrome-subtle" aria-hidden="true">·</span>
                        <span className="hidden md:inline">{CLINIC_BRAND.shortAddress}</span>
                        <span className="text-clinic-on-chrome-subtle" aria-hidden="true">·</span>
                        <span className="tabular-nums">Tiếp nhận: {CLINIC_BRAND.workingHours}</span>
                    </div>
                    <div className="flex items-center gap-3">
                        <a href={CLINIC_BRAND.hotlineHref} className="hover:text-clinic-on-chrome transition-colors duration-150">
                            Tổng đài: <strong className="text-clinic-on-chrome tabular-nums font-medium">{CLINIC_BRAND.hotline}</strong>
                        </a>
                        <span className="hidden sm:inline text-clinic-on-chrome-subtle" aria-hidden="true">|</span>
                        <Link to="/staff/login" className="hidden sm:inline-flex items-center gap-1.5 text-clinic-on-chrome hover:underline">
                            <LockKey size={14} weight="regular" />
                            <span>Cổng Nhân viên</span>
                        </Link>
                    </div>
                </div>
            </div>

            <header className="sticky top-0 z-40 bg-clinic-surface border-b border-clinic-border">
                <div className="public-container h-17 flex items-center justify-between gap-3">
                    <Link to="/" className="flex items-center gap-2 font-display text-subheading sm:text-heading shrink-0 min-w-0 rounded-md">
                        <span className="w-9 h-9 rounded-lg bg-clinic-chrome text-clinic-on-chrome flex items-center justify-center shrink-0">
                            <Hospital size={20} weight="fill" />
                        </span>
                        <span className="text-clinic-text truncate">{CLINIC_BRAND.shortName}</span>
                    </Link>

                    {!isPatientPortal && (
                        <nav className="hidden lg:flex items-center gap-0.5 min-w-0 text-label text-clinic-text-secondary">
                            {PUBLIC_NAV_LINKS.map((item) =>
                                renderNavLink(item, 'px-2 h-10 inline-flex items-center whitespace-nowrap shrink-0 rounded-md hover:bg-clinic-surface-subtle hover:text-clinic-text transition-colors duration-150')
                            )}
                        </nav>
                    )}

                    <div className="flex items-center gap-2 shrink-0">
                        {isAuthenticated ? (
                            <div className="hidden sm:flex items-center gap-1.5">
                                <Link
                                    to={portalUrl}
                                    title={isStaff ? 'Đến không gian làm việc chuyên môn' : 'Đến Cổng Bệnh Nhân'}
                                    className="medpro-btn-secondary max-w-[168px] px-3"
                                >
                                    <UserCheck size={16} weight="regular" className="text-clinic-text-secondary shrink-0" />
                                    <span className="truncate">{stripDemoTag(user?.shortName || user?.fullName) || (isStaff ? 'Nhân viên Y tế' : 'Bệnh nhân')}</span>
                                </Link>
                                <button
                                    type="button"
                                    onClick={handleLogout}
                                    disabled={isLoggingOut}
                                    aria-busy={isLoggingOut || undefined}
                                    className="medpro-btn-ghost px-2.5 whitespace-nowrap"
                                >
                                    <SignOut size={16} weight="regular" />
                                    <span>Đăng xuất</span>
                                </button>
                            </div>
                        ) : (
                            <>
                                <Link to="/login" className="hidden sm:inline-flex medpro-btn-ghost">
                                    Đăng nhập
                                </Link>
                                {import.meta.env.VITE_DEMO_MODE !== 'true' && (
                                    <Link to="/register" className="medpro-btn-primary px-3 sm:px-4 whitespace-nowrap shrink-0">
                                        <span className="sm:hidden">Đăng ký</span>
                                        <span className="hidden sm:inline">Đăng ký tài khoản</span>
                                    </Link>
                                )}
                            </>
                        )}
                        <button
                            type="button"
                            onClick={() => setMobileOpen((value) => !value)}
                            className="lg:hidden w-11 h-11 rounded-md border border-clinic-border-strong text-clinic-text flex items-center justify-center cursor-pointer hover:bg-clinic-surface-subtle transition-colors duration-150"
                            aria-expanded={mobileOpen}
                            aria-label={mobileOpen ? 'Đóng menu' : 'Mở menu'}
                        >
                            {mobileOpen ? <X size={20} /> : <List size={20} />}
                        </button>
                    </div>
                </div>

                {mobileOpen && (
                    <nav className="lg:hidden public-container pb-4 pt-2 grid gap-0.5 text-body text-clinic-text bg-clinic-surface border-t border-clinic-border animate-[clinic-fade-in_160ms_ease-out]">
                        {isAuthenticated && (
                            <Link onClick={() => setMobileOpen(false)} className="px-3 min-h-11 flex items-center rounded-md bg-clinic-accent-subtle text-clinic-accent-hover font-medium" to={portalUrl}>
                                {isStaff ? 'Không gian làm việc HIS' : 'Cổng bệnh nhân'}
                            </Link>
                        )}
                        {PUBLIC_NAV_LINKS.map((item) =>
                            renderNavLink(item, 'px-3 min-h-11 flex items-center rounded-md hover:bg-clinic-surface-subtle', () => setMobileOpen(false))
                        )}
                        {!isAuthenticated && (
                            <Link onClick={() => setMobileOpen(false)} className="px-3 min-h-11 flex items-center rounded-md hover:bg-clinic-surface-subtle" to="/login">
                                Đăng nhập bệnh nhân
                            </Link>
                        )}
                        <Link onClick={() => setMobileOpen(false)} className="px-3 min-h-11 rounded-md text-clinic-text-secondary hover:bg-clinic-surface-subtle hover:text-clinic-text inline-flex items-center gap-2" to="/staff/login">
                            <LockKey size={16} weight="regular" />
                            <span>Truy cập nhân sự nội bộ</span>
                        </Link>
                    </nav>
                )}
            </header>
        </>
    )
}
