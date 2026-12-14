import { normalizeStaffRole } from '../constants/staffRoles.js'

const ADMIN = 'ADMIN'
const DOCTOR = 'BAC_SI'
const RECEPTION = 'LE_TAN'
const CASHIER = 'THU_NGAN'
const TECHNICIAN = 'KTV_CLS'
const LAB = 'KTV_XET_NGHIEM'
const STAFF = [ADMIN, DOCTOR, RECEPTION, CASHIER, TECHNICIAN, LAB]

const STAFF_PAGE_ROLES = {
    dashboard: [ADMIN],
    'reception-dashboard': [ADMIN, RECEPTION, CASHIER],
    'doctor-dashboard': [ADMIN, DOCTOR],
    reception: [ADMIN, RECEPTION, CASHIER],
    'check-in': [ADMIN, RECEPTION, CASHIER],
    queue: STAFF,
    appointments: [ADMIN, DOCTOR, RECEPTION, CASHIER],
    patients: [ADMIN, DOCTOR, RECEPTION, CASHIER, LAB],
    'exam-workstation': [ADMIN, DOCTOR],
    'specialty-exam': [ADMIN, DOCTOR],
    'paraclinical-work': [ADMIN, TECHNICIAN, LAB],
    paraclinical: [ADMIN, DOCTOR, TECHNICIAN, LAB],
    cashier: [ADMIN, CASHIER, RECEPTION],
    schedule: [ADMIN, DOCTOR, RECEPTION, CASHIER],
    reports: [ADMIN, RECEPTION, CASHIER, LAB],
    catalogs: [ADMIN],
    permissions: [ADMIN],
    templates: [ADMIN],
    compliance: [ADMIN],
    'service-packages': [ADMIN],
    'treatment-courses': [ADMIN],
    settings: [ADMIN],
}

const isWithin = (path, root) => path === root || path.startsWith(`${root}/`)

export function canAccessPortalPath(role, pathname) {
    const key = normalizeStaffRole(role)
    if (!key) return false
    const path = pathname.replace(/\/+$/, '') || '/'

    if (isWithin(path, '/admin')) return key === ADMIN
    if (isWithin(path, '/benh-nhan')) return key === 'BENH_NHAN'
    if (isWithin(path, '/doctor')) return [ADMIN, DOCTOR].includes(key)
    if (isWithin(path, '/reception')) return [ADMIN, RECEPTION, CASHIER].includes(key)
    if (isWithin(path, '/staff')) {
        if (path === '/staff') return STAFF.includes(key)
        const page = path.slice('/staff/'.length).split('/')[0]
        return STAFF_PAGE_ROLES[page]?.includes(key) || false
    }
    return true
}
