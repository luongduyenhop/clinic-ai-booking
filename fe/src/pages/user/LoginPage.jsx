import { useState } from 'react'
import { useFormik } from 'formik'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useDispatch, useSelector } from 'react-redux'
import { AppToast } from '../../components/common/AppNotification'
import { loginUserAsync } from '../../redux/actions/user/authAction'
import { Hospital, LockKey, PhoneCall } from '../../components/common/ClinicIcon'
import { buildPatientLoginCredentials, patientLoginValidationSchema } from '../../utils/auth/patientLoginValidation'
import { resolveSafeRedirectTarget } from '../../utils/helpers/quickBookingHelpers'
import { CLINIC_BRAND } from '../../utils/constants/clinicBrand'

export default function LoginPage() {
    const navigate = useNavigate()
    const location = useLocation()
    const [searchParams] = useSearchParams()
    const dispatch = useDispatch()
    const { authError } = useSelector((state) => state.app.auth)
    const [showResetHelp, setShowResetHelp] = useState(false)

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

                <div className="flex items-center justify-end text-xs">
                    <button
                        type="button"
                        onClick={() => setShowResetHelp((prev) => !prev)}
                        className="font-semibold text-clinic-cta hover:underline cursor-pointer"
                    >
                        Quên mật khẩu?
                    </button>
                </div>

                {showResetHelp && (
                    <p className="rounded-md border border-clinic-info-border bg-clinic-accent-subtle p-3 text-xs text-clinic-text-secondary leading-5">
                        Để cấp lại mật khẩu tài khoản bệnh nhân, bạn gọi tổng đài{' '}
                        <a href={CLINIC_BRAND.hotlineHref} className="font-semibold text-clinic-accent hover:underline tabular-nums">
                            {CLINIC_BRAND.hotline}
                        </a>{' '}
                        hoặc xuất trình CCCD tại quầy lễ tân phòng khám.
                    </p>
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
