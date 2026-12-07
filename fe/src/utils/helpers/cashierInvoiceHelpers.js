export const resolveInvoicePayableAmount = (record = {}) => {
    if (!record || typeof record !== 'object') return 0
    const lineSource = Array.isArray(record.items) && record.items.length > 0
        ? record.items
        : Array.isArray(record.cac_khoan_thu) && record.cac_khoan_thu.length > 0
          ? record.cac_khoan_thu
          : Array.isArray(record.chi_tiet_hoa_don)
            ? record.chi_tiet_hoa_don
            : []
    const itemsSum = lineSource.reduce(
        (sum, item) => sum + (Number(item?.soTien ?? item?.thanh_tien ?? 0) || 0),
        0
    )
    const gross = Number(record.so_tien_phai_thu ?? record.tong_tien ?? record.tongTien ?? 0) || itemsSum
    const discount = Number(record.mien_giam ?? record.mienGiam ?? 0) || 0
    const expectedPayable = Math.max(0, gross - discount)
    const isPaid = Boolean(
        record.daThu || record.trang_thai === 'da_thu' || record.status === 'PAID'
    )
    const collected = Number(record.thuc_thu ?? record.thucThu ?? 0) || 0
    if (isPaid && collected > 0) return collected
    return expectedPayable > 0 ? expectedPayable : collected
}

export const normalizeCode = (val) => {
    if (!val) return ''
    let s = String(val).trim().toUpperCase()
    while (s.startsWith('HD-HD-')) {
        s = s.slice(3)
    }
    return s
}

export const canonicalCode = (val) => {
    let s = normalizeCode(val)
    while (s.startsWith('HD-')) {
        s = s.slice(3)
    }
    return s
}

const extractEncounterId = (v) => {
    if (!v) return ''
    if (v.luotKhamId !== undefined && v.luotKhamId !== null && String(v.luotKhamId).trim() !== '') {
        return String(v.luotKhamId).trim()
    }
    const kcb = String(v.maKCB || '').trim()
    const m = /^KCB-(\d+)$/i.exec(kcb)
    return m ? m[1] : ''
}

export const areVouchersMatching = (a, b) => {
    if (!a || !b) return false
    const aId = a.id !== undefined && a.id !== null ? String(a.id).trim() : ''
    const bId = b.id !== undefined && b.id !== null ? String(b.id).trim() : ''
    const aInvId = a.invoiceId !== undefined && a.invoiceId !== null ? String(a.invoiceId).trim() : ''
    const bInvId = b.invoiceId !== undefined && b.invoiceId !== null ? String(b.invoiceId).trim() : ''
    const aCode = normalizeCode(a.maPhieu || a.ma_hoa_don)
    const bCode = normalizeCode(b.maPhieu || b.ma_hoa_don)
    const aCanon = canonicalCode(a.maPhieu || a.ma_hoa_don)
    const bCanon = canonicalCode(b.maPhieu || b.ma_hoa_don)
    const isPlaceholder = (c) => c === 'DỰ KIẾN LẬP HÓA ĐƠN'

    if (aCode && bCode && !isPlaceholder(aCode) && !isPlaceholder(bCode)) {
        if (aCode === bCode || (aCanon && bCanon && aCanon === bCanon)) {
            return true
        }
    }
    if (aInvId && bInvId && aInvId === bInvId) {
        return true
    }
    if (aId && bId && aId === bId) {
        return true
    }
    if (aInvId && bId && aInvId === bId) {
        return true
    }
    if (aId && bInvId && aId === bInvId) {
        return true
    }

    const aLk = extractEncounterId(a)
    const bLk = extractEncounterId(b)
    if (aLk && bLk && aLk === bLk && !a.daThu && !b.daThu) {
        if (!aInvId || !bInvId || aInvId === bInvId || isPlaceholder(aCode) || isPlaceholder(bCode)) {
            return true
        }
    }

    return false
}

export const mergeVoucherData = (existing, incoming) => {
    const hasIncomingItems = Array.isArray(incoming.items) && incoming.items.length > 0
    const hasExistingItems = Array.isArray(existing.items) && existing.items.length > 0
    const preferIncomingItems = hasIncomingItems && (!hasExistingItems || incoming.items.length >= existing.items.length)
    const validCodes = [
        incoming.maPhieu,
        incoming.ma_hoa_don,
        existing.maPhieu,
        existing.ma_hoa_don,
    ].filter((c) => Boolean(c) && c !== 'DỰ KIẾN LẬP HÓA ĐƠN')
    const uppercaseCode = validCodes.find((c) => c === c.toUpperCase() && /[A-Z]/.test(c))
    const resolvedCode = uppercaseCode || validCodes[0] || incoming.maPhieu || existing.maPhieu || ''
    return {
        ...existing,
        ...incoming,
        id: incoming.id || existing.id,
        invoiceId: incoming.invoiceId || existing.invoiceId,
        luotKhamId: incoming.luotKhamId ?? existing.luotKhamId,
        maKCB: incoming.maKCB || existing.maKCB,
        maPhieu: resolvedCode,
        ngayThu: incoming.ngayThu || existing.ngayThu,
        daThu: Boolean(incoming.daThu || existing.daThu),
        tongTien: Number(incoming.tongTien || existing.tongTien || 0),
        items: preferIncomingItems ? incoming.items : (hasExistingItems ? existing.items : (incoming.items || [])),
    }
}

export const deduplicateVouchers = (list) => {
    if (!Array.isArray(list)) return []
    const result = []
    for (const v of list) {
        if (!v) continue
        const idx = result.findIndex((item) => areVouchersMatching(item, v))
        if (idx >= 0) {
            result[idx] = mergeVoucherData(result[idx], v)
        } else {
            result.push({ ...v })
        }
    }
    return result
}

export const groupVouchersByPatient = (vouchersList) => {
    const map = new Map()
    const nameToKey = new Map()
    const cleanList = deduplicateVouchers(vouchersList)
    cleanList.forEach((v) => {
        const normMa = v.maBN ? v.maBN.trim().toUpperCase() : ''
        const normName = v.hoTenBN ? v.hoTenBN.trim().toLowerCase() : ''
        let rawKey = normMa || normName || 'khach_vang_lai'
        if (!map.has(rawKey) && normName && nameToKey.has(normName) && (!normMa || !map.get(nameToKey.get(normName))?.maBN)) {
            rawKey = nameToKey.get(normName)
        }
        if (!map.has(rawKey)) {
            map.set(rawKey, {
                key: rawKey,
                maBN: v.maBN || '',
                hoTenBN: v.hoTenBN || 'Chưa rõ họ tên',
                soDienThoai: v.soDienThoai || '',
                vouchers: [],
                totalAmount: 0,
                unpaidAmount: 0,
                unpaidCount: 0,
                paidCount: 0,
            })
            if (normName && !nameToKey.has(normName)) {
                nameToKey.set(normName, rawKey)
            }
        }
        const group = map.get(rawKey)
        if (!group.maBN && v.maBN) group.maBN = v.maBN
        if (!group.soDienThoai && v.soDienThoai) group.soDienThoai = v.soDienThoai
        const existsInGroup = group.vouchers.some((item) => areVouchersMatching(item, v))
        if (!existsInGroup) {
            const voucherAmount = Number(v.tongTien) || 0
            group.vouchers.push(v)
            group.totalAmount += voucherAmount
            if (v.daThu) {
                group.paidCount += 1
            } else {
                group.unpaidCount += 1
                group.unpaidAmount += voucherAmount
            }
        }
    })
    const groups = Array.from(map.values())
    for (const group of groups) {
        group.vouchers.sort((a, b) => Number(Boolean(a.daThu)) - Number(Boolean(b.daThu)))
    }
    return groups.sort((a, b) => Number(b.unpaidCount > 0) - Number(a.unpaidCount > 0))
}

const CLINIC_OFFSET_MS = 7 * 60 * 60 * 1000

const pad2 = (n) => String(n).padStart(2, '0')

export const parseClinicTimestamp = (rawTimestamp) => {
    if (!rawTimestamp) return null
    if (rawTimestamp instanceof Date) {
        return Number.isNaN(rawTimestamp.getTime()) ? null : rawTimestamp
    }
    const raw = String(rawTimestamp).trim()
    if (!raw) return null
    const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw)
    const normalized = !hasZone && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(raw)
        ? `${raw.replace(' ', 'T')}Z`
        : raw
    const parsed = new Date(normalized)
    return Number.isNaN(parsed.getTime()) ? null : parsed
}

export const toClinicDateParts = (rawTimestamp) => {
    const parsed = parseClinicTimestamp(rawTimestamp)
    if (!parsed) return null
    const shifted = new Date(parsed.getTime() + CLINIC_OFFSET_MS)
    const year = shifted.getUTCFullYear()
    const month = pad2(shifted.getUTCMonth() + 1)
    const day = pad2(shifted.getUTCDate())
    return {
        dateKey: `${year}-${month}-${day}`,
        hour: shifted.getUTCHours(),
    }
}

export const formatClinicDateTimeVn = (rawTimestamp) => {
    const parsed = parseClinicTimestamp(rawTimestamp)
    if (!parsed) return ''
    const shifted = new Date(parsed.getTime() + CLINIC_OFFSET_MS)
    const hours = pad2(shifted.getUTCHours())
    const minutes = pad2(shifted.getUTCMinutes())
    const seconds = pad2(shifted.getUTCSeconds())
    const day = pad2(shifted.getUTCDate())
    const month = pad2(shifted.getUTCMonth() + 1)
    const year = shifted.getUTCFullYear()
    return `${hours}:${minutes}:${seconds} ${day}/${month}/${year}`
}

export const resolveCheckoutQrAmount = (invoice = {}, fallbackForm = {}) => {
    const primary = resolveInvoicePayableAmount(invoice)
    if (primary > 0) return primary
    const fallback = resolveInvoicePayableAmount(fallbackForm)
    return fallback > 0 ? fallback : 0
}

export const resolveQrDisplayInvoiceCode = (invoice = {}) => {
    if (!invoice || typeof invoice !== 'object') return 'HD'
    const candidates = [invoice.maPhieu, invoice.ma_hoa_don]
        .map((v) => String(v || '').trim())
        .filter((v) => v && v !== 'DỰ KIẾN LẬP HÓA ĐƠN' && v !== 'HỆ THỐNG TỰ SINH')
    if (candidates.length > 0) return candidates[0]
    const rawId = invoice.invoiceId || invoice.id
    if (rawId !== undefined && rawId !== null && String(rawId).trim() !== '') {
        const text = String(rawId).trim()
        return /^\d+$/.test(text) ? `HD-${text}` : text
    }
    return 'HD'
}

export const buildCompactTransferContent = (invoice = {}) => {
    const cleanToken = (val) => String(val || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
    const patientToken = cleanToken(invoice.ma_benh_nhan || invoice.maBN).slice(-12)
    if (invoice.isCombined) {
        const combined = patientToken ? `CLINIC GOP ${patientToken}` : 'CLINIC GOP VIEN PHI'
        return combined.slice(0, 40)
    }
    const displayCode = resolveQrDisplayInvoiceCode(invoice)
    const codeToken = cleanToken(displayCode).slice(0, 18) || 'HD'
    const base = `CLINIC ${codeToken}`
    if (!patientToken) return base.slice(0, 40)
    const withPatient = `${base} ${patientToken}`
    return withPatient.length <= 40 ? withPatient : base.slice(0, 40)
}

export const formatCountdownSeconds = (totalSeconds) => {
    const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0))
    const minutes = pad2(Math.floor(safe / 60))
    const seconds = pad2(safe % 60)
    return `${minutes}:${seconds}`
}

export const resolveVoucherShift = (rawTimestamp) => {
    const parts = toClinicDateParts(rawTimestamp)
    if (!parts) return ''
    return parts.hour < 12 ? 'sang' : 'chieu'
}

export const getDateRangeForPreset = (preset, now = new Date()) => {
    if (preset === 'TODAY') {
        const parts = toClinicDateParts(now)
        if (!parts) return { fromDate: '', toDate: '' }
        return { fromDate: parts.dateKey, toDate: parts.dateKey }
    }
    if (preset === 'THIS_MONTH') {
        const parts = toClinicDateParts(now)
        if (!parts) return { fromDate: '', toDate: '' }
        return { fromDate: `${parts.dateKey.slice(0, 7)}-01`, toDate: parts.dateKey }
    }
    return { fromDate: '', toDate: '' }
}

export const matchesVoucherDateAndShift = (
    voucher,
    { fromDate = '', toDate = '', shiftFilter = 'ALL' } = {}
) => {
    const hasShift = Boolean(shiftFilter && shiftFilter !== 'ALL')
    if (!fromDate && !toDate && !hasShift) return true
    const rawTs =
        voucher?.trangThai === 'da_thu' || voucher?.daThu
            ? voucher?.ngayThanhToan || voucher?.rawTimestamp || voucher?.createdAt
            : voucher?.rawTimestamp || voucher?.ngayThanhToan || voucher?.createdAt
    const parts = toClinicDateParts(rawTs)
    if (!parts) return false
    if (fromDate && parts.dateKey < fromDate) return false
    if (toDate && parts.dateKey > toDate) return false
    if (shiftFilter === 'sang' && parts.hour >= 12) return false
    if (shiftFilter === 'chieu' && parts.hour < 12) return false
    return true
}

import { PLACEHOLDER_BANK_ACCOUNT } from '../constants/paymentConfig.js'

export { PLACEHOLDER_BANK_ACCOUNT }

export const isPlaceholderBankAccount = (accountNumber) =>
    !String(accountNumber || '').trim() || String(accountNumber).trim() === PLACEHOLDER_BANK_ACCOUNT
