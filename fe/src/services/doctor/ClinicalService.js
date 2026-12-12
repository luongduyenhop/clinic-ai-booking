import { BaseServices } from '../BaseService'
import { clinicalEventBridge, CLINICAL_EVENTS } from '../clinicalEventBridge'
import { AppToast } from '../../components/common/AppNotification'
import { pickErrorMessage } from '../../utils/helpers/apiHelper'
import { filterSyncableEncounters } from '../../utils/helpers/clinicalDeltaSync'


export const USE_MOCK = false
const demoMode = import.meta.env.VITE_DEMO_MODE === 'true'
const WORKSPACE_STORAGE_KEY = 'clinic_doctor_workspace_v1'

const FALLBACK_SERVICES = [
    { id: 1, ma_dich_vu: 'DV_XN_01', ten_dich_vu: 'Tổng phân tích tế bào máu ngoại vi', don_gia: 95000, don_vi_tinh: 'Lần', nhom_dich_vu: 'xet_nghiem' },
    { id: 2, ma_dich_vu: 'DV_XQ_01', ten_dich_vu: 'Chụp X-quang ngực thẳng', don_gia: 120000, don_vi_tinh: 'Lần', nhom_dich_vu: 'cdha' },
    { id: 3, ma_dich_vu: 'DV_SA_01', ten_dich_vu: 'Siêu âm tim Doppler màu', don_gia: 250000, don_vi_tinh: 'Lần', nhom_dich_vu: 'cdha' },
    { id: 4, ma_dich_vu: 'DV_ECG_01', ten_dich_vu: 'Điện tim thường (ECG 12 cần)', don_gia: 65000, don_vi_tinh: 'Lần', nhom_dich_vu: 'tdcn' },
    { id: 5, ma_dich_vu: 'DV_NS_01', ten_dich_vu: 'Nội soi dạ dày - tá tràng', don_gia: 450000, don_vi_tinh: 'Lần', nhom_dich_vu: 'noi_soi' },
]

const FALLBACK_ICD10 = [
    { ma: 'A09', ten: 'Tiêu chảy và viêm dạ dày ruột do nhiễm khuẩn' },
    { ma: 'I10', ten: 'Bệnh tăng huyết áp vô căn (nguyên phát)' },
    { ma: 'E11', ten: 'Đái tháo đường típ 2' },
    { ma: 'K29.7', ten: 'Viêm dạ dày - tá tràng' },
    { ma: 'K21.0', ten: 'Trào ngược dạ dày thực quản (GERD)' },
    { ma: 'J02.9', ten: 'Viêm họng cấp' },
    { ma: 'J30.4', ten: 'Viêm mũi dị ứng' },
    { ma: 'J00', ten: 'Viêm mũi họng cấp (Cảm thường)' },
]

const FALLBACK_DRUGS = [
    { id: 125, ma_thuoc: 'TH001', ten_thuoc: 'Augmentin 1g', hoat_chat: 'Amoxicillin + Acid Clavulanic', ham_luong: '1000mg', don_vi_tinh: 'Viên' },
    { id: 126, ma_thuoc: 'TH002', ten_thuoc: 'Augmentin 625mg', hoat_chat: 'Amoxicillin + Acid Clavulanic', ham_luong: '625mg', don_vi_tinh: 'Viên' },
    { id: 127, ma_thuoc: 'TH003', ten_thuoc: 'Amoxicillin 500mg', hoat_chat: 'Amoxicillin', ham_luong: '500mg', don_vi_tinh: 'Viên' },
    { id: 130, ma_thuoc: 'TH006', ten_thuoc: 'Paracetamol 500mg', hoat_chat: 'Paracetamol', ham_luong: '500mg', don_vi_tinh: 'Viên' },
    { id: 131, ma_thuoc: 'TH007', ten_thuoc: 'Panadol Extra', hoat_chat: 'Paracetamol + Caffeine', ham_luong: '500mg/65mg', don_vi_tinh: 'Viên' },
    { id: 135, ma_thuoc: 'TH011', ten_thuoc: 'Amlodipine 5mg', hoat_chat: 'Amlodipine', ham_luong: '5mg', don_vi_tinh: 'Viên' },
]

const loadInitialDb = () => {
    try {
        localStorage.removeItem(WORKSPACE_STORAGE_KEY)
        localStorage.removeItem('clinic_doctor_clinical_workspace_v2')
    } catch {}
    return {
        encounters: {},
        queue: [],
        extraOrders: [],
        nextId: 9500,
    }
}

const db = loadInitialDb()

const delay = (value, ms = 180) =>
    new Promise((resolve) => setTimeout(() => resolve({ data: structuredClone(value) }), ms))

const reject = (message, ms = 180) =>
    new Promise((_, rejectFn) => setTimeout(() => rejectFn({ message }), ms))

const getEncounterOrThrow = (id) => {
    const enc = db.encounters[id] || db.encounters[String(id)]
    if (!enc) throw { message: 'Không tìm thấy lượt khám' }
    return enc
}

const ALLOWED_CLINICAL_ROLES = new Set(['BAC_SI', 'DOCTOR', 'ADMIN', 'ADMINISTRATOR', 'QUAN_TRI'])

const ticketToQueueItem = (t) => {
    const enc = t.encounter_id ? (db.encounters[t.encounter_id] || db.encounters[String(t.encounter_id)]) : null
    const bn = enc ? enc.benh_nhan : t.benh_nhan
    let trangThai = t.trang_thai
    let ghiChu = t.ghi_chu

    if (enc) {
        if (enc.is_locked) {
            trangThai = 'da_kham'
            ghiChu = 'Đã khám xong'
        } else {
            const activeOrders = (enc.danh_sach_chi_dinh || []).filter((o) => o.trang_thai !== 'da_huy')
            const pendingOrders = activeOrders.filter((o) => o.trang_thai !== 'da_co_ket_qua' && o.trang_thai !== 'da_duyet')
            if (activeOrders.length > 0 && pendingOrders.length === 0) {
                if (trangThai !== 'dang_kham') {
                    trangThai = 'co_ket_qua_cls'
                    if (!ghiChu || !ghiChu.includes('CÓ KQ CLS')) {
                        ghiChu = '⭐ CÓ KQ CLS: Đã có kết quả'
                    }
                }
            } else if (pendingOrders.length > 0 || trangThai === 'tam_hoan') {
                trangThai = 'tam_hoan'
                ghiChu = ghiChu || 'Chờ kết quả Cận lâm sàng'
            }
        }
    }

    return {
        ...t,
        trang_thai: trangThai,
        ghi_chu: ghiChu,
        ten_benh_nhan: bn?.ho_ten || t.ten_benh_nhan,
        gioi_tinh: bn?.gioi_tinh || t.gioi_tinh,
        tuoi: bn?.tuoi || t.tuoi,
        ly_do: enc?.ai_triage?.trieu_chung_nhap || t.ly_do || '',
    }
}



const findMirrorOrder = (serverOrderId, luotKhamServerId, dichVuId) => {
    if (serverOrderId === null || serverOrderId === undefined) {
        if (!luotKhamServerId || !dichVuId) return null
    }
    for (const enc of Object.values(db.encounters || {})) {
        const o = (enc.danh_sach_chi_dinh || []).find(
            (x) =>
                (serverOrderId !== null &&
                    serverOrderId !== undefined &&
                    (String(x.server_order_id) === String(serverOrderId) || Number(x.server_order_id) === Number(serverOrderId))) ||
                (luotKhamServerId &&
                    dichVuId &&
                    String(enc.luot_kham_server_id) === String(luotKhamServerId) &&
                    String(x.dich_vu_id) === String(dichVuId))
        )
        if (o) {
            if (serverOrderId && !o.server_order_id) {
                o.server_order_id = Number(serverOrderId)
            }
            return { enc, order: o }
        }
    }
    return null
}

const diagnosisText = (enc) => {
    const list = enc.danh_sach_chan_doan || []
    const ordered = [...list.filter((d) => d.loai_chan_doan === 'chinh'), ...list.filter((d) => d.loai_chan_doan !== 'chinh')]
    const text = ordered.map((d) => [d.ma_icd10, d.ten_benh_chan_doan].filter(Boolean).join(' - ')).join('; ')
    return text ? text.slice(0, 255) : null
}

const parseResultDetail = (item) => {
    if (item.tri_so_chi_tiet && Object.keys(item.tri_so_chi_tiet).length > 0) return item.tri_so_chi_tiet
    try {
        const parsed = JSON.parse(item.ket_qua_chi_tiet)
        return parsed && typeof parsed === 'object' ? parsed : null
    } catch {
        return null
    }
}

const toWorklistItem = (item) => {
    const bn = item.benh_nhan || {}
    const hasResult = item.trang_thai === 'da_co_ket_qua'
    const mirror = findMirrorOrder(item.id)?.order
    return {
        id: item.id,
        luot_kham_id: item.luot_kham_id,
        dich_vu_id: item.dich_vu?.id,
        ma_dich_vu: item.dich_vu?.ma_dich_vu,
        ten_dich_vu: item.ten_dich_vu,
        nhom_dich_vu: item.nhom_dich_vu,
        trang_thai: item.trang_thai,
        thoi_gian_chi_dinh: item.thoi_gian_chi_dinh,
        thoi_gian_cho_phut: item.thoi_gian_cho_phut,
        benh_nhan: {
            ma: bn.mabn,
            ho_ten: bn.ho_ten,
            gioi_tinh: bn.gioi_tinh,
            tuoi: bn.nam_sinh ? new Date().getFullYear() - bn.nam_sinh : null,
            so_dien_thoai: bn.so_dien_thoai,
            di_ung_thuoc: bn.di_ung_thuoc,
        },
        ly_do: item.ly_do_vao_kham,
        chan_doan_so_bo: item.chan_doan_so_bo,
        bac_si_chi_dinh: item.bac_si_chi_dinh || 'Bác sĩ',
        ket_qua_chi_tiet: (hasResult && parseResultDetail(item)) || mirror?.ket_qua_chi_tiet || null,
        ket_qua_phan_loai: hasResult ? item.ket_qua_phan_loai : mirror?.ket_qua_phan_loai || null,
        tep_dinh_kem_url: item.file_dinh_kem_urls?.[0] || mirror?.tep_dinh_kem_url || null,
        trang_thai_ket_qua: item.trang_thai_ket_qua || null,
        thoi_gian_duyet: item.thoi_gian_duyet || null,
    }
}

const sameInstant = (a, b) => Boolean(a && b) && Date.parse(a) === Date.parse(b)


const toMirrorPatch = (r) => ({
    trang_thai: r.trang_thai,
    ket_qua_phan_loai: r.ket_qua_phan_loai,
    ket_qua_chi_tiet: r.ket_qua_chi_tiet,
    tep_dinh_kem_url: r.tep_dinh_kem_urls?.[0] || null,
    tep_dinh_kem_urls: r.tep_dinh_kem_urls || [],
    thoi_gian_tra_ket_qua: r.thoi_gian_tra_ket_qua,
    thoi_gian_duyet: r.thoi_gian_duyet,
    nguoi_duyet: r.nguoi_duyet,
})



const applyReturnedResult = (mirror, patch) => {
    Object.assign(mirror.order, patch)
    const ticket = db.queue.find((t) => t.encounter_id === mirror.enc.id)
    if (ticket && ticket.trang_thai !== 'dang_kham') {
        ticket.trang_thai = 'co_ket_qua_cls'
        ticket.muc_do_uu_tien = 0
        ticket.ghi_chu = `${patch.ket_qua_phan_loai === 'NGUY_KICH' ? '🚨 KQ CLS NGUY KỊCH' : '⭐ CÓ KQ CLS'}: ${mirror.order.ten_dich_vu}`
    }
}

const DRAFT_MERGE_FIELDS = [
    'ly_do_vao_kham',
    'benh_su',
    'kham_lam_sang_bo_phan',
    'ket_luan_dieu_tri',
    'loi_dan_bac_si',
    'ngay_hen_tai_kham',
    'mach_lan_phut',
    'nhiet_do_c',
    'huyet_ap_tam_thu',
    'huyet_ap_tam_truong',
    'nhip_tho_lan_phut',
    'can_nang_kg',
    'chieu_cao_cm',
    'spo2',
]

const hasFilledValue = (val) => val !== null && val !== undefined && String(val).trim() !== ''

const mergeOrderLists = (rOrders = [], lOrders = []) => {
    const merged = rOrders.map((rOrder) => {
        const match = lOrders.find(
            (lOrder) =>
                (lOrder.server_order_id &&
                    rOrder.server_order_id &&
                    String(lOrder.server_order_id) === String(rOrder.server_order_id)) ||
                (lOrder.dich_vu_id && String(lOrder.dich_vu_id) === String(rOrder.dich_vu_id))
        )
        return { ...(match || {}), ...rOrder }
    })
    lOrders.forEach((lOrder) => {
        if (lOrder.server_order_id) return
        const exists = merged.some(
            (m) => m.dich_vu_id && String(m.dich_vu_id) === String(lOrder.dich_vu_id) && m.trang_thai !== 'da_huy'
        )
        if (!exists) merged.push(lOrder)
    })
    return merged
}

const mergeRemoteAndLocalEncounter = (rEnc, lEnc, preferLocalDraft = false) => {
    if (!lEnc) return rEnc
    if (!rEnc) return lEnc
    if (lEnc.is_locked) return { ...rEnc, ...lEnc }

    const merged = {
        ...rEnc,
        thoi_gian_bat_dau: lEnc.thoi_gian_bat_dau || rEnc.thoi_gian_bat_dau || null,
        danh_sach_chi_dinh: mergeOrderLists(rEnc.danh_sach_chi_dinh || [], lEnc.danh_sach_chi_dinh || []),
    }

    DRAFT_MERGE_FIELDS.forEach((field) => {
        const hasR = hasFilledValue(rEnc[field])
        const hasL = hasFilledValue(lEnc[field])
        if (preferLocalDraft && hasL) {
            merged[field] = lEnc[field]
        } else {
            merged[field] = hasR ? rEnc[field] : lEnc[field]
        }
    })

    const rSpecItems = Object.keys(rEnc?.kham_chuyen_khoa?.items || {})
    const lSpecItems = Object.keys(lEnc?.kham_chuyen_khoa?.items || {})
    if (lSpecItems.length > 0 && (preferLocalDraft || rSpecItems.length === 0)) {
        merged.kham_chuyen_khoa = lEnc.kham_chuyen_khoa
    } else if (rSpecItems.length > 0) {
        merged.kham_chuyen_khoa = rEnc.kham_chuyen_khoa
    } else {
        merged.kham_chuyen_khoa = lEnc.kham_chuyen_khoa || rEnc.kham_chuyen_khoa
    }

    if (preferLocalDraft && lEnc.danh_sach_chan_doan?.length) {
        merged.danh_sach_chan_doan = lEnc.danh_sach_chan_doan
    } else {
        merged.danh_sach_chan_doan = rEnc.danh_sach_chan_doan?.length ? rEnc.danh_sach_chan_doan : (lEnc.danh_sach_chan_doan || [])
    }

    const getEncounterMeds = (enc) => {
        if (!enc) return []
        if (Array.isArray(enc.danh_sach_thuoc) && enc.danh_sach_thuoc.length > 0) return enc.danh_sach_thuoc
        if (Array.isArray(enc?.don_thuoc?.danh_sach_thuoc) && enc.don_thuoc.danh_sach_thuoc.length > 0) return enc.don_thuoc.danh_sach_thuoc
        if (Array.isArray(enc?.don_thuoc?.danh_sach_chi_tiet) && enc.don_thuoc.danh_sach_chi_tiet.length > 0) return enc.don_thuoc.danh_sach_chi_tiet
        return []
    }

    const localMeds = getEncounterMeds(lEnc)
    const remoteMeds = getEncounterMeds(rEnc)
    if (preferLocalDraft && localMeds.length) {
        merged.danh_sach_thuoc = localMeds
    } else {
        merged.danh_sach_thuoc = remoteMeds.length ? remoteMeds : localMeds
    }
    if (merged.don_thuoc) {
        merged.don_thuoc.danh_sach_thuoc = merged.danh_sach_thuoc
    }

    return merged
}

export class ClinicalService extends BaseServices {
    _hydratedFromPg = false
    _hydratePromise = null
    _hydrateEpoch = 0
    _stateEpoch = 0
    _returnedSince = null
    _returnedPollOff = false
    _returnedPolling = null

    constructor() {
        super()
    }

    hydrateFromPostgres = async (force = false) => {
        const role = String(localStorage.getItem('userRole') || '').toUpperCase()
        if (role && !ALLOWED_CLINICAL_ROLES.has(role)) return
        if (this._hydratedFromPg && !force) return
        if (this._hydratePromise && this._hydrateEpoch === this._stateEpoch) {
            return this._hydratePromise
        }
        const epoch = this._stateEpoch
        this._hydrateEpoch = epoch
        const run = (async () => {
            try {
                const res = await this.get('/api/v1/clinical/workspace-state', {
                    params: { _t: Date.now() },
                    __skipGlobalLoading: true,
                    __skipGlobalError: true,
                })
                if (this._stateEpoch !== epoch) return
                const remote = res?.data?.data
                if (demoMode) {
                    if (!remote?.encounters || !Array.isArray(remote.queue)) {
                        throw new Error('Máy chủ trả về dữ liệu bàn khám không hợp lệ.')
                    }
                    db.encounters = remote.encounters
                    db.queue = remote.queue
                    db.extraOrders = []
                    this._hydratedFromPg = true
                    return
                }
                if (remote && remote.encounters && Array.isArray(remote.queue)) {
                    const activeDangKhamIds = new Set(
                        db.queue.filter((t) => t.trang_thai === 'dang_kham').map((t) => String(t.encounter_id))
                    )
                    const localEncounters = db.encounters || {}

                    const mergedEncounters = { ...remote.encounters }
                    Object.keys(mergedEncounters).forEach((k) => {
                        const rEnc = mergedEncounters[k]
                        const lEnc = localEncounters[k] || localEncounters[String(k)]
                        if (lEnc) {
                            const updatedEnc = mergeRemoteAndLocalEncounter(rEnc, lEnc, activeDangKhamIds.has(String(k)))
                            mergedEncounters[k] = updatedEnc
                        }
                    })
                    db.encounters = mergedEncounters

                    db.queue = remote.queue.map((rem) => {
                        const enc = mergedEncounters?.[rem.encounter_id] || mergedEncounters?.[String(rem.encounter_id)]
                        if (enc?.is_locked || rem.trang_thai === 'da_kham') {
                            return { ...rem, trang_thai: 'da_kham', ghi_chu: 'Đã khám xong' }
                        }
                        const activeOrders = (enc?.danh_sach_chi_dinh || []).filter((o) => o.trang_thai !== 'da_huy')
                        const pendingOrders = activeOrders.filter((o) => o.trang_thai !== 'da_co_ket_qua' && o.trang_thai !== 'da_duyet')
                        const hasReadyOrders = activeOrders.length > 0 && pendingOrders.length === 0

                        if (hasReadyOrders && rem.trang_thai !== 'dang_kham') {
                            return { ...rem, trang_thai: 'co_ket_qua_cls', ghi_chu: rem.ghi_chu || '⭐ CÓ KQ CLS: Đã có kết quả' }
                        }
                        if (pendingOrders.length > 0 || rem.trang_thai === 'tam_hoan') {
                            return { ...rem, trang_thai: 'tam_hoan', ghi_chu: rem.ghi_chu || 'Chờ kết quả Cận lâm sàng' }
                        }
                        if ((rem.trang_thai === 'dang_kham' || (enc?.thoi_gian_bat_dau && !enc?.is_locked)) && !enc?.is_locked) {
                            return { ...rem, trang_thai: 'dang_kham', ghi_chu: 'Đang khám' }
                        }
                        return rem
                    })
                    db.extraOrders = Array.isArray(remote.extraOrders) ? remote.extraOrders : db.extraOrders
                    db.nextId = Number(remote.nextId) || db.nextId
                    this._hydratedFromPg = true
                    try {
                        localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(db))
                    } catch {
                    }
                }
            } catch (error) {
                this._hydratedFromPg = false
                if (demoMode) throw error
            } finally {
                if (this._hydratePromise === run) {
                    this._hydratePromise = null
                }
            }
        })()
        this._hydratePromise = run
        return run
    }

    saveLocalWorkspaceCache = () => {
        if (demoMode) return
        try {
            localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(db))
        } catch {
        }
    }

    persistToPostgres = async (changes = {}) => {
        this.saveLocalWorkspaceCache()
        const role = String(localStorage.getItem('userRole') || '').toUpperCase()
        if (role && role !== 'BAC_SI' && role !== 'ADMIN' && role !== 'DOCTOR') return
        const queueDelta = Array.isArray(changes?.queue) ? changes.queue : []
        const encountersDelta = demoMode
            ? changes?.encounters || {}
            : filterSyncableEncounters(changes?.encounters || {}, db.queue, db.encounters)
        if (queueDelta.length === 0 && Object.keys(encountersDelta).length === 0) return
        const payload = {
            queue: queueDelta,
            encounters: encountersDelta,
        }
        this._stateEpoch += 1
        if (demoMode) {
            await this.put('/api/v1/clinical/workspace-state', payload, { __skipGlobalLoading: true, __skipGlobalError: true })
            return
        }
        try {
            await this.put('/api/v1/clinical/workspace-state', payload, { __skipGlobalLoading: true, __skipGlobalError: true })
        } catch (error) {
            if (error?.response) throw error
        }
    }

    reloadFromPostgres = async () => {
        this._hydratedFromPg = false
        await this.hydrateFromPostgres()
    }

    syncOrdersToServer = async (enc) => {
        const pending = (enc.danh_sach_chi_dinh || []).filter((o) => !o.server_order_id && o.trang_thai !== 'da_huy')
        if (pending.length === 0) return
        const bn = enc.benh_nhan || {}
        const tuoi = Number.parseInt(bn.tuoi, 10)
        try {
            const res = await this.post(
                '/api/v1/subclinical/workspace-orders',
                {
                    workspace_encounter_id: String(enc.id),
                    benh_nhan: {
                        ma: bn.ma || null,
                        ho_ten: bn.ho_ten || 'Bệnh nhân',
                        gioi_tinh: bn.gioi_tinh || null,
                        tuoi: Number.isNaN(tuoi) ? null : tuoi,
                        di_ung_thuoc: bn.di_ung_thuoc || null,
                    },
                    ly_do_vao_kham: enc.ly_do_vao_kham || enc.ai_triage?.trieu_chung_nhap || null,
                    chan_doan_so_bo: diagnosisText(enc),
                    dich_vu_ids: [...new Set(pending.map((o) => o.dich_vu_id).filter(Boolean))],
                },
                { __skipGlobalLoading: true }
            )
            const result = res?.data?.data
            enc.luot_kham_server_id = result?.luot_kham_id
            const returnedOrders = result?.orders || []
            returnedOrders.forEach((so) => {
                const o = pending.find(
                    (x) =>
                        !x.server_order_id &&
                        (String(x.dich_vu_id) === String(so.dich_vu_id) || Number(x.dich_vu_id) === Number(so.dich_vu_id))
                )
                if (o) {
                    o.server_order_id = Number(so.id)
                    o.trang_thai = so.trang_thai
                }
                const inList = (enc.danh_sach_chi_dinh || []).find(
                    (x) =>
                        !x.server_order_id &&
                        (String(x.dich_vu_id) === String(so.dich_vu_id) || Number(x.dich_vu_id) === Number(so.dich_vu_id))
                )
                if (inList) {
                    inList.server_order_id = Number(so.id)
                    inList.trang_thai = so.trang_thai
                }
            })
        } catch (e) {
            console.warn('Sync CLS orders to /api/v1/subclinical/workspace-orders error:', e)
            const errorMsg = pickErrorMessage(e, 'Không thể gửi chỉ định cận lâm sàng lên máy chủ')
            AppToast.error(errorMsg)
            throw new Error(errorMsg)
        }
    }


    reconcileQueueState = () => {
        for (const t of db.queue) {
            const enc = db.encounters[t.encounter_id] || db.encounters[String(t.encounter_id)]
            if (enc) {
                if (enc.is_locked) {
                    t.trang_thai = 'da_kham'
                    t.ghi_chu = 'Đã khám xong'
                } else {
                    const activeOrders = (enc.danh_sach_chi_dinh || []).filter((o) => o.trang_thai !== 'da_huy')
                    const pendingOrders = activeOrders.filter((o) => o.trang_thai !== 'da_co_ket_qua' && o.trang_thai !== 'da_duyet')
                    if (activeOrders.length > 0 && pendingOrders.length === 0) {
                        if (t.trang_thai === 'dang_kham') {
                            t.so_lan_goi = Math.max(t.so_lan_goi || 0, 1)
                            t.ghi_chu = 'Đang khám'
                        } else {
                            t.trang_thai = 'co_ket_qua_cls'
                            if (!t.ghi_chu || !t.ghi_chu.includes('CÓ KQ CLS')) {
                                t.ghi_chu = '⭐ CÓ KQ CLS: Đã có kết quả'
                            }
                        }
                    } else if (pendingOrders.length > 0 || t.trang_thai === 'tam_hoan') {
                        t.trang_thai = 'tam_hoan'
                        t.ghi_chu = t.ghi_chu || 'Chờ kết quả Cận lâm sàng'
                    } else if (t.trang_thai === 'dang_kham') {
                        t.so_lan_goi = Math.max(t.so_lan_goi || 0, 1)
                        t.ghi_chu = 'Đang khám'
                    }
                }
            }
        }
        const activeDangKham = db.queue.filter((t) => t.trang_thai === 'dang_kham')
        if (activeDangKham.length > 1) {
            const keepTicket = activeDangKham[activeDangKham.length - 1]
            activeDangKham.forEach((t) => {
                if (t !== keepTicket) {
                    t.trang_thai = 'cho_kham'
                    t.ghi_chu = 'Chờ khám'
                }
            })
        }
    }

    getMyQueue = async () => {
        await this.hydrateFromPostgres(true)
        this.reconcileQueueState()
        return delay(db.queue.map(ticketToQueueItem))
    }

    _transitionTicketToExam = async (ticket) => {
        const enc = db.encounters[ticket.encounter_id] || db.encounters[String(ticket.encounter_id)]
        const prevTicket = {
            trang_thai: ticket.trang_thai,
            so_lan_goi: ticket.so_lan_goi,
            ghi_chu: ticket.ghi_chu,
        }
        const prevStart = enc?.thoi_gian_bat_dau ?? null

        ticket.trang_thai = 'dang_kham'
        ticket.so_lan_goi = (ticket.so_lan_goi || 0) + 1
        ticket.ghi_chu = 'Đang khám'
        if (enc && !enc.thoi_gian_bat_dau) {
            enc.thoi_gian_bat_dau = new Date().toISOString()
        }

        try {
            await this.persistToPostgres({ queue: [ticket] })
        } catch (error) {
            Object.assign(ticket, prevTicket)
            if (enc) enc.thoi_gian_bat_dau = prevStart
            throw error
        }

        try {
            await this.hydrateFromPostgres(true)
        } catch {
        }

        const syncedTicket =
            db.queue.find(
                (t) => String(t.ticket_id) === String(ticket.ticket_id) || String(t.encounter_id) === String(ticket.encounter_id)
            ) || ticket
        return delay(ticketToQueueItem(syncedTicket))
    }

    callNext = async () => {
        await this.hydrateFromPostgres()
        this.reconcileQueueState()
        const current = db.queue.find((t) => t.trang_thai === 'dang_kham')
        if (current) {
            return reject(
                `Đang có bệnh nhân #${current.so_thu_tu_kham} (${current.ten_benh_nhan || 'Đang khám'}) trong phòng khám. Hoàn tất hoặc tạm hoãn trước khi gọi tiếp.`
            )
        }
        const eligible = db.queue.filter((t) => t.trang_thai === 'cho_kham' || t.trang_thai === 'co_ket_qua_cls')
        if (eligible.length === 0) return reject('Không còn bệnh nhân chờ khám.')

        const next = eligible.sort((a, b) => {
            const aReturned = a.trang_thai === 'co_ket_qua_cls' || (a.ghi_chu && a.ghi_chu.includes('CÓ KQ CLS'))
            const bReturned = b.trang_thai === 'co_ket_qua_cls' || (b.ghi_chu && b.ghi_chu.includes('CÓ KQ CLS'))
            if (aReturned && !bReturned) return -1
            if (!aReturned && bReturned) return 1
            if (a.muc_do_uu_tien !== b.muc_do_uu_tien) return a.muc_do_uu_tien - b.muc_do_uu_tien
            return String(a.so_thu_tu_kham).localeCompare(String(b.so_thu_tu_kham), undefined, { numeric: true })
        })[0]

        return this._transitionTicketToExam(next)
    }

    startSpecificPatient = async (encounterIdOrTicketId) => {
        await this.hydrateFromPostgres()
        this.reconcileQueueState()
        const ticket = db.queue.find(
            (t) => String(t.encounter_id) === String(encounterIdOrTicketId) || String(t.ticket_id) === String(encounterIdOrTicketId)
        )
        if (!ticket) return reject('Không tìm thấy lượt khám trong hàng đợi')
        const enc = db.encounters[ticket.encounter_id] || db.encounters[String(ticket.encounter_id)]
        if (ticket.trang_thai === 'dang_kham' && enc?.luot_kham_server_id) {
            return delay(ticketToQueueItem(ticket))
        }
        const current = db.queue.find(
            (t) => t.trang_thai === 'dang_kham' && String(t.encounter_id) !== String(ticket.encounter_id) && String(t.ticket_id) !== String(ticket.ticket_id)
        )
        if (current) {
            return reject(
                `Đang có bệnh nhân #${current.so_thu_tu_kham} (${current.ten_benh_nhan || 'Đang khám'}) trong phòng khám. Hoàn tất hoặc tạm hoãn ca hiện tại trước khi bắt đầu ca mới.`
            )
        }
        return this._transitionTicketToExam(ticket)
    }

    recall = async (ticketId) => {
        const t = db.queue.find((x) => x.ticket_id === ticketId)
        if (!t) return reject('Không tìm thấy số thứ tự')
        const prevCalls = t.so_lan_goi
        t.so_lan_goi = (t.so_lan_goi || 0) + 1
        try {
            await this.persistToPostgres({ queue: [t] })
        } catch (error) {
            t.so_lan_goi = prevCalls
            throw error
        }
        return delay(ticketToQueueItem(t))
    }

    postponeTicket = async (ticketId, reason = 'Chờ kết quả Cận lâm sàng') => {
        const t = db.queue.find((x) => x.ticket_id === ticketId || x.encounter_id === ticketId)
        if (!t) return reject('Không tìm thấy lượt khám')
        const prevStatus = t.trang_thai
        const prevNote = t.ghi_chu
        t.trang_thai = 'tam_hoan'
        t.ghi_chu = reason
        try {
            await this.persistToPostgres({ queue: [t] })
        } catch (error) {
            t.trang_thai = prevStatus
            t.ghi_chu = prevNote
            throw error
        }
        return delay(ticketToQueueItem(t))
    }

    getEncounterSync = (encounterId) => db?.encounters?.[encounterId] || db?.encounters?.[String(encounterId)] || null
    getAllEncountersSync = () => db?.encounters || {}

    getEncounter = async (encounterId) => {
        await this.hydrateFromPostgres(true)
        this.reconcileQueueState()
        try {
            const enc = getEncounterOrThrow(encounterId)
            return delay(enc)
        } catch (e) {
            return reject(e.message)
        }
    }

    saveEncounterDraft = async (encounterId, patch) => {
        const enc = db.encounters[encounterId] || db.encounters[String(encounterId)]
        if (!enc) return reject('Không tìm thấy lượt khám')
        if (enc.is_locked) return reject('Bệnh án đã khóa, không thể sửa.')
        if (demoMode) {
            await this.persistToPostgres({ encounters: { [encounterId]: patch } })
            Object.assign(enc, patch)
            return { data: { saved_at: new Date().toISOString() } }
        }
        if (!enc.thoi_gian_bat_dau) {
            enc.thoi_gian_bat_dau = new Date().toISOString()
        }
        Object.assign(enc, patch)
        await this.persistToPostgres({ encounters: { [encounterId]: patch } })
        return delay({ saved_at: new Date().toISOString() }, 120)
    }

    createOrders = async (encounterId, dichVuIds) => {
        const enc = db.encounters[encounterId] || db.encounters[String(encounterId)]
        if (!enc) return reject('Không tìm thấy lượt khám')
        const existing = new Set((enc.danh_sach_chi_dinh || []).filter((o) => o.trang_thai !== 'da_huy').map((o) => String(o.dich_vu_id)))
        if (demoMode) {
            if (!enc.luot_kham_server_id) return reject('Cần bắt đầu khám trước khi gửi chỉ định.')
            for (const id of new Set(dichVuIds.map(Number))) {
                if (!existing.has(String(id))) {
                    await this.post(`/api/v1/clinical/encounters/${enc.luot_kham_server_id}/orders`, { dich_vu_id: id })
                }
            }
            const ticket = db.queue.find((item) => item.encounter_id === encounterId)
            if (ticket) {
                await this.persistToPostgres({
                    queue: [{ ...ticket, trang_thai: 'tam_hoan', ghi_chu: 'Chờ kết quả Cận lâm sàng' }],
                })
            }
            await this.reloadFromPostgres()
            return delay(db.encounters[encounterId]?.danh_sach_chi_dinh || [])
        }
        const allServices = (await this.getServicesCatalog()) || []
        dichVuIds
            .filter((id) => !existing.has(String(id)))
            .forEach((id) => {
                const s = allServices.find((x) => String(x.id) === String(id))
                if (!s) return
                enc.danh_sach_chi_dinh.push({
                    id: db.nextId++,
                    luot_kham_id: encounterId,
                    dich_vu_id: s.id,
                    ma_dich_vu: s.ma_dich_vu,
                    ten_dich_vu: s.ten_dich_vu,
                    nhom_dich_vu: s.nhom_dich_vu,
                    trang_thai: 'da_chi_dinh',
                    ket_qua_phan_loai: null,
                    ket_qua_chi_tiet: null,
                    tep_dinh_kem_url: null,
                    thoi_gian_chi_dinh: new Date().toISOString(),
                })
            })
        const ticket = db.queue.find(
            (t) =>
                String(t.encounter_id) === String(encounterId) ||
                (enc?.lich_kham_id && String(t.ticket_id) === String(enc.lich_kham_id)) ||
                (enc?.ticket_id && String(t.ticket_id) === String(enc.ticket_id)) ||
                (enc?.benh_nhan?.id && String(t.patient_id) === String(enc.benh_nhan.id))
        )
        if (ticket) {
            ticket.trang_thai = 'tam_hoan'
            ticket.ghi_chu = 'Chờ kết quả Cận lâm sàng'
        }

        try {
            await this.syncOrdersToServer(enc)
        } catch (e) {
            enc.danh_sach_chi_dinh = (enc.danh_sach_chi_dinh || []).filter((o) => Boolean(o.server_order_id))
            throw e
        }
        await this.persistToPostgres({ queue: ticket ? [ticket] : [] })
        try {
            clinicalEventBridge.emit(CLINICAL_EVENTS.CLS_ORDERED, {
                encounterId,
                orders: enc.danh_sach_chi_dinh,
            })
        } catch (e) {
            console.warn('Bridge emit CLS_ORDERED error:', e)
        }
        return delay(enc.danh_sach_chi_dinh)
    }

    cancelOrder = async (encounterId, orderId) => {
        const enc = db.encounters[encounterId] || db.encounters[String(encounterId)]
        const o = enc?.danh_sach_chi_dinh?.find((x) => x.id === orderId)
        if (!o) return reject('Không tìm thấy chỉ định')
        if (o.trang_thai !== 'da_chi_dinh') return reject('Chỉ hủy được chỉ định chưa thực hiện.')
        if (o.server_order_id) {
            await this.post(`/api/v1/subclinical/orders/${o.server_order_id}/cancel?ly_do=${encodeURIComponent('Bác sĩ hủy chỉ định')}`, {})
        }
        enc.danh_sach_chi_dinh = enc.danh_sach_chi_dinh.filter((x) => x.id !== orderId)
        this.saveLocalWorkspaceCache()
        return delay(enc.danh_sach_chi_dinh)
    }

    completeEncounter = async (encounterId, payload) => {
        const enc = db.encounters[encounterId] || db.encounters[String(encounterId)]
        if (!enc) return reject('Không tìm thấy lượt khám')
        const primary = (payload.danh_sach_chan_doan || []).filter((d) => d.loai_chan_doan === 'chinh')
        if (primary.length !== 1) return reject('Cần đúng 1 chẩn đoán chính (ICD-10) trước khi hoàn tất khám.')
        const pendingOrders = (enc.danh_sach_chi_dinh || []).filter(
            (o) => o.trang_thai !== 'da_huy' && o.trang_thai !== 'da_co_ket_qua' && o.trang_thai !== 'da_duyet'
        )
        const ticket = db.queue.find(
            (t) =>
                String(t.encounter_id) === String(encounterId) ||
                (enc?.lich_kham_id && String(t.ticket_id) === String(enc.lich_kham_id)) ||
                (enc?.ticket_id && String(t.ticket_id) === String(enc.ticket_id)) ||
                (enc?.benh_nhan?.id && String(t.patient_id) === String(enc.benh_nhan.id))
        )
        if (ticket?.trang_thai === 'tam_hoan' || pendingOrders.length > 0) {
            return reject(
                `Không thể hoàn tất lượt khám: còn ${pendingOrders.length} chỉ định cận lâm sàng đang thực hiện dở dang chưa có kết quả.`
            )
        }
        if (demoMode) {
            if (!enc.luot_kham_server_id) return reject('Cần bắt đầu khám trước khi hoàn tất.')
            await this.persistToPostgres({ encounters: { [encounterId]: payload } })
            await this.post(`/api/v1/clinical/encounters/${enc.luot_kham_server_id}/complete`, {
                ket_luan_dieu_tri: payload.ket_luan_dieu_tri || null,
                loi_dan_bac_si: payload.loi_dan_bac_si || null,
                ngay_hen_tai_kham: payload.ngay_hen_tai_kham || null,
            })
            await this.reloadFromPostgres()
            clinicalEventBridge.emit(CLINICAL_EVENTS.ENCOUNTER_COMPLETED, { encounterId })
            return delay(db.encounters[encounterId])
        }
        if (enc.luot_kham_server_id) {
            const syncPatch = { ...payload }
            const currentRxState = enc?.don_thuoc?.trang_thai || enc?.trang_thai_don_thuoc || ''
            if (['SIGNED', 'ISSUED', 'SUBMISSION_PENDING', 'SUBMITTED', 'ACCEPTED'].includes(currentRxState)) {
                delete syncPatch.danh_sach_thuoc
                delete syncPatch.don_thuoc
            }
            this._stateEpoch += 1
            await this.put(
                '/api/v1/clinical/workspace-state',
                { queue: [], encounters: { [encounterId]: syncPatch } },
                { __skipGlobalLoading: true }
            )
            await this.post(`/api/v1/clinical/encounters/${enc.luot_kham_server_id}/complete`, {
                ket_luan_dieu_tri: payload.ket_luan_dieu_tri || null,
                loi_dan_bac_si: payload.loi_dan_bac_si || null,
                ngay_hen_tai_kham: payload.ngay_hen_tai_kham || null,
            })
            await this.reloadFromPostgres()
        } else {
            Object.assign(enc, payload, { is_locked: true, thoi_gian_khoa: new Date().toISOString() })
            if (ticket) {
                ticket.trang_thai = 'da_kham'
                ticket.ghi_chu = 'Đã khám xong'
            }
            this.saveLocalWorkspaceCache()
        }
        const finalEnc = db.encounters[encounterId] || db.encounters[String(encounterId)] || enc
        try {
            clinicalEventBridge.emit(CLINICAL_EVENTS.ENCOUNTER_COMPLETED, {
                encounterId,
                encounter: finalEnc,
            })
        } catch {}

        return delay(finalEnc)
    }

    _resolveAmendmentServerEncounterId = async (encounterId) => {
        const directId = /^\d+$/.test(String(encounterId ?? '')) ? Number(encounterId) : null
        if (directId) return directId
        let enc = db.encounters[encounterId] || db.encounters[String(encounterId)]
        if (!enc?.luot_kham_server_id) {
            await this.hydrateFromPostgres(true)
            enc = db.encounters[encounterId] || db.encounters[String(encounterId)]
        }
        return enc?.luot_kham_server_id || null
    }

    _resolveAmendmentEntityId = (enc, payload, serverEncounterId) => {
        const entityType = payload.thuc_the_loai || 'CHAN_DOAN'
        if (payload.thuc_the_id && Number(payload.thuc_the_id) > 1) {
            return Number(payload.thuc_the_id)
        }
        if (entityType === 'CHAN_DOAN') {
            const primary = enc?.danh_sach_chan_doan?.find((d) => d.loai_chan_doan === 'chinh')
            return primary?.id || enc?.danh_sach_chan_doan?.[0]?.id || payload.thuc_the_id || 1
        }
        if (entityType === 'DON_THUOC') {
            return enc?.don_thuoc?.id || payload.thuc_the_id || 1
        }
        if (entityType === 'CHI_DINH') {
            const activeOrder = enc?.danh_sach_chi_dinh?.find((o) => o.trang_thai !== 'da_huy')
            return activeOrder?.server_order_id || activeOrder?.id || payload.thuc_the_id || 1
        }
        if (entityType === 'KET_LUAN') {
            return serverEncounterId || payload.thuc_the_id || 1
        }
        return payload.thuc_the_id || 1
    }

    createAmendment = async (encounterId, payload) => {
        const enc = db.encounters[encounterId] || db.encounters[String(encounterId)]
        const serverEncounterId = await this._resolveAmendmentServerEncounterId(encounterId)
        const resolvedEnc = db.encounters[encounterId] || db.encounters[String(encounterId)] || enc

        if (!serverEncounterId) {
            if (demoMode) {
                return reject('Không tìm thấy hồ sơ lượt khám trên máy chủ để tạo biên bản đính chính.')
            }
            if (!resolvedEnc?.is_locked) return reject('Chỉ tạo biên bản đính chính cho bệnh án đã khóa.')
            const amendment = { id: db.nextId++, trang_thai: 'CHO_PHE_DUYET', ...payload }
            this.saveLocalWorkspaceCache()
            return delay(amendment)
        }

        const thucTheId = this._resolveAmendmentEntityId(resolvedEnc, payload, serverEncounterId)
        try {
            const res = await this.post(
                `/api/v1/clinical/encounters/${serverEncounterId}/amendments`,
                {
                    thuc_the_loai: payload.thuc_the_loai || 'CHAN_DOAN',
                    thuc_the_id: thucTheId,
                    ly_do_text: payload.ly_do_text,
                    noi_dung_moi_json: payload.noi_dung_moi_json || { noi_dung: payload.noi_dung_moi || '' },
                    muc_do_nghiem_trong: payload.muc_do_nghiem_trong || 'TRUNG_BINH',
                    ghi_chu: payload.ghi_chu || null,
                },
                { __skipGlobalError: true }
            )
            return res.data?.data || res.data
        } catch (error) {
            if (demoMode || error?.response) {
                return reject(pickErrorMessage(error, 'Không thể gửi biên bản đính chính'))
            }
            if (!resolvedEnc?.is_locked) return reject('Chỉ tạo biên bản đính chính cho bệnh án đã khóa.')
            const amendment = { id: db.nextId++, trang_thai: 'CHO_PHE_DUYET', ...payload }
            this.saveLocalWorkspaceCache()
            return delay(amendment)
        }
    }

    getEncounterAmendments = async (encounterId) => {
        try {
            const serverEncounterId = await this._resolveAmendmentServerEncounterId(encounterId)
            if (!serverEncounterId) return []
            const res = await this.get(`/api/v1/clinical/encounters/${serverEncounterId}/amendments`, {
                __skipGlobalLoading: true,
                __skipGlobalError: true,
                __skipRefresh: true,
            })
            return res.data?.data || res.data || []
        } catch {
            return []
        }
    }

    rateAiSuggestion = async (encounterId, payload) => {
        const enc = db.encounters[encounterId]
        const analysisId = enc?.ai_triage?.phan_tich_ai_id
        if (!analysisId) return reject('Lượt khám này chưa được liên kết với kết quả phân tích AI từ lịch hẹn.')
        const response = await this.post('/api/v1/clinical/ai-feedback', {
            phan_tich_ai_id: analysisId,
            so_sao: payload.so_sao,
            nhan_xet: payload.nhan_xet || null,
        })
        if (enc) enc.danh_gia_ai = { ...payload, phan_tich_ai_id: analysisId, id: response?.data?.data?.id }
        this.saveLocalWorkspaceCache()
        return delay(enc.danh_gia_ai, 150)
    }

    getServices = async () => {
        if (demoMode) {
            const res = await this.get('/api/v1/medical/services', { __skipGlobalLoading: true })
            return res?.data?.data || []
        }
        try {
            const res = await this.get('/api/v1/medical/services', { __skipGlobalLoading: true })
            if (res?.data?.data && res.data.data.length > 0) return res.data.data
        } catch {
        }
        return delay(FALLBACK_SERVICES, 100)
    }

    getServicesCatalog = async () => {
        const res = await this.getServices()
        return Array.isArray(res) ? res : res?.data || []
    }

    searchIcd10 = async (keyword) => {
        try {
            const q = String(keyword || '').trim()
            const res = await this.get(`/api/v1/medical/icd10?keyword=${encodeURIComponent(q)}&limit=25`, { __skipGlobalLoading: true })
            if (Array.isArray(res?.data?.data)) return res.data.data
        } catch {
        }
        const q = String(keyword || '').trim().toLowerCase()
        const result = FALLBACK_ICD10.filter((x) => x.ma.toLowerCase().includes(q) || x.ten.toLowerCase().includes(q)).slice(0, 15)
        return delay(result, 50)
    }

    searchDrugs = async (keyword) => {
        try {
            const q = String(keyword || '').trim()
            const res = await this.get(`/api/v1/medical/drugs?keyword=${encodeURIComponent(q)}&limit=25`, { __skipGlobalLoading: true })
            if (Array.isArray(res?.data?.data)) return res.data.data
        } catch {
        }
        const q = String(keyword || '').trim().toLowerCase()
        const result = FALLBACK_DRUGS.filter((x) => x.ten_thuoc.toLowerCase().includes(q) || x.hoat_chat.toLowerCase().includes(q)).slice(0, 15)
        return delay(result, 100)
    }

    getClsWorklist = async ({ nhom, tuKhoa, ngay, tatCaNgay } = {}) => {
        if (!demoMode) await this.hydrateFromPostgres()
        const params = new URLSearchParams({ trang_thai: 'tat_ca' })
        if (nhom && nhom !== 'ALL') {
            params.set('nhom_dich_vu', nhom)
        }
        if (tuKhoa?.trim()) {
            params.set('tu_khoa', tuKhoa.trim())
        }
        if (tatCaNgay) {
            params.set('tat_ca_ngay', 'true')
        } else if (ngay) {
            params.set('ngay', ngay)
        }
        const res = await this.get(`/api/v1/subclinical/queue?${params}`, { __skipGlobalLoading: true })
        const items = res?.data?.data?.items || []
        return { data: items.filter((it) => it.trang_thai !== 'da_huy').map(toWorklistItem) }
    }

    startOrder = async (orderId) => {
        const res = await this.post(`/api/v1/subclinical/orders/${orderId}/start`, {})
        const trangThai = res?.data?.data?.trang_thai || 'dang_thuc_hien'
        if (demoMode) return { data: { id: orderId, trang_thai: trangThai } }
        await this.reloadFromPostgres()
        const mirror = findMirrorOrder(orderId)
        if (mirror && mirror.order.trang_thai === 'da_chi_dinh') {
            mirror.order.trang_thai = trangThai
            this.saveLocalWorkspaceCache()
        }
        return { data: { id: orderId, trang_thai: trangThai } }
    }

    submitOrderResult = async (orderId, payload) => {
        const final = payload.trang_thai === 'da_co_ket_qua'
        let trangThai = payload.trang_thai
        const imaging = payload.ket_qua_chi_tiet?.loai === 'CDHA'
        if (imaging) {
            const res = await this.saveImagingResult(orderId, payload, final)
            trangThai = res?.data?.data?.trang_thai || trangThai
        }
        if (final && !imaging) {
            const detail = payload.ket_qua_chi_tiet
            const res = await this.post(`/api/v1/subclinical/orders/${orderId}/results`, {
                ket_qua_chi_tiet: typeof detail === 'string' ? detail : JSON.stringify(detail ?? {}),
                ket_qua_phan_loai: payload.ket_qua_phan_loai || 'BINH_THUONG',
                tri_so_chi_tiet: detail && typeof detail === 'object' ? detail : {},
                file_dinh_kem_urls: payload.tep_dinh_kem_url ? [payload.tep_dinh_kem_url] : [],
            })
            trangThai = res?.data?.data?.trang_thai || trangThai
        }
        const result = { ...payload, id: orderId, trang_thai: trangThai }
        if (final) result.thoi_gian_tra_ket_qua = new Date().toISOString()

        let mirror = null
        try {
            if (!demoMode) await this.reloadFromPostgres()
            mirror = demoMode ? null : findMirrorOrder(orderId)
            if (mirror) {
                const patch = { ...result }
                delete patch.id
                Object.assign(mirror.order, patch)
                const ticket = final ? db.queue.find((t) => t.encounter_id === mirror.enc.id) : null
                if (ticket) {
                    ticket.trang_thai = 'co_ket_qua_cls'
                    ticket.muc_do_uu_tien = 0
                    ticket.ghi_chu = `⭐ CÓ KQ CLS: ${mirror.order.ten_dich_vu}`
                }
                this.saveLocalWorkspaceCache()
            }
        } catch {}

        if (final) {
            try {
                clinicalEventBridge.emit(CLINICAL_EVENTS.CLS_RESULT_RETURNED, {
                    orderId,
                    order: mirror?.order || result,
                    encounterId: mirror?.enc?.id,
                })
            } catch {}
        }

        return result
    }

    uploadFile = async (payload) => {
        const file = payload instanceof File || payload instanceof Blob ? payload : payload?.file
        const orderId = payload?.orderId
        if (!file) return reject('Không có tệp hợp lệ để tải lên')
        if (!orderId) return reject('Thiếu mã chỉ định CLS để lưu tệp đính kèm')
        try {
            const res = await this.uploadClsImage(orderId, file)
            const url = res?.data?.data?.url
            if (!url) return reject('Máy chủ không trả về đường dẫn tệp sau khi tải lên')
            return { url, ten_tep: file.name || 'tep-ket-qua.png' }
        } catch (err) {
            return reject(pickErrorMessage(err, 'Không thể tải tệp kết quả lên máy chủ'))
        }
    }

    getImagingResult = (orderId) =>
        this.get(`/api/v1/subclinical/orders/${orderId}/imaging-result`, { __skipGlobalLoading: true })

    saveImagingResult = (orderId, payload, final) => {
        const detail = payload.ket_qua_chi_tiet || {}
        return this.post(`/api/v1/subclinical/orders/${orderId}/imaging-result`, {
            mo_ta_hinh_anh: detail.mo_ta || null,
            ket_luan: detail.ket_luan || null,
            de_nghi: detail.de_nghi || null,
            ket_qua_phan_loai: payload.ket_qua_phan_loai || 'BINH_THUONG',
            hoan_tat: final,
        })
    }

    uploadClsImage = (orderId, file, onProgress) => {
        const form = new FormData()
        form.append('file', file)
        return this.post(`/api/v1/subclinical/orders/${orderId}/files`, form, {
            headers: { 'Content-Type': 'multipart/form-data' },
            __skipGlobalLoading: true,
            onUploadProgress: (e) => onProgress?.(e.total ? Math.round((e.loaded * 100) / e.total) : 0),
        })
    }

    deleteClsImage = (url, orderId) => {
        const raw = String(url || '')
        const matchCloud = raw.match(/\/cls\/(\d+)\/([0-9a-f]{32}\.(?:jpg|png))/)
        if (matchCloud) {
            return this.delete(`/api/v1/subclinical/orders/${matchCloud[1]}/files/${matchCloud[2]}`)
        }
        const matchHex = raw.match(/([0-9a-f]{32}\.(?:jpg|png))/)
        if (orderId && matchHex) {
            return this.delete(`/api/v1/subclinical/orders/${orderId}/files/${matchHex[1]}`)
        }
        return this.delete(url)
    }

    fetchClsImageBlob = async (url) => {
        const res = await this.get(url, { responseType: 'blob', __skipGlobalLoading: true })
        return res.data
    }

    getSpecialtyExam = async (encounterId, deptCode) => {
        try {
            const res = await this.get(`/api/v1/clinical/encounters/${encounterId}/specialty/${deptCode}`)
            return res?.data?.data ?? null
        } catch {
            return db.encounters[encounterId]?.specialtyExams?.[deptCode] || null
        }
    }

    getAllSpecialtyExams = async (encounterId) => {
        try {
            const res = await this.get(`/api/v1/clinical/encounters/${encounterId}/specialties`)
            return res?.data?.data ?? {}
        } catch {
            return db.encounters[encounterId]?.specialtyExams || {}
        }
    }

    saveSpecialtyExam = async (encounterId, deptCode, data) => {
        try {
            const res = await this.put(`/api/v1/clinical/encounters/${encounterId}/specialty/${deptCode}`, { data })
            if (db.encounters[encounterId]) {
                db.encounters[encounterId].specialtyExams = {
                    ...(db.encounters[encounterId].specialtyExams || {}),
                    [deptCode]: res?.data?.data ?? data,
                }
                this.saveLocalWorkspaceCache()
            }
            return res?.data?.data ?? data
        } catch {
            if (db.encounters[encounterId]) {
                db.encounters[encounterId].specialtyExams = {
                    ...(db.encounters[encounterId].specialtyExams || {}),
                    [deptCode]: data,
                }
                this.saveLocalWorkspaceCache()
            }
            return data
        }
    }

    copyOldPrescription = async (encounterId, sourcePrescriptionId, fallbackItems = []) => {
        try {
            const res = await this.post(
                `/api/v1/clinical/encounters/${encounterId}/copy-prescription/${sourcePrescriptionId}`,
                {}
            )
            return res?.data?.data
        } catch {
            const enc = db.encounters[encounterId]
            if (enc && fallbackItems.length) {
                enc.don_thuoc = {
                    id: db.nextId++,
                    trang_thai: 'NHAP',
                    ghi_chu_don_thuoc: `[Sao chép từ đơn thuốc cũ #${sourcePrescriptionId}]`,
                    danh_sach_chi_tiet: structuredClone(fallbackItems),
                }
                await this.persistToPostgres({
                    encounters: {
                        [encounterId]: {
                            don_thuoc: enc.don_thuoc,
                            danh_sach_thuoc: enc.don_thuoc.danh_sach_chi_tiet,
                        },
                    },
                })
                return enc.don_thuoc
            }
            return null
        }
    }

    getLabTemplate = async (orderId) => {
        const res = await this.get(`/api/v1/subclinical/orders/${orderId}/lab-template`, { __skipGlobalLoading: true })
        return { data: res?.data?.data }
    }

    submitLabResult = async (orderId, body) => {
        const res = await this.post(`/api/v1/subclinical/orders/${orderId}/lab-results`, body)
        const { trang_thai, ket_qua: kq } = res.data.data
        const result = {
            id: orderId,
            trang_thai,
            trang_thai_ket_qua: kq.trang_thai_ket_qua,
            ket_qua_phan_loai: kq.ket_qua_phan_loai,
            ket_qua_chi_tiet: {
                loai: 'XET_NGHIEM',
                chi_so: kq.chi_so,
                chi_tiet: kq.chi_tiet,
                ket_luan: kq.ket_luan,
                ghi_chu: kq.ghi_chu,
            },
        }
        if (!body.luu_nhap) {
            await this.syncReturnedResultToWorkspace(orderId, {
                trang_thai,
                trang_thai_ket_qua: kq.trang_thai_ket_qua,
                ket_qua_phan_loai: kq.ket_qua_phan_loai,
                ket_qua_chi_tiet: result.ket_qua_chi_tiet,
                thoi_gian_tra_ket_qua: new Date().toISOString(),
            })
        }
        try {
            clinicalEventBridge.emit(CLINICAL_EVENTS.CLS_RESULT_RETURNED, {
                orderId,
                order: result,
            })
        } catch (e) {
            console.warn('Bridge emit CLS_RESULT_RETURNED error:', e)
        }
        return { data: result }
    }

    approveOrder = async (orderId) => {
        const res = await this.post(`/api/v1/subclinical/orders/${orderId}/approve`, {})
        const data = res.data.data
        const patch = toMirrorPatch(data.ket_qua)
        await this.syncReturnedResultToWorkspace(orderId, patch)
        return { data: { id: orderId, ...patch, trang_thai_ket_qua: data.trang_thai_ket_qua, nguoi_duyet: data.nguoi_duyet.ho_ten } }
    }

    getClsReport = async (orderId) => {
        const res = await this.get(`/api/v1/subclinical/orders/${orderId}/report`, { __skipGlobalLoading: true })
        return res?.data?.data
    }

    getCompletedEncounters = async ({ days = 30, limit = 100 } = {}) => {
        const res = await this.get(`/api/v1/clinical/doctor/completed-encounters?days=${days}&limit=${limit}`, {
            __skipGlobalLoading: true,
            __skipGlobalError: true,
        })
        const items = res?.data?.data
        return Array.isArray(items) ? items : []
    }

    signPrescription = async (encounterId, payload) => {
        const drugRows = Array.isArray(payload?.danh_sach_thuoc) ? payload.danh_sach_thuoc : []
        if (drugRows.length === 0) {
            return reject('Vui lòng kê ít nhất 1 loại thuốc vào đơn trước khi ký số!')
        }

        const sigData = payload?.chu_ky_so || `SHA256:SIG:${encounterId || 'EXAM'}:${Date.now()}`
        const draftPatch = {
            danh_sach_thuoc: drugRows,
            loi_dan_uong_thuoc: payload?.loi_dan_uong_thuoc || '',
            ...(Array.isArray(payload?.danh_sach_chan_doan) ? { danh_sach_chan_doan: payload.danh_sach_chan_doan } : {}),
        }
        await this.saveEncounterDraft(encounterId, draftPatch)
        await this.reloadFromPostgres()

        const enc = db.encounters[encounterId] || db.encounters[String(encounterId)]
        if (!enc?.luot_kham_server_id) {
            return reject('Cần bắt đầu phiên khám trên hệ thống trước khi ký số đơn thuốc!')
        }

        let rxId = enc?.don_thuoc?.id
        let rxState = enc?.don_thuoc?.trang_thai || 'DRAFT'

        if (!rxId) {
            const formattedItems = drugRows.map((m) => {
                const sang = String(m.sang ?? m.lieu_sang ?? '')
                const trua = String(m.trua ?? m.lieu_trua ?? '')
                const chieu = String(m.chieu ?? m.lieu_chieu ?? '')
                const toi = String(m.toi ?? m.lieu_toi ?? '')
                const days = Math.max(1, parseInt(m.so_ngay_dung, 10) || 5)
                const slotSum = [sang, trua, chieu, toi].reduce((acc, v) => acc + (parseFloat(v) || 0), 0)
                const qty = Math.max(1, parseInt(m.so_luong, 10) || Math.round(slotSum * days) || 1)
                return {
                    ten_thuoc: m.ten_thuoc,
                    hoat_chat: m.hoat_chat || null,
                    ham_luong: m.ham_luong || null,
                    don_vi_tinh: m.don_vi_tinh || 'Viên',
                    so_luong: qty,
                    lieu_sang: sang,
                    lieu_trua: trua,
                    lieu_chieu: chieu,
                    lieu_toi: toi,
                    cach_dung: m.cach_dung || 'Uống theo chỉ định bác sĩ',
                    so_ngay_dung: days,
                }
            })
            const createRes = await this.post(`/api/v1/clinical/encounters/${enc.luot_kham_server_id}/prescriptions`, {
                so_ngay_dung: formattedItems[0]?.so_ngay_dung || 5,
                loi_dan_uong_thuoc: payload?.loi_dan_uong_thuoc || '',
                danh_sach_thuoc: formattedItems,
            })
            const createdRx = createRes?.data?.data || createRes?.data
            rxId = createdRx?.id
            rxState = createdRx?.trang_thai || 'DRAFT'
        }

        if (!rxId) {
            return reject('Không thể khởi tạo đơn thuốc trên máy chủ để ký số!')
        }

        if (rxState === 'DRAFT') {
            await this.post(`/api/v1/clinical/prescriptions/${rxId}/validate`, {})
            rxState = 'VALIDATED'
        }

        let signedRx = enc?.don_thuoc
        if (rxState === 'VALIDATED') {
            const signRes = await this.post(`/api/v1/clinical/prescriptions/${rxId}/sign`, {
                chu_ky_so: sigData,
            })
            signedRx = signRes?.data?.data || signRes?.data
        }

        await this.reloadFromPostgres()
        const refreshedEnc = db.encounters[encounterId] || db.encounters[String(encounterId)] || enc
        const finalRx = refreshedEnc?.don_thuoc || signedRx || {}
        return {
            data: {
                ...finalRx,
                status: finalRx.trang_thai || 'SIGNED',
                trang_thai: finalRx.trang_thai || 'SIGNED',
                ngay_ky: finalRx.ngay_ky || new Date().toISOString(),
                chu_ky_so: finalRx.chu_ky_so || sigData,
                nguoi_ky: refreshedEnc?.ten_bac_si || refreshedEnc?.bac_si?.ho_ten || 'Bác sĩ điều trị',
            },
        }
    }

    syncPrescriptionGateway = async (encounterId) => {
        await this.reloadFromPostgres()
        const enc = db.encounters[encounterId] || db.encounters[String(encounterId)]
        const rxId = enc?.don_thuoc?.id
        if (!rxId) {
            throw new Error('Vui lòng kê thuốc và thực hiện Ký số điện tử trước khi đồng bộ lên Cổng Quốc gia!')
        }
        const res = await this.post(`/api/v1/compliance/prescriptions/${rxId}/sync`, {})
        const synced = res?.data?.data || res?.data
        await this.reloadFromPostgres()
        return synced
    }

    pollReturnedResults = async () => {
        if (this._returnedPollOff) return []
        if (this._returnedPolling) return []
        this._returnedPolling = this._pollReturnedResultsOnce()
        try {
            return await this._returnedPolling
        } finally {
            this._returnedPolling = null
        }
    }

    _pendingReturnedItems = []

    _pollReturnedResultsOnce = async () => {
        let payload
        try {
            if (!this._returnedSince) {
                try {
                    this._returnedSince = localStorage.getItem('cls_returned_since') || sessionStorage.getItem('cls_returned_since') || null
                } catch {
                    this._returnedSince = null
                }
            }
            const query = this._returnedSince ? `?since=${encodeURIComponent(this._returnedSince)}` : ''
            const res = await this.get(`/api/v1/subclinical/returned-results${query}`, {
                __skipGlobalLoading: true,
                __skipGlobalError: true,
            })
            payload = res?.data?.data || {}
        } catch (e) {
            if (e?.response?.status === 403) this._returnedPollOff = true
            return []
        }

        const incomingItems = payload.items || []
        if (incomingItems.length === 0 && (!this._pendingReturnedItems || this._pendingReturnedItems.length === 0)) {
            if (payload.server_time) {
                this._returnedSince = payload.server_time
                try {
                    localStorage.setItem('cls_returned_since', payload.server_time)
                    sessionStorage.setItem('cls_returned_since', payload.server_time)
                } catch {}
            }
            return []
        }

        await this.reloadFromPostgres()

        this._pendingReturnedItems = this._pendingReturnedItems || []
        const pool = [...this._pendingReturnedItems]
        incomingItems.forEach((it) => {
            if (!pool.some((p) => String(p.chi_dinh_id) === String(it.chi_dinh_id))) {
                pool.push(it)
            }
        })

        const changed = []
        let dirty = false
        const remaining = []

        if (!this._processedReturnedKeys) {
            this._processedReturnedKeys = new Set()
        }

        pool.forEach((it) => {
            const itemKey = `${it.chi_dinh_id}:${it.thoi_gian_duyet || it.thoi_gian_tra_ket_qua || ''}`
            if (this._processedReturnedKeys.has(itemKey)) {
                return
            }
            const mirror = findMirrorOrder(it.chi_dinh_id, it.luot_kham_id, it.dich_vu_id)
            if (!mirror) {
                remaining.push(it)
                return
            }
            this._processedReturnedKeys.add(itemKey)
            const mirrorTime = mirror.order.thoi_gian_duyet || mirror.order.thoi_gian_tra_ket_qua
            const incomingTime = it.thoi_gian_duyet || it.thoi_gian_tra_ket_qua
            const alreadyDone = (mirror.order.trang_thai === 'da_co_ket_qua' || mirror.order.trang_thai === 'da_duyet') && sameInstant(mirrorTime, incomingTime)
            if (!alreadyDone) {
                applyReturnedResult(mirror, toMirrorPatch(it))
                dirty = true
                changed.push({
                    encounterId: mirror.enc.id,
                    patientName: mirror.enc.benh_nhan?.ho_ten,
                    order: structuredClone(mirror.order),
                })
            }
        })

        this._pendingReturnedItems = remaining.slice(-50)
        if (payload.server_time) {
            this._returnedSince = payload.server_time
            try {
                localStorage.setItem('cls_returned_since', payload.server_time)
                sessionStorage.setItem('cls_returned_since', payload.server_time)
            } catch {}
        }

        if (dirty) this.saveLocalWorkspaceCache()
        return changed
    }

    syncReturnedResultToWorkspace = async (orderId, result) => {
        let mirror = null
        const role = String(localStorage.getItem('userRole') || '').toUpperCase()
        if (role === 'BAC_SI' || role === 'ADMIN' || role === 'DOCTOR') {
            try {
                await this.reloadFromPostgres()
                mirror = findMirrorOrder(orderId)
                if (mirror) {
                    const patch = { ...result }
                    delete patch.id
                    applyReturnedResult(mirror, patch)
                    this.saveLocalWorkspaceCache()
                }
            } catch {}
        }
        try {
            clinicalEventBridge.emit(CLINICAL_EVENTS.CLS_RESULT_RETURNED, {
                orderId,
                order: mirror?.order || result,
                encounterId: mirror?.enc?.id,
            })
        } catch {}
    }
}

export const clinicalService = new ClinicalService()
export default clinicalService
