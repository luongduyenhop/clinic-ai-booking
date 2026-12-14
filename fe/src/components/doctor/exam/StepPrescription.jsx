import { useEffect, useState } from 'react'
import { useDispatch } from 'react-redux'
import { AutoComplete, Modal } from 'antd'
import { searchDrugsAsync, signPrescriptionAsync } from '../../../redux/actions/doctor/clinicalAction'
import { clinicalService } from '../../../services/doctor/ClinicalService'
import { useDebounce } from '../../../hooks/useDebounce'
import { useEscapeClose } from '../../../hooks/useEscapeClose'
import { LOCKED_RX_STATES, findAllergyConflict } from '../../../utils/constants/clinical'
import { ClinicIcon } from '../../common/ClinicIcon'
import { DOSE_SLOTS, computeQuantity } from './examHelpers'
import { AppToast } from '../../common/AppNotification'

const GRID = 'grid grid-cols-[26px_minmax(136px,1.35fr)_repeat(4,42px)_46px_58px_minmax(165px,2fr)_32px] items-center gap-1.5'


const QUICK_USAGE_TAGS = [
    'Uống sau ăn no',
    'Uống trước ăn 30 phút',
    'Uống khi sốt >= 38.5°C',
    'Uống trước khi đi ngủ',
    'Ngậm dưới lưỡi',
    'Uống nhiều nước',
]


const FOLLOW_UP_PRESETS = [
    { label: '3 ngày', days: 3 },
    { label: '5 ngày', days: 5 },
    { label: '7 ngày (1 tuần)', days: 7 },
    { label: '10 ngày', days: 10 },
    { label: '14 ngày (2 tuần)', days: 14 },
    { label: '30 ngày (1 tháng)', days: 30 },
]

const QUICK_NOTES = [
    'Uống thuốc đúng giờ, kiêng đồ chua cay dầu mỡ.',
    'Tái khám đúng hẹn hoặc khi có triệu chứng bất thường.',
    'Kiêng nước đá, súc họng nước muối ấm mỗi ngày.',
    'Nghỉ ngơi nhiều, uống đủ 2 lít nước ấm/ngày.',
]


function generateDoseText(sang, trua, chieu, toi, dvt = 'viên') {
    const parts = []
    if (sang && Number(sang) > 0) parts.push(`sáng ${sang} ${dvt}`)
    if (trua && Number(trua) > 0) parts.push(`trưa ${trua} ${dvt}`)
    if (chieu && Number(chieu) > 0) parts.push(`chiều ${chieu} ${dvt}`)
    if (toi && Number(toi) > 0) parts.push(`tối ${toi} ${dvt}`)
    if (parts.length === 0) return ''
    return `Uống ${parts.join(', ')} sau ăn`
}

export default function StepPrescription({ formik, encounter, locked, onOpenRxModal, onPrint, onOpenAdvancedModal }) {
    const demoMode = import.meta.env.VITE_DEMO_MODE === 'true'
    const dispatch = useDispatch()
    const { values, setFieldValue, handleChange } = formik
    const rows = values.danh_sach_thuoc || []
    const [keyword, setKeyword] = useState('')
    const [options, setOptions] = useState([])
    const debounced = useDebounce(keyword, 200)
    const allergy = encounter?.benh_nhan?.di_ung_thuoc
    const patientId = encounter?.benh_nhan?.id || encounter?.patient_id

    const checkAllergy = async (drug) => {
        try {
            const result = await clinicalService.checkDrugAllergy(patientId, drug?.hoat_chat, drug?.ten_thuoc)
            return result?.has_conflict ? result.details || 'Bệnh nhân có tiền sử dị ứng liên quan.' : null
        } catch {
            const local = findAllergyConflict(drug?.hoat_chat, allergy)
            return local ? `Thuốc thuộc nhóm ${local}, hồ sơ ghi nhận dị ứng "${allergy}".` : null
        }
    }

    const confirmAllergy = (title, lines) =>
        new Promise((resolve) => {
            Modal.confirm({
                title,
                width: 520,
                content: (
                    <div className="space-y-2 text-[13px]">
                        {lines.map((line) => (
                            <div key={line} className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-900 font-medium">
                                {line}
                            </div>
                        ))}
                        <p>Bác sĩ xác nhận vẫn kê thuốc này sau khi đã cân nhắc nguy cơ dị ứng?</p>
                    </div>
                ),
                okText: 'Tôi xác nhận vẫn kê',
                okButtonProps: { danger: true },
                cancelText: 'Không kê',
                onOk: () => resolve(true),
                onCancel: () => resolve(false),
            })
        })

    const handleTemplatesClick = () => {
        if (onOpenRxModal) onOpenRxModal('templates')
        else if (onOpenAdvancedModal) onOpenAdvancedModal()
    }

    const handleCopyClick = () => {
        if (onOpenRxModal) onOpenRxModal('copy')
    }

    const rxStatus =
        values.trang_thai_don_thuoc ||
        encounter?.don_thuoc?.trang_thai ||
        encounter?.trang_thai_don_thuoc ||
        'DRAFT'
    const isSigned = LOCKED_RX_STATES.includes(rxStatus) || locked
    const isReadOnly = Boolean(isSigned || locked)

    const [signingLoading, setSigningLoading] = useState(false)
    const [syncingGateway, setSyncingGateway] = useState(false)
    const [showSignConfirm, setShowSignConfirm] = useState(false)

    useEscapeClose(showSignConfirm, () => setShowSignConfirm(false))

    const [batchDays, setBatchDays] = useState(rows[0]?.so_ngay_dung || '5')

    const [followUpDays, setFollowUpDays] = useState(7)

    const resolvedNationalCode = values.ma_don_quoc_gia || encounter?.don_thuoc?.ma_don_quoc_gia || ''
    const isGatewaySynced = rxStatus === 'ACCEPTED' || Boolean(resolvedNationalCode)
    const nationalRxCode = resolvedNationalCode || 'Chưa cấp (Ký số & Đồng bộ Cổng QG)'

    const handleSignPrescription = async () => {
        if (rows.length === 0) {
            AppToast.warning('Vui lòng kê ít nhất 1 loại thuốc vào đơn trước khi ký số')
            return
        }
        setSigningLoading(true)
        const conflicts = []
        for (const r of rows) {
            const detail = await checkAllergy(r)
            if (detail) conflicts.push(`${r.ten_thuoc}: ${detail}`)
        }
        if (conflicts.length > 0) {
            const accepted = await confirmAllergy('Cảnh báo dị ứng trước khi ký đơn', conflicts)
            if (!accepted) {
                setSigningLoading(false)
                return
            }
        }
        try {
            const sigData = `SHA256:SIG:${encounter?.id || 'EXAM'}:${Date.now()}`
            const payload = {
                danh_sach_thuoc: rows,
                loi_dan_uong_thuoc: values.loi_dan_uong_thuoc || '',
                danh_sach_chan_doan: values.danh_sach_chan_doan || [],
                chu_ky_so: sigData,
            }
            const res = await dispatch(
                signPrescriptionAsync({
                    encounterId: encounter?.id,
                    payload,
                })
            ).unwrap()

            setFieldValue('trang_thai_don_thuoc', res?.trang_thai || 'SIGNED')
            setFieldValue('ngay_ky', res?.ngay_ky || new Date().toISOString())
            setFieldValue('chu_ky_so', res?.chu_ky_so || sigData)
            setFieldValue('nguoi_ky', res?.nguoi_ky || encounter?.ten_bac_si || 'Bác sĩ khám bệnh')
            setShowSignConfirm(false)
            AppToast.success(
                'Đã ký số và khóa đơn thuốc điện tử thành công.'
            )
        } catch (err) {
            const msg = typeof err === 'string' ? err : err?.message
            AppToast.error(msg || 'Không thể ký số đơn thuốc. Vui lòng thử lại')
        } finally {
            setSigningLoading(false)
        }
    }

    useEffect(() => {
        if (!debounced.trim()) {
            setOptions([])
            return
        }
        let cancelled = false
        dispatch(searchDrugsAsync(debounced))
            .unwrap()
            .then((list) => {
                if (cancelled) return
                setOptions(
                    list.map((d) => ({
                        value: d.ten_thuoc,
                        label: (
                            <div className="flex items-center justify-between py-0.5">
                                <div>
                                    <strong className="text-clinic-navy text-[13px]">{d.ten_thuoc}</strong>
                                    <span className="ml-2 text-clinic-text-secondary text-xs">{d.hoat_chat} ({d.ham_luong || 'Chuẩn'})</span>
                                </div>
                                <span className="medpro-badge-info text-xs font-semibold px-2 py-0.5">
                                    {d.nhom_thuoc || d.don_vi_tinh || 'Kê đơn'}
                                </span>
                            </div>
                        ),
                        item: { ...d },
                    }))
                )
            })
            .catch(() => !cancelled && setOptions([]))
        return () => {
            cancelled = true
        }
    }, [debounced, dispatch])

    const applyBatchDays = (days) => {
        setBatchDays(String(days))
        const updated = rows.map((r) => ({
            ...r,
            so_ngay_dung: String(days),
        }))
        setFieldValue('danh_sach_thuoc', updated)
    }

    const addDrug = async (_, option) => {
        const d = option.item
        setKeyword('')
        setOptions([])
        const detail = await checkAllergy(d)
        if (detail && !(await confirmAllergy(`Cảnh báo dị ứng: ${d.ten_thuoc}`, [detail]))) return
        const defaultDose = { sang: '1', trua: '', chieu: '1', toi: '', so_ngay_dung: batchDays || '5' }
        const autoCachDung = generateDoseText(defaultDose.sang, defaultDose.trua, defaultDose.chieu, defaultDose.toi, d.don_vi_tinh?.toLowerCase() || 'viên')
        setFieldValue('danh_sach_thuoc', [
            ...rows,
            { ...d, ...defaultDose, cach_dung: d.cach_dung || autoCachDung },
        ])
    }

    const updateRow = (index, patch) => {
        const updated = rows.map((r, i) => {
            if (i !== index) return r
            const newRow = { ...r, ...patch }
            if (('sang' in patch || 'trua' in patch || 'chieu' in patch || 'toi' in patch) && (!r.cach_dung || r.cach_dung.startsWith('Uống'))) {
                const auto = generateDoseText(newRow.sang, newRow.trua, newRow.chieu, newRow.toi, newRow.don_vi_tinh?.toLowerCase() || 'viên')
                if (auto) newRow.cach_dung = auto
            }
            return newRow
        })
        setFieldValue('danh_sach_thuoc', updated)
    }

    const removeRow = (index) => setFieldValue('danh_sach_thuoc', rows.filter((_, i) => i !== index))

    const moveRow = (index, direction) => {
        const targetIndex = index + direction
        if (targetIndex < 0 || targetIndex >= rows.length) return
        const newRows = [...rows]
        const temp = newRows[index]
        newRows[index] = newRows[targetIndex]
        newRows[targetIndex] = temp
        setFieldValue('danh_sach_thuoc', newRows)
    }

    const appendUsageTag = (index, tag) => {
        const currentRow = rows[index]
        if (!currentRow) return
        const currentUsage = currentRow.cach_dung || ''
        const updatedUsage = currentUsage ? `${currentUsage}. ${tag}` : tag
        updateRow(index, { cach_dung: updatedUsage })
    }

    const replaceWithParacetamol = (index) =>
        updateRow(index, {
            ten_thuoc: 'Paracetamol 500mg',
            hoat_chat: 'Paracetamol',
            ham_luong: '500mg',
            don_vi_tinh: 'Viên',
            sang: '1',
            trua: '0',
            chieu: '1',
            toi: '0',
            cach_dung: 'Uống khi sốt >= 38.5°C hoặc đau đầu, cách nhau ít nhất 4 giờ',
        })

    const handleSetFollowUpDays = (days) => {
        setFollowUpDays(days)
        const targetDate = new Date()
        targetDate.setDate(targetDate.getDate() + Number(days))
        const yyyy = targetDate.getFullYear()
        const mm = String(targetDate.getMonth() + 1).padStart(2, '0')
        const dd = String(targetDate.getDate()).padStart(2, '0')
        const dateStr = `${yyyy}-${mm}-${dd}`
        setFieldValue('ngay_hen_tai_kham', dateStr)
    }

    const handleSyncNationalRx = async () => {
        if (!LOCKED_RX_STATES.includes(rxStatus)) {
            AppToast.warning('Vui lòng thực hiện Ký số đơn thuốc trước khi đồng bộ lên Cổng Đơn thuốc Quốc gia')
            return
        }
        setSyncingGateway(true)
        try {
            const synced = await clinicalService.syncPrescriptionGateway(encounter?.id)
            setFieldValue('trang_thai_don_thuoc', synced?.trang_thai || 'ACCEPTED')
            setFieldValue('ma_don_quoc_gia', synced?.ma_don_quoc_gia || '')
            setFieldValue('bien_nhan_giao_dich', synced?.bien_nhan_giao_dich || '')
            AppToast.success(
                `Đã liên thông thành công đơn thuốc lên Cổng Quốc gia. Mã đơn QG: ${synced?.ma_don_quoc_gia || 'ACCEPTED'}`
            )
        } catch (err) {
            AppToast.error(err?.response?.data?.message || err?.message || 'Đồng bộ Cổng Đơn thuốc Quốc gia thất bại')
        } finally {
            setSyncingGateway(false)
        }
    }

    return (
        <div className="flex flex-col gap-4">
            {isSigned && (
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-[6px] bg-clinic-success-bg border border-clinic-success-border text-clinic-navy">
                    <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 items-center justify-center rounded-[6px] bg-clinic-success text-clinic-surface">
                            <ClinicIcon name="CheckCircle" size={18} weight="bold" />
                        </div>
                        <div>
                            <div className="flex items-center gap-2">
                                <span className="font-extrabold text-xs text-clinic-success">
                                    ĐÃ KÝ SỐ ĐIỆN TỬ — DỮ LIỆU ĐÃ KHÓA BẤT BIẾN
                                </span>
                                <span className="medpro-badge-success text-xs font-mono font-bold">
                                    TT 04/2022/TT-BYT
                                </span>
                            </div>
                            <div className="text-xs text-clinic-text-secondary mt-0.5 tabular-nums">
                                Bác sĩ ký:{' '}
                                <strong className="text-clinic-navy">
                                    {values.nguoi_ky ||
                                        encounter?.don_thuoc?.nguoi_ky ||
                                        encounter?.ten_bac_si ||
                                        'Bác sĩ phụ trách'}
                                </strong>{' '}
                                · Thời gian:{' '}
                                {values.ngay_ky
                                    ? new Date(values.ngay_ky).toLocaleString('vi-VN')
                                    : 'Vừa xong'}{' '}
                                · Không được phép thêm/sửa/xóa thuốc trực tiếp.
                            </div>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => (onOpenRxModal ? onOpenRxModal('print') : onPrint && onPrint())}
                        className="px-3.5 py-1.5 rounded-[6px] bg-clinic-success hover:bg-clinic-navy text-clinic-surface text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                    >
                        <ClinicIcon name="Printer" size={14} weight="bold" />
                        <span>In Đơn Chuẩn A4/A5</span>
                    </button>
                </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-[6px] bg-clinic-surface-tint border border-clinic-info-border">
                <div className="flex items-center gap-2">
                    <div className="flex h-7 w-7 items-center justify-center rounded-[6px] bg-clinic-cta text-clinic-surface">
                        <ClinicIcon name="QrCode" size={16} />
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <span className="text-xs font-extrabold text-clinic-navy">Cổng Đơn Thuốc Quốc Gia:</span>
                            <span className="font-mono text-xs font-bold text-clinic-cta bg-clinic-surface px-2 py-0.5 rounded-[4px] border border-clinic-info-border tabular-nums">
                                {nationalRxCode}
                            </span>
                        </div>
                        <span className="text-xs text-clinic-text-secondary">Chuẩn liên thông TT 27/2021 &amp; TT 04/2022/TT-BYT · donthuocquocgia.vn</span>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    {isGatewaySynced ? (
                        <span className="medpro-badge-success inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold">
                            <ClinicIcon name="CheckCircle" size={14} weight="bold" />
                            <span>Đã liên thông Cổng QG</span>
                        </span>
                    ) : (
                        <button
                            type="button"
                            onClick={handleSyncNationalRx}
                            disabled={rows.length === 0 || syncingGateway || !LOCKED_RX_STATES.includes(rxStatus)}
                            className="medpro-btn-primary inline-flex items-center gap-1.5 px-3 py-1 rounded-[6px] text-xs font-bold cursor-pointer disabled:opacity-50"
                            title="Đồng bộ dữ liệu đơn thuốc đã ký số lên Cổng Đơn thuốc Quốc gia"
                        >
                            <ClinicIcon name="CloudArrowUp" size={14} weight="bold" />
                            <span>{syncingGateway ? 'Đang gửi Cổng QG…' : 'Đồng bộ Cổng QG'}</span>
                        </button>
                    )}
                </div>
            </div>

            <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="flex-1 min-w-[260px]">
                    <label htmlFor="prescription-drug-search" className="medpro-label">
                        Thêm thuốc điều trị
                    </label>
                    <AutoComplete
                        id="prescription-drug-search"
                        aria-label="Thêm thuốc điều trị"
                        virtual={false}
                        className="w-full"
                        value={keyword}
                        options={options}
                        onSearch={setKeyword}
                        onChange={setKeyword}
                        onSelect={addDrug}
                        disabled={isReadOnly}
                        placeholder="Gõ tên thuốc hoặc hoạt chất… (VD: Augmentin, Paracetamol, Nexium)"
                        notFoundContent={debounced ? 'Không tìm thấy thuốc' : null}
                    />
                </div>

                <div className="flex flex-col gap-1">
                    <span className="text-xs font-bold text-clinic-text-secondary">
                        Số ngày dùng chung toàn đơn
                    </span>
                    <div className="flex items-center gap-1 tabular-nums">
                        <input
                            type="number"
                            min="1"
                            max="90"
                            aria-label="Số ngày uống thuốc mặc định"
                            disabled={isReadOnly}
                            value={batchDays}
                            onChange={(e) => applyBatchDays(e.target.value)}
                            className="w-14 text-center font-bold text-xs py-1.5 px-1 rounded-[6px] border border-clinic-border bg-clinic-surface text-clinic-navy tabular-nums"
                            title="Số ngày dùng thuốc chung cho cả đơn"
                        />
                        <span className="text-xs text-clinic-text-secondary mr-1">ngày</span>
                        {[3, 5, 7, 10, 14, 30].map((d) => (
                            <button
                                key={d}
                                type="button"
                                disabled={isReadOnly}
                                onClick={() => applyBatchDays(d)}
                                className={`text-xs font-semibold px-2 py-1 rounded-[6px] border transition cursor-pointer tabular-nums ${
                                    Number(batchDays) === d
                                        ? 'bg-clinic-cta text-clinic-surface border-clinic-cta'
                                        : 'bg-clinic-bg text-clinic-text-secondary border-clinic-border hover:bg-clinic-surface-tint'
                                }`}
                            >
                                {d}n
                            </button>
                        ))}
                    </div>
                </div>

                {(onOpenRxModal || onPrint || onOpenAdvancedModal) && (
                    <div className="flex flex-wrap items-center gap-2 mb-0.5">
                        {!isReadOnly && (
                            <button
                                type="button"
                                onClick={handleTemplatesClick}
                                className="medpro-btn-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-[6px] cursor-pointer"
                                title="Phác đồ điều trị mẫu khuyến nghị (F4)"
                            >
                                <ClinicIcon name="BookmarkSimple" size={14} />
                                <span>Phác đồ mẫu</span>
                                <span className="text-xs bg-clinic-bg-muted border border-clinic-border px-1 rounded-[4px] font-mono">F4</span>
                            </button>
                        )}
                        {!isReadOnly && (
                            <button
                                type="button"
                                onClick={handleCopyClick}
                                className="medpro-btn-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-[6px] cursor-pointer"
                                title="Tái sử dụng từ đơn thuốc cũ (F8)"
                            >
                                <ClinicIcon name="ClockCounterClockwise" size={14} />
                                <span>Đơn cũ</span>
                                <span className="text-xs bg-clinic-bg-muted border border-clinic-border px-1 rounded-[4px] font-mono">F8</span>
                            </button>
                        )}
                        {demoMode ? (
                            <span className="text-xs text-clinic-text-secondary">Bản demo lưu đơn thuốc nháp.</span>
                        ) : !isSigned ? (
                            <button
                                type="button"
                                disabled={rows.length === 0 || signingLoading || isReadOnly}
                                onClick={() => setShowSignConfirm(true)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-[6px] border border-clinic-success bg-clinic-success hover:bg-clinic-navy text-clinic-surface transition-colors cursor-pointer disabled:opacity-50"
                                title="Ký số đơn thuốc điện tử và khóa dữ liệu"
                            >
                                <ClinicIcon name="Pen" size={14} weight="bold" />
                                <span>{signingLoading ? 'Đang ký số…' : 'Ký số đơn thuốc'}</span>
                            </button>
                        ) : (
                            <span className="medpro-badge-success inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold">
                                <ClinicIcon name="CheckCircle" size={14} weight="fill" />
                                <span>Đã ký số</span>
                            </span>
                        )}
                        <button
                            type="button"
                            onClick={() => (onOpenRxModal ? onOpenRxModal('print') : onPrint && onPrint())}
                            className="medpro-btn-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-[6px] cursor-pointer"
                            title="In đơn thuốc & Xem mã QR (F9 / Ctrl+P)"
                        >
                            <ClinicIcon name="Printer" size={14} />
                            <span>In đơn &amp; QR</span>
                            <span className="text-xs bg-clinic-bg-muted border border-clinic-border px-1 rounded-[4px] font-mono">F9</span>
                        </button>
                    </div>
                )}
            </div>

            <div className="overflow-x-auto rounded-[6px] border border-clinic-border bg-clinic-surface">
                <div className="min-w-[710px] xl:min-w-0">
                    <div className={`${GRID} bg-clinic-surface-tint border-b border-clinic-border px-3 py-2.5 text-xs font-bold text-clinic-navy`}>
                        <span className="text-center">#</span>
                        <span className="min-w-0 truncate">Thuốc · Hoạt chất · Hàm lượng</span>
                        {DOSE_SLOTS.map((s) => (
                            <span key={s.key} className="text-center">
                                {s.label}
                            </span>
                        ))}
                        <span className="text-center">Ngày</span>
                        <span className="text-center whitespace-nowrap">Tổng SL</span>
                        <span className="min-w-0 truncate pl-2">Cách dùng &amp; Hướng dẫn</span>
                        <span className="text-center">Xóa</span>
                    </div>

                    {rows.length === 0 && (
                        <div className="px-4 py-8 text-center text-clinic-text-secondary">
                            <ClinicIcon name="Pill" size={28} className="mx-auto text-clinic-text-subtle mb-1" />
                            <p className="text-xs">Chưa có thuốc trong đơn. Gõ tên thuốc ở trên hoặc nạp từ Phác đồ mẫu / Đơn cũ.</p>
                        </div>
                    )}

                    {rows.map((r, i) => {
                        const conflict = findAllergyConflict(r.hoat_chat, allergy)
                        const totalQty = computeQuantity(r)
                        return (
                            <div key={`${r.ten_thuoc}-${i}`} className={`border-t border-clinic-border ${conflict ? 'bg-clinic-danger-bg' : i % 2 === 1 ? 'bg-clinic-bg' : 'bg-clinic-surface'}`}>
                                <div className={`${GRID} px-3 py-2.5`}>
                                    <div className="flex flex-col items-center justify-center gap-0.5 text-clinic-text-muted min-w-0">
                                        <button
                                            type="button"
                                            disabled={isReadOnly || i === 0}
                                            onClick={() => moveRow(i, -1)}
                                            className="text-xs hover:text-clinic-cta disabled:opacity-20 cursor-pointer"
                                            title="Chuyển lên trên"
                                        >
                                            ▲
                                        </button>
                                        <span className="text-xs font-bold text-clinic-text-secondary font-mono tabular-nums">{i + 1}</span>
                                        <button
                                            type="button"
                                            disabled={isReadOnly || i === rows.length - 1}
                                            onClick={() => moveRow(i, 1)}
                                            className="text-xs hover:text-clinic-cta disabled:opacity-20 cursor-pointer"
                                            title="Chuyển xuống dưới"
                                        >
                                            ▼
                                        </button>
                                    </div>

                                    <div className="min-w-0 pr-1 overflow-hidden">
                                        <div className="font-bold text-clinic-navy text-[13px] truncate" title={r.ten_thuoc}>
                                            {r.ten_thuoc}
                                        </div>
                                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-clinic-text-secondary min-w-0">
                                            <span className="break-words min-w-0">{r.hoat_chat} ({r.ham_luong || 'Chuẩn'})</span>
                                            <span className="text-clinic-text-subtle">·</span>
                                            <span className="font-semibold text-clinic-cta">{r.don_vi_tinh || 'Viên'}</span>
                                            {r.duong_dung && (
                                                <span className="text-xs text-clinic-text-muted">({r.duong_dung})</span>
                                            )}
                                        </div>
                                    </div>

                                    {DOSE_SLOTS.map((s) => (
                                        <input
                                            key={s.key}
                                            aria-label={`${s.label} — ${r.ten_thuoc}`}
                                            inputMode="decimal"
                                            className="medpro-input min-w-0 w-full !px-0.5 !py-1.5 text-center font-bold text-xs tabular-nums"
                                            value={r[s.key] || ''}
                                            placeholder="—"
                                            onChange={(e) => updateRow(i, { [s.key]: e.target.value })}
                                            disabled={isReadOnly}
                                        />
                                    ))}

                                    <input
                                        aria-label={`Số ngày — ${r.ten_thuoc}`}
                                        inputMode="numeric"
                                        className="medpro-input min-w-0 w-full !px-1 !py-1.5 text-center font-bold text-xs tabular-nums"
                                        value={r.so_ngay_dung || ''}
                                        onChange={(e) => updateRow(i, { so_ngay_dung: e.target.value })}
                                        disabled={isReadOnly}
                                    />

                                    <div className="text-center min-w-0 tabular-nums">
                                        <span className="font-extrabold text-clinic-navy text-sm">{totalQty}</span>
                                        <span className="block text-xs text-clinic-text-muted truncate">{r.don_vi_tinh || 'viên'}</span>
                                    </div>

                                    <div className="flex flex-col gap-1 min-w-0 pl-2">
                                        <input
                                            aria-label={`Cách dùng — ${r.ten_thuoc}`}
                                            className="medpro-input min-w-0 w-full !px-2 !py-1 text-xs"
                                            value={r.cach_dung || ''}
                                            placeholder="VD: Uống sáng 1 viên, tối 1 viên sau ăn no"
                                            onChange={(e) => updateRow(i, { cach_dung: e.target.value })}
                                            disabled={isReadOnly}
                                        />
                                        {!isReadOnly && (
                                            <div className="flex flex-wrap items-center gap-1">
                                                {QUICK_USAGE_TAGS.map((tag) => (
                                                    <button
                                                        key={tag}
                                                        type="button"
                                                        onClick={() => appendUsageTag(i, tag)}
                                                        className="text-xs px-1.5 py-0.5 rounded-[4px] bg-clinic-bg-muted border border-clinic-border hover:bg-clinic-surface-alt text-clinic-text-secondary transition cursor-pointer"
                                                    >
                                                        +{tag}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    <div className="flex justify-center min-w-0">
                                        {!isReadOnly ? (
                                            <button
                                                type="button"
                                                aria-label={`Xóa ${r.ten_thuoc}`}
                                                onClick={() => removeRow(i)}
                                                className="flex h-7 w-7 items-center justify-center rounded-[6px] text-clinic-text-muted hover:bg-clinic-danger-bg hover:text-clinic-danger transition cursor-pointer"
                                                title="Xóa thuốc này khỏi đơn"
                                            >
                                                <ClinicIcon name="Trash" size={15} />
                                            </button>
                                        ) : (
                                            <span />
                                        )}
                                    </div>
                                </div>

                                {conflict && (
                                    <div className="mx-3 mb-2 flex flex-wrap items-center gap-3 rounded-[6px] bg-clinic-danger-bg px-3 py-2 text-[12px] font-medium text-clinic-danger border border-clinic-danger-border">
                                        <ClinicIcon name="Warning" size={16} weight="bold" className="text-clinic-danger" />
                                        <span className="flex-1">
                                            <strong>Cảnh báo dị ứng:</strong> Thuốc {r.hoat_chat} thuộc nhóm {conflict} — Hồ sơ bệnh nhân ghi nhận “{allergy}”.
                                        </span>
                                        {!isReadOnly && conflict === 'NSAID' && (
                                            <button type="button" className="px-2.5 py-1 rounded-[4px] bg-clinic-surface text-clinic-danger font-bold border border-clinic-danger-border hover:bg-clinic-danger-bg transition cursor-pointer" onClick={() => replaceWithParacetamol(i)}>
                                                Đổi sang Paracetamol 500mg
                                            </button>
                                        )}
                                    </div>
                                )}
                            </div>
                        )
                    })}
                </div>
            </div>

            <div>
                <div className="flex items-center justify-between mb-1">
                    <span className="medpro-label !mb-0">Lời dặn dùng thuốc của bác sĩ</span>
                    {!isReadOnly && (
                        <div className="flex items-center gap-1.5">
                            {QUICK_NOTES.slice(0, 2).map((note, idx) => (
                                <button
                                    key={idx}
                                    type="button"
                                    onClick={() => setFieldValue('loi_dan_uong_thuoc', note)}
                                    className="text-xs text-clinic-cta hover:underline cursor-pointer"
                                >
                                    +Gợi ý {idx + 1}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
                <input
                    name="loi_dan_uong_thuoc"
                    aria-label="Lời dặn uống thuốc"
                    className="medpro-input"
                    value={values.loi_dan_uong_thuoc || ''}
                    placeholder="VD: Uống thuốc sau bữa ăn no. Kiêng bia rượu, nước đá. Tái khám sau 5 ngày nếu còn sốt."
                    onChange={handleChange}
                    disabled={isReadOnly}
                />
            </div>

            <section className="medpro-card rounded-[6px] bg-clinic-surface-alt border-clinic-info-border p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                    <h3 className="text-xs font-extrabold text-clinic-navy flex items-center gap-1.5">
                        <ClinicIcon name="CalendarCheck" size={16} className="text-clinic-cta" />
                        <span>Hẹn tái khám</span>
                    </h3>
                    <span className="text-xs text-clinic-text-secondary">Tự động tính ngày và thứ theo số ngày hẹn</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-4 items-end">
                    <div>
                        <div className="flex items-center justify-between mb-1">
                            <span className="medpro-label !mb-0">Ngày hẹn tái khám</span>
                            <span className="text-xs font-bold text-clinic-cta tabular-nums">
                                {values.ngay_hen_tai_kham
                                    ? new Date(values.ngay_hen_tai_kham).toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })
                                    : 'Chưa hẹn'}
                            </span>
                        </div>
                        <input
                            type="date"
                            name="ngay_hen_tai_kham"
                            aria-label="Ngày hẹn tái khám"
                            className="medpro-input font-semibold tabular-nums"
                            value={values.ngay_hen_tai_kham || ''}
                            onChange={handleChange}
                            disabled={isReadOnly}
                        />
                    </div>

                    <div>
                        <span className="medpro-label !mb-1">Chọn nhanh số ngày tái khám</span>
                        <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
                            {FOLLOW_UP_PRESETS.map((p) => (
                                <button
                                    key={p.days}
                                    type="button"
                                    disabled={isReadOnly}
                                    onClick={() => handleSetFollowUpDays(p.days)}
                                    className={`px-2.5 py-1 text-xs font-semibold rounded-[6px] border transition cursor-pointer ${
                                        followUpDays === p.days
                                            ? 'bg-clinic-cta text-clinic-surface border-clinic-cta'
                                            : 'bg-clinic-surface text-clinic-text border-clinic-border hover:bg-clinic-surface-tint'
                                    }`}
                                >
                                    +{p.label}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>

                <div>
                    <span className="medpro-label">Lời dặn tái khám</span>
                    <input
                        name="loi_dan_bac_si"
                        aria-label="Lời dặn của bác sĩ"
                        className="medpro-input"
                        value={values.loi_dan_bac_si || ''}
                        placeholder="VD: Tái khám kiểm tra men gan & siêu âm bụng sau 7 ngày"
                        onChange={handleChange}
                        disabled={isReadOnly}
                    />
                </div>
            </section>

            {showSignConfirm && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-label="Xác nhận ký số đơn thuốc"
                    className="fixed inset-0 z-50 flex items-center justify-center clinic-overlay p-4"
                >
                    <div className="clinic-dialog w-full max-w-md rounded-lg bg-clinic-surface p-6 border border-clinic-border">
                        <div className="flex items-center gap-3 text-clinic-success mb-3">
                            <div className="flex h-10 w-10 items-center justify-center rounded-[6px] bg-clinic-success-bg text-clinic-success border border-clinic-success-border">
                                <ClinicIcon name="ShieldCheck" size={24} weight="bold" />
                            </div>
                            <div>
                                <h4 className="text-base font-extrabold text-clinic-navy">
                                    Xác nhận ký số đơn thuốc
                                </h4>
                                <span className="text-xs text-clinic-text-secondary">
                                    Theo Thông tư 04/2022/TT-BYT
                                </span>
                            </div>
                        </div>

                        <div className="text-xs text-clinic-text-secondary space-y-2 mb-5 bg-clinic-bg p-3.5 rounded-[6px] border border-clinic-border tabular-nums">
                            <p>
                                Bạn đang tiến hành ký số cho đơn thuốc gồm{' '}
                                <strong className="text-clinic-navy">{rows.length} loại thuốc</strong> của người bệnh{' '}
                                <strong className="text-clinic-navy">{encounter?.benh_nhan?.ho_ten || 'bệnh nhân'}</strong>.
                            </p>
                            <div className="p-2.5 rounded-[6px] bg-clinic-warning-bg border border-clinic-warning-border text-clinic-warning text-xs font-medium leading-relaxed flex items-start gap-2">
                                <ClinicIcon name="Warning" size={15} weight="bold" className="shrink-0 mt-0.5" />
                                <span>
                                    <strong>Lưu ý quan trọng:</strong> Sau khi ký số, trạng thái đơn thuốc sẽ chuyển sang{' '}
                                    <span className="font-bold text-clinic-success">Đã ký số</span>. Toàn bộ thông tin thuốc, liều dùng sẽ bị{' '}
                                    <strong>KHÓA BẤT BIẾN</strong>, không thể chỉnh sửa trực tiếp theo quy định y tế.
                                </span>
                            </div>
                        </div>

                        <div className="flex items-center justify-end gap-2.5">
                            <button
                                type="button"
                                disabled={signingLoading}
                                onClick={() => setShowSignConfirm(false)}
                                className="medpro-btn-outline px-4 py-2 text-xs font-semibold rounded-[6px] cursor-pointer"
                            >
                                Hủy bỏ
                            </button>
                            <button
                                type="button"
                                disabled={signingLoading}
                                onClick={handleSignPrescription}
                                className="px-4 py-2 text-xs font-bold rounded-[6px] bg-clinic-success text-clinic-surface hover:bg-clinic-navy transition cursor-pointer flex items-center gap-1.5"
                            >
                                <ClinicIcon name="Pen" size={14} weight="bold" />
                                <span>{signingLoading ? 'Đang xác thực chữ ký…' : 'Xác nhận ký số (SIGNED)'}</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}
