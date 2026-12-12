import { useEffect, useState } from 'react'
import { useFormik } from 'formik'
import * as Yup from 'yup'
import { Link, useNavigate } from 'react-router-dom'
import { useDispatch } from 'react-redux'
import { setAuth } from '../../redux/slices/authSlice'
import { AppToast } from '../../components/common/AppNotification'
import { AuthShell } from './LoginPage'
import { CheckCircle, LockKey } from '../../components/common/ClinicIcon'
import { authService } from '../../services/user/AuthService'
import { toFriendlyErrorMessage } from '../../utils/helpers/clientErrorHelper'

const MAX_BIRTH_DATE = new Date()
const OTP_TTL_SECONDS = 300
const OTP_RESEND_COOLDOWN_SECONDS = 60

export default function RegisterPage() {
    const [step, setStep] = useState('details')
    const [submitting, setSubmitting] = useState(false)
    const [resending, setResending] = useState(false)
    const [error, setError] = useState('')
    const [infoMessage, setInfoMessage] = useState('')
    const [pendingEmail, setPendingEmail] = useState('')
    const [otpCode, setOtpCode] = useState('')
    const [expiresIn, setExpiresIn] = useState(OTP_TTL_SECONDS)
    const [cooldown, setCooldown] = useState(0)
    const navigate = useNavigate()
    const dispatch = useDispatch()

    useEffect(() => {
        if (step !== 'otp') return undefined
        const timer = setInterval(() => {
            setExpiresIn((prev) => (prev > 0 ? prev - 1 : 0))
            setCooldown((prev) => (prev > 0 ? prev - 1 : 0))
        }, 1000)
        return () => clearInterval(timer)
    }, [step])

    const formik = useFormik({
        initialValues: {
            fullName: '',
            email: '',
            phone: '',
            birthDate: '',
            gender: '',
            password: '',
            confirmPassword: '',
            accepted: false,
        },
        validationSchema: Yup.object({
            fullName: Yup.string().min(2, 'Họ tên chưa hợp lệ').required('Vui lòng nhập họ và tên'),
            email: Yup.string().email('Địa chỉ email không đúng định dạng').required('Vui lòng nhập địa chỉ Email'),
            phone: Yup.string()
                .trim()
                .matches(/^0\d{9,10}$/, 'Số điện thoại phải gồm 10-11 chữ số và bắt đầu bằng 0')
                .required('Vui lòng nhập số điện thoại'),
            birthDate: Yup.date().max(MAX_BIRTH_DATE, 'Ngày sinh không hợp lệ').required('Vui lòng chọn ngày sinh'),
            gender: Yup.string().required('Vui lòng chọn giới tính'),
            password: Yup.string().min(8, 'Mật khẩu tối thiểu 8 ký tự').required('Vui lòng nhập mật khẩu'),
            confirmPassword: Yup.string()
                .oneOf([Yup.ref('password')], 'Mật khẩu xác nhận không khớp')
                .required('Vui lòng xác nhận mật khẩu'),
            accepted: Yup.boolean().oneOf([true], 'Bạn cần đồng ý với điều khoản sử dụng'),
        }),
        onSubmit: async (values) => {
            setSubmitting(true)
            setError('')
            setInfoMessage('')
            try {
                const genderMap = { male: 'Nam', female: 'Nữ', other: 'Khác' }
                const cleanEmail = values.email.trim().toLowerCase()
                const cleanPhone = values.phone.trim()
                const response = await authService.register({
                    ho_ten: values.fullName.trim(),
                    email: cleanEmail,
                    mat_khau: values.password,
                    so_dien_thoai: cleanPhone,
                    ngay_sinh: values.birthDate,
                    gioi_tinh: genderMap[values.gender] || 'Khác',
                })
                const resData = response?.data?.data || {}
                setPendingEmail(resData.email || cleanEmail)
                setOtpCode('')
                setExpiresIn(Number(resData.expires_in_seconds) || OTP_TTL_SECONDS)
                setCooldown(Number(resData.cooldown_seconds) || OTP_RESEND_COOLDOWN_SECONDS)
                setInfoMessage(
                    resData.message ||
                        response?.data?.message ||
                        'Mã OTP xác thực đã được gửi đến email của bạn.'
                )
                setStep('otp')
            } catch (err) {
                setError(toFriendlyErrorMessage(err, 'Không thể gửi mã OTP đăng ký lúc này. Bạn vui lòng thử lại sau.'))
            } finally {
                setSubmitting(false)
            }
        },
    })

    const handleVerifyOtp = async (event) => {
        event.preventDefault()
        const cleanOtp = otpCode.trim()
        if (!/^\d{6}$/.test(cleanOtp)) {
            setError('Vui lòng nhập đủ 6 chữ số mã OTP.')
            return
        }
        setSubmitting(true)
        setError('')
        try {
            const response = await authService.verifyOtp({
                email: pendingEmail,
                otp_code: cleanOtp,
            })
            const data = response?.data?.data || {}
            const accessToken = data.accessToken || data.access_token || data.token
            if (!accessToken) throw new Error('Backend chưa cấp phiên đăng nhập hợp lệ')
            const userPayload = data.user || {}
            dispatch(
                setAuth({
                    accessToken,
                    refreshToken: data.refreshToken || data.refresh_token || null,
                    role: 'BENH_NHAN',
                    user: {
                        id: data.user_id || userPayload.id,
                        fullName: userPayload.fullName || userPayload.ho_ten || formik.values.fullName.trim(),
                        phone: userPayload.phone || userPayload.so_dien_thoai || formik.values.phone.trim(),
                        email: userPayload.email || pendingEmail,
                        role: 'BENH_NHAN',
                    },
                })
            )
            setStep('success')
            AppToast.success('Kích hoạt tài khoản thành công')
            navigate('/benh-nhan', { replace: true })
        } catch (err) {
            setError(toFriendlyErrorMessage(err, 'Xác thực OTP chưa thành công. Vui lòng kiểm tra lại mã OTP.'))
        } finally {
            setSubmitting(false)
        }
    }

    const handleResendOtp = async () => {
        if (cooldown > 0 || resending) return
        setResending(true)
        setError('')
        try {
            const response = await authService.resendRegisterOtp({ email: pendingEmail })
            const resData = response?.data?.data || {}
            setExpiresIn(Number(resData.expires_in_seconds) || OTP_TTL_SECONDS)
            setCooldown(Number(resData.cooldown_seconds) || OTP_RESEND_COOLDOWN_SECONDS)
            setOtpCode('')
            setInfoMessage(resData.message || 'Đã gửi lại mã OTP mới đến email của bạn.')
            AppToast.success('Đã gửi lại mã OTP xác thực')
        } catch (err) {
            setError(toFriendlyErrorMessage(err, 'Không thể gửi lại mã OTP lúc này. Vui lòng thử lại sau.'))
        } finally {
            setResending(false)
        }
    }

    if (step === 'success') {
        return (
            <AuthShell
                title="Kích hoạt thành công"
                description="Tài khoản bệnh nhân của bạn đã được xác thực qua email và sẵn sàng sử dụng."
                maxWidthClass="max-w-[520px]"
            >
                <div className="text-center py-10">
                    <CheckCircle size={56} weight="fill" className="mx-auto text-clinic-success" />
                    <p className="mt-4 text-sm text-clinic-text-secondary">Đang chuyển đến Cổng Bệnh Nhân...</p>
                </div>
            </AuthShell>
        )
    }

    if (step === 'otp') {
        const minutes = String(Math.floor(expiresIn / 60)).padStart(2, '0')
        const seconds = String(expiresIn % 60).padStart(2, '0')
        return (
            <AuthShell
                title="Xác thực OTP Email"
                description={`Nhập mã OTP 6 chữ số đã gửi đến ${pendingEmail} để kích hoạt tài khoản.`}
                maxWidthClass="max-w-[480px]"
            >
                {infoMessage && (
                    <p className="mb-4 rounded-[8px] border border-clinic-info-border bg-clinic-accent-subtle p-3 text-xs text-clinic-text-secondary leading-5">
                        {infoMessage}
                    </p>
                )}
                {error && (
                    <p
                        role="alert"
                        className="mb-4 rounded-[8px] border border-clinic-danger-border bg-clinic-danger-bg p-3 text-xs text-clinic-danger"
                    >
                        {error}
                    </p>
                )}
                <form onSubmit={handleVerifyOtp} className="space-y-4" noValidate>
                    <div>
                        <label className="auth-label" htmlFor="register-otp-code">Mã OTP (6 chữ số) *</label>
                        <input
                            id="register-otp-code"
                            name="otp_code"
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            value={otpCode}
                            onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            placeholder="Nhập 6 chữ số"
                            className="medpro-input min-h-11 tracking-widest font-mono text-center text-base tabular-nums"
                        />
                        <p className="mt-1.5 text-xs text-clinic-text-secondary tabular-nums">
                            {expiresIn > 0
                                ? `Mã OTP còn hiệu lực trong ${minutes}:${seconds}`
                                : 'Mã OTP đã hết hạn (5 phút). Vui lòng bấm Gửi lại mã OTP.'}
                        </p>
                    </div>
                    <button
                        className="medpro-btn-primary w-full min-h-11 !text-sm"
                        type="submit"
                        disabled={submitting || expiresIn === 0}
                    >
                        {submitting ? 'Đang xác thực...' : 'Xác thực & kích hoạt tài khoản'}
                    </button>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                        <button
                            type="button"
                            disabled={cooldown > 0 || resending}
                            onClick={handleResendOtp}
                            className="font-semibold text-clinic-cta hover:underline disabled:text-clinic-text-muted disabled:no-underline cursor-pointer tabular-nums"
                        >
                            {resending
                                ? 'Đang gửi lại...'
                                : cooldown > 0
                                    ? `Gửi lại mã OTP (${cooldown}s)`
                                    : 'Gửi lại mã OTP'}
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setStep('details')
                                setError('')
                                setInfoMessage('')
                            }}
                            className="font-medium text-clinic-text-secondary hover:text-clinic-navy cursor-pointer"
                        >
                            Sửa thông tin đăng ký
                        </button>
                    </div>
                </form>
            </AuthShell>
        )
    }

    return (
        <AuthShell
            title="Tạo tài khoản bệnh nhân"
            description="Đăng ký và xác thực OTP qua email để đặt lịch và theo dõi hồ sơ khám chữa bệnh."
            maxWidthClass="max-w-[520px]"
        >
            {error && (
                <p
                    role="alert"
                    className="mb-4 rounded-[8px] border border-clinic-danger-border bg-clinic-danger-bg p-3 text-xs text-clinic-danger"
                >
                    {error}
                </p>
            )}
            <form onSubmit={formik.handleSubmit} className="space-y-4" noValidate>
                <div>
                    <label className="auth-label" htmlFor="fullName">Họ và tên *</label>
                    <input
                        className="medpro-input min-h-11"
                        id="fullName"
                        name="fullName"
                        value={formik.values.fullName}
                        onChange={formik.handleChange}
                        onBlur={formik.handleBlur}
                        placeholder="Nguyễn Văn An"
                    />
                    <FieldError formik={formik} name="fullName" />
                </div>
                <div>
                    <label className="auth-label" htmlFor="email">Địa chỉ Email nhận OTP *</label>
                    <input
                        className="medpro-input min-h-11"
                        id="email"
                        name="email"
                        type="email"
                        value={formik.values.email}
                        onChange={formik.handleChange}
                        onBlur={formik.handleBlur}
                        placeholder="nguyenvanan@gmail.com"
                    />
                    <FieldError formik={formik} name="email" />
                </div>
                <div>
                    <label className="auth-label" htmlFor="phone">Số điện thoại *</label>
                    <input
                        className="medpro-input min-h-11 tabular-nums"
                        id="phone"
                        name="phone"
                        type="tel"
                        value={formik.values.phone}
                        onChange={formik.handleChange}
                        onBlur={formik.handleBlur}
                        placeholder="0912345678"
                    />
                    <FieldError formik={formik} name="phone" />
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                        <label className="auth-label" htmlFor="birthDate">Ngày sinh *</label>
                        <input
                            className="medpro-input min-h-11 tabular-nums"
                            id="birthDate"
                            name="birthDate"
                            type="date"
                            value={formik.values.birthDate}
                            onChange={formik.handleChange}
                            onBlur={formik.handleBlur}
                        />
                        <FieldError formik={formik} name="birthDate" />
                    </div>
                    <div>
                        <label className="auth-label" htmlFor="gender">Giới tính *</label>
                        <select
                            className="medpro-input min-h-11"
                            id="gender"
                            name="gender"
                            value={formik.values.gender}
                            onChange={formik.handleChange}
                            onBlur={formik.handleBlur}
                        >
                            <option value="">Chọn giới tính</option>
                            <option value="male">Nam</option>
                            <option value="female">Nữ</option>
                            <option value="other">Khác</option>
                        </select>
                        <FieldError formik={formik} name="gender" />
                    </div>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                        <label className="auth-label" htmlFor="password">Mật khẩu (tối thiểu 8 ký tự) *</label>
                        <input
                            className="medpro-input min-h-11"
                            id="password"
                            name="password"
                            type="password"
                            value={formik.values.password}
                            onChange={formik.handleChange}
                            onBlur={formik.handleBlur}
                        />
                        <FieldError formik={formik} name="password" />
                    </div>
                    <div>
                        <label className="auth-label" htmlFor="confirmPassword">Xác nhận mật khẩu *</label>
                        <input
                            className="medpro-input min-h-11"
                            id="confirmPassword"
                            name="confirmPassword"
                            type="password"
                            value={formik.values.confirmPassword}
                            onChange={formik.handleChange}
                            onBlur={formik.handleBlur}
                        />
                        <FieldError formik={formik} name="confirmPassword" />
                    </div>
                </div>
                <label className="flex items-start gap-2 text-xs leading-5 text-clinic-text-secondary cursor-pointer">
                    <input
                        className="mt-1"
                        type="checkbox"
                        name="accepted"
                        checked={formik.values.accepted}
                        onChange={formik.handleChange}
                    />
                    <span>Tôi đồng ý với Điều khoản sử dụng và Chính sách bảo mật.</span>
                </label>
                <FieldError formik={formik} name="accepted" />
                <button className="medpro-btn-primary w-full min-h-11 !text-sm" type="submit" disabled={submitting}>
                    {submitting ? 'Đang gửi mã OTP...' : 'Đăng ký & nhận mã OTP'}
                </button>
                <p className="text-center text-sm text-clinic-text-secondary">
                    Đã có tài khoản?{' '}
                    <Link className="font-bold text-clinic-cta hover:underline" to="/login">
                        Đăng nhập
                    </Link>
                </p>
                <div className="pt-3 border-t border-clinic-border flex items-center justify-center gap-1.5 text-xs text-clinic-text-muted">
                    <LockKey size={13} weight="bold" className="shrink-0" />
                    <span>Trang đăng ký dành riêng cho Bệnh nhân; tài khoản nhân sự y tế được cấp nội bộ.</span>
                </div>
            </form>
        </AuthShell>
    )
}

function FieldError({ formik, name }) {
    return formik.touched[name] && formik.errors[name] ? (
        <p className="mt-1.5 text-xs text-clinic-danger">{formik.errors[name]}</p>
    ) : null
}
