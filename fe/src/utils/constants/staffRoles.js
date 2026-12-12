const ROLE_KEYS = {
    ADMIN: 'ADMIN', ADMINISTRATOR: 'ADMIN', QUAN_TRI: 'ADMIN', QUAN_LY: 'ADMIN',
    BAC_SI: 'BAC_SI', DOCTOR: 'BAC_SI', BS: 'BAC_SI',
    LE_TAN: 'LE_TAN', RECEPTIONIST: 'LE_TAN', RECEPTION_SUPERVISOR: 'LE_TAN',
    THU_NGAN: 'THU_NGAN', CASHIER: 'THU_NGAN',
    KTV_CLS: 'KTV_CLS', TECHNICIAN: 'KTV_CLS', KY_THUAT_VIEN: 'KTV_CLS',
    KTV_XET_NGHIEM: 'KTV_XET_NGHIEM', LAB_TECH: 'KTV_XET_NGHIEM', 'ROLE-LAB-TECH': 'KTV_XET_NGHIEM',
    BENH_NHAN: 'BENH_NHAN', PATIENT: 'BENH_NHAN', CUSTOMER: 'BENH_NHAN', USER: 'BENH_NHAN',
}

export const normalizeStaffRole = (role) => ROLE_KEYS[String(role || '').trim().toUpperCase()] || null

export const ROLE_CONFIGS = {
    ADMIN: {
        label: 'Quản trị viên', badge: 'Quản trị HIS',
        color: 'bg-clinic-accent-subtle text-clinic-navy border-clinic-info-border', dotColor: 'bg-clinic-navy',
    },
    BAC_SI: {
        label: 'Bác sĩ', badge: 'Lâm sàng TT32',
        color: 'bg-clinic-accent-subtle text-clinic-accent border-clinic-info-border', dotColor: 'bg-clinic-accent',
    },
    LE_TAN: {
        label: 'Lễ tân – Thu ngân', badge: 'Tiếp đón và viện phí',
        color: 'bg-clinic-success-bg text-clinic-success border-clinic-success-border', dotColor: 'bg-clinic-success',
    },
    THU_NGAN: {
        label: 'Thu ngân', badge: 'Viện phí và VietQR',
        color: 'bg-clinic-success-bg text-clinic-success border-clinic-success-border', dotColor: 'bg-clinic-success',
    },
    KTV_CLS: {
        label: 'Kỹ thuật viên CLS', badge: 'Xét nghiệm và CĐHA',
        color: 'bg-clinic-accent-subtle text-clinic-accent-hover border-clinic-info-border', dotColor: 'bg-clinic-accent',
    },
    KTV_XET_NGHIEM: {
        label: 'KTV Xét nghiệm', badge: 'Huyết học - Sinh hóa (LIS)',
        color: 'bg-clinic-accent-subtle text-clinic-accent-hover border-clinic-info-border', dotColor: 'bg-clinic-accent',
    },
    BENH_NHAN: {
        label: 'Bệnh nhân', badge: 'Cổng Bệnh nhân',
        color: 'bg-clinic-surface-subtle text-clinic-text-secondary border-clinic-border', dotColor: 'bg-clinic-accent',
    },
}

const UNKNOWN_ROLE_CONFIG = {
    label: 'Chưa xác định vai trò', badge: 'Chưa xác định',
    color: 'bg-clinic-surface-subtle text-clinic-text-secondary border-clinic-border', dotColor: 'bg-clinic-text-muted',
}

export const getStaffRoleConfig = (role) => ROLE_CONFIGS[normalizeStaffRole(role)] || UNKNOWN_ROLE_CONFIG
