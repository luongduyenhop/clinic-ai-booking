import { useRef } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, WarningCircle } from '../../common/ClinicIcon'

const FIELD_ORDER = ['guestFullName', 'guestPhone', 'guestDob', 'reason', 'accepted']

function FieldError({ formik, name }) {
    if (!formik.touched[name] || !formik.errors[name]) return null
    return (
        <p id={`${name}-error`} className="mt-1.5 text-caption text-clinic-danger">
            {formik.errors[name]}
        </p>
    )
}

function fieldA11y(formik, name) {
    const invalid = Boolean(formik.touched[name] && formik.errors[name])
    return {
        'aria-invalid': invalid || undefined,
        'aria-describedby': invalid ? `${name}-error` : undefined,
    }
}

export default function PatientInfoStep({
    formik,
    user,
    contactPhone = '',
    familyMembers = [],
    isAuthenticated,
    loading = false,
    error = '',
    onBack = () => {},
    onBeforeLogin = () => {},
}) {
    const formRef = useRef(null)
    const displayName = user?.fullName || user?.ho_ten || user?.email || 'Bệnh nhân'
    const resolvedPhone = contactPhone || user?.so_dien_thoai || user?.phone || ''
    const hasFamilySelection = Boolean(isAuthenticated && formik.values.familyMemberId)

    const handleFormSubmit = async (event) => {
        event.preventDefault()
        const errors = await formik.validateForm()
        const errorKeys = Object.keys(errors || {})
        if (errorKeys.length > 0) {
            const touchedMap = errorKeys.reduce((acc, key) => ({ ...acc, [key]: true }), {})
            await formik.setTouched({ ...formik.touched, ...touchedMap }, false)
            const firstKey = FIELD_ORDER.find((key) => errors[key]) || errorKeys[0]
            const target = formRef.current?.querySelector(`[name="${firstKey}"]`)
            if (target) {
                target.focus()
                target.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
            }
            return
        }
        await formik.handleSubmit(event)
    }

    return (
        <form ref={formRef} onSubmit={handleFormSubmit} className="space-y-6" noValidate>
            <div>
                <h2 className="booking-title">Thông tin người khám</h2>
                <p className="booking-description">
                    {isAuthenticated
                        ? 'Lịch được đặt cho tài khoản bạn đang đăng nhập.'
                        : 'Chỉ cần họ tên và số điện thoại, không cần tạo tài khoản.'}
                </p>
            </div>

            {isAuthenticated ? (
                <div className="space-y-4 border-y border-clinic-border py-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                            <p className="text-body text-clinic-text-secondary">
                                Tài khoản đặt lịch:{' '}
                                <span className="font-medium text-clinic-text">
                                    {displayName}
                                </span>
                            </p>
                            <p className="text-body text-clinic-text-secondary">
                                SĐT nhận thông báo:{' '}
                                <span className="font-medium text-clinic-text tabular-nums">
                                    {resolvedPhone || 'Chưa cập nhật SĐT'}
                                </span>
                            </p>
                        </div>
                        <Link to="/benh-nhan/ho-so" className="text-label text-clinic-accent hover:text-clinic-accent-hover hover:underline">
                            Cập nhật hồ sơ
                        </Link>
                    </div>
                    {Array.isArray(familyMembers) && familyMembers.length > 0 && (
                        <div>
                            <label htmlFor="booking-family-member" className="medpro-label">
                                Đặt lịch cho
                            </label>
                            <select
                                id="booking-family-member"
                                name="familyMemberId"
                                className="medpro-input"
                                value={formik.values.familyMemberId || ''}
                                onChange={formik.handleChange}
                                onBlur={formik.handleBlur}
                            >
                                <option value="">Bản thân ({displayName})</option>
                                {familyMembers.map((member) => (
                                    <option key={member.id} value={String(member.id)}>
                                        {member.ho_ten}{member.quan_he ? ` (${member.quan_he})` : ''}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}
                </div>
            ) : (
                <div className="space-y-5">
                    <p className="text-body text-clinic-text-secondary">
                        Đã có tài khoản?{' '}
                        <Link
                            to="/login?redirect=%2Fdat-lich%3Fstep%3D3"
                            state={{ from: { pathname: '/dat-lich', search: '?step=3' } }}
                            onClick={() => onBeforeLogin?.()}
                            className="text-clinic-accent hover:text-clinic-accent-hover hover:underline"
                        >
                            Đăng nhập để điền sẵn thông tin
                        </Link>
                    </p>

                    <div className="grid gap-5 sm:grid-cols-2">
                        <div>
                            <label htmlFor="guestFullName" className="medpro-label">
                                Họ và tên <span className="text-clinic-danger" aria-hidden="true">*</span>
                            </label>
                            <input
                                id="guestFullName"
                                type="text"
                                name="guestFullName"
                                autoComplete="name"
                                className="medpro-input"
                                value={formik.values.guestFullName || ''}
                                onChange={formik.handleChange}
                                onBlur={formik.handleBlur}
                                placeholder="Nguyễn Văn A"
                                {...fieldA11y(formik, 'guestFullName')}
                            />
                            <FieldError formik={formik} name="guestFullName" />
                        </div>

                        <div>
                            <label htmlFor="guestPhone" className="medpro-label">
                                Số điện thoại <span className="text-clinic-danger" aria-hidden="true">*</span>
                            </label>
                            <input
                                id="guestPhone"
                                type="tel"
                                name="guestPhone"
                                inputMode="numeric"
                                autoComplete="tel"
                                maxLength={10}
                                className="medpro-input tabular-nums"
                                value={formik.values.guestPhone || ''}
                                onChange={formik.handleChange}
                                onBlur={formik.handleBlur}
                                placeholder="0912345678"
                                {...fieldA11y(formik, 'guestPhone')}
                            />
                            <FieldError formik={formik} name="guestPhone" />
                        </div>

                        <div>
                            <label htmlFor="guestDob" className="medpro-label">
                                Ngày sinh <span className="font-normal text-clinic-text-muted">(không bắt buộc)</span>
                            </label>
                            <input
                                id="guestDob"
                                type="date"
                                name="guestDob"
                                className="medpro-input tabular-nums"
                                value={formik.values.guestDob || ''}
                                onChange={formik.handleChange}
                                onBlur={formik.handleBlur}
                                {...fieldA11y(formik, 'guestDob')}
                            />
                            <FieldError formik={formik} name="guestDob" />
                        </div>

                        <div>
                            <label htmlFor="guestGender" className="medpro-label">
                                Giới tính
                            </label>
                            <select
                                id="guestGender"
                                name="guestGender"
                                className="medpro-input"
                                value={formik.values.guestGender || 'Khác'}
                                onChange={formik.handleChange}
                                onBlur={formik.handleBlur}
                            >
                                <option value="Nam">Nam</option>
                                <option value="Nữ">Nữ</option>
                                <option value="Khác">Khác</option>
                            </select>
                        </div>
                    </div>
                </div>
            )}

            <div>
                <label htmlFor="booking-reason" className="medpro-label">
                    Triệu chứng hoặc lý do khám <span className="font-normal text-clinic-text-muted">(không bắt buộc)</span>
                </label>
                <textarea
                    id="booking-reason"
                    name="reason"
                    rows={4}
                    className="medpro-input"
                    value={formik.values.reason}
                    onChange={formik.handleChange}
                    onBlur={formik.handleBlur}
                    placeholder="Ví dụ: ho kéo dài 1 tuần, sốt nhẹ về chiều"
                    aria-describedby="booking-reason-hint"
                />
                <p id="booking-reason-hint" className="mt-1.5 text-caption text-clinic-text-muted">
                    Bác sĩ sẽ đọc trước khi bạn vào phòng khám.
                </p>
                <FieldError formik={formik} name="reason" />
            </div>

            <div>
                <label className="flex items-start gap-3 text-body text-clinic-text-secondary cursor-pointer">
                    <input
                        type="checkbox"
                        name="accepted"
                        checked={formik.values.accepted}
                        onChange={formik.handleChange}
                        className="mt-1 w-4 h-4 shrink-0 accent-clinic-accent"
                        {...fieldA11y(formik, 'accepted')}
                    />
                    <span>
                        {hasFamilySelection
                            ? 'Tôi xác nhận đặt lịch hộ người thân đã chọn và đồng ý với chính sách bảo mật hồ sơ y tế.'
                            : isAuthenticated
                              ? 'Tôi đặt lịch cho chính mình và đồng ý với chính sách bảo mật hồ sơ y tế.'
                              : 'Số điện thoại trên là đúng và tôi đồng ý với chính sách bảo mật hồ sơ y tế.'}
                    </span>
                </label>
                <FieldError formik={formik} name="accepted" />
            </div>

            {error && (
                <p role="alert" className="clinic-callout clinic-callout-danger">
                    <WarningCircle size={18} weight="regular" className="shrink-0 mt-0.5" />
                    <span>{error}</span>
                </p>
            )}

            <div className="flex flex-col-reverse gap-3 border-t border-clinic-border pt-5 sm:flex-row sm:justify-between">
                <button type="button" className="medpro-btn-secondary w-full sm:w-auto" onClick={onBack}>
                    <ArrowLeft size={16} weight="regular" />
                    <span>Quay lại</span>
                </button>
                <button
                    type="submit"
                    className="medpro-btn-primary w-full sm:w-auto"
                    disabled={loading}
                    aria-busy={loading || undefined}
                >
                    {loading ? 'Đang đặt lịch...' : 'Xác nhận đặt lịch'}
                </button>
            </div>
        </form>
    )
}
