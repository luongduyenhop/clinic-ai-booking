import { useState, useRef, useEffect } from 'react'
import { useSelector, useDispatch } from 'react-redux'
import { useNavigate } from 'react-router-dom'
import { logoutUserAsync } from '../../redux/actions/user/authAction'
import { AppToast } from '../common/AppNotification'
import { ClinicIcon } from '../common/ClinicIcon'
import { stripDemoTag } from '../../utils/helpers/doctorNameHelper'
import DoctorEditProfileModal from './DoctorEditProfileModal'
import DoctorCertificateModal from './DoctorCertificateModal'
import {
    HEADER_AVATAR,
    HEADER_MENU_PANEL,
    HEADER_MENU_ITEM,
    HEADER_MENU_ITEM_DANGER,
} from '../../layouts/navStyles'

export default function DoctorHeaderProfile() {
    const dispatch = useDispatch()
    const navigate = useNavigate()
    const { user, isLoggingOut } = useSelector((state) => state.app.auth)
    const [isMenuOpen, setIsMenuOpen] = useState(false)
    const [isOnDuty, setIsOnDuty] = useState(true)
    const [isEditProfileOpen, setIsEditProfileOpen] = useState(false)
    const [isCertificateOpen, setIsCertificateOpen] = useState(false)
    const menuRef = useRef(null)

    const [doctorInfo, setDoctorInfo] = useState({
        name: stripDemoTag(user?.fullName || 'Bác sĩ'),
        specialty: user?.specialty || 'Khoa Khám Bệnh',
        code: user?.doctorCode || '',
        room: user?.room || 'Bàn khám',
        shift: user?.shift || 'Chưa phân ca',
        examinedToday: user?.examinedToday || 0,
        phone: user?.phone || '',
        email: user?.email || '',
        degree: user?.degree || '',
        experience: user?.experience || '',
    })

    useEffect(() => {
        if (user) {
            setDoctorInfo((prev) => ({
                ...prev,
                name: stripDemoTag(user.fullName || prev.name),
                email: user.email || prev.email,
                specialty: user.specialty || prev.specialty,
                code: user.doctorCode || prev.code,
                room: user.room || prev.room,
                shift: user.shift || prev.shift,
                examinedToday: user.examinedToday ?? prev.examinedToday,
            }))
        }
    }, [user])

    useEffect(() => {
        function handleClickOutside(event) {
            if (menuRef.current && !menuRef.current.contains(event.target)) {
                setIsMenuOpen(false)
            }
        }
        function handleEscape(event) {
            if (event.key === 'Escape') setIsMenuOpen(false)
        }
        document.addEventListener('mousedown', handleClickOutside)
        document.addEventListener('keydown', handleEscape)
        return () => {
            document.removeEventListener('mousedown', handleClickOutside)
            document.removeEventListener('keydown', handleEscape)
        }
    }, [])

    const handleLogout = async () => {
        const result = await dispatch(logoutUserAsync())
        if (result.payload?.sessionChanged || result.meta.condition) return
        AppToast.info('Đã đăng xuất khỏi phiên làm việc của Bác sĩ')
        navigate('/staff/login')
    }

    const toggleDutyStatus = () => {
        setIsOnDuty(!isOnDuty)
        AppToast.info(
            !isOnDuty
                ? 'Đã chuyển sang trạng thái: Đang trực khám'
                : 'Đã tạm dừng tiếp nhận bệnh nhân mới'
        )
    }

    const handleSaveProfile = (updatedData) => {
        setDoctorInfo((prev) => ({
            ...prev,
            ...updatedData,
        }))
    }

    return (
        <>
            <div className="relative" ref={menuRef}>
                <button
                    type="button"
                    onClick={() => setIsMenuOpen(!isMenuOpen)}
                    className="flex items-center gap-2 h-10 px-1.5 rounded-md hover:bg-clinic-surface-subtle transition-colors duration-150 cursor-pointer text-left shrink-0 select-none"
                    aria-expanded={isMenuOpen}
                >
                    <div className="relative shrink-0">
                        <div className={HEADER_AVATAR}>
                            <ClinicIcon name="Stethoscope" size={16} weight="regular" />
                        </div>
                        <span
                            className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-clinic-surface ${
                                isOnDuty ? 'bg-clinic-success' : 'bg-clinic-warning'
                            }`}
                            title={isOnDuty ? 'Đang trực khám' : 'Tạm nghỉ'}
                        />
                    </div>

                    <div className="hidden sm:block text-left shrink-0">
                        <div className="flex items-center gap-1.5 whitespace-nowrap">
                            <span className="text-label text-clinic-text whitespace-nowrap">
                                {doctorInfo.name}
                            </span>
                            {doctorInfo.code && (
                                <span className="font-mono text-caption text-clinic-text-muted shrink-0">
                                    {doctorInfo.code}
                                </span>
                            )}
                        </div>
                        <p className="text-caption text-clinic-text-muted whitespace-nowrap">
                            {doctorInfo.specialty}
                        </p>
                    </div>

                    <ClinicIcon
                        name="CaretDown"
                        size={12}
                        className={`text-clinic-text-muted shrink-0 transition-transform duration-150 ${isMenuOpen ? 'rotate-180' : 'rotate-0'}`}
                    />
                </button>

                {isMenuOpen && (
                    <div className={`${HEADER_MENU_PANEL} w-80 text-clinic-text`}>
                        <button
                            type="button"
                            onClick={() => {
                                setIsMenuOpen(false)
                                setIsEditProfileOpen(true)
                            }}
                            className="w-full text-left px-3 py-3 border-b border-clinic-border hover:bg-clinic-surface-subtle transition-colors duration-150 cursor-pointer"
                            title="Bấm để chỉnh sửa thông tin hồ sơ"
                        >
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-full bg-clinic-surface-subtle text-clinic-text-secondary flex items-center justify-center border border-clinic-border shrink-0">
                                    <ClinicIcon name="UserCircle" size={20} weight="regular" />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center justify-between gap-2">
                                        <h4 className="text-subheading text-clinic-text truncate">
                                            {doctorInfo.name}
                                        </h4>
                                        <span className="inline-flex items-center gap-1 text-label text-clinic-accent shrink-0">
                                            <ClinicIcon name="PencilSimple" size={14} />
                                            <span>Sửa</span>
                                        </span>
                                    </div>
                                    <p className="text-caption text-clinic-text-secondary truncate">{doctorInfo.specialty}</p>
                                    <span className="inline-flex items-center gap-1 mt-1 text-caption text-clinic-text-muted">
                                        <ClinicIcon name="MapPin" size={12} />
                                        <span>{doctorInfo.room}</span>
                                    </span>
                                </div>
                            </div>
                        </button>

                        <dl className="px-3 py-2 space-y-2 text-body border-b border-clinic-border">
                            <div className="flex justify-between items-center gap-3">
                                <dt className="text-clinic-text-secondary">Ca hiện tại</dt>
                                <dd className="text-clinic-text tabular-nums">{doctorInfo.shift}</dd>
                            </div>
                            <div className="flex justify-between items-center gap-3">
                                <dt className="text-clinic-text-secondary">Đã khám hôm nay</dt>
                                <dd className="text-clinic-text tabular-nums">
                                    {doctorInfo.examinedToday} bệnh nhân
                                </dd>
                            </div>
                            <div className="flex justify-between items-center gap-3">
                                <dt className="text-clinic-text-secondary">Trạng thái nhận bệnh</dt>
                                <dd>
                                    <button
                                        type="button"
                                        onClick={toggleDutyStatus}
                                        aria-pressed={isOnDuty}
                                        className={`${isOnDuty ? 'status-badge status-badge-success' : 'status-badge status-badge-warning'} cursor-pointer`}
                                    >
                                        <span className="status-dot" />
                                        {isOnDuty ? 'Đang nhận bệnh' : 'Tạm nghỉ'}
                                    </button>
                                </dd>
                            </div>
                        </dl>

                        <div className="py-1">
                            <button
                                type="button"
                                onClick={() => {
                                    setIsMenuOpen(false)
                                    setIsEditProfileOpen(true)
                                }}
                                className={`w-full cursor-pointer ${HEADER_MENU_ITEM}`}
                            >
                                <ClinicIcon name="PencilSimple" size={16} className="text-clinic-text-secondary" />
                                <span>Chỉnh sửa hồ sơ cá nhân</span>
                            </button>

                            <button
                                type="button"
                                onClick={() => {
                                    setIsMenuOpen(false)
                                    setIsCertificateOpen(true)
                                }}
                                className={`w-full cursor-pointer ${HEADER_MENU_ITEM}`}
                            >
                                <ClinicIcon name="Certificate" size={16} className="text-clinic-text-secondary" />
                                <span>Chứng chỉ hành nghề &amp; Bằng cấp</span>
                            </button>
                        </div>

                        <div className="border-t border-clinic-border pt-1">
                            <button
                                type="button"
                                onClick={handleLogout}
                                disabled={isLoggingOut}
                                aria-busy={isLoggingOut || undefined}
                                className={HEADER_MENU_ITEM_DANGER}
                            >
                                <ClinicIcon name="SignOut" size={16} />
                                <span>Đăng xuất phiên làm việc</span>
                            </button>
                        </div>
                    </div>
                )}
            </div>

            <DoctorEditProfileModal
                isOpen={isEditProfileOpen}
                onClose={() => setIsEditProfileOpen(false)}
                currentInfo={doctorInfo}
                onSave={handleSaveProfile}
            />

            <DoctorCertificateModal
                isOpen={isCertificateOpen}
                onClose={() => setIsCertificateOpen(false)}
                doctorInfo={doctorInfo}
            />
        </>
    )
}
