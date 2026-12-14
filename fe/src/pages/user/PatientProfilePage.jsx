import { useEffect, useState } from 'react'
import { useDispatch } from 'react-redux'
import { useNavigate } from 'react-router-dom'
import { patientPortalService } from '../../services/user/PatientPortalService'
import { authService } from '../../services/user/AuthService'
import { logoutUserAsync } from '../../redux/actions/user/authAction'
import { updateAuthUser } from '../../redux/slices/authSlice'
import { AppToast } from '../../components/common/AppNotification'
import PatientPageHeader from '../../components/user/patient/PatientPageHeader'
import { PatientError, PatientLoading } from '../../components/user/patient/PatientPageState'
import { toFriendlyErrorMessage } from '../../utils/helpers/clientErrorHelper'

const personalFields = [
    ['ho_ten', 'Họ và tên'],
    ['ngay_sinh', 'Ngày sinh', 'date'],
    ['gioi_tinh', 'Giới tính'],
    ['dia_chi', 'Địa chỉ'],
    ['cccd_so', 'CCCD'],
    ['nhom_mau', 'Nhóm máu'],
    ['tien_su_benh', 'Tiền sử bệnh'],
    ['di_ung_thuoc', 'Dị ứng thuốc'],
]

const errorText = (error) =>
    toFriendlyErrorMessage(error, 'Chưa tải được thông tin hồ sơ. Bạn vui lòng thử lại sau.')

export default function PatientProfilePage() {
    const dispatch = useDispatch()
    const navigate = useNavigate()
    const [profile, setProfile] = useState(null)
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')
    const [pwdOtpSent, setPwdOtpSent] = useState(false)
    const [pwdOtp, setPwdOtp] = useState('')
    const [pwdNew, setPwdNew] = useState('')
    const [pwdConfirm, setPwdConfirm] = useState('')
    const [pwdCooldown, setPwdCooldown] = useState(0)
    const [pwdLoading, setPwdLoading] = useState(false)
    const [pwdError, setPwdError] = useState('')
    const [pwdInfo, setPwdInfo] = useState('')

    useEffect(() => {
        if (pwdCooldown <= 0) return undefined
        const timer = setInterval(() => {
            setPwdCooldown((prev) => (prev > 0 ? prev - 1 : 0))
        }, 1000)
        return () => clearInterval(timer)
    }, [pwdCooldown])

    const load = async () => {
        setLoading(true)
        setError('')
        try {
            const personal = await patientPortalService.getProfile()
            setProfile(personal.data.data)
        } catch (e) {
            setError(errorText(e))
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        load()
    }, [])

    const saveProfile = async (event) => {
        event.preventDefault()
        setSaving(true)
        try {
            const payload = Object.fromEntries(
                personalFields.map(([field]) => {
                    const raw = profile?.[field]
                    if (raw === null || raw === undefined) return [field, null]
                    const trimmed = String(raw).trim()
                    return [field, trimmed ? trimmed : null]
                })
            )
            const res = await patientPortalService.updateProfile(payload)
            const saved = res.data.data
            setProfile(saved)
            dispatch(
                updateAuthUser({
                    ho_ten: saved.ho_ten,
                    fullName: saved.ho_ten,
                    so_dien_thoai: saved.so_dien_thoai,
                })
            )
            AppToast.success('Đã cập nhật hồ sơ trên hệ thống')
        } catch (e) {
            AppToast.error(errorText(e))
        } finally {
            setSaving(false)
        }
    }

    const handleRequestChangePasswordOtp = async () => {
        if (pwdCooldown > 0 || pwdLoading) return
        setPwdLoading(true)
        setPwdError('')
        try {
            const res = await authService.requestChangePasswordOtp()
            const resData = res?.data?.data || {}
            setPwdOtpSent(true)
            setPwdCooldown(Number(resData.cooldown_seconds) || 60)
            setPwdInfo(resData.message || res?.data?.message || 'Mã OTP đã được gửi đến email của bạn.')
            AppToast.success('Đã gửi mã OTP đến email tài khoản')
        } catch (err) {
            setPwdError(toFriendlyErrorMessage(err, 'Không thể gửi mã OTP đổi mật khẩu lúc này.'))
        } finally {
            setPwdLoading(false)
        }
    }

    const handleConfirmChangePassword = async (event) => {
        event.preventDefault()
        setPwdError('')
        if (!/^\d{6}$/.test(pwdOtp.trim())) {
            setPwdError('Vui lòng nhập đủ 6 chữ số mã OTP.')
            return
        }
        if (pwdNew.length < 8) {
            setPwdError('Mật khẩu mới phải có tối thiểu 8 ký tự.')
            return
        }
        if (pwdNew !== pwdConfirm) {
            setPwdError('Mật khẩu xác nhận không khớp.')
            return
        }
        setPwdLoading(true)
        try {
            const res = await authService.confirmChangePassword({
                otp_code: pwdOtp.trim(),
                mat_khau_moi: pwdNew,
                xac_nhan_mat_khau: pwdConfirm,
            })
            AppToast.success(res?.data?.message || 'Đổi mật khẩu thành công. Vui lòng đăng nhập lại.')
            await dispatch(logoutUserAsync())
            navigate('/login', { replace: true })
        } catch (err) {
            setPwdError(toFriendlyErrorMessage(err, 'Không thể đổi mật khẩu. Vui lòng kiểm tra mã OTP và thử lại.'))
        } finally {
            setPwdLoading(false)
        }
    }

    if (loading) return <PatientLoading />
    if (error) return <PatientError message={error} onRetry={load} />

    return (
        <div className="space-y-6">
            <PatientPageHeader
                title="Hồ sơ sức khỏe của tôi"
                description="Quản lý thông tin hành chính và bảo mật tài khoản cá nhân của bạn."
            />

            <section className="medpro-card p-6">
                <p className="text-sm text-clinic-text-secondary mb-4 tabular-nums">
                    Mã định danh y tế:{' '}
                    <strong className="font-mono text-clinic-navy">{profile?.ma_dinh_danh_y_te}</strong>
                </p>
                <form onSubmit={saveProfile} className="grid gap-4 sm:grid-cols-2">
                    {personalFields.map(([key, label, type]) => (
                        <label key={key} className="text-sm font-semibold text-clinic-navy">
                            {label}
                            <input
                                className="medpro-input mt-1 tabular-nums"
                                type={type || 'text'}
                                value={profile?.[key] || ''}
                                onChange={(e) => setProfile((s) => ({ ...s, [key]: e.target.value }))}
                            />
                        </label>
                    ))}
                    <p className="sm:col-span-2 text-sm text-clinic-text-secondary tabular-nums">
                        Số điện thoại: {profile?.so_dien_thoai || 'Chưa cập nhật'} · Email:{' '}
                        {profile?.email || 'Chưa cập nhật'}
                    </p>
                    <button disabled={saving} className="medpro-btn-primary sm:col-span-2" type="submit">
                        {saving ? 'Đang lưu...' : 'Lưu hồ sơ'}
                    </button>
                </form>
            </section>

            {import.meta.env.VITE_DEMO_MODE !== 'true' && (
                <section className="medpro-card p-6 space-y-4">
                    <div>
                        <h2 className="font-display text-xl font-bold text-clinic-navy">
                            Đổi mật khẩu tài khoản
                        </h2>
                        <p className="text-xs text-clinic-text-secondary mt-1">
                            Mã xác thực OTP sẽ được gửi trực tiếp đến email đã đăng ký:{' '}
                            <strong className="text-clinic-navy">{profile?.email || 'Chưa cập nhật'}</strong>
                        </p>
                    </div>

                    {pwdInfo && (
                        <p className="rounded-md border border-clinic-info-border bg-clinic-accent-subtle p-3 text-xs text-clinic-text-secondary">
                            {pwdInfo}
                        </p>
                    )}
                    {pwdError && (
                        <p role="alert" className="rounded-[8px] border border-clinic-danger-border bg-clinic-danger-bg p-3 text-xs text-clinic-danger">
                            {pwdError}
                        </p>
                    )}

                    <div className="flex flex-wrap items-center gap-3">
                        <button
                            type="button"
                            disabled={pwdCooldown > 0 || pwdLoading}
                            onClick={handleRequestChangePasswordOtp}
                            className="medpro-btn-outline h-10 px-4 text-xs font-semibold tabular-nums"
                        >
                            {pwdLoading && !pwdOtpSent
                                ? 'Đang gửi OTP...'
                                : pwdCooldown > 0
                                    ? `Gửi lại mã OTP (${pwdCooldown}s)`
                                    : pwdOtpSent
                                        ? 'Gửi lại mã OTP'
                                        : 'Gửi mã OTP đổi mật khẩu'}
                        </button>
                    </div>

                    {pwdOtpSent && (
                        <form onSubmit={handleConfirmChangePassword} className="grid gap-3 pt-2 sm:grid-cols-3">
                            <label className="text-sm font-semibold text-clinic-navy">
                                Mã OTP (6 chữ số)
                                <input
                                    type="text"
                                    inputMode="numeric"
                                    maxLength={6}
                                    value={pwdOtp}
                                    onChange={(e) => setPwdOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                    placeholder="123456"
                                    className="medpro-input mt-1 font-mono tracking-widest tabular-nums"
                                />
                            </label>
                            <label className="text-sm font-semibold text-clinic-navy">
                                Mật khẩu mới (tối thiểu 8 ký tự)
                                <input
                                    type="password"
                                    value={pwdNew}
                                    onChange={(e) => setPwdNew(e.target.value)}
                                    className="medpro-input mt-1"
                                />
                            </label>
                            <label className="text-sm font-semibold text-clinic-navy">
                                Xác nhận mật khẩu mới
                                <input
                                    type="password"
                                    value={pwdConfirm}
                                    onChange={(e) => setPwdConfirm(e.target.value)}
                                    className="medpro-input mt-1"
                                />
                            </label>
                            <button
                                type="submit"
                                disabled={pwdLoading}
                                className="medpro-btn-primary sm:col-span-3"
                            >
                                {pwdLoading ? 'Đang cập nhật...' : 'Xác nhận đổi mật khẩu'}
                            </button>
                        </form>
                    )}
                </section>
            )}
        </div>
    )
}
