import { useFormik } from 'formik'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useDispatch, useSelector } from 'react-redux'
import { AppToast } from '../../components/common/AppNotification'
import { loginUserAsync } from '../../redux/actions/user/authAction'
import { Hospital, LockKey, PhoneCall } from '../../components/common/ClinicIcon'
import { buildPatientLoginCredentials, patientLoginValidationSchema } from '../../utils/auth/patientLoginValidation'
import { resolveSafeRedirectTarget } from '../../utils/helpers/quickBookingHelpers'

export default function LoginPage() {
    const navigate = useNavigate()
    const location = useLocation()
    const [searchParams] = useSearchParams()
    const dispatch = useDispatch()
    const { authError } = useSelector((state) => state.app.auth)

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

                <div className="flex items-center justify-between text-xs">
                    <label className="flex items-center gap-2 text-clinic-text-secondary cursor-pointer">
                        <input type="checkbox" /> Ghi nhớ đăng nhập
                    </label>
                    <button type="button" className="font-bold text-clinic-cta hover:underline cursor-pointer">
                        Quên mật khẩu?
                    </button>
                </div>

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

                <div className="mt-6 pt-4 border-t border-clinic-border text-center">
                    <p className="text-xs text-clinic-text-muted mb-2">
                        Bạn là Bác sĩ, Lễ tân, Thu ngân, KTV hoặc Ban Quản trị?
                    </p>
                    <Link
                        to="/staff/login"
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-[8px] bg-clinic-navy-dark hover:bg-clinic-navy text-clinic-surface text-xs font-bold transition-colors"
                    >
                        <LockKey size={14} weight="bold" />
                        <span>Truy cập Hệ thống Nhân viên Y tế (HIS)</span>
                    </Link>
                </div>
            </form>
        </AuthShell>
    )
}

export function AuthShell({ title, description, maxWidthClass = 'max-w-[460px]', children }) {
    return (
        <div className="min-h-[calc(100vh-102px)] bg-clinic-bg py-10 px-4 flex items-center justify-center">
            <div className={`w-full ${maxWidthClass} mx-auto space-y-5`}>
                <div className="text-center space-y-2">
                    <Link
                        to="/"
                        className="inline-flex items-center gap-2 font-display font-extrabold text-base text-clinic-navy"
                    >
                        <span className="w-8 h-8 rounded-[6px] bg-clinic-navy text-clinic-surface flex items-center justify-center shrink-0">
                            <Hospital size={17} weight="fill" />
                        </span>
                        <span>CLINIC-AI</span>
                    </Link>
                    <p className="text-xs font-semibold text-clinic-cta">
                        Lịch hẹn và hồ sơ khám của bạn
                    </p>
                    <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-clinic-navy">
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
                    Giờ tiếp nhận: 07:30 – 17:30 (Thứ 2 – Thứ 7) · Hotline 1900 6868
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
