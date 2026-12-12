import { useState, useEffect, useMemo } from 'react'
import { useSelector, useDispatch } from 'react-redux'
import { useSearchParams } from 'react-router-dom'
import ExamWorkstationPage from './ExamWorkstationPage'
import DoctorScheduleTab from '../../components/doctor/DoctorScheduleTab'
import ExaminedHistoryTab from '../../components/doctor/ExaminedHistoryTab'
import { fetchDoctorQueueAsync } from '../../redux/actions/doctor/clinicalAction'
import { clinicalService } from '../../services/doctor/ClinicalService'

export default function DoctorDashboardPage() {
    const dispatch = useDispatch()
    const [searchParams, setSearchParams] = useSearchParams()
    const { user } = useSelector((state) => state.app.auth)
    const { queue = [] } = useSelector((state) => state.doctor.clinical)

    const tabParam = (searchParams.get('tab') || '').toUpperCase()
    const initialTab = tabParam === 'SCHEDULE' ? 'SCHEDULE' : tabParam === 'HISTORY' ? 'HISTORY' : 'EXAM'
    const [activeTab, setActiveTab] = useState(initialTab)

    useEffect(() => {
        dispatch(fetchDoctorQueueAsync())
    }, [dispatch])

    useEffect(() => {
        if (tabParam === 'SCHEDULE' || tabParam === 'HISTORY' || tabParam === 'EXAM') {
            setActiveTab(tabParam)
        }
    }, [tabParam])

    const handleTabChange = (newTab) => {
        setActiveTab(newTab)
        if (newTab === 'HISTORY' || newTab === 'EXAM') {
            dispatch(fetchDoctorQueueAsync({ silent: true }))
        }
        const nextParams = new URLSearchParams(searchParams)
        if (newTab === 'EXAM') {
            nextParams.delete('tab')
        } else {
            nextParams.set('tab', newTab.toLowerCase())
        }
        setSearchParams(nextParams, { replace: true })
    }

    const activeQueueCount = useMemo(() => {
        const allEncounters = clinicalService.getAllEncountersSync()
        return queue.filter((t) => {
            if (t.trang_thai === 'da_kham') return false
            const enc = allEncounters[t.encounter_id] || allEncounters[String(t.encounter_id)]
            return !enc?.is_locked
        }).length
    }, [queue])

    const examinedList = useMemo(() => {
        const allEncounters = clinicalService.getAllEncountersSync()
        const completedFromQueue = queue
            .filter((t) => {
                if (t.trang_thai === 'da_kham') return true
                const enc = allEncounters[t.encounter_id] || allEncounters[String(t.encounter_id)]
                return Boolean(enc?.is_locked)
            })
            .map((t, idx) => {
                const enc = clinicalService.getEncounterSync(t.encounter_id)
                const bn = enc?.benh_nhan || t.benh_nhan || {}
                const dxList = enc?.danh_sach_chan_doan || []
                const primaryDx = dxList.find((d) => d.loai_chan_doan === 'chinh') || dxList[0]
                const finalDiagnosis = primaryDx
                    ? `${primaryDx.ma_icd10} - ${primaryDx.ten_benh_chan_doan}`
                    : 'Chưa có chẩn đoán'

                const timeStr = enc?.thoi_gian_khoa
                    ? new Date(enc.thoi_gian_khoa).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
                    : ''
                const dateStr = enc?.thoi_gian_khoa
                    ? new Date(enc.thoi_gian_khoa).toLocaleDateString('vi-VN')
                    : new Date().toLocaleDateString('vi-VN')

                const clsOrders = (enc?.danh_sach_chi_dinh || []).filter((o) => o.trang_thai !== 'da_huy')
                const labTests = clsOrders.map((o) => o.ten_dich_vu)

                const rawRx = enc?.danh_sach_thuoc || enc?.don_thuoc?.danh_sach_thuoc || enc?.don_thuoc?.danh_sach_chi_tiet || []
                const prescriptions = rawRx.map((m, mIdx) => ({
                    id: m.id || mIdx + 1,
                    name: m.ten_thuoc,
                    activeIngredient: m.hoat_chat || '',
                    strength: m.ham_luong || '',
                    unit: m.don_vi_tinh || 'Viên',
                    totalQty: m.so_luong || 1,
                    days: m.so_ngay_dung || m.thoi_gian_dung_ngay || enc?.don_thuoc?.so_ngay_dung || '',
                    sang: m.lieu_sang ?? m.sang ?? '',
                    trua: m.lieu_trua ?? m.trua ?? '',
                    chieu: m.lieu_chieu ?? m.chieu ?? '',
                    toi: m.lieu_toi ?? m.toi ?? '',
                    usageNote: m.cach_dung || m.cach_dung_day_du || '',
                    dosage: m.cach_dung_day_du || m.cach_dung || 'Theo chỉ định',
                    quantity: `${m.so_luong || 1} ${m.don_vi_tinh || 'Viên'}`,
                }))

                const vitals = {
                    bloodPressure:
                        enc?.huyet_ap_tam_thu && enc?.huyet_ap_tam_truong
                            ? `${enc.huyet_ap_tam_thu}/${enc.huyet_ap_tam_truong}`
                            : enc?.huyet_ap_tam_thu
                            ? String(enc.huyet_ap_tam_thu)
                            : '',
                    heartRate: enc?.mach_lan_phut ? String(enc.mach_lan_phut) : '',
                    temperature: enc?.nhiet_do_c ? String(enc.nhiet_do_c) : '',
                    respiratoryRate: enc?.nhip_tho_lan_phut ? String(enc.nhip_tho_lan_phut) : '',
                    weight: enc?.can_nang_kg ? String(enc.can_nang_kg) : '',
                    height: enc?.chieu_cao_cm ? String(enc.chieu_cao_cm) : '',
                    spo2: enc?.spo2 ? String(enc.spo2) : '',
                    bmi: enc?.bmi ? String(enc.bmi) : '',
                }

                return {
                    id: t.ticket_id || t.encounter_id || idx + 1,
                    queueNumber: t.ticket_code || `#${String(t.so_thu_tu_kham).padStart(2, '0')}`,
                    patientId: t.patient_id,
                    patientCode: bn.ma || (t.so_thu_tu_kham ? `BN-2026-${String(t.so_thu_tu_kham).padStart(4, '0')}` : 'BN-2026'),
                    maKcb: enc?.ma_kcb || (enc?.luot_kham_server_id ? `KCB-${String(enc.luot_kham_server_id).padStart(4, '0')}` : ''),
                    fullName: t.ten_benh_nhan || bn.ho_ten || 'Bệnh nhân',
                    gender: t.gioi_tinh || bn.gioi_tinh || 'Nam',
                    age: t.tuoi || bn.tuoi || 30,
                    phone: bn.so_dien_thoai || '',
                    healthInsurance: bn.so_bhyt || bn.healthInsurance || '',
                    allergy: bn.di_ung_thuoc || enc?.tien_su_di_ung || '',
                    department: enc?.ten_chuyen_khoa || t.ten_chuyen_khoa || user?.department || '',
                    doctorName: user?.fullName || user?.ho_ten || user?.shortName || enc?.ten_bac_si || 'Bác sĩ điều trị',
                    status: 'COMPLETED',
                    completedAt: timeStr,
                    completedDate: dateStr,
                    chiefComplaint: enc?.ly_do_vao_kham || t.ly_do || '',
                    historyOfPresentIllness: enc?.benh_su || '',
                    physicalExam: enc?.kham_lam_sang_bo_phan || '',
                    vitals,
                    diagnoses: dxList,
                    finalDiagnosis,
                    clsOrders,
                    labTests,
                    prescriptions,
                    conclusion: enc?.ket_luan_dieu_tri || '',
                    medicationAdvice: enc?.loi_dan_uong_thuoc || enc?.don_thuoc?.loi_dan_uong_thuoc || '',
                    followUpDate: enc?.ngay_hen_tai_kham || '',
                    followUpAdvice: enc?.loi_dan_tai_kham || '',
                    rxCode: enc?.don_thuoc?.ma_don_thuoc || (enc?.don_thuoc?.id ? `DT-${enc.don_thuoc.id}` : ''),
                    doctorNotes: enc?.loi_dan_bac_si || enc?.ket_luan_dieu_tri || enc?.don_thuoc?.loi_dan_uong_thuoc || 'Đã hoàn tất phiên khám.',
                }
            })

        return completedFromQueue
    }, [queue, user])

    return (
        <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-1.5 w-fit">
                <nav className="flex items-center gap-1.5" aria-label="Doctor Workstation Tabs">
                    <button
                        type="button"
                        onClick={() => handleTabChange('EXAM')}
                        className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs transition cursor-pointer ${
                            activeTab === 'EXAM'
                                ? 'bg-gradient-to-r from-[#00A9E3] to-[#0077B6] text-white shadow-md shadow-sky-500/20'
                                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                        }`}
                    >
                        <span>🩺</span>
                        <span>Khám Bệnh</span>
                        <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${
                                activeTab === 'EXAM'
                                    ? 'bg-white/20 text-white'
                                    : 'bg-slate-200 text-slate-700'
                            }`}
                        >
                            {activeQueueCount}
                        </span>
                    </button>

                    <button
                        type="button"
                        onClick={() => handleTabChange('SCHEDULE')}
                        className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs transition cursor-pointer ${
                            activeTab === 'SCHEDULE'
                                ? 'bg-gradient-to-r from-[#00A9E3] to-[#0077B6] text-white shadow-md shadow-sky-500/20'
                                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                        }`}
                    >
                        <span>📅</span>
                        <span>Lịch Làm Việc &amp; Ca Trực</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => handleTabChange('HISTORY')}
                        className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs transition cursor-pointer ${
                            activeTab === 'HISTORY'
                                ? 'bg-gradient-to-r from-[#00A9E3] to-[#0077B6] text-white shadow-md shadow-sky-500/20'
                                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                        }`}
                    >
                        <span>📋</span>
                        <span>Bệnh Nhân Đã Khám</span>
                        <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${
                                activeTab === 'HISTORY'
                                    ? 'bg-white/20 text-white'
                                    : 'bg-slate-200 text-slate-700'
                            }`}
                        >
                            {examinedList.length}
                        </span>
                    </button>
                </nav>
            </div>

            <div className="min-w-0">
                {activeTab === 'EXAM' && (
                    <ExamWorkstationPage />
                )}

                {activeTab === 'SCHEDULE' && (
                    <DoctorScheduleTab doctorInfo={user} />
                )}

                {activeTab === 'HISTORY' && (
                    <ExaminedHistoryTab examinedList={examinedList} />
                )}
            </div>
        </div>
    )
}
