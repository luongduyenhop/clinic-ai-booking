import { useCallback, useEffect, useMemo, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { useSearchParams } from 'react-router-dom'
import {
    fetchClsWorklistAsync,
    startOrderAsync,
    submitOrderResultAsync,
    submitLabResultAsync,
    approveOrderAsync,
} from '../../redux/actions/doctor/clinicalAction'
import { SERVICE_GROUPS, ORDER_STATUS, clsDisplayStatus, isOrderNotStarted } from '../../utils/constants/clinical'
import { formatDateTime } from '../../utils/helpers/formatDate'
import { AppToast } from '../../components/common/AppNotification'
import { ClinicIcon } from '../../components/common/ClinicIcon'
import { LoadingBlock, ErrorBlock, EmptyBlock } from '../../components/doctor/clinical/StateBlocks'
import IndicatorResultForm from '../../components/doctor/cls/IndicatorResultForm'
import ImagingResultForm from '../../components/doctor/cls/ImagingResultForm'
import EndoscopyResultForm from '../../components/doctor/cls/EndoscopyResultForm'
import ClsApprovalBar from '../../components/doctor/cls/ClsApprovalBar'
import { clinicalEventBridge, CLINICAL_EVENTS } from '../../services/clinicalEventBridge'

const STATUS_FILTERS = [
    { key: 'ALL', label: 'Tất cả' },
    { key: 'da_chi_dinh', label: 'Chờ làm' },
    { key: 'dang_thuc_hien', label: 'Đang làm' },
    { key: 'cho_duyet', label: 'Chờ duyệt' },
    { key: 'da_co_ket_qua', label: 'Có kết quả' },
]

const APPROVAL_GROUPS = ['XET_NGHIEM', 'CDHA', 'TDCN', 'NOI_SOI']

const REFRESH_MS = 3000

const todayIso = () => new Date().toLocaleDateString('en-CA')

const displayStatus = (order) =>
    String(order?.trang_thai || '').toLowerCase() === 'hoan_thanh' ? 'da_co_ket_qua' : clsDisplayStatus(order)

const isWaitingOrDoing = (order) => ['da_chi_dinh', 'dang_thuc_hien'].includes(displayStatus(order))

const isPendingWork = (order) => ['da_chi_dinh', 'dang_thuc_hien', 'cho_duyet'].includes(displayStatus(order))

const waitLabel = (minutes) => {
    if (minutes === null || minutes === undefined || Number.isNaN(Number(minutes))) return null
    const mins = Number(minutes)
    if (mins <= 0) return 'vừa chỉ định'
    if (mins < 60) return `chờ ${mins} phút`
    return `chờ ${Math.floor(mins / 60)} giờ ${mins % 60} phút`
}

function ResultForm({ group, order, submitting, onSubmit, onSubmitLab }) {
    if (group === 'XET_NGHIEM') {
        return <IndicatorResultForm order={order} loai="XET_NGHIEM" submitting={submitting} onSubmitLab={onSubmitLab} />
    }
    if (group === 'TDCN') {
        return <IndicatorResultForm order={order} loai="TDCN" submitting={submitting} onSubmit={onSubmit} />
    }
    if (group === 'CDHA') {
        return <ImagingResultForm order={order} submitting={submitting} onSubmit={onSubmit} />
    }
    return <EndoscopyResultForm order={order} submitting={submitting} onSubmit={onSubmit} />
}

export default function ParaclinicalWorkPage() {
    const dispatch = useDispatch()
    const [searchParams, setSearchParams] = useSearchParams()
    const group = SERVICE_GROUPS.some((g) => g.key === searchParams.get('nhom')) ? searchParams.get('nhom') : 'XET_NGHIEM'
    const { worklist, worklistLoading, worklistError } = useSelector((state) => state.doctor.clinical)
    const authRole = useSelector((state) => state.app.auth.role)
    const effectiveRole = authRole || ''
    const isLabTech = effectiveRole === 'KTV_XET_NGHIEM' || effectiveRole === 'LAB_TECH' || effectiveRole === 'ROLE-LAB-TECH'

    const [statusFilter, setStatusFilter] = useState('ALL')
    const [keyword, setKeyword] = useState('')
    const [tuKhoa, setTuKhoa] = useState('')
    const [tatCaNgay, setTatCaNgay] = useState(true)
    const [ngay, setNgay] = useState(todayIso)
    const [trackedGroup, setTrackedGroup] = useState(group)
    const [selectedId, setSelectedId] = useState(null)
    const [pinnedOrder, setPinnedOrder] = useState(null)
    const [submitting, setSubmitting] = useState(false)
    const [starting, setStarting] = useState(false)

    if (group !== trackedGroup) {
        setTrackedGroup(group)
        setSelectedId(null)
        setPinnedOrder(null)
    }

    useEffect(() => {
        const timer = setTimeout(() => setTuKhoa(keyword.trim()), 350)
        return () => clearTimeout(timer)
    }, [keyword])

    const load = useCallback(
        (silent = false) => dispatch(fetchClsWorklistAsync({ tuKhoa, ngay: tatCaNgay ? null : ngay, tatCaNgay, silent })),
        [dispatch, tuKhoa, ngay, tatCaNgay]
    )

    useEffect(() => {
        load(false)
    }, [load])

    useEffect(() => {
        const offOrder = clinicalEventBridge.on(CLINICAL_EVENTS.CLS_ORDERED, () => load(true))
        const offResult = clinicalEventBridge.on(CLINICAL_EVENTS.CLS_RESULT_RETURNED, () => load(true))
        const handleFocus = () => {
            if (!worklistError) load(true)
        }
        window.addEventListener('focus', handleFocus)
        const timer = worklistError ? null : setInterval(() => load(true), REFRESH_MS)
        return () => {
            if (timer) clearInterval(timer)
            offOrder()
            offResult()
            window.removeEventListener('focus', handleFocus)
        }
    }, [load, worklistError])

    const switchGroup = (key) => {
        setTrackedGroup(key)
        setSelectedId(null)
        setPinnedOrder(null)
        setStatusFilter('ALL')
        setSearchParams({ nhom: key })
    }

    const groupOrders = useMemo(
        () => worklist.filter((o) => String(o.nhom_dich_vu || '').toUpperCase() === String(group || '').toUpperCase()),
        [worklist, group]
    )

    const visible = useMemo(
        () => groupOrders.filter((o) => statusFilter === 'ALL' || displayStatus(o) === statusFilter),
        [groupOrders, statusFilter]
    )

    if (selectedId === null && visible.length > 0 && !worklistLoading && !worklistError) {
        const initialOrder = visible.find((o) => displayStatus(o) !== 'da_co_ket_qua') || visible[0]
        setSelectedId(initialOrder.id)
        setPinnedOrder(initialOrder)
    }

    const selectedInVisible = selectedId !== null ? visible.find((o) => o.id === selectedId) || null : null
    const selectedInGroup = selectedId !== null ? groupOrders.find((o) => o.id === selectedId) || null : null

    if (selectedInGroup && selectedInGroup !== pinnedOrder) {
        setPinnedOrder(selectedInGroup)
    }

    const selected = selectedInVisible || selectedInGroup || (pinnedOrder?.id === selectedId ? pinnedOrder : null)
    const isHiddenByFilter = Boolean(selectedInGroup && !selectedInVisible)
    const isMissingFromWorklist = Boolean(selectedId !== null && !selectedInGroup && selected && !worklistLoading)

    const selectOrder = (order) => {
        if (!order) return
        setSelectedId(order.id)
        setPinnedOrder(order)
    }

    const selectNextAvailable = () => {
        const next = visible.find((o) => o.id !== selectedId && displayStatus(o) !== 'da_co_ket_qua') || visible[0] || null
        setSelectedId(next ? next.id : null)
        setPinnedOrder(next)
    }

    const handleStart = async () => {
        if (!selected) return
        const targetOrder = selected
        setSelectedId(targetOrder.id)
        setPinnedOrder(targetOrder)
        setStarting(true)
        try {
            await dispatch(startOrderAsync(targetOrder.id)).unwrap()
            AppToast.info('Đã tiếp nhận, chuyển sang Đang làm')
        } catch (msg) {
            AppToast.error(msg)
        } finally {
            setStarting(false)
        }
    }

    const handleSubmit = async (payload, final) => {
        if (!selected) return
        const targetOrder = selected
        setSelectedId(targetOrder.id)
        setPinnedOrder(targetOrder)
        setSubmitting(true)
        try {
            if (isOrderNotStarted(targetOrder)) {
                await dispatch(startOrderAsync(targetOrder.id)).unwrap()
            }
            await dispatch(submitOrderResultAsync({ orderId: targetOrder.id, payload })).unwrap()
            setSelectedId(targetOrder.id)
            await load(true)
            AppToast.success(final ? `Đã trả kết quả ${targetOrder.ten_dich_vu}` : 'Đã lưu nháp kết quả')
        } catch (msg) {
            AppToast.error(msg)
        } finally {
            setSubmitting(false)
        }
    }

    const handleLabSubmit = async (body) => {
        if (!selected) return
        const targetOrder = selected
        setSelectedId(targetOrder.id)
        setPinnedOrder(targetOrder)
        setSubmitting(true)
        try {
            if (isOrderNotStarted(targetOrder)) {
                await dispatch(startOrderAsync(targetOrder.id)).unwrap()
            }
            const res = await dispatch(submitLabResultAsync({ orderId: targetOrder.id, body })).unwrap()
            let autoApproved = false
            if (!body.luu_nhap) {
                try {
                    await dispatch(approveOrderAsync(targetOrder.id)).unwrap()
                    autoApproved = true
                } catch {}
            }
            setSelectedId(targetOrder.id)
            await load(true)
            if (body.luu_nhap) AppToast.success('Đã lưu nháp kết quả xét nghiệm')
            else if (res.ket_qua_phan_loai === 'NGUY_KICH')
                AppToast.warning(
                    `Đã hoàn tất ${targetOrder.ten_dich_vu} — có chỉ số nguy hiểm${autoApproved ? ', đã trả cho bác sĩ' : ', kiểm tra kỹ trước khi duyệt'}`
                )
            else if (autoApproved) AppToast.success(`Đã hoàn tất và trả kết quả ${targetOrder.ten_dich_vu} cho bác sĩ`)
            else AppToast.success(`Đã hoàn tất kết quả ${targetOrder.ten_dich_vu} — chờ duyệt và trả`)
        } catch (msg) {
            AppToast.error(msg)
        } finally {
            setSubmitting(false)
        }
    }

    const waitingTotalCount = worklist.filter(isWaitingOrDoing).length
    const approvalTotalCount = worklist.filter((o) => displayStatus(o) === 'cho_duyet').length
    const currentGroupLabel = SERVICE_GROUPS.find((g) => g.key === group)?.label || group
    const selectedStatusInfo = selected
        ? ORDER_STATUS[displayStatus(selected)] || ORDER_STATUS[selected.trang_thai] || { label: selected.trang_thai || 'Chờ làm', badge: 'medpro-badge' }
        : null
    const currentFilterLabel = STATUS_FILTERS.find((f) => f.key === statusFilter)?.label || statusFilter

    return (
        <div className="flex flex-col gap-3 lg:h-[calc(100dvh-108px)] lg:min-h-[520px]">
            <div className="flex flex-wrap items-center justify-between gap-3 shrink-0 pb-2.5 border-b border-clinic-border">
                <div className="min-w-[260px] flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-subheading font-semibold text-clinic-navy font-display">
                            Điều phối cận lâm sàng (LIS và PACS)
                        </h2>
                        <span className="medpro-badge-info tabular-nums">{waitingTotalCount} chờ thực hiện</span>
                        <span className="medpro-badge-warning tabular-nums">{approvalTotalCount} chờ duyệt</span>
                        {isLabTech ? (
                            <span className="medpro-badge-neutral">KTV Xét nghiệm</span>
                        ) : (
                            <span className="medpro-badge-neutral">{currentGroupLabel}</span>
                        )}
                    </div>
                </div>

                <div
                    role="tablist"
                    aria-label="Loại cận lâm sàng"
                    className="flex flex-wrap gap-1 rounded-md border border-clinic-border bg-clinic-surface-subtle p-1"
                >
                    {SERVICE_GROUPS.map((g) => {
                        const count = worklist.filter(
                            (o) => String(o.nhom_dich_vu || '').toUpperCase() === String(g.key || '').toUpperCase() && isPendingWork(o)
                        ).length
                        return (
                            <button
                                key={g.key}
                                type="button"
                                role="tab"
                                aria-selected={g.key === group}
                                onClick={() => switchGroup(g.key)}
                                className={`flex items-center gap-1.5 rounded px-2.5 py-1.5 text-caption font-semibold transition-colors cursor-pointer ${
                                    g.key === group
                                        ? 'bg-clinic-navy text-clinic-surface'
                                        : 'text-clinic-text-secondary hover:text-clinic-navy'
                                }`}
                            >
                                <ClinicIcon name={g.icon} size={14} />
                                <span>{g.label}</span>
                                {count > 0 && (
                                    <span
                                        className={`inline-flex items-center justify-center min-w-5 h-4 px-1 text-caption font-semibold rounded tabular-nums ${
                                            g.key === group
                                                ? 'bg-clinic-accent text-clinic-surface'
                                                : 'bg-clinic-danger-bg text-clinic-danger border border-clinic-danger-border'
                                        }`}
                                    >
                                        {count}
                                    </span>
                                )}
                            </button>
                        )
                    })}
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[296px_minmax(0,1fr)] xl:grid-cols-[320px_minmax(0,1fr)] gap-4 flex-1 min-h-0">
                <aside
                    aria-label="Danh sách chỉ định"
                    className="flex flex-col rounded-md border border-clinic-border bg-clinic-surface min-h-0 lg:h-full overflow-hidden"
                >
                    <div className="shrink-0 p-3 border-b border-clinic-border space-y-2.5">
                        <input
                            type="search"
                            className="medpro-input"
                            placeholder="Tên, SĐT hoặc mã bệnh nhân"
                            aria-label="Tìm chỉ định"
                            value={keyword}
                            onChange={(e) => setKeyword(e.target.value)}
                        />

                        <div className="flex items-center justify-between gap-2 text-caption">
                            <span className="font-semibold text-clinic-text-secondary">Phạm vi ngày</span>
                            <div className="flex rounded-md bg-clinic-surface-subtle p-0.5">
                                <button
                                    type="button"
                                    onClick={() => setTatCaNgay(true)}
                                    className={`px-2.5 py-1 rounded text-caption font-medium transition-colors cursor-pointer ${
                                        tatCaNgay
                                            ? 'bg-clinic-surface text-clinic-navy font-semibold'
                                            : 'text-clinic-text-secondary hover:text-clinic-navy'
                                    }`}
                                >
                                    Tất cả ngày
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setTatCaNgay(false)}
                                    className={`px-2.5 py-1 rounded text-caption font-medium transition-colors cursor-pointer ${
                                        !tatCaNgay
                                            ? 'bg-clinic-surface text-clinic-navy font-semibold'
                                            : 'text-clinic-text-secondary hover:text-clinic-navy'
                                    }`}
                                >
                                    Theo ngày
                                </button>
                            </div>
                        </div>

                        {!tatCaNgay && (
                            <label htmlFor="cls-worklist-date" className="flex items-center gap-2 text-caption text-clinic-text-secondary">
                                Ngày chỉ định
                                <input
                                    id="cls-worklist-date"
                                    type="date"
                                    className="medpro-input flex-1 tabular-nums"
                                    aria-label="Ngày chỉ định"
                                    value={ngay}
                                    max={todayIso()}
                                    onChange={(e) => setNgay(e.target.value || todayIso())}
                                />
                            </label>
                        )}

                        <div className="flex flex-wrap gap-1.5">
                            {STATUS_FILTERS.map((f) => {
                                const n =
                                    f.key === 'ALL'
                                        ? groupOrders.length
                                        : groupOrders.filter((o) => displayStatus(o) === f.key).length
                                return (
                                    <button
                                        key={f.key}
                                        type="button"
                                        aria-pressed={statusFilter === f.key}
                                        onClick={() => setStatusFilter(f.key)}
                                        className={`rounded-md px-2 py-1 text-caption font-semibold tabular-nums transition-colors cursor-pointer border ${
                                            statusFilter === f.key
                                                ? 'bg-clinic-navy text-clinic-surface border-clinic-navy'
                                                : 'bg-clinic-surface-subtle text-clinic-navy border-clinic-border hover:bg-clinic-accent-subtle'
                                        }`}
                                    >
                                        {f.label} {n}
                                    </button>
                                )
                            })}
                        </div>
                    </div>

                    {worklistError && visible.length > 0 && (
                        <div
                            role="alert"
                            className="shrink-0 flex items-center justify-between gap-2 bg-clinic-danger-bg border-b border-clinic-danger-border px-3 py-2 text-caption text-clinic-danger"
                        >
                            <span className="min-w-0 flex-1 font-medium">Không làm mới được hàng đợi. Đang giữ dữ liệu cũ.</span>
                            <button
                                type="button"
                                onClick={() => load(false)}
                                className="shrink-0 font-semibold underline cursor-pointer"
                            >
                                Thử lại
                            </button>
                        </div>
                    )}

                    <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-clinic-border">
                        {worklistLoading && <LoadingBlock />}
                        {!worklistLoading && worklistError && visible.length === 0 && (
                            <div className="px-4">
                                <ErrorBlock message={worklistError} onRetry={() => load(false)} />
                            </div>
                        )}
                        {!worklistLoading && !worklistError && visible.length === 0 && (
                            <div className="px-4">
                                <EmptyBlock
                                    icon="ListChecks"
                                    title="Không có chỉ định"
                                    hint="Thử đổi bộ lọc trạng thái hoặc loại cận lâm sàng."
                                />
                            </div>
                        )}
                        {!worklistLoading &&
                            visible.map((o) => {
                                const statusKey = displayStatus(o)
                                const st = ORDER_STATUS[statusKey] ||
                                    ORDER_STATUS[o.trang_thai] || { label: o.trang_thai || 'Chờ làm', badge: 'medpro-badge' }
                                const isSel = selected?.id === o.id
                                const isLongWait = statusKey === 'da_chi_dinh' && Number(o.thoi_gian_cho_phut || 0) > 30
                                const waitText = waitLabel(o.thoi_gian_cho_phut)
                                const patientMeta = [o.benh_nhan?.gioi_tinh, o.benh_nhan?.tuoi ? `${o.benh_nhan.tuoi}t` : null]
                                    .filter(Boolean)
                                    .join(' · ')
                                return (
                                    <button
                                        key={o.id}
                                        type="button"
                                        onClick={() => selectOrder(o)}
                                        aria-current={isSel ? 'true' : undefined}
                                        className={`w-full flex flex-col gap-1 px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                                            isSel
                                                ? 'bg-clinic-accent-subtle'
                                                : 'bg-clinic-surface hover:bg-clinic-surface-subtle'
                                        }`}
                                    >
                                        <span className="flex items-start justify-between gap-2">
                                            <span className="min-w-0 flex-1 font-semibold text-label text-clinic-navy truncate">
                                                {o.benh_nhan?.ho_ten || 'Người bệnh'}
                                                {patientMeta ? (
                                                    <span className="font-normal text-caption text-clinic-text-secondary tabular-nums">
                                                        {' '}
                                                        · {patientMeta}
                                                    </span>
                                                ) : null}
                                            </span>
                                            <span className={`shrink-0 ${st.badge}`}>{st.label}</span>
                                        </span>

                                        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-caption text-clinic-text-secondary tabular-nums">
                                            <span className="font-mono font-semibold text-clinic-navy">#{o.id}</span>
                                            {o.benh_nhan?.ma ? (
                                                <span>· {o.benh_nhan.ma}</span>
                                            ) : null}
                                        </span>

                                        <span className="text-caption font-semibold text-clinic-text leading-snug">
                                            {o.ten_dich_vu}
                                        </span>

                                        <span className="text-caption text-clinic-text-secondary tabular-nums">
                                            {o.bac_si_chi_dinh ? `${o.bac_si_chi_dinh} · ` : ''}
                                            {formatDateTime(o.thoi_gian_chi_dinh)}
                                            {statusKey === 'da_chi_dinh' && waitText ? (
                                                <span className={isLongWait ? 'text-clinic-warning font-semibold' : ''}>
                                                    {' '}
                                                    · {waitText}
                                                </span>
                                            ) : null}
                                        </span>
                                    </button>
                                )
                            })}
                    </div>
                </aside>

                <section
                    aria-label="Nhập kết quả"
                    className="flex min-w-0 flex-col rounded-md border border-clinic-border bg-clinic-surface min-h-0 lg:h-full overflow-hidden"
                >
                    {!selected ? (
                        <div className="flex-1 flex items-center justify-center p-6">
                            {worklistError ? (
                                <ErrorBlock message={worklistError} onRetry={() => load(false)} />
                            ) : (
                                <EmptyBlock icon="Microscope" title="Chọn một chỉ định để nhập kết quả" />
                            )}
                        </div>
                    ) : (
                        <>
                            <div className="shrink-0 bg-clinic-surface-subtle border-b border-clinic-border px-4 py-3 flex flex-wrap items-start justify-between gap-3">
                                <div className="min-w-0 flex-1 space-y-1">
                                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                                        <h3 className="text-subheading font-semibold text-clinic-navy">
                                            {selected.benh_nhan?.ho_ten || 'Người bệnh'}
                                        </h3>
                                        <span className="font-mono text-caption font-semibold text-clinic-navy bg-clinic-surface px-1.5 py-0.5 rounded border border-clinic-border tabular-nums">
                                            #{selected.id}
                                        </span>
                                        {selected.benh_nhan?.ma && (
                                            <span className="text-caption font-medium text-clinic-text-secondary tabular-nums">
                                                {selected.benh_nhan.ma}
                                            </span>
                                        )}
                                        <span className="text-caption text-clinic-text-secondary tabular-nums">
                                            {[
                                                selected.benh_nhan?.gioi_tinh,
                                                selected.benh_nhan?.tuoi ? `${selected.benh_nhan.tuoi} tuổi` : null,
                                            ]
                                                .filter(Boolean)
                                                .join(' · ')}
                                        </span>
                                        {selectedStatusInfo && <span className={selectedStatusInfo.badge}>{selectedStatusInfo.label}</span>}
                                        {selected.benh_nhan?.di_ung_thuoc && (
                                            <span className="medpro-badge-danger">
                                                <ClinicIcon name="Warning" size={13} weight="bold" />
                                                <span>Dị ứng: {selected.benh_nhan.di_ung_thuoc}</span>
                                            </span>
                                        )}
                                    </div>

                                    <div className="text-label font-semibold text-clinic-navy">
                                        {selected.ten_dich_vu}
                                    </div>

                                    <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-caption text-clinic-text-secondary">
                                        <span>
                                            Chẩn đoán sơ bộ: <strong className="font-medium text-clinic-text">{selected.chan_doan_so_bo || '—'}</strong>
                                        </span>
                                        <span>
                                            Lý do: <strong className="font-medium text-clinic-text">{selected.ly_do || '—'}</strong>
                                        </span>
                                        {selected.bac_si_chi_dinh && (
                                            <span>
                                                Bác sĩ chỉ định: <strong className="font-medium text-clinic-text">{selected.bac_si_chi_dinh}</strong>
                                            </span>
                                        )}
                                    </div>
                                </div>

                                {isOrderNotStarted(selected) && (
                                    <button
                                        type="button"
                                        className="medpro-btn-primary shrink-0 !py-2 !px-3.5 text-caption font-semibold"
                                        onClick={handleStart}
                                        disabled={starting}
                                    >
                                        {starting ? 'Đang tiếp nhận…' : 'Tiếp nhận và bắt đầu'}
                                    </button>
                                )}
                            </div>

                            <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-4">
                                {isMissingFromWorklist && (
                                    <div
                                        role="status"
                                        className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-clinic-warning-border bg-clinic-warning-bg px-3.5 py-2.5 text-caption text-clinic-warning"
                                    >
                                        <span>
                                            Chỉ định <strong className="font-mono">#{selected.id}</strong> không còn trong danh sách tải về mới nhất; phiên làm việc đang được giữ lại để tránh mất dữ liệu.
                                        </span>
                                        <div className="flex items-center gap-2 shrink-0">
                                            {visible.length > 0 && (
                                                <button
                                                    type="button"
                                                    onClick={selectNextAvailable}
                                                    className="medpro-btn-outline !py-1 !px-2.5 text-caption font-semibold cursor-pointer"
                                                >
                                                    Chọn ca tiếp theo
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {isHiddenByFilter && !isMissingFromWorklist && (
                                    <div
                                        role="status"
                                        className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-clinic-info-border bg-clinic-accent-subtle px-3.5 py-2 text-caption text-clinic-navy"
                                    >
                                        <span>
                                            Chỉ định <strong className="font-mono">#{selected.id}</strong> đang nằm ngoài bộ lọc “{currentFilterLabel}” — vẫn giữ nguyên phiên nhập liệu.
                                        </span>
                                        <div className="flex items-center gap-2 shrink-0">
                                            <button
                                                type="button"
                                                onClick={() => setStatusFilter('ALL')}
                                                className="font-semibold underline cursor-pointer"
                                            >
                                                Hiện tất cả trạng thái
                                            </button>
                                            {visible.length > 0 && (
                                                <button
                                                    type="button"
                                                    onClick={selectNextAvailable}
                                                    className="medpro-btn-outline !py-1 !px-2.5 text-caption font-semibold cursor-pointer"
                                                >
                                                    Chuyển sang ca trong lọc
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {APPROVAL_GROUPS.includes(group) && <ClsApprovalBar order={selected} />}
                                <ResultForm
                                    key={selected.id}
                                    group={group}
                                    order={selected}
                                    submitting={submitting}
                                    onSubmit={handleSubmit}
                                    onSubmitLab={handleLabSubmit}
                                />
                            </div>
                        </>
                    )}
                </section>
            </div>
        </div>
    )
}
