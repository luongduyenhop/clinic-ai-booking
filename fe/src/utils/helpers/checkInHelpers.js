export const PRIORITY_REASONS = [
    { value: 'cap_cuu_nhe', label: 'Cấp cứu nhẹ' },
    { value: 'nguoi_gia', label: 'Người cao tuổi (≥ 75 tuổi)' },
    { value: 'thai_phu', label: 'Phụ nữ mang thai' },
    { value: 'tre_so_sinh', label: 'Trẻ sơ sinh / Trẻ nhỏ' },
    { value: 'thuong_binh', label: 'Thương binh / Người có công' },
]

export const DEFAULT_QUICK_WALK_IN_FORM = {
    fullName: '',
    phone: '',
    gender: 'Nam',
    birthYear: '',
    departmentId: null,
    doctorId: null,
    priority: 'NORMAL',
    priorityReason: 'nguoi_gia',
    reason: 'Khám bệnh vãng lai',
}

const CHECKED_IN_STATUSES = [
    'da_check_in',
    'da_tiep_nhan',
    'dang_kham',
    'hoan_thanh',
    'completed',
    'in_progress',
    'checked_in',
]

const ELIGIBLE_CHECK_IN_STATUSES = ['da_xac_nhan', 'cho_xac_nhan', 'da_dat', 'booked', 'confirmed']

const CANCELLED_STATUSES = ['da_huy', 'tu_dong_huy', 'cancelled', 'canceled', 'tu_choi']

const WAITLIST_ERROR_PATTERN = /chỉ tiêu|tiếp nhận thêm|danh sách chờ|hết lượt|kín chỗ|quá tải|đạt giới hạn|waitlist|409|conflict/i

export function normalizePatient(p) {
    if (!p) return null
    const gender = p.gender === 'MALE' || p.gioi_tinh === 'Nam'
        ? 'Nam'
        : (p.gender === 'FEMALE' || p.gioi_tinh === 'Nữ' ? 'Nữ' : 'Khác')

    return {
        id: p.id,
        fullName: p.fullName || p.ho_ten || p.ten_benh_nhan || 'N/A',
        phone: p.phone || p.so_dien_thoai || '',
        patientCode: p.patientCode || p.ma_dinh_danh_y_te || p.ma_benh_nhan || (p.id ? `BN-${p.id}` : 'BN-MOI'),
        dob: p.dob || p.ngay_sinh || '',
        gender,
        address: p.address || p.dia_chi || '',
        identityCard: p.identityCard || p.cccd_so || '',
        allergies: p.allergies || p.di_ung_thuoc || '',
        bloodType: p.bloodType || p.nhom_mau || 'O+',
        medicalHistory: p.medicalHistory || p.tien_su_benh || '',
        creditScore: p.creditScore ?? p.diem_tin_nhiem ?? 100,
        noShowCount: p.noShowCount ?? p.so_lan_no_show ?? 0,
        isBlockedBooking: Boolean(p.isBlockedBooking ?? p.is_blocked_booking),
        isDuplicateSuspect: Boolean(p.isDuplicateSuspect),
    }
}

export function getAppointmentStatusMeta(app) {
    const rawStatus = String(app?.status || app?.trang_thai_lich || app?.trang_thai || '').toLowerCase()
    if (rawStatus === 'da_kham') {
        return {
            type: 'COMPLETED',
            label: 'Đã khám',
            tagColor: 'purple',
            btnText: 'Xem hồ sơ',
            btnType: 'default',
            btnClass: 'text-clinic-text-secondary bg-clinic-bg border-clinic-border font-semibold text-xs hover:bg-clinic-bg-muted',
            canCheckIn: false,
        }
    }

    const isAlreadyCheckedIn = Boolean(
        app?.da_check_in ||
        app?.so_thu_tu_kham ||
        CHECKED_IN_STATUSES.includes(rawStatus)
    )

    if (isAlreadyCheckedIn) {
        const sttText = app?.so_thu_tu_kham ? `(#${String(app.so_thu_tu_kham).padStart(2, '0')})` : ''
        return {
            type: 'CHECKED_IN',
            label: `Đã check-in ${sttText}`.trim(),
            tagColor: 'green',
            btnText: 'Xem hồ sơ',
            btnType: 'default',
            btnClass: 'text-clinic-success bg-clinic-success-bg border-clinic-success-border font-semibold text-xs hover:bg-clinic-success-bg',
            canCheckIn: false,
        }
    }

    if (rawStatus === 'no_show') {
        return {
            type: 'NO_SHOW',
            label: 'Vắng mặt (No-show)',
            tagColor: 'volcano',
            btnText: 'Xem hồ sơ',
            btnType: 'default',
            btnClass: 'text-clinic-danger bg-clinic-danger-bg border-clinic-danger-border font-semibold text-xs hover:bg-clinic-danger-bg',
            canCheckIn: false,
        }
    }

    if (CANCELLED_STATUSES.includes(rawStatus)) {
        return {
            type: 'CANCELLED',
            label: rawStatus === 'tu_dong_huy' ? 'Tự động hủy' : 'Đã hủy',
            tagColor: 'default',
            btnText: 'Xem hồ sơ',
            btnType: 'default',
            btnClass: 'text-clinic-text-secondary bg-clinic-bg border-clinic-border font-semibold text-xs hover:bg-clinic-bg-muted',
            canCheckIn: false,
        }
    }

    if (!ELIGIBLE_CHECK_IN_STATUSES.includes(rawStatus)) {
        return {
            type: 'TERMINAL',
            label: rawStatus || 'Không hợp lệ',
            tagColor: 'default',
            btnText: 'Xem hồ sơ',
            btnType: 'default',
            btnClass: 'text-clinic-text-secondary bg-clinic-bg border-clinic-border font-semibold text-xs hover:bg-clinic-bg-muted',
            canCheckIn: false,
        }
    }

    return {
        type: 'WAITING_CHECK_IN',
        label: 'Chờ check-in',
        tagColor: 'blue',
        btnText: 'Check-in',
        btnType: 'primary',
        btnClass: 'bg-clinic-success hover:bg-clinic-navy font-semibold text-xs',
        canCheckIn: true,
    }
}

export function doesAppointmentMatchPatient(app, patient) {
    if (!app || !patient) return false
    return Boolean(
        (app.patientId && app.patientId === patient.id) ||
        (app.benh_nhan_id && app.benh_nhan_id === patient.id) ||
        (app.so_dien_thoai && patient.phone && app.so_dien_thoai === patient.phone) ||
        (app.patientCode && app.patientCode === patient.patientCode)
    )
}

export function isEligibleCheckInAppointment(app) {
    if (!app) return false
    const rawStatus = String(app.status || app.trang_thai_lich || app.trang_thai || '').toLowerCase()
    const isAlreadyCheckedIn = Boolean(
        app.da_check_in ||
        app.so_thu_tu_kham ||
        CHECKED_IN_STATUSES.includes(rawStatus)
    )
    return ELIGIBLE_CHECK_IN_STATUSES.includes(rawStatus) && !isAlreadyCheckedIn
}

export function isWaitlistQuotaError(err) {
    const errMsg = typeof err === 'string' ? err : (err?.message || '')
    return {
        errMsg,
        isFull: WAITLIST_ERROR_PATTERN.test(errMsg),
    }
}
