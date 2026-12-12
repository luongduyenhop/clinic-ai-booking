import { useCallback, useEffect, useState } from 'react'
import { AppToast } from '../common/AppNotification'
import { adminService } from '../../services/admin/AdminService'
import { medicalCatalogService } from '../../services/user/MedicalCatalogService'
import { useEscapeClose } from '../../hooks/useEscapeClose'
import { ArrowsClockwise, Plus, X } from '../common/ClinicIcon'

const EMPTY_FORM = {
    ma_nhan_vien: '',
    ho_ten: '',
    email: '',
    so_dien_thoai: '',
    chuc_danh: '',
    loai_nhan_vien: 'LE_TAN',
}

const STAFF_TYPES = [
    { value: 'LE_TAN', label: 'Lễ tân' },
    { value: 'THU_NGAN', label: 'Thu ngân' },
    { value: 'KY_THUAT_VIEN', label: 'Kỹ thuật viên' },
]

const EMPTY_DOCTOR_FORM = {
    ho_ten: '',
    email: '',
    so_dien_thoai: '',
    mat_khau: '',
    chuyen_khoa_id: '',
    hoc_vi: 'BS',
    chung_chi_hanh_nghe: '',
    ngay_cap: '',
    ngay_het_han: '',
    pham_vi_chuyen_mon: '',
    trang_thai_giay_phep: 'ACTIVE',
    nam_kinh_nghiem: 0,
}

const LICENSE_STATUS_META = {
    ACTIVE: { label: 'Đủ điều kiện', className: 'medpro-badge-success' },
    EXPIRING_SOON: { label: 'Sắp hết hạn', className: 'medpro-badge-warning' },
    EXPIRED: { label: 'Hết hạn', className: 'medpro-badge-danger' },
    SUSPENDED: { label: 'Đình chỉ', className: 'medpro-badge-danger' },
}

const ROLE_LABELS = {
    bac_si: 'Bác sĩ',
    le_tan: 'Lễ tân',
    thu_ngan: 'Thu ngân',
    ky_thuat_vien: 'Kỹ thuật viên',
    admin: 'Quản trị viên',
}

const typeLabel = (value) => STAFF_TYPES.find((item) => item.value === value)?.label || value

function formatRoleLabel(role) {
    if (!role) return ''
    return ROLE_LABELS[String(role).trim().toLowerCase()] || role
}

function formatDateVn(iso) {
    if (!iso) return 'Chưa có hạn'
    const match = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (!match) return String(iso)
    return `${match[3]}/${match[2]}/${match[1]}`
}

function shouldShowSubtitleDegree(fullName, degree) {
    const cleanDegree = String(degree || '').trim()
    if (!cleanDegree) return false
    return !String(fullName || '').toLowerCase().includes(cleanDegree.toLowerCase())
}

export default function AdminStaffManagementTab() {
    const [staff, setStaff] = useState([])
    const [doctors, setDoctors] = useState([])
    const [form, setForm] = useState(EMPTY_FORM)
    const [editingId, setEditingId] = useState(null)
    const [staffModalOpen, setStaffModalOpen] = useState(false)
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')
    const [editingDoctor, setEditingDoctor] = useState(null)
    const [doctorLicense, setDoctorLicense] = useState({})
    const [savingLicense, setSavingLicense] = useState(false)
    const [specialties, setSpecialties] = useState([])
    const [showDoctorForm, setShowDoctorForm] = useState(false)
    const [doctorForm, setDoctorForm] = useState(EMPTY_DOCTOR_FORM)
    const [creatingDoctor, setCreatingDoctor] = useState(false)
    const [passwordModal, setPasswordModal] = useState(null)
    const [passwordInput, setPasswordInput] = useState('')
    const [savingPassword, setSavingPassword] = useState(false)

    const closeTopModal = useCallback(() => {
        if (passwordModal) {
            setPasswordModal(null)
            setPasswordInput('')
            return
        }
        if (editingDoctor) {
            setEditingDoctor(null)
            return
        }
        if (showDoctorForm) {
            setShowDoctorForm(false)
            return
        }
        if (staffModalOpen) {
            setStaffModalOpen(false)
            setEditingId(null)
            setForm(EMPTY_FORM)
        }
    }, [passwordModal, editingDoctor, showDoctorForm, staffModalOpen])

    useEscapeClose(Boolean(passwordModal || editingDoctor || showDoctorForm || staffModalOpen), closeTopModal)

    const loadStaff = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
            const [staffResult, doctorResult, specialtyResult] = await Promise.all([
                adminService.getStaffAdmin(),
                adminService.getDoctorsAdmin(),
                medicalCatalogService.getSpecialties().catch(() => []),
            ])
            setStaff(Array.isArray(staffResult) ? staffResult : [])
            setDoctors(Array.isArray(doctorResult) ? doctorResult : [])
            setSpecialties(Array.isArray(specialtyResult) ? specialtyResult : [])
        } catch (loadError) {
            setError(loadError?.response?.data?.message || 'Không tải được danh sách nhân sự.')
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        loadStaff()
    }, [loadStaff])

    const openCreateStaffModal = () => {
        setEditingId(null)
        setForm(EMPTY_FORM)
        setStaffModalOpen(true)
    }

    const startEdit = (employee) => {
        setEditingId(employee.id)
        setForm({
            ma_nhan_vien: employee.ma_nhan_vien || '',
            ho_ten: employee.ho_ten || '',
            email: employee.email || '',
            so_dien_thoai: employee.so_dien_thoai || '',
            chuc_danh: employee.chuc_danh || '',
            loai_nhan_vien: employee.loai_nhan_vien || 'LE_TAN',
        })
        setStaffModalOpen(true)
    }

    const closeStaffModal = () => {
        setStaffModalOpen(false)
        setEditingId(null)
        setForm(EMPTY_FORM)
    }

    const handleSubmit = async (event) => {
        event.preventDefault()
        setSaving(true)
        try {
            const payload = {
                ...form,
                email: form.email.trim() || null,
                so_dien_thoai: form.so_dien_thoai.trim() || null,
            }
            if (editingId) {
                const { ma_nhan_vien: _immutableCode, ...changes } = payload
                await adminService.updateStaffAdmin(editingId, changes)
                AppToast.success('Đã cập nhật hồ sơ nhân sự.')
            } else {
                await adminService.createStaffAdmin(payload)
                AppToast.success('Đã tạo hồ sơ nhân sự.')
            }
            closeStaffModal()
            await loadStaff()
        } catch (saveError) {
            AppToast.error(saveError?.response?.data?.message || 'Không lưu được hồ sơ nhân sự.')
        } finally {
            setSaving(false)
        }
    }

    const toggleActive = async (employee) => {
        try {
            await adminService.updateStaffAdmin(employee.id, { is_active: !employee.is_active })
            AppToast.success(employee.is_active ? 'Đã ngừng hoạt động hồ sơ nhân sự.' : 'Đã kích hoạt hồ sơ nhân sự.')
            await loadStaff()
        } catch (toggleError) {
            AppToast.error(toggleError?.response?.data?.message || 'Không cập nhật được trạng thái hồ sơ.')
        }
    }

    const accountAction = async (person, accountId, active) => {
        if (!accountId) {
            setPasswordInput('')
            setPasswordModal({ mode: 'create', person, accountId: null })
            return
        }
        try {
            if (active) {
                await adminService.updateAccountStatusAdmin(accountId, false)
                AppToast.success('Đã khóa tài khoản và thu hồi phiên hiện tại.')
            } else {
                await adminService.updateAccountStatusAdmin(accountId, true)
                AppToast.success('Đã mở khóa tài khoản.')
            }
            await loadStaff()
        } catch (actionError) {
            AppToast.error(actionError?.response?.data?.message || 'Không cập nhật được tài khoản.')
        }
    }

    const openResetPasswordModal = (person, accountId) => {
        setPasswordInput('')
        setPasswordModal({ mode: 'reset', person, accountId })
    }

    const handlePasswordSubmit = async (event) => {
        event.preventDefault()
        if (!passwordModal) return
        setSavingPassword(true)
        try {
            if (passwordModal.mode === 'create') {
                await adminService.createStaffAccountAdmin(passwordModal.person.id, passwordInput)
                AppToast.success('Đã tạo tài khoản đăng nhập.')
                await loadStaff()
            } else {
                await adminService.resetAccountPasswordAdmin(passwordModal.accountId, passwordInput)
                AppToast.success('Đã đổi mật khẩu và thu hồi phiên đăng nhập cũ.')
            }
            setPasswordModal(null)
            setPasswordInput('')
        } catch (actionError) {
            AppToast.error(actionError?.response?.data?.message || 'Không cập nhật được mật khẩu.')
        } finally {
            setSavingPassword(false)
        }
    }

    const saveDoctorLicense = async (event) => {
        event.preventDefault()
        setSavingLicense(true)
        try {
            const payload = {
                ...doctorLicense,
                ngay_cap: doctorLicense.ngay_cap || null,
                ngay_het_han: doctorLicense.ngay_het_han || null,
                pham_vi_chuyen_mon: String(doctorLicense.pham_vi_chuyen_mon || '')
                    .split(',')
                    .map((scope) => scope.trim())
                    .filter(Boolean),
            }
            await adminService.updateDoctorAdmin(editingDoctor.id, payload)
            AppToast.success('Đã cập nhật CCHN và hồ sơ chuyên môn bác sĩ.')
            setEditingDoctor(null)
            await loadStaff()
        } catch (saveError) {
            AppToast.error(saveError?.response?.data?.message || 'Không lưu được hồ sơ bác sĩ.')
        } finally {
            setSavingLicense(false)
        }
    }

    const createDoctor = async (event) => {
        event.preventDefault()
        setCreatingDoctor(true)
        try {
            const payload = {
                ...doctorForm,
                chuyen_khoa_id: Number(doctorForm.chuyen_khoa_id),
                ngay_cap: doctorForm.ngay_cap || null,
                ngay_het_han: doctorForm.ngay_het_han || null,
                nam_kinh_nghiem: Number(doctorForm.nam_kinh_nghiem || 0),
                pham_vi_chuyen_mon: String(doctorForm.pham_vi_chuyen_mon || '')
                    .split(',')
                    .map((scope) => scope.trim())
                    .filter(Boolean),
            }
            await adminService.createDoctorAdmin(payload)
            AppToast.success('Đã tạo hồ sơ bác sĩ, CCHN và tài khoản trong hệ thống.')
            setDoctorForm(EMPTY_DOCTOR_FORM)
            setShowDoctorForm(false)
            await loadStaff()
        } catch (createError) {
            AppToast.error(createError?.response?.data?.message || 'Không tạo được hồ sơ bác sĩ.')
        } finally {
            setCreatingDoctor(false)
        }
    }

    return (
        <div className="space-y-4">
            <section className="medpro-card overflow-hidden">
                <div className="px-4 py-3 border-b border-clinic-border flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <h2 className="text-subheading text-clinic-text tabular-nums">
                            Bác sĩ và chứng chỉ hành nghề ({doctors.length})
                        </h2>
                        <p className="text-xs text-clinic-text-secondary mt-0.5">
                            Theo dõi chuyên khoa phụ trách, hiệu lực CCHN và tài khoản khám bệnh
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={loadStaff}
                            disabled={loading}
                            className="medpro-btn-outline h-8 px-3 text-xs"
                        >
                            <ArrowsClockwise size={14} weight="regular" className={loading ? 'animate-spin' : ''} />
                            <span>Làm mới</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setDoctorForm(EMPTY_DOCTOR_FORM)
                                setShowDoctorForm(true)
                            }}
                            className="medpro-btn-primary h-8 px-3 text-xs"
                        >
                            <Plus size={14} weight="regular" />
                            <span>Thêm bác sĩ</span>
                        </button>
                    </div>
                </div>

                {error && (
                    <div role="alert" className="mx-4 mt-3 rounded-md bg-clinic-danger-bg border border-clinic-danger-border p-3 text-xs font-medium text-clinic-danger">
                        {error}
                    </div>
                )}

                <div className="overflow-x-auto">
                    <table className="medpro-table w-full [&_th]:!px-2.5 [&_td]:!px-2.5 text-xs tabular-nums">
                        <thead>
                            <tr>
                                <th>Bác sĩ</th>
                                <th>Chuyên khoa</th>
                                <th className="whitespace-nowrap">Số CCHN</th>
                                <th className="whitespace-nowrap">Hiệu lực CCHN</th>
                                <th>Tài khoản</th>
                                <th className="text-right whitespace-nowrap">Thao tác</th>
                            </tr>
                        </thead>
                        <tbody>
                            {loading ? (
                                <tr>
                                    <td colSpan={6} className="py-8 text-center text-clinic-text-muted">
                                        Đang tải hồ sơ bác sĩ...
                                    </td>
                                </tr>
                            ) : doctors.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="py-8 text-center text-clinic-text-muted">
                                        Chưa có hồ sơ bác sĩ trong hệ thống.
                                    </td>
                                </tr>
                            ) : (
                                doctors.map((doctor) => {
                                    const statusMeta = LICENSE_STATUS_META[doctor.trang_thai_giay_phep] || {
                                        label: doctor.trang_thai_giay_phep || 'Chưa cập nhật',
                                        className: 'medpro-badge-neutral',
                                    }
                                    const showDegree = shouldShowSubtitleDegree(doctor.ho_ten, doctor.hoc_vi)
                                    const roleText = formatRoleLabel(doctor.account_role)
                                    return (
                                        <tr key={doctor.id}>
                                            <td className="font-semibold text-clinic-navy whitespace-nowrap">
                                                <div>{doctor.ho_ten}</div>
                                                {showDegree && (
                                                    <div className="text-xs text-clinic-text-muted font-normal mt-0.5">
                                                        {doctor.hoc_vi}
                                                    </div>
                                                )}
                                            </td>
                                            <td className="text-clinic-text">
                                                {doctor.ten_chuyen_khoa || '—'}
                                            </td>
                                            <td className="font-mono text-clinic-navy whitespace-nowrap">
                                                {doctor.chung_chi_hanh_nghe || '—'}
                                            </td>
                                            <td className="whitespace-nowrap">
                                                <span className={statusMeta.className}>{statusMeta.label}</span>
                                                <div className="text-xs text-clinic-text-secondary mt-0.5">
                                                    {doctor.ngay_het_han ? `Đến ${formatDateVn(doctor.ngay_het_han)}` : 'Chưa có hạn'}
                                                </div>
                                            </td>
                                            <td className="whitespace-nowrap">
                                                {doctor.account_id ? (
                                                    <>
                                                        <div className={doctor.account_active ? 'text-clinic-text font-medium' : 'text-clinic-danger font-medium'}>
                                                            {doctor.account_active ? 'Hoạt động' : 'Đã khóa'}
                                                        </div>
                                                        {roleText && (
                                                            <div className="text-xs text-clinic-text-muted mt-0.5">
                                                                {roleText}
                                                            </div>
                                                        )}
                                                    </>
                                                ) : (
                                                    <span className="text-clinic-text-muted">Chưa cấp</span>
                                                )}
                                            </td>
                                            <td className="whitespace-nowrap text-right">
                                                <div className="inline-flex items-center justify-end gap-2.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setEditingDoctor(doctor)
                                                            setDoctorLicense({
                                                                chung_chi_hanh_nghe: doctor.chung_chi_hanh_nghe || '',
                                                                ngay_cap: doctor.ngay_cap || '',
                                                                ngay_het_han: doctor.ngay_het_han || '',
                                                                trang_thai_giay_phep: doctor.trang_thai_giay_phep || 'ACTIVE',
                                                                pham_vi_chuyen_mon: (doctor.pham_vi_chuyen_mon || []).join(', '),
                                                                is_active: doctor.is_active,
                                                            })
                                                        }}
                                                        className="text-xs font-medium text-clinic-accent-hover hover:underline cursor-pointer"
                                                    >
                                                        Sửa CCHN
                                                    </button>
                                                    {doctor.account_id && (
                                                        <button
                                                            type="button"
                                                            onClick={() => accountAction(doctor, doctor.account_id, doctor.account_active)}
                                                            className="text-xs font-medium text-clinic-warning hover:underline cursor-pointer"
                                                        >
                                                            {doctor.account_active ? 'Khóa TK' : 'Mở TK'}
                                                        </button>
                                                    )}
                                                    {doctor.account_id && (
                                                        <button
                                                            type="button"
                                                            onClick={() => openResetPasswordModal(doctor, doctor.account_id)}
                                                            className="text-xs font-medium text-clinic-text-secondary hover:text-clinic-navy hover:underline cursor-pointer"
                                                        >
                                                            Đặt lại MK
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    )
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </section>

            <section className="medpro-card overflow-hidden">
                <div className="px-4 py-3 border-b border-clinic-border flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <h2 className="text-subheading text-clinic-text tabular-nums">
                            Nhân viên vận hành ({staff.length})
                        </h2>
                        <p className="text-xs text-clinic-text-secondary mt-0.5">
                            Quản lý lễ tân, thu ngân, kỹ thuật viên và tài khoản đăng nhập hệ thống
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={openCreateStaffModal}
                        className="medpro-btn-primary h-8 px-3 text-xs"
                    >
                        <Plus size={14} weight="regular" />
                        <span>Thêm nhân viên</span>
                    </button>
                </div>

                <div className="overflow-x-auto">
                    <table className="medpro-table w-full [&_th]:!px-3 [&_td]:!px-3 text-xs tabular-nums">
                        <thead>
                            <tr>
                                <th className="whitespace-nowrap">Mã NV</th>
                                <th>Họ tên</th>
                                <th>Loại nhân sự</th>
                                <th>Tài khoản</th>
                                <th>Trạng thái hồ sơ</th>
                                <th className="text-right whitespace-nowrap">Thao tác</th>
                            </tr>
                        </thead>
                        <tbody>
                            {loading ? (
                                <tr>
                                    <td colSpan={6} className="py-8 text-center text-clinic-text-muted">
                                        Đang tải hồ sơ nhân sự...
                                    </td>
                                </tr>
                            ) : staff.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="py-8 text-center text-clinic-text-muted">
                                        Chưa có hồ sơ nhân viên vận hành. Bấm Thêm nhân viên để khởi tạo.
                                    </td>
                                </tr>
                            ) : (
                                staff.map((employee) => {
                                    const roleText = formatRoleLabel(employee.account_role)
                                    return (
                                        <tr key={employee.id}>
                                            <td className="font-mono font-semibold text-clinic-accent-hover whitespace-nowrap">
                                                {employee.ma_nhan_vien}
                                            </td>
                                            <td className="font-semibold text-clinic-navy whitespace-nowrap">
                                                {employee.ho_ten}
                                            </td>
                                            <td className="whitespace-nowrap">{typeLabel(employee.loai_nhan_vien)}</td>
                                            <td className="whitespace-nowrap">
                                                {employee.account_id ? (
                                                    <span>
                                                        {roleText ? `${roleText} · ` : ''}
                                                        {employee.account_active ? 'Hoạt động' : 'Đã khóa'}
                                                    </span>
                                                ) : (
                                                    <span className="text-clinic-text-muted">Chưa cấp</span>
                                                )}
                                            </td>
                                            <td className="whitespace-nowrap">
                                                <span className={employee.is_active ? 'medpro-badge-success' : 'medpro-badge-neutral'}>
                                                    {employee.is_active ? 'Đang hoạt động' : 'Ngừng hoạt động'}
                                                </span>
                                            </td>
                                            <td className="whitespace-nowrap text-right">
                                                <div className="inline-flex items-center justify-end gap-3">
                                                    <button
                                                        type="button"
                                                        onClick={() => startEdit(employee)}
                                                        className="text-xs font-medium text-clinic-accent-hover hover:underline cursor-pointer"
                                                    >
                                                        Sửa
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => toggleActive(employee)}
                                                        className="text-xs font-medium text-clinic-warning hover:underline cursor-pointer"
                                                    >
                                                        {employee.is_active ? 'Ngừng' : 'Kích hoạt'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => accountAction(employee, employee.account_id, employee.account_active)}
                                                        className="text-xs font-medium text-clinic-navy hover:underline cursor-pointer"
                                                    >
                                                        {employee.account_id ? (employee.account_active ? 'Khóa TK' : 'Mở TK') : 'Tạo TK'}
                                                    </button>
                                                    {employee.account_id && (
                                                        <button
                                                            type="button"
                                                            onClick={() => openResetPasswordModal(employee, employee.account_id)}
                                                            className="text-xs font-medium text-clinic-text-secondary hover:text-clinic-navy hover:underline cursor-pointer"
                                                        >
                                                            Đặt lại MK
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    )
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </section>

            {staffModalOpen && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-label={editingId ? 'Cập nhật hồ sơ nhân viên' : 'Thêm nhân viên mới'}
                    className="fixed inset-0 z-50 clinic-overlay flex items-center justify-center p-4"
                >
                    <div className="bg-clinic-surface rounded-lg border border-clinic-border shadow-md max-w-lg w-full overflow-hidden">
                        <div className="px-4 py-3 border-b border-clinic-border flex items-center justify-between gap-2">
                            <div>
                                <h3 className="text-subheading text-clinic-text">
                                    {editingId ? 'Cập nhật hồ sơ nhân viên' : 'Thêm nhân viên mới'}
                                </h3>
                                <p className="text-xs text-clinic-text-secondary mt-0.5">
                                    Tài khoản đăng nhập và phân quyền được cấu hình sau khi lưu hồ sơ
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={closeStaffModal}
                                aria-label="Đóng biểu mẫu nhân viên"
                                className="p-1 rounded-md text-clinic-text-muted hover:text-clinic-navy hover:bg-clinic-surface-subtle cursor-pointer"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={handleSubmit} className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                            <label className="block">
                                <span className="medpro-label">Mã nhân viên *</span>
                                <input
                                    required
                                    minLength={2}
                                    maxLength={50}
                                    pattern="[A-Za-z0-9_-]+"
                                    className="medpro-input font-mono"
                                    value={form.ma_nhan_vien}
                                    disabled={Boolean(editingId)}
                                    placeholder="Ví dụ: LT_001"
                                    onChange={(e) => setForm({ ...form, ma_nhan_vien: e.target.value })}
                                />
                            </label>
                            <label className="block">
                                <span className="medpro-label">Loại nhân sự *</span>
                                <select
                                    className="medpro-input !py-1.5 h-9 text-xs font-medium truncate"
                                    value={form.loai_nhan_vien}
                                    onChange={(e) => setForm({ ...form, loai_nhan_vien: e.target.value })}
                                >
                                    {STAFF_TYPES.map((item) => (
                                        <option key={item.value} value={item.value}>
                                            {item.label}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label className="block sm:col-span-2">
                                <span className="medpro-label">Họ tên *</span>
                                <input
                                    required
                                    minLength={2}
                                    maxLength={150}
                                    className="medpro-input"
                                    value={form.ho_ten}
                                    onChange={(e) => setForm({ ...form, ho_ten: e.target.value })}
                                />
                            </label>
                            <label className="block sm:col-span-2">
                                <span className="medpro-label">Chức danh *</span>
                                <input
                                    required
                                    minLength={2}
                                    maxLength={50}
                                    className="medpro-input"
                                    placeholder="Ví dụ: Lễ tân tiếp đón"
                                    value={form.chuc_danh}
                                    onChange={(e) => setForm({ ...form, chuc_danh: e.target.value })}
                                />
                            </label>
                            <label className="block">
                                <span className="medpro-label">Email</span>
                                <input
                                    type="email"
                                    className="medpro-input"
                                    value={form.email}
                                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                                />
                            </label>
                            <label className="block">
                                <span className="medpro-label">Số điện thoại</span>
                                <input
                                    type="tel"
                                    inputMode="numeric"
                                    pattern="[0-9]{10,11}"
                                    className="medpro-input tabular-nums"
                                    value={form.so_dien_thoai}
                                    onChange={(e) => setForm({ ...form, so_dien_thoai: e.target.value })}
                                    placeholder="10-11 chữ số"
                                />
                            </label>
                            <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-clinic-border">
                                <button type="button" onClick={closeStaffModal} className="medpro-btn-outline h-9 px-3.5 text-xs">
                                    Hủy
                                </button>
                                <button type="submit" disabled={saving} className="medpro-btn-primary h-9 px-4 text-xs">
                                    {saving ? 'Đang lưu...' : editingId ? 'Lưu thay đổi' : 'Thêm nhân viên'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {showDoctorForm && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-label="Thêm hồ sơ bác sĩ và chứng chỉ hành nghề"
                    className="fixed inset-0 z-50 clinic-overlay flex items-center justify-center p-4"
                >
                    <div className="bg-clinic-surface rounded-lg border border-clinic-border shadow-md max-w-2xl w-full max-h-[90vh] overflow-y-auto">
                        <div className="px-4 py-3 border-b border-clinic-border flex items-center justify-between gap-2 sticky top-0 bg-clinic-surface z-10">
                            <div>
                                <h3 className="text-subheading text-clinic-text">
                                    Thêm hồ sơ bác sĩ và CCHN
                                </h3>
                                <p className="text-xs text-clinic-text-secondary mt-0.5">
                                    Khởi tạo đồng thời hồ sơ bác sĩ, thông tin CCHN và tài khoản đăng nhập
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowDoctorForm(false)}
                                aria-label="Đóng biểu mẫu bác sĩ"
                                className="p-1 rounded-md text-clinic-text-muted hover:text-clinic-navy hover:bg-clinic-surface-subtle cursor-pointer"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={createDoctor} className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                            <label className="block">
                                <span className="medpro-label">Họ tên *</span>
                                <input
                                    required
                                    minLength={2}
                                    className="medpro-input"
                                    value={doctorForm.ho_ten}
                                    onChange={(e) => setDoctorForm({ ...doctorForm, ho_ten: e.target.value })}
                                />
                            </label>
                            <label className="block">
                                <span className="medpro-label">Email đăng nhập *</span>
                                <input
                                    required
                                    type="email"
                                    className="medpro-input"
                                    value={doctorForm.email}
                                    onChange={(e) => setDoctorForm({ ...doctorForm, email: e.target.value })}
                                />
                            </label>
                            <label className="block">
                                <span className="medpro-label">Số điện thoại *</span>
                                <input
                                    required
                                    type="tel"
                                    pattern="[0-9]{10,11}"
                                    className="medpro-input tabular-nums"
                                    value={doctorForm.so_dien_thoai}
                                    onChange={(e) => setDoctorForm({ ...doctorForm, so_dien_thoai: e.target.value })}
                                />
                            </label>
                            <label className="block">
                                <span className="medpro-label">Mật khẩu ban đầu *</span>
                                <input
                                    required
                                    type="password"
                                    minLength={8}
                                    maxLength={72}
                                    className="medpro-input"
                                    value={doctorForm.mat_khau}
                                    onChange={(e) => setDoctorForm({ ...doctorForm, mat_khau: e.target.value })}
                                />
                            </label>
                            <label className="block">
                                <span className="medpro-label">Chuyên khoa *</span>
                                <select
                                    required
                                    className="medpro-input !py-1.5 h-9 text-xs font-medium truncate"
                                    value={doctorForm.chuyen_khoa_id}
                                    onChange={(e) => setDoctorForm({ ...doctorForm, chuyen_khoa_id: e.target.value })}
                                >
                                    <option value="">Chọn chuyên khoa</option>
                                    {specialties.map((item) => (
                                        <option key={item.realId} value={item.realId}>
                                            {item.name}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label className="block">
                                <span className="medpro-label">Học vị</span>
                                <input
                                    className="medpro-input"
                                    value={doctorForm.hoc_vi}
                                    onChange={(e) => setDoctorForm({ ...doctorForm, hoc_vi: e.target.value })}
                                />
                            </label>
                            <label className="block">
                                <span className="medpro-label">Số CCHN *</span>
                                <input
                                    required
                                    minLength={2}
                                    className="medpro-input font-mono"
                                    value={doctorForm.chung_chi_hanh_nghe}
                                    onChange={(e) => setDoctorForm({ ...doctorForm, chung_chi_hanh_nghe: e.target.value })}
                                />
                            </label>
                            <label className="block">
                                <span className="medpro-label">Trạng thái CCHN</span>
                                <select
                                    className="medpro-input !py-1.5 h-9 text-xs font-medium truncate"
                                    value={doctorForm.trang_thai_giay_phep}
                                    onChange={(e) => setDoctorForm({ ...doctorForm, trang_thai_giay_phep: e.target.value })}
                                >
                                    <option value="ACTIVE">Đủ điều kiện hành nghề</option>
                                    <option value="EXPIRING_SOON">Sắp hết hạn</option>
                                    <option value="EXPIRED">Hết hạn</option>
                                    <option value="SUSPENDED">Đình chỉ</option>
                                </select>
                            </label>
                            <label className="block">
                                <span className="medpro-label">Ngày cấp CCHN</span>
                                <input
                                    type="date"
                                    className="medpro-input tabular-nums"
                                    value={doctorForm.ngay_cap}
                                    onChange={(e) => setDoctorForm({ ...doctorForm, ngay_cap: e.target.value })}
                                />
                            </label>
                            <label className="block">
                                <span className="medpro-label">Ngày hết hạn CCHN</span>
                                <input
                                    type="date"
                                    className="medpro-input tabular-nums"
                                    value={doctorForm.ngay_het_han}
                                    onChange={(e) => setDoctorForm({ ...doctorForm, ngay_het_han: e.target.value })}
                                />
                            </label>
                            <label className="block">
                                <span className="medpro-label">Số năm kinh nghiệm</span>
                                <input
                                    type="number"
                                    min="0"
                                    className="medpro-input tabular-nums"
                                    value={doctorForm.nam_kinh_nghiem}
                                    onChange={(e) => setDoctorForm({ ...doctorForm, nam_kinh_nghiem: e.target.value })}
                                />
                            </label>
                            <label className="block sm:col-span-2">
                                <span className="medpro-label">Phạm vi hoạt động chuyên môn (ngăn cách dấu phẩy)</span>
                                <input
                                    className="medpro-input"
                                    value={doctorForm.pham_vi_chuyen_mon}
                                    onChange={(e) => setDoctorForm({ ...doctorForm, pham_vi_chuyen_mon: e.target.value })}
                                />
                            </label>
                            <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-clinic-border">
                                <button type="button" onClick={() => setShowDoctorForm(false)} className="medpro-btn-outline h-9 px-3.5 text-xs">
                                    Hủy
                                </button>
                                <button type="submit" disabled={creatingDoctor} className="medpro-btn-primary h-9 px-4 text-xs">
                                    {creatingDoctor ? 'Đang tạo...' : 'Tạo hồ sơ bác sĩ'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {editingDoctor && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-label="Cập nhật chứng chỉ hành nghề bác sĩ"
                    className="fixed inset-0 z-50 clinic-overlay flex items-center justify-center p-4"
                >
                    <div className="bg-clinic-surface rounded-lg border border-clinic-border shadow-md max-w-lg w-full overflow-hidden">
                        <div className="px-4 py-3 border-b border-clinic-border flex items-center justify-between gap-2">
                            <div>
                                <h3 className="text-subheading text-clinic-text">
                                    Cập nhật CCHN: {editingDoctor.ho_ten}
                                </h3>
                                <p className="text-xs text-clinic-text-secondary mt-0.5">
                                    Điều chỉnh số chứng chỉ, thời hạn hiệu lực và trạng thái phân ca
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setEditingDoctor(null)}
                                aria-label="Đóng biểu mẫu CCHN"
                                className="p-1 rounded-md text-clinic-text-muted hover:text-clinic-navy hover:bg-clinic-surface-subtle cursor-pointer"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={saveDoctorLicense} className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                            <label className="block">
                                <span className="medpro-label">Số CCHN *</span>
                                <input
                                    required
                                    className="medpro-input font-mono"
                                    value={doctorLicense.chung_chi_hanh_nghe}
                                    onChange={(e) => setDoctorLicense({ ...doctorLicense, chung_chi_hanh_nghe: e.target.value })}
                                />
                            </label>
                            <label className="block">
                                <span className="medpro-label">Trạng thái pháp lý</span>
                                <select
                                    className="medpro-input !py-1.5 h-9 text-xs font-medium truncate"
                                    value={doctorLicense.trang_thai_giay_phep}
                                    onChange={(e) => setDoctorLicense({ ...doctorLicense, trang_thai_giay_phep: e.target.value })}
                                >
                                    <option value="ACTIVE">Đủ điều kiện</option>
                                    <option value="EXPIRING_SOON">Sắp hết hạn</option>
                                    <option value="EXPIRED">Hết hạn</option>
                                    <option value="SUSPENDED">Đình chỉ</option>
                                </select>
                            </label>
                            <label className="block">
                                <span className="medpro-label">Ngày cấp</span>
                                <input
                                    type="date"
                                    className="medpro-input tabular-nums"
                                    value={doctorLicense.ngay_cap || ''}
                                    onChange={(e) => setDoctorLicense({ ...doctorLicense, ngay_cap: e.target.value || null })}
                                />
                            </label>
                            <label className="block">
                                <span className="medpro-label">Ngày hết hạn</span>
                                <input
                                    type="date"
                                    className="medpro-input tabular-nums"
                                    value={doctorLicense.ngay_het_han || ''}
                                    onChange={(e) => setDoctorLicense({ ...doctorLicense, ngay_het_han: e.target.value || null })}
                                />
                            </label>
                            <label className="block sm:col-span-2">
                                <span className="medpro-label">Phạm vi cấp phép hành nghề</span>
                                <input
                                    className="medpro-input"
                                    value={doctorLicense.pham_vi_chuyen_mon || ''}
                                    onChange={(e) => setDoctorLicense({ ...doctorLicense, pham_vi_chuyen_mon: e.target.value })}
                                />
                            </label>
                            <label className="sm:col-span-2 inline-flex items-center gap-2 text-xs font-medium text-clinic-navy cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={Boolean(doctorLicense.is_active)}
                                    onChange={(e) => setDoctorLicense({ ...doctorLicense, is_active: e.target.checked })}
                                />
                                <span>Được phân công nhận lịch khám</span>
                            </label>
                            <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-clinic-border">
                                <button type="button" onClick={() => setEditingDoctor(null)} className="medpro-btn-outline h-9 px-3.5 text-xs">
                                    Hủy
                                </button>
                                <button type="submit" disabled={savingLicense} className="medpro-btn-primary h-9 px-4 text-xs">
                                    {savingLicense ? 'Đang lưu...' : 'Lưu CCHN'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {passwordModal && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-label={passwordModal.mode === 'create' ? 'Tạo tài khoản đăng nhập' : 'Đặt lại mật khẩu'}
                    className="fixed inset-0 z-50 clinic-overlay flex items-center justify-center p-4"
                >
                    <div className="bg-clinic-surface rounded-lg border border-clinic-border shadow-md max-w-md w-full overflow-hidden">
                        <div className="px-4 py-3 border-b border-clinic-border flex items-center justify-between gap-2">
                            <div>
                                <h3 className="text-subheading text-clinic-text">
                                    {passwordModal.mode === 'create' ? 'Tạo tài khoản đăng nhập' : 'Đặt lại mật khẩu'}
                                </h3>
                                <p className="text-xs text-clinic-text-secondary mt-0.5">
                                    Nhân sự: <strong className="text-clinic-navy">{passwordModal.person?.ho_ten}</strong>
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => {
                                    setPasswordModal(null)
                                    setPasswordInput('')
                                }}
                                aria-label="Đóng biểu mẫu mật khẩu"
                                className="p-1 rounded-md text-clinic-text-muted hover:text-clinic-navy hover:bg-clinic-surface-subtle cursor-pointer"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={handlePasswordSubmit} className="p-4 space-y-3 text-xs">
                            <label className="block">
                                <span className="medpro-label">
                                    {passwordModal.mode === 'create' ? 'Mật khẩu ban đầu *' : 'Mật khẩu mới *'}
                                </span>
                                <input
                                    type="password"
                                    required
                                    minLength={8}
                                    maxLength={72}
                                    autoFocus
                                    value={passwordInput}
                                    onChange={(e) => setPasswordInput(e.target.value)}
                                    placeholder="Ít nhất 8 ký tự"
                                    className="medpro-input"
                                />
                            </label>
                            <p className="text-xs text-clinic-text-secondary">
                                {passwordModal.mode === 'reset'
                                    ? 'Sau khi đổi mật khẩu, các phiên đăng nhập cũ của tài khoản này sẽ bị thu hồi.'
                                    : 'Tài khoản sẽ sử dụng email hoặc SĐT đã khai báo trong hồ sơ để đăng nhập.'}
                            </p>
                            <div className="flex justify-end gap-2 pt-2 border-t border-clinic-border">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setPasswordModal(null)
                                        setPasswordInput('')
                                    }}
                                    className="medpro-btn-outline h-9 px-3.5 text-xs"
                                >
                                    Hủy
                                </button>
                                <button type="submit" disabled={savingPassword} className="medpro-btn-primary h-9 px-4 text-xs">
                                    {savingPassword
                                        ? 'Đang xử lý...'
                                        : passwordModal.mode === 'create'
                                          ? 'Tạo tài khoản'
                                          : 'Lưu mật khẩu mới'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    )
}
