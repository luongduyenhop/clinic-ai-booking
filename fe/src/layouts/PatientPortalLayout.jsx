import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useDispatch, useSelector } from 'react-redux'
import {
    CalendarCheck,
    ClipboardText,
    HouseLine,
    IdentificationCard,
    ListChecks,
    Microscope,
    Pill,
    Receipt,
    SignOut,
    Stethoscope,
    X,
} from '../components/common/ClinicIcon'
import { logoutUserAsync } from '../redux/actions/user/authAction'
import { fetchPatientPortalAsync } from '../redux/actions/user/patientPortalAction'
import { getAvatarInitials, stripDemoTag } from '../utils/helpers/doctorNameHelper'
import { lightNavItemClass, bottomNavItemClass } from './navStyles'
import { useEscapeClose } from '../hooks/useEscapeClose'

const links = [
    { to: '/benh-nhan', end: true, label: 'Tổng quan', shortLabel: 'Tổng quan', icon: HouseLine },
    { to: '/benh-nhan/lich-hen', label: 'Lịch hẹn của tôi', shortLabel: 'Lịch hẹn', icon: CalendarCheck },
    { to: '/benh-nhan/benh-an', label: 'Bệnh án điện tử', shortLabel: 'Bệnh án', icon: ClipboardText },
    { to: '/benh-nhan/don-thuoc', label: 'Đơn thuốc', shortLabel: 'Đơn thuốc', icon: Pill },
    { to: '/benh-nhan/ket-qua-can-lam-sang', label: 'Kết quả cận lâm sàng', shortLabel: 'Kết quả CLS', icon: Microscope },
    { to: '/benh-nhan/hoa-don', label: 'Hóa đơn và viện phí', shortLabel: 'Viện phí', icon: Receipt },
    { to: '/benh-nhan/ho-so', label: 'Hồ sơ và gia đình', shortLabel: 'Hồ sơ', icon: IdentificationCard },
    { to: '/benh-nhan/lich-bac-si', label: 'Lịch làm việc bác sĩ', shortLabel: 'Lịch bác sĩ', icon: Stethoscope },
]

const PRIMARY_MOBILE_LINKS = links.slice(0, 4)
const SECONDARY_MOBILE_LINKS = links.slice(4)

export default function PatientPortalLayout() {
    const dispatch = useDispatch()
    const location = useLocation()
    const navigate = useNavigate()
    const user = useSelector((state) => state.app.auth.user)
    const [moreSheetPath, setMoreSheetPath] = useState('')
    const moreSheetOpen = moreSheetPath === location.pathname

    useEffect(() => {
        dispatch(fetchPatientPortalAsync())
    }, [dispatch])

    useEscapeClose(moreSheetOpen, () => setMoreSheetPath(''))

    const handleMobileLogout = async () => {
        setMoreSheetPath('')
        await dispatch(logoutUserAsync())
        navigate('/login')
    }

    const cleanName = stripDemoTag(user?.fullName || user?.shortName || 'Bệnh nhân')
    const initials = getAvatarInitials(cleanName, 'BN')
    const isSecondaryActive = SECONDARY_MOBILE_LINKS.some((item) => location.pathname.startsWith(item.to))

    return (
        <section className="min-h-[calc(100vh-72px)] bg-clinic-canvas pt-6 pb-24 sm:pt-8 lg:pb-12">
            <div className="public-container grid gap-6 lg:gap-8 lg:grid-cols-[248px_1fr]">
                <aside className="hidden lg:block medpro-card h-fit overflow-hidden lg:sticky lg:top-24">
                    <div className="border-b border-clinic-border p-4 flex items-center gap-3">
                        <span className="w-10 h-10 rounded-full bg-clinic-surface-subtle text-clinic-text-secondary border border-clinic-border font-semibold text-caption flex items-center justify-center shrink-0">
                            {initials}
                        </span>
                        <div className="min-w-0">
                            <p className="text-caption text-clinic-text-muted">
                                Sổ sức khỏe cá nhân
                            </p>
                            <p className="mt-0.5 line-clamp-2 break-words text-subheading text-clinic-text" title={cleanName}>
                                {cleanName}
                            </p>
                        </div>
                    </div>
                    <nav className="p-2 space-y-3">
                        <div className="space-y-0.5">
                            <p className="px-3 pb-1 text-caption font-medium text-clinic-text-muted">Khám bệnh</p>
                            {links.slice(0, 4).map(({ to, end, label, icon: Icon }) => (
                                <NavLink
                                    key={to}
                                    end={end}
                                    to={to}
                                    className={({ isActive }) => lightNavItemClass(isActive)}
                                >
                                    <Icon size={18} weight="regular" className="shrink-0" />
                                    <span>{label}</span>
                                </NavLink>
                            ))}
                        </div>
                        <div className="pt-2 border-t border-clinic-border space-y-0.5">
                            <p className="px-3 pb-1 text-caption font-medium text-clinic-text-muted">Hồ sơ và viện phí</p>
                            {links.slice(4).map(({ to, end, label, icon: Icon }) => (
                                <NavLink
                                    key={to}
                                    end={end}
                                    to={to}
                                    className={({ isActive }) => lightNavItemClass(isActive)}
                                >
                                    <Icon size={18} weight="regular" className="shrink-0" />
                                    <span>{label}</span>
                                </NavLink>
                            ))}
                        </div>
                    </nav>
                </aside>

                <div className="min-w-0">
                    <Outlet />
                </div>
            </div>

            {moreSheetOpen && (
                <div
                    className="fixed inset-0 z-50 lg:hidden bg-clinic-text/40 flex items-end animate-[clinic-fade-in_180ms_ease-out]"
                    onClick={() => setMoreSheetPath('')}
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label="Tiện ích sổ sức khỏe điện tử"
                        className="w-full bg-clinic-surface rounded-t-lg border-t border-clinic-border p-4 pb-6 space-y-2 shadow-overlay animate-[clinic-overlay-in_180ms_cubic-bezier(0.2,0,0,1)]"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between pb-3 border-b border-clinic-border">
                            <div>
                                <p className="text-subheading text-clinic-text">{cleanName}</p>
                                <p className="text-caption text-clinic-text-muted">Tiện ích sổ sức khỏe điện tử</p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setMoreSheetPath('')}
                                aria-label="Đóng danh mục"
                                className="w-11 h-11 rounded-md flex items-center justify-center text-clinic-text-secondary hover:bg-clinic-surface-subtle cursor-pointer"
                            >
                                <X size={18} />
                            </button>
                        </div>
                        <div className="grid grid-cols-1 gap-0.5 pt-1">
                            {SECONDARY_MOBILE_LINKS.map(({ to, label, icon: Icon }) => (
                                <NavLink
                                    key={to}
                                    to={to}
                                    onClick={() => setMoreSheetPath('')}
                                    className={({ isActive }) => `${lightNavItemClass(isActive)} min-h-11`}
                                >
                                    <Icon size={18} weight="regular" className="shrink-0" />
                                    <span>{label}</span>
                                </NavLink>
                            ))}
                        </div>
                        <div className="pt-2 border-t border-clinic-border">
                            <button
                                type="button"
                                onClick={handleMobileLogout}
                                className="w-full flex min-h-11 items-center gap-3 rounded-md px-3 text-body text-clinic-danger hover:bg-clinic-danger-bg transition-colors cursor-pointer"
                            >
                                <SignOut size={18} />
                                <span>Đăng xuất tài khoản</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <nav
                aria-label="Điều hướng cổng bệnh nhân di động"
                className="fixed bottom-0 inset-x-0 z-40 lg:hidden bg-clinic-surface border-t border-clinic-border px-2 py-1 grid grid-cols-5 gap-0.5"
            >
                {PRIMARY_MOBILE_LINKS.map(({ to, end, shortLabel, icon: Icon }) => (
                    <NavLink
                        key={to}
                        end={end}
                        to={to}
                        className={({ isActive }) => bottomNavItemClass(isActive)}
                    >
                        <Icon size={20} weight="regular" />
                        <span className="mt-0.5 truncate max-w-full">{shortLabel}</span>
                    </NavLink>
                ))}
                <button
                    type="button"
                    onClick={() => setMoreSheetPath((prev) => (prev === location.pathname ? '' : location.pathname))}
                    aria-expanded={moreSheetOpen}
                    className={bottomNavItemClass(isSecondaryActive || moreSheetOpen)}
                >
                    <ListChecks size={19} />
                    <span className="mt-0.5 truncate max-w-full">Thêm</span>
                </button>
            </nav>
        </section>
    )
}
