import { useEffect, useState } from 'react'
import { useFormik } from 'formik'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useDispatch, useSelector } from 'react-redux'
import { AppToast } from '../../components/common/AppNotification'
import { loginUserAsync } from '../../redux/actions/user/authAction'
import { Hospital, LockKey, PhoneCall } from '../../components/common/ClinicIcon'
import { authService } from '../../services/user/AuthService'
import { toFriendlyErrorMessage } from '../../utils/helpers/clientErrorHelper'
import { buildPatientLoginCredentials, patientLoginValidationSchema } from '../../utils/auth/patientLoginValidation'
import { resolveSafeRedirectTarget } from '../../utils/helpers/quickBookingHelpers'
import { CLINIC_BRAND } from '../../utils/constants/clinicBrand'

export default function LoginPage() {
    const navigate = useNavigate()
    const location = useLocation()
    const [searchParams] = useSearchParams()
    const dispatch = useDispatch()
    const { authError } = useSelector((state) => state.app.auth)
    const [mode, setMode] = useState('login')
    const [resetEmail, setResetEmail] = useState('')
    const [resetOtp, setResetOtp] = useState('')
    const [newPassword, setNewPassword] = useState('')
    const [confirmNewPassword, setConfirmNewPassword] = useState('')
    const [resetError, setResetError] = useState('')
    const [resetInfo, setResetInfo] = useState('')
    const [resetLoading, setResetLoading] = useState(false)
    const [resetCooldown, setResetCooldown] = useState(0)

    useEffect(() => {
        if (resetCooldown <= 0) return undefined
        const timer = setInterval(() => {
            setResetCooldown((prev) => (prev > 0 ? prev - 1 : 0))
        }, 1000)
        return () => clearInterval(timer)
    }, [resetCooldown])

    const formik = useFormik({
        initialValues: { usernameOrEmail: '', password: '' },
        validationSchema: patientLoginValidationSchema,
        onSubmit: async (values) => {
            const result = await dispatch(
                loginUserAsync(buildPatientLoginCredentials(values))
            )
            if (loginUserAsync.fulfilled.match(result)) {
                AppToast.success('Đã đăng nhập')
                const target = resolveSafeRedirectTarget(
                    searchParams.get('redirect'),
                    location.state?.from,
                    '/benh-nhan'
                )
                navigate(target, { replace: true })
            }
        },
    })

    const handleRequestForgotOtp = async (event) => {
        if (event) event.preventDefault()
        const cleanEmail = resetEmail.trim().toLowerCase()
        if (!cleanEmail || !cleanEmail.includes('@')) {
            setResetError('Vui lòng nhập địa chỉ email hợp lệ.')
            return
        }
        setResetLoading(true)
        setResetError('')
        try {
            const res = await authService.requestForgotPasswordOtp({ email: cleanEmail })
            const resData = res?.data?.data || {}
            setResetEmail(cleanEmail)
            setResetInfo(
                resData.message ||
                    res?.data?.message ||
                    'Nếu địa chỉ email tồn tại và đã được kích hoạt, mã OTP đã được gửi đến hòm thư của bạn.'
            )
            setResetCooldown(Number(resData.cooldown_seconds) || 60)
            setMode('forgot-reset')
        } catch (err) {
            setResetError(toFriendlyErrorMessage(err, 'Không thể gửi yêu cầu khôi phục mật khẩu lúc này.'))
        } finally {
            setResetLoading(false)
        }
    }

    const handleConfirmForgotReset = async (event) => {
        event.preventDefault()
        setResetError('')
        if (!/^\d{6}$/.test(resetOtp.trim())) {
            setResetError('Vui lòng nhập đủ 6 chữ số mã OTP.')
            return
        }
        if (newPassword.length < 8) {
            setResetError('Mật khẩu mới phải có tối thiểu 8 ký tự.')
            return
        }
        if (newPassword !== confirmNewPassword) {
            setResetError('Mật khẩu xác nhận không khớp.')
            return
        }
        setResetLoading(true)
        try {
            const res = await authService.resetForgotPassword({
                email: resetEmail.trim().toLowerCase(),
                otp_code: resetOtp.trim(),
                mat_khau_moi: newPassword,
                xac_nhan_mat_khau: confirmNewPassword,
            })
            AppToast.success(res?.data?.message || 'Đặt lại mật khẩu thành công. Vui lòng đăng nhập lại.')
            setMode('login')
            setResetOtp('')
            setNewPassword('')
            setConfirmNewPassword('')
            setResetInfo('')
            setResetError('')
        } catch (err) {
            setResetError(toFriendlyErrorMessage(err, 'Không thể đặt lại mật khẩu. Vui lòng kiểm tra mã OTP và thử lại.'))
        } finally {
            setResetLoading(false)
        }
    }

    if (mode === 'forgot-request') {
        return (
            <AuthShell
                title="Quên mật khẩu"
                description="Nhập email tài khoản bệnh nhân đã đăng ký để nhận mã OTP khôi phục mật khẩu."
            >
                {resetError && (
                    <p role="alert" className="mb-4 rounded-[8px] border border-clinic-danger-border bg-clinic-danger-bg p-3 text-xs text-clinic-danger">
                        {resetError}
                    </p>
                )}
                <form onSubmit={handleRequestForgotOtp} className="space-y-4" noValidate>
                    <div>
                        <label className="medpro-label !text-sm !mb-2" htmlFor="forgot-email">
                            Email đã đăng ký
                        </label>
                        <input
                            id="forgot-email"
                            name="email"
                            type="email"
                            value={resetEmail}
                            onChange={(e) => setResetEmail(e.target.value)}
                            placeholder="nguyenvanan@gmail.com"
                            className="medpro-input min-h-11"
                        />
                    </div>
                    <button
                        type="submit"
                        disabled={resetLoading}
                        className="medpro-btn-primary w-full min-h-11 !text-sm font-bold cursor-pointer"
                    >
                        {resetLoading ? 'Đang gửi yêu cầu...' : 'Gửi mã OTP khôi phục'}
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setMode('login')
                            setResetError('')
                        }}
                        className="medpro-btn-outline w-full min-h-11 text-xs cursor-pointer"
                    >
                        Quay lại đăng nhập
                    </button>
                </form>
            </AuthShell>
        )
    }

    if (mode === 'forgot-reset') {
        return (
            <AuthShell
                title="Đặt lại mật khẩu"
                description={`Nhập mã OTP đã gửi đến ${resetEmail} và thiết lập mật khẩu mới.`}
            >
                {resetInfo && (
                    <p className="mb-4 rounded-md border border-clinic-info-border bg-clinic-accent-subtle p-3 text-xs text-clinic-text-secondary leading-5">
                        {resetInfo}
                    </p>
                )}
                {resetError && (
                    <p role="alert" className="mb-4 rounded-[8px] border border-clinic-danger-border bg-clinic-danger-bg p-3 text-xs text-clinic-danger">
                        {resetError}
                    </p>
                )}
                <form onSubmit={handleConfirmForgotReset} className="space-y-4" noValidate>
                    <div>
                        <label className="medpro-label !text-sm !mb-2" htmlFor="forgot-otp">
                            Mã OTP (6 chữ số)
                        </label>
                        <input
                            id="forgot-otp"
                            name="otp_code"
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            value={resetOtp}
                            onChange={(e) => setResetOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            placeholder="Nhập 6 chữ số"
                            className="medpro-input min-h-11 font-mono tracking-widest text-center tabular-nums"
                        />
                    </div>
                    <div>
                        <label className="medpro-label !text-sm !mb-2" htmlFor="forgot-new-password">
                            Mật khẩu mới (tối thiểu 8 ký tự)
                        </label>
                        <input
                            id="forgot-new-password"
                            name="mat_khau_moi"
                            type="password"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            className="medpro-input min-h-11"
                        />
                    </div>
                    <div>
                        <label className="medpro-label !text-sm !mb-2" htmlFor="forgot-confirm-password">
                            Xác nhận mật khẩu mới
                        </label>
                        <input
                            id="forgot-confirm-password"
                            name="xac_nhan_mat_khau"
                            type="password"
                            value={confirmNewPassword}
                            onChange={(e) => setConfirmNewPassword(e.target.value)}
                            className="medpro-input min-h-11"
                        />
                    </div>
                    <button
                        type="submit"
                        disabled={resetLoading}
                        className="medpro-btn-primary w-full min-h-11 !text-sm font-bold cursor-pointer"
                    >
                        {resetLoading ? 'Đang cập nhật...' : 'Xác nhận đặt lại mật khẩu'}
                    </button>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <button
                            type="button"
                            disabled={resetCooldown > 0 || resetLoading}
                            onClick={() => handleRequestForgotOtp()}
                            className="font-semibold text-clinic-cta hover:underline disabled:text-clinic-text-muted disabled:no-underline cursor-pointer tabular-nums"
                        >
                            {resetCooldown > 0 ? `Gửi lại mã OTP (${resetCooldown}s)` : 'Gửi lại mã OTP'}
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setMode('login')
                                setResetError('')
                            }}
                            className="font-medium text-clinic-text-secondary hover:text-clinic-navy cursor-pointer"
                        >
                            Quay lại đăng nhập
                        </button>
                    </div>
                </form>
            </AuthShell>
        )
    }

    return (
        <AuthShell
            title="Đăng nhập"
            description="Đăng nhập để đặt lịch khám, tra cứu đơn thuốc điện tử và theo dõi kết quả cận lâm sàng."
        >
            <form onSubmit={formik.handleSubmit} className="space-y-4" noValidate>
                <Field
                    label="Số điện thoại hoặc email"
                    name="usernameOrEmail"
                    type="text"
                    placeholder={import.meta.env.VITE_DEMO_MODE === 'true' ? 'patient01@clinic-ai.test' : 'Số điện thoại hoặc email'}
                    autoComplete="username"
                    formik={formik}
                    icon={<PhoneCall size={18} />}
                />
                <Field
                    label="Mật khẩu"
                    name="password"
                    type="password"
                    placeholder="Nhập mật khẩu"
                    autoComplete="current-password"
                    formik={formik}
                    icon={<LockKey size={18} />}
                />

                {import.meta.env.VITE_DEMO_MODE !== 'true' && (
                <div className="flex items-center justify-end text-xs">
                    <button
                        type="button"
                        onClick={() => {
                            setMode('forgot-request')
                            setResetError('')
                            setResetInfo('')
                        }}
                        className="font-semibold text-clinic-cta hover:underline cursor-pointer"
                    >
                        Quên mật khẩu?
                    </button>
                </div>
                )}

                {authError && (
                    <p role="alert" className="rounded-[8px] border border-clinic-danger-border bg-clinic-danger-bg p-3 text-xs text-clinic-danger">
                        {authError}
                    </p>
                )}

                <div className="pt-2">
                    <button
                        type="submit"
                        disabled={formik.isSubmitting}
                        className="medpro-btn-primary w-full min-h-11 !text-sm font-bold cursor-pointer"
                    >
                        {formik.isSubmitting ? 'Đang xác thực...' : 'Đăng nhập'}
                    </button>
                </div>

                {import.meta.env.VITE_DEMO_MODE === 'true' ? (
                    <p className="text-center text-sm text-clinic-text-secondary pt-2">
                        Dùng tài khoản demo do người tổ chức cung cấp.
                    </p>
                ) : (
                    <p className="text-center text-sm text-clinic-text-secondary pt-2">
                        Chưa có tài khoản khám bệnh?{' '}
                        <Link to="/register" className="font-bold text-clinic-cta hover:underline">
                            Đăng ký ngay
                        </Link>
                    </p>
                )}

                <div className="mt-5 pt-4 border-t border-clinic-border text-center">
                    <Link
                        to="/staff/login"
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-clinic-text-secondary hover:text-clinic-navy transition-colors"
                    >
                        <LockKey size={14} weight="regular" />
                        <span>Đăng nhập dành cho nhân viên y tế</span>
                    </Link>
                </div>
            </form>
        </AuthShell>
    )
}

export function AuthShell({ title, description, maxWidthClass = 'max-w-[460px]', children }) {
    return (
        <div className="min-h-[calc(100vh-102px)] bg-clinic-canvas py-10 px-4 flex items-center justify-center">
            <div className={`w-full ${maxWidthClass} mx-auto space-y-5`}>
                <div className="text-center space-y-2">
                    <Link
                        to="/"
                        className="inline-flex items-center gap-2 font-display font-bold text-base text-clinic-navy"
                    >
                        <span className="w-8 h-8 rounded-[6px] bg-clinic-navy text-clinic-surface flex items-center justify-center shrink-0">
                            <Hospital size={17} weight="fill" />
                        </span>
                        <span>{CLINIC_BRAND.shortName}</span>
                    </Link>
                    <h1 className="font-display text-2xl sm:text-3xl font-bold text-clinic-navy">
                        {title}
                    </h1>
                    <p className="text-sm text-clinic-text-secondary">
                        {description}
                    </p>
                </div>

                <div className="medpro-card bg-clinic-surface p-6 sm:p-8">
                    {children}
                </div>

                <p className="text-center text-xs text-clinic-text-muted tabular-nums">
                    Giờ tiếp nhận: {CLINIC_BRAND.workingHours} ({CLINIC_BRAND.workingDays}) · Hotline {CLINIC_BRAND.hotline}
                </p>
            </div>
        </div>
    )
}

function Field({ label, name, type, placeholder, autoComplete, formik, icon }) {
    const error = formik.touched[name] && formik.errors[name]
    return (
        <div>
            <label className="medpro-label !text-sm !mb-2" htmlFor={name}>
                {label}
            </label>
            <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-clinic-text-muted">{icon}</span>
                <input
                    id={name}
                    name={name}
                    type={type}
                    value={formik.values[name]}
                    onChange={formik.handleChange}
                    onBlur={formik.handleBlur}
                    placeholder={placeholder}
                    autoComplete={autoComplete}
                    className="medpro-input !pl-10 min-h-11"
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? `${name}-error` : undefined}
                />
            </div>
            {error && <p id={`${name}-error`} className="mt-1.5 text-xs text-clinic-danger">{error}</p>}
        </div>
    )
}
