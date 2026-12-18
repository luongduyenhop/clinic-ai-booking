export const EXAM_STEPS = ['Khám lâm sàng', 'Chỉ định CLS', 'Chẩn đoán', 'Đơn thuốc & hẹn']

export const VITAL_FIELDS = [
    { name: 'nhiet_do_c', label: 'Nhiệt độ', unit: '°C', min: 34, max: 42, alert: (v) => v >= 37.5 && 'Sốt' },
    { name: 'mach_lan_phut', label: 'Mạch', unit: 'lần/phút', min: 30, max: 220, alert: (v) => (v > 100 ? 'Nhanh' : v < 60 ? 'Chậm' : null) },
    { name: 'huyet_ap_tam_thu', label: 'HA tâm thu', unit: 'mmHg', min: 60, max: 260, alert: (v) => v >= 140 && 'Cao' },
    { name: 'huyet_ap_tam_truong', label: 'HA tâm trương', unit: 'mmHg', min: 30, max: 160, alert: (v) => v >= 90 && 'Cao' },
    { name: 'nhip_tho_lan_phut', label: 'Nhịp thở', unit: 'lần/phút', min: 5, max: 60, alert: (v) => v > 24 && 'Nhanh' },
    { name: 'can_nang_kg', label: 'Cân nặng', unit: 'kg', min: 1, max: 300 },
    { name: 'chieu_cao_cm', label: 'Chiều cao', unit: 'cm', min: 30, max: 250 },
]

export const computeBmi = (kg, cm) => {
    const w = Number(kg)
    const h = Number(cm) / 100
    if (!w || !h || h <= 0) return ''
    return (w / (h * h)).toFixed(1)
}

export const getBmiClassification = (bmiVal) => {
    const val = Number(bmiVal)
    if (!val || Number.isNaN(val) || val <= 0) return null
    if (val < 18.5) {
        return { label: 'Gầy / Thiếu cân', badgeClass: 'bg-amber-100 text-amber-800 border-amber-300', alert: true }
    }
    if (val <= 22.9) {
        return { label: 'Thể trạng chuẩn', badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300', alert: false }
    }
    if (val <= 24.9) {
        return { label: 'Tiền béo phì', badgeClass: 'bg-amber-100 text-amber-800 border-amber-300', alert: true }
    }
    if (val <= 29.9) {
        return { label: 'Béo phì độ I', badgeClass: 'bg-rose-100 text-rose-800 border-rose-300', alert: true }
    }
    return { label: 'Béo phì độ II', badgeClass: 'bg-red-200 text-red-900 border-red-400 font-extrabold', alert: true }
}

export const DOSE_SLOTS = [
    { key: 'sang', label: 'Sáng' },
    { key: 'trua', label: 'Trưa' },
    { key: 'chieu', label: 'Chiều' },
    { key: 'toi', label: 'Tối' },
]

export const computeQuantity = (row) => {
    const perDay = DOSE_SLOTS.reduce((sum, s) => sum + (Number(row[s.key]) || 0), 0)
    return perDay * (Number(row.so_ngay_dung) || 0)
}

export const doseText = (row) =>
    DOSE_SLOTS.filter((s) => Number(row[s.key]) > 0)
        .map((s) => `${s.label} ${row[s.key]}`)
        .join(', ')

export const isReturnedAfterCls = (t) =>
    Boolean(
        t &&
        t.trang_thai !== 'tam_hoan' &&
        t.trang_thai !== 'da_kham' &&
        t.trang_thai !== 'dang_kham' &&
        (t.trang_thai === 'co_ket_qua_cls' ||
            (t.ghi_chu && (
                /có\s+kq\s+cls/i.test(t.ghi_chu) ||
                /kq\s+cls/i.test(t.ghi_chu) ||
                t.ghi_chu.toLowerCase().includes('đã có kết quả')
            )))
    )

export const isWaitingCls = (t) =>
    Boolean(
        t &&
        t.trang_thai !== 'da_kham' &&
        t.trang_thai !== 'dang_kham' &&
        !isReturnedAfterCls(t) &&
        (t.trang_thai === 'tam_hoan' ||
            (t.ghi_chu && (
                t.ghi_chu.toLowerCase().includes('chờ kết quả') ||
                t.ghi_chu.toLowerCase().includes('chờ cls') ||
                t.ghi_chu.toLowerCase().includes('cận lâm sàng')
            )))
    )

export const findActiveExamTicket = (queue = [], currentTicket = null) => {
    const fromQueue = queue.find((t) => t?.trang_thai === 'dang_kham')
    if (fromQueue) return fromQueue
    return currentTicket?.trang_thai === 'dang_kham' ? currentTicket : null
}

export const countQueueTab = (queue = [], key) => {
    if (key === 'cho_kham') {
        return queue.filter((t) => t.trang_thai === 'cho_kham' && !isReturnedAfterCls(t) && !isWaitingCls(t)).length
    }
    if (key === 'co_ket_qua') return queue.filter(isReturnedAfterCls).length
    if (key === 'tam_hoan') return queue.filter(isWaitingCls).length
    if (key === 'da_kham') return queue.filter((t) => t.trang_thai === 'da_kham').length
    return 0
}

export const filterAndSortQueueTickets = (queue = [], filter = 'cho_kham') =>
    queue
        .filter((t) => {
            if (filter === 'cho_kham') {
                return t.trang_thai === 'cho_kham' && !isReturnedAfterCls(t) && !isWaitingCls(t)
            }
            if (filter === 'co_ket_qua') return isReturnedAfterCls(t)
            if (filter === 'tam_hoan') return isWaitingCls(t)
            if (filter === 'da_kham') return t.trang_thai === 'da_kham'
            return true
        })
        .sort((a, b) => {
            if (isReturnedAfterCls(a) && !isReturnedAfterCls(b)) return -1
            if (!isReturnedAfterCls(a) && isReturnedAfterCls(b)) return 1
            if (a.muc_do_uu_tien !== b.muc_do_uu_tien) return a.muc_do_uu_tien - b.muc_do_uu_tien
            return String(a.so_thu_tu_kham).localeCompare(String(b.so_thu_tu_kham), undefined, { numeric: true })
        })
