import { useState, useMemo, useEffect, useCallback, useRef } from 'react'
import { useSelector } from 'react-redux'
import { Modal } from 'antd'
import { useLocation, useSearchParams } from 'react-router-dom'
import { AppToast } from '../components/common/AppNotification'
import { getFormDefaults } from '../utils/helpers/clinicConfigHelpers'
import { cashierService } from '../services/cashierService'
import { toFriendlyErrorMessage } from '../utils/helpers/clientErrorHelper'
import {
    deduplicateVouchers,
    formatClinicDateTimeVn,
    groupVouchersByPatient,
    matchesVoucherDateAndShift,
    resolveCheckoutQrAmount,
} from '../utils/helpers/cashierInvoiceHelpers'
import {
    CASHIER_TABS,
    DEFAULT_CASHIER_NAME,
    PAYMENT_METHOD_OPTIONS,
    buildClosingRecord,
    buildCombinedVoucher,
    buildEmptyVoucherFor,
    buildInvoiceCreatePayload,
    collectPatients,
    findInvoiceById,
    mapShiftClosingToRecord,
    findVoucherByRef,
    mapInvoiceLineToItem,
    mapInvoiceToVoucher,
    mapUnbilledEncounterToVoucher,
    matchesVoucherSearch,
    matchesVoucherStatus,
    sumItemAmounts,
    toApiPaymentMethod,
} from '../utils/helpers/cashierVoucherMappers'
import { useCashierFilters } from './useCashierFilters'
import { usePatientGroupExpansion } from './usePatientGroupExpansion'

const showErrorUnlessHandled = (err, fallbackMessage) => {
    if (!err?.response) {
        AppToast.error(toFriendlyErrorMessage(err, fallbackMessage))
    }
}

const confirmQuickCashCollection = ({ hoTenBN, count, total }) =>
    new Promise((resolve) => {
        Modal.confirm({
            title: 'Xác nhận thu tiền mặt?',
            content: `Thu ${total.toLocaleString('vi-VN')} đ tiền mặt cho ${count} hóa đơn của BN ${hoTenBN}. Thu nhanh chỉ áp dụng tiền mặt; chuyển khoản vui lòng dùng mã QR.`,
            okText: 'Đã nhận đủ tiền mặt, xác nhận thu',
            cancelText: 'Hủy',
            onOk: () => resolve(true),
            onCancel: () => resolve(false),
        })
    })

const loadInvoiceItems = async (invoiceId) => {
    try {
        const detail = await cashierService.getInvoiceDetail(invoiceId)
        return detail?.chi_tiet_hoa_don ? detail.chi_tiet_hoa_don.map((line) => mapInvoiceLineToItem(line)) : null
    } catch {
        return null
    }
}

const loadEncounterPreviewDetails = async (luotKhamId) => {
    try {
        const preview = await cashierService.getInvoicePreview(luotKhamId)
        if (!preview) return null
        const lines = preview.cac_khoan_thu || preview.items || []
        return {
            items: lines.map((line, index) => mapInvoiceLineToItem(line, `PREV-${luotKhamId}-${index}`)),
            tongTien: Number(preview.thuc_thu_du_kien ?? preview.tong_tien ?? 0),
            canhBaoGia: preview.canh_bao_gia || null,
            maKCB: preview.ma_kcb || null,
        }
    } catch {
        return null
    }
}

export function useCashierPageLogic() {
    const location = useLocation()
    const [searchParams, setSearchParams] = useSearchParams()
    const { clinicData } = useSelector((state) => state.app.admin)
    const currentUser = useSelector((state) => state.app?.auth?.user)

    const defaultCashierName =
        currentUser?.fullName ||
        currentUser?.ho_ten ||
        currentUser?.name ||
        getFormDefaults(clinicData).defaultCashier ||
        DEFAULT_CASHIER_NAME

    const khoanThuCatalog = clinicData?.catalogs?.khoanThu || []
    const buildEmptyVoucher = useCallback(() => buildEmptyVoucherFor(defaultCashierName), [defaultCashierName])

    const queryTab = searchParams.get('tab')
    const urlInvoiceId = searchParams.get('invoiceId')
    const urlModal = searchParams.get('modal')
    const isKnownTab = queryTab && CASHIER_TABS.includes(queryTab)
    const [activeCashierTab, setActiveCashierTab] = useState(isKnownTab ? queryTab : 'THU_CHI')
    const filters = useCashierFilters()
    const { searchText, statusFilter, fromDate, toDate, shiftFilter } = filters

    const [isQrModalOpen, setIsQrModalOpen] = useState(false)
    const [qrInvoice, setQrInvoice] = useState(null)
    const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false)
    const [liveUnbilled, setLiveUnbilled] = useState([])
    const [liveInvoices, setLiveInvoices] = useState([])
    const [cashierClosings, setCashierClosings] = useState([])
    const [invoiceViewMode, setInvoiceViewMode] = useState('BY_PATIENT')
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [isRefreshing, setIsRefreshing] = useState(false)
    const [lastCompletedPayment, setLastCompletedPayment] = useState(null)
    const [pendingCancelVoucher, setPendingCancelVoucher] = useState(null)
    const fetchSeqRef = useRef(0)
    const submitLockRef = useRef(false)
    const restoredQrRef = useRef(false)
    const prevUrlModalRef = useRef(urlModal)

    const [form, setForm] = useState(() => buildEmptyVoucher())
    const [newItemName, setNewItemName] = useState(khoanThuCatalog[0]?.ten || 'Thu tiền công khám lâm sàng')
    const [newItemAmount, setNewItemAmount] = useState(khoanThuCatalog[0]?.donGiaMacDinh || 150000)
    const [newItemNote, setNewItemNote] = useState('')

    const syncUrlState = useCallback(
        ({ invoiceId, modal } = {}, { replace = true } = {}) => {
            setSearchParams(
                (prev) => {
                    const next = new URLSearchParams(prev)
                    if (invoiceId === null) {
                        next.delete('invoiceId')
                    } else if (invoiceId !== undefined && String(invoiceId).trim() !== '') {
                        next.set('invoiceId', String(invoiceId))
                    }
                    if (modal === null) {
                        next.delete('modal')
                    } else if (modal !== undefined && String(modal).trim() !== '') {
                        next.set('modal', String(modal))
                    }
                    return next
                },
                { replace }
            )
        },
        [setSearchParams]
    )

    const withSubmitLock = useCallback(async (action) => {
        if (submitLockRef.current) return undefined
        submitLockRef.current = true
        setIsSubmitting(true)
        try {
            return await action()
        } finally {
            submitLockRef.current = false
            setIsSubmitting(false)
        }
    }, [])

    const fetchLiveCashierData = useCallback(
        async ({ silent = false } = {}) => {
            const requestSeq = ++fetchSeqRef.current
            const quietConfig = silent ? { __skipGlobalError: true, __skipGlobalLoading: true } : {}
            const [unbilledRes, invoicesRes] = await Promise.allSettled([
                cashierService.getUnbilledEncounters(1, 50, quietConfig),
                cashierService.getInvoices({
                    tuNgay: fromDate || null,
                    denNgay: toDate || null,
                    caKham: shiftFilter !== 'ALL' ? shiftFilter : null,
                    page: 1,
                    pageSize: 200,
                    config: quietConfig,
                }),
            ])
            const isStaleResponse = requestSeq !== fetchSeqRef.current
            if (isStaleResponse) {
                return { nextUnbilled: null, nextInvoices: null }
            }
            const nextUnbilled = unbilledRes.status === 'fulfilled' ? unbilledRes.value?.items || [] : null
            const nextInvoices = invoicesRes.status === 'fulfilled' ? invoicesRes.value?.items || [] : null
            if (nextUnbilled !== null) setLiveUnbilled(nextUnbilled)
            if (nextInvoices !== null) setLiveInvoices(nextInvoices)
            return { nextUnbilled: nextUnbilled || [], nextInvoices: nextInvoices || [] }
        },
        [fromDate, toDate, shiftFilter]
    )

    const handleRefreshCashierData = useCallback(async () => {
        setIsRefreshing(true)
        try {
            await fetchLiveCashierData()
        } finally {
            setIsRefreshing(false)
        }
    }, [fetchLiveCashierData])

    const reloadInvoiceIntoForm = async (invoiceId, fallbackUpdate) => {
        const { nextInvoices } = await fetchLiveCashierData()
        const refreshed = findInvoiceById(nextInvoices, invoiceId)
        if (refreshed) {
            const mapped = mapInvoiceToVoucher(refreshed, defaultCashierName)
            setForm(mapped)
            return mapped
        }
        if (fallbackUpdate) {
            setForm(fallbackUpdate)
        }
        return null
    }

    const loadShiftClosings = useCallback(async () => {
        try {
            const rows = await cashierService.getShiftClosings(30, { __skipGlobalError: true, __skipGlobalLoading: true })
            setCashierClosings(rows.map(mapShiftClosingToRecord))
        } catch {
            setCashierClosings((prev) => prev)
        }
    }, [])

    useEffect(() => {
        fetchLiveCashierData()
        loadShiftClosings()
    }, [fetchLiveCashierData, loadShiftClosings])

    useEffect(() => {
        const intervalId = setInterval(() => {
            if (typeof document === 'undefined' || document.visibilityState === 'visible') {
                fetchLiveCashierData({ silent: true })
            }
        }, 15000)

        const handleWindowFocus = () => {
            fetchLiveCashierData({ silent: true })
        }
        const handleVisibilityChange = () => {
            if (document.visibilityState === 'visible') {
                fetchLiveCashierData({ silent: true })
            }
        }

        window.addEventListener('focus', handleWindowFocus)
        document.addEventListener('visibilitychange', handleVisibilityChange)
        return () => {
            clearInterval(intervalId)
            window.removeEventListener('focus', handleWindowFocus)
            document.removeEventListener('visibilitychange', handleVisibilityChange)
        }
    }, [fetchLiveCashierData])

    useEffect(() => {
        if (isKnownTab) {
            setActiveCashierTab(queryTab)
        }
    }, [queryTab, isKnownTab])

    useEffect(() => {
        if (prevUrlModalRef.current === 'qr' && urlModal !== 'qr' && isQrModalOpen) {
            setIsQrModalOpen(false)
        }
        prevUrlModalRef.current = urlModal
    }, [urlModal, isQrModalOpen, location.search])

    useEffect(() => {
        if (!isQrModalOpen) return undefined
        const handleBeforeUnload = (event) => {
            event.preventDefault()
            event.returnValue = ''
        }
        window.addEventListener('beforeunload', handleBeforeUnload)
        return () => window.removeEventListener('beforeunload', handleBeforeUnload)
    }, [isQrModalOpen])

    const allVouchers = useMemo(() => {
        const mappedInvoices = liveInvoices.map((inv) => mapInvoiceToVoucher(inv, defaultCashierName))
        const mappedUnbilled = liveUnbilled.map((enc) => mapUnbilledEncounterToVoucher(enc, defaultCashierName))
        return deduplicateVouchers([...mappedInvoices, ...mappedUnbilled])
    }, [liveInvoices, liveUnbilled, defaultCashierName])

    useEffect(() => {
        if (allVouchers.length === 0) return
        const matchedFromUrl = urlInvoiceId ? findVoucherByRef(allVouchers, urlInvoiceId) : null
        setForm((prev) => {
            if (prev?.invoiceId) {
                return allVouchers.find((v) => String(v.invoiceId) === String(prev.invoiceId)) || prev
            }
            if (prev?.luotKhamId) {
                const materialized = allVouchers.find(
                    (v) => v.luotKhamId === prev.luotKhamId && !v.daThu && v.invoiceId
                )
                return materialized || prev
            }
            if (matchedFromUrl) return matchedFromUrl
            return allVouchers.find((v) => !v.daThu) || allVouchers[0]
        })

        if (matchedFromUrl && urlModal === 'qr' && !matchedFromUrl.daThu && !restoredQrRef.current) {
            restoredQrRef.current = true
            setQrInvoice(matchedFromUrl)
            setIsQrModalOpen(true)
        } else if (matchedFromUrl && urlModal === 'qr' && matchedFromUrl.daThu) {
            syncUrlState({ modal: null }, { replace: true })
        }
    }, [allVouchers, urlInvoiceId, urlModal, syncUrlState])

    const patients = useMemo(() => collectPatients(allVouchers, liveUnbilled), [allVouchers, liveUnbilled])

    const filteredVouchers = useMemo(
        () =>
            allVouchers.filter(
                (voucher) =>
                    matchesVoucherSearch(voucher, searchText) &&
                    matchesVoucherStatus(voucher, statusFilter) &&
                    matchesVoucherDateAndShift(voucher, { fromDate, toDate, shiftFilter })
            ),
        [allVouchers, searchText, statusFilter, fromDate, toDate, shiftFilter]
    )

    const groupedPatients = useMemo(() => groupVouchersByPatient(filteredVouchers), [filteredVouchers])
    const expansion = usePatientGroupExpansion({ groupedPatients, selectedVoucher: form, searchText })

    const paidVouchers = filteredVouchers.filter((voucher) => voucher.daThu)
    const pendingTotalCount = filteredVouchers.filter((voucher) => !voucher.daThu).length
    const totalThu = paidVouchers.reduce((sum, voucher) => sum + (Number(voucher.tongTien) || 0), 0)
    const paidCount = paidVouchers.length

    const hasNextPendingVoucher = useMemo(() => {
        const currentRef = String(form?.invoiceId || form?.id || '')
        return allVouchers.some((v) => !v.daThu && String(v.invoiceId || v.id) !== currentRef)
    }, [allVouchers, form?.invoiceId, form?.id])

    const ensureInvoiceForVoucher = useCallback(async (voucher) => {
        if (!voucher) return null
        if (voucher.invoiceId) return voucher
        if (!voucher.luotKhamId) return null

        let items = voucher.items || []
        if (items.length === 0) {
            const preview = await loadEncounterPreviewDetails(voucher.luotKhamId)
            items = preview?.items || []
        }

        const created = await cashierService.createInvoice(
            buildInvoiceCreatePayload(
                { ...voucher, items },
                voucher.ghiChu || voucher.tenPhieu || null
            )
        )
        const actualAmount = Number(created.tong_tien ?? created.so_tien_phai_thu ?? voucher.tongTien ?? 0)
        return {
            ...voucher,
            id: created.id,
            invoiceId: created.id,
            isUnbilledEncounter: false,
            maPhieu: created.ma_hoa_don,
            trangThai: created.trang_thai || 'chua_thu',
            tongTien: actualAmount,
            thuc_thu: 0,
            items: (created.chi_tiet_hoa_don || []).map((line) => mapInvoiceLineToItem(line)),
        }
    }, [])

    const materializeCombinedTargets = useCallback(
        async (target) => {
            const rawIds = target?.combinedInvoiceIds || []
            const materializedIds = [...rawIds]
            const combinedList = target?.combinedVouchers || []
            for (const subVoucher of combinedList) {
                if (subVoucher.daThu) continue
                if (subVoucher.invoiceId) {
                    if (!materializedIds.includes(subVoucher.invoiceId)) {
                        materializedIds.push(subVoucher.invoiceId)
                    }
                    continue
                }
                const created = await ensureInvoiceForVoucher(subVoucher)
                if (created?.invoiceId && !materializedIds.includes(created.invoiceId)) {
                    materializedIds.push(created.invoiceId)
                }
            }
            for (const lkId of target?.combinedUnbilledEncounterIds || []) {
                const sub = allVouchers.find((v) => v.luotKhamId === lkId && !v.daThu)
                if (sub?.invoiceId && !materializedIds.includes(sub.invoiceId)) {
                    materializedIds.push(sub.invoiceId)
                } else if (!sub?.invoiceId) {
                    const created = await ensureInvoiceForVoucher(sub || { luotKhamId: lkId, items: [] })
                    if (created?.invoiceId && !materializedIds.includes(created.invoiceId)) {
                        materializedIds.push(created.invoiceId)
                    }
                }
            }
            return Array.from(new Set(materializedIds.map((id) => String(id)).filter((id) => /^\d+$/.test(id))))
        },
        [allVouchers, ensureInvoiceForVoucher]
    )

    const materializeAndMergeCombined = useCallback(
        async (target) => {
            const invoiceIds = await materializeCombinedTargets(target)
            if (invoiceIds.length === 0) return null
            const rawRecord =
                invoiceIds.length === 1
                    ? await cashierService.getInvoiceDetail(invoiceIds[0])
                    : await cashierService.mergeInvoices({
                          invoiceIds: invoiceIds.map((id) => Number(id)),
                          ghiChu: target?.ghiChu || null,
                      })
            if (!rawRecord) return null
            const enrichedRecord = rawRecord.benh_nhan
                ? rawRecord
                : {
                      ...rawRecord,
                      benh_nhan: {
                          mabn: target?.maBN || '',
                          ho_ten: target?.hoTenBN || 'Chưa rõ',
                          so_dien_thoai: target?.soDienThoai || '',
                      },
                  }
            return mapInvoiceToVoucher(enrichedRecord, defaultCashierName)
        },
        [materializeCombinedTargets, defaultCashierName]
    )

    const payUnpaidInvoices = async (invoiceRefs, { method, note, fallbackAmount = 0 }) => {
        for (const ref of invoiceRefs) {
            const matched = findVoucherByRef(allVouchers, ref)
            if (matched?.daThu) continue
            let payable = Number(matched?.tongTien || 0)
            if (payable <= 0) {
                try {
                    const detail = await cashierService.getInvoiceDetail(ref)
                    payable = resolveCheckoutQrAmount(detail)
                } catch {
                    payable = 0
                }
            }
            await cashierService.payInvoice(ref, {
                phuong_thuc_thanh_toan: method,
                so_tien_khach_tra: payable || Number(fallbackAmount || 0),
                ghi_chu: note,
            })
        }
    }

    const handleCloseQr = useCallback(() => {
        setIsQrModalOpen(false)
        if (new URLSearchParams(window.location.search).get('modal') === 'qr') {
            syncUrlState({ modal: null }, { replace: true })
        }
    }, [syncUrlState])

    const handleSelectPatientAutoFill = (maBN, specificKCB) => {
        if (!maBN && !specificKCB) return
        const isSamePatient = (kcb, code) => (specificKCB && kcb === specificKCB) || (maBN && code === maBN)

        const patientVouchers = allVouchers.filter((v) => isSamePatient(v.maKCB, v.maBN))
        const matchedVoucher = patientVouchers.find((v) => !v.daThu) || patientVouchers[0]
        if (matchedVoucher) {
            handleSelectVoucher(matchedVoucher)
            AppToast.info(`Đã nạp hóa đơn ${matchedVoucher.maPhieu} của BN ${matchedVoucher.hoTenBN}`)
        }
    }

    const handleOpenQr = async (voucher) => {
        const target = voucher || form
        if (target?.isCombined) {
            await withSubmitLock(async () => {
                try {
                    const mergedVoucher = await materializeAndMergeCombined(target)
                    if (!mergedVoucher?.invoiceId) return
                    const nextTarget = {
                        ...mergedVoucher,
                        hinhThuc: 'Chuyển khoản',
                    }
                    setForm(nextTarget)
                    setQrInvoice(nextTarget)
                    setIsQrModalOpen(true)
                    syncUrlState({ invoiceId: mergedVoucher.invoiceId, modal: 'qr' }, { replace: false })
                    await fetchLiveCashierData({ silent: true })
                } catch (err) {
                    showErrorUnlessHandled(err, 'Không thể gộp hóa đơn để tạo mã VietQR')
                }
            })
            return
        }

        if (!target.invoiceId && target.luotKhamId) {
            await withSubmitLock(async () => {
                try {
                    const createdVoucher = await ensureInvoiceForVoucher(target)
                    if (!createdVoucher?.invoiceId) return
                    const nextVoucher = { ...createdVoucher, hinhThuc: 'Chuyển khoản' }
                    setForm(nextVoucher)
                    setQrInvoice(nextVoucher)
                    setIsQrModalOpen(true)
                    syncUrlState({ invoiceId: nextVoucher.invoiceId, modal: 'qr' }, { replace: false })
                    await fetchLiveCashierData({ silent: true })
                } catch (err) {
                    showErrorUnlessHandled(err, 'Không thể lập hóa đơn để tạo mã VietQR')
                }
            })
            return
        }

        if (!target.invoiceId) {
            AppToast.warning('Vui lòng chọn một hóa đơn từ danh sách trước khi mở mã QR')
            return
        }
        setQrInvoice({ ...target, hinhThuc: 'Chuyển khoản' })
        setIsQrModalOpen(true)
        syncUrlState({ invoiceId: target.invoiceId, modal: 'qr' }, { replace: false })
    }

    const handleSelectVoucher = useCallback(
        async (voucher) => {
            setLastCompletedPayment(null)
            setForm({ ...voucher })

            if (voucher.isUnbilledEncounter && voucher.luotKhamId) {
                syncUrlState({ invoiceId: null, modal: null }, { replace: true })
                if (!voucher.items || voucher.items.length === 0) {
                    const preview = await loadEncounterPreviewDetails(voucher.luotKhamId)
                    if (preview) {
                        setForm((prev) =>
                            prev.luotKhamId === voucher.luotKhamId && !prev.invoiceId
                                ? {
                                      ...prev,
                                      items: preview.items,
                                      tongTien: preview.tongTien,
                                      canhBaoGia: preview.canhBaoGia,
                                  }
                                : prev
                        )
                        if (preview.canhBaoGia) {
                            AppToast.warning(preview.canhBaoGia)
                        }
                    }
                }
                return
            }

            syncUrlState({ invoiceId: voucher.invoiceId || null, modal: null }, { replace: true })
            const needsItems = voucher.invoiceId && (!voucher.items || voucher.items.length === 0)
            if (!needsItems) return
            const items = await loadInvoiceItems(voucher.invoiceId)
            if (items) {
                setForm((prev) => ({ ...prev, items }))
            }
        },
        [syncUrlState]
    )

    const handleSelectPatientCombined = async (group) => {
        const unpaidVouchers = group.vouchers.filter((voucher) => !voucher.daThu)
        const vouchers = unpaidVouchers.length > 0 ? unpaidVouchers : group.vouchers

        let items = []
        const enrichedVouchers = []
        for (const voucher of vouchers) {
            let lines = voucher.items || []
            if (voucher.invoiceId && lines.length === 0) {
                lines = (await loadInvoiceItems(voucher.invoiceId)) || lines
            } else if (voucher.isUnbilledEncounter && voucher.luotKhamId && lines.length === 0) {
                const preview = await loadEncounterPreviewDetails(voucher.luotKhamId)
                lines = preview?.items || lines
            }
            enrichedVouchers.push({ ...voucher, items: lines })
            items = [...items, ...lines]
        }

        const combined = buildCombinedVoucher({
            group,
            vouchers: enrichedVouchers,
            items,
            cashierName: defaultCashierName,
        })
        setLastCompletedPayment(null)
        setForm(combined)
        syncUrlState({ invoiceId: null, modal: null }, { replace: true })
    }

    const handlePayAllForPatient = async (group) => {
        const unpaidVouchers = group.vouchers.filter((voucher) => !voucher.daThu)
        if (unpaidVouchers.length === 0) {
            AppToast.info(`Tất cả hóa đơn của BN ${group.hoTenBN} đều đã được thu tiền`)
            return
        }
        const expectedTotal = unpaidVouchers.reduce((sum, voucher) => sum + resolveCheckoutQrAmount(voucher), 0)
        const confirmed = await confirmQuickCashCollection({
            hoTenBN: group.hoTenBN,
            count: unpaidVouchers.length,
            total: expectedTotal,
        })
        if (!confirmed) return
        await withSubmitLock(async () => {
            const methodLabel = 'Tiền mặt'
            const method = 'tien_mat'
            try {
                const combinedTarget = {
                    combinedVouchers: unpaidVouchers,
                    combinedInvoiceIds: unpaidVouchers.map((v) => v.invoiceId).filter(Boolean),
                    combinedUnbilledEncounterIds: unpaidVouchers
                        .filter((v) => !v.invoiceId && v.luotKhamId)
                        .map((v) => v.luotKhamId),
                    maBN: group.maBN,
                    hoTenBN: group.hoTenBN,
                    soDienThoai: group.soDienThoai,
                    ghiChu: `Thu gộp tất cả viện phí BN ${group.hoTenBN}`,
                }
                const mergedVoucher = await materializeAndMergeCombined(combinedTarget)
                if (!mergedVoucher?.invoiceId) return
                const amountDue = resolveCheckoutQrAmount(mergedVoucher)
                const paid = await cashierService.payInvoice(mergedVoucher.invoiceId, {
                    phuong_thuc_thanh_toan: method,
                    so_tien_khach_tra: amountDue,
                    ghi_chu: `Thu gộp tất cả viện phí BN ${group.hoTenBN}`,
                })
                const refreshed = await reloadInvoiceIntoForm(paid?.id || mergedVoucher.invoiceId)
                const activeVoucher = refreshed || { ...mergedVoucher, daThu: true, trangThai: 'da_thu' }
                setLastCompletedPayment({
                    invoiceId: activeVoucher.invoiceId,
                    maPhieu: activeVoucher.maPhieu,
                    hoTenBN: group.hoTenBN,
                    amount: amountDue,
                    method: methodLabel,
                    paidAt: formatClinicDateTimeVn(paid?.ngay_thanh_toan || new Date()),
                })
                AppToast.success(
                    `Đã thu toàn bộ ${amountDue.toLocaleString('vi-VN')} đ (${activeVoucher.maPhieu}) cho BN ${group.hoTenBN}`
                )
            } catch (err) {
                showErrorUnlessHandled(err, 'Không thể thu gộp hóa đơn. Vui lòng thử lại')
            }
        })
    }

    const handleAddLineItem = () => {
        const amount = Number(newItemAmount) || 0
        if (!newItemName.trim() || amount <= 0) {
            AppToast.warning('Vui lòng nhập tên khoản thu và số tiền hợp lệ')
            return
        }
        const manualItem = {
            id: `VI-${Date.now().toString().slice(-4)}`,
            tenKhoan: newItemName,
            soTien: amount,
            ghiChu: newItemNote,
        }
        const nextItems = [...(form.items || []), manualItem]
        setForm({ ...form, items: nextItems, tongTien: sumItemAmounts(nextItems) })
        setNewItemNote('')
    }

    const handleRemoveLineItem = (itemId) => {
        const nextItems = (form.items || []).filter((item) => item.id !== itemId)
        setForm({ ...form, items: nextItems, tongTien: sumItemAmounts(nextItems) })
    }

    const saveCombinedVoucher = async (method) => {
        try {
            const mergedVoucher = await materializeAndMergeCombined(form)
            if (!mergedVoucher?.invoiceId) return
            const amountDue = resolveCheckoutQrAmount(mergedVoucher, form)
            const paid = await cashierService.payInvoice(mergedVoucher.invoiceId, {
                phuong_thuc_thanh_toan: method,
                so_tien_khach_tra: amountDue,
                ghi_chu: form.ghiChu || 'Thu gộp viện phí',
            })
            const refreshed = await reloadInvoiceIntoForm(paid?.id || mergedVoucher.invoiceId)
            const activeVoucher = refreshed || { ...mergedVoucher, daThu: true, trangThai: 'da_thu' }
            syncUrlState({ invoiceId: activeVoucher.invoiceId, modal: null }, { replace: true })
            setLastCompletedPayment({
                invoiceId: activeVoucher.invoiceId,
                maPhieu: activeVoucher.maPhieu,
                hoTenBN: activeVoucher.hoTenBN || form.hoTenBN,
                amount: amountDue,
                method: form.hinhThuc || 'Tiền mặt',
                paidAt: formatClinicDateTimeVn(paid?.ngay_thanh_toan || new Date()),
            })
            AppToast.success(`Đã thanh toán thu gộp (${activeVoucher.maPhieu}) cho BN ${form.hoTenBN}`)
        } catch (err) {
            showErrorUnlessHandled(err, 'Thu gộp viện phí thất bại. Vui lòng thử lại')
        }
    }

    const createInvoiceFromForm = async () => {
        try {
            const materialized = await ensureInvoiceForVoucher(form)
            if (!materialized?.invoiceId) return { failed: true }
            return { invoiceId: materialized.invoiceId, created: { ma_hoa_don: materialized.maPhieu } }
        } catch (err) {
            showErrorUnlessHandled(err, 'Không thể lập hóa đơn viện phí')
            return { failed: true }
        }
    }

    const handleSaveAsPending = async () => {
        if (!form.luotKhamId || form.invoiceId) return
        await withSubmitLock(async () => {
            const result = await createInvoiceFromForm()
            if (result.failed) return
            await reloadInvoiceIntoForm(result.invoiceId)
            syncUrlState({ invoiceId: result.invoiceId, modal: null }, { replace: true })
            AppToast.success('Đã lập hóa đơn chờ thu viện phí')
        })
    }

    const handleSaveVoucher = async ({ tenderedAmount } = {}) => {
        if (form.hinhThuc === 'Chuyển khoản' && form.trangThai !== 'da_thu' && !form.combinedPaid) {
            await handleOpenQr({ ...form, tongTien: resolveCheckoutQrAmount(form) })
            return
        }

        await withSubmitLock(async () => {
            const method = toApiPaymentMethod(form.hinhThuc)

            if (form.isCombined) {
                await saveCombinedVoucher(method)
                return
            }

            const manualItems = (form.items || []).filter((item) => String(item.id || '').startsWith('VI-'))
            if (manualItems.length > 0) {
                AppToast.warning(
                    `Có ${manualItems.length} khoản thu thêm tay chưa được máy chủ ghi nhận vào hóa đơn. Vui lòng xóa các khoản này trước khi lưu hoặc thu tiền.`
                )
                return
            }

            let invoiceId = form.invoiceId
            let createdCode = form.maPhieu
            if (!invoiceId && form.luotKhamId) {
                const result = await createInvoiceFromForm()
                if (result.failed) return
                invoiceId = result.invoiceId
                createdCode = result.created?.ma_hoa_don || createdCode
            }
            if (!invoiceId) {
                AppToast.warning('Vui lòng chọn khoản thu chờ thanh toán từ danh sách bên trái')
                return
            }

            const existingVoucher = allVouchers.find((v) => String(v.invoiceId) === String(invoiceId))
            const amountToCollect = resolveCheckoutQrAmount(form)
            const cashPaidAmount =
                method === 'tien_mat' && Number(tenderedAmount) >= amountToCollect
                    ? Number(tenderedAmount)
                    : amountToCollect
            const rawNote = String(form.ghiChu || '').trim()
            const existingNote = String(existingVoucher?.ghiChu || '').trim()
            const noteToSend = rawNote && rawNote !== existingNote ? rawNote : undefined

            if (!existingVoucher?.daThu) {
                try {
                    const paid = await cashierService.payInvoice(invoiceId, {
                        phuong_thuc_thanh_toan: method,
                        so_tien_khach_tra: cashPaidAmount,
                        ...(noteToSend ? { ghi_chu: noteToSend } : {}),
                    })
                    const refreshed = await reloadInvoiceIntoForm(paid?.id || invoiceId, (prev) => ({
                        ...prev,
                        invoiceId,
                        maPhieu: createdCode,
                        daThu: true,
                        trangThai: 'da_thu',
                        isUnbilledEncounter: false,
                    }))
                    syncUrlState({ invoiceId: paid?.id || invoiceId, modal: null }, { replace: true })
                    setLastCompletedPayment({
                        invoiceId: paid?.id || invoiceId,
                        maPhieu: refreshed?.maPhieu || paid?.ma_hoa_don || createdCode,
                        hoTenBN: refreshed?.hoTenBN || form.hoTenBN,
                        amount: amountToCollect,
                        method: form.hinhThuc || 'Tiền mặt',
                        paidAt: formatClinicDateTimeVn(paid?.ngay_thanh_toan || new Date()),
                    })
                    AppToast.success('Đã thu viện phí và cập nhật biên lai')
                } catch (err) {
                    showErrorUnlessHandled(err, 'Thanh toán viện phí thất bại. Vui lòng kiểm tra kết nối và thử lại')
                }
                return
            }

            await reloadInvoiceIntoForm(invoiceId)
            syncUrlState({ invoiceId, modal: null }, { replace: true })
            AppToast.success('Hóa đơn này đã được thanh toán')
        })
    }

    const requestDeleteVoucher = () => {
        if (!form.invoiceId) {
            setForm(buildEmptyVoucher())
            setLastCompletedPayment(null)
            syncUrlState({ invoiceId: null, modal: null }, { replace: true })
            return
        }
        setPendingCancelVoucher(form)
    }

    const cancelDeleteVoucher = () => {
        setPendingCancelVoucher(null)
    }

    const confirmDeleteVoucher = async (reason) => {
        const target = pendingCancelVoucher || form
        if (!target?.invoiceId) {
            setPendingCancelVoucher(null)
            return
        }
        await withSubmitLock(async () => {
            try {
                await cashierService.cancelInvoice(target.invoiceId, reason)
                await fetchLiveCashierData()
                setPendingCancelVoucher(null)
                setLastCompletedPayment(null)
                setForm(buildEmptyVoucher())
                syncUrlState({ invoiceId: null, modal: null }, { replace: true })
                AppToast.info('Đã hủy hóa đơn viện phí')
            } catch (err) {
                showErrorUnlessHandled(err, 'Không thể hủy hóa đơn này')
            }
        })
    }

    const handleDailyClosing = async ({ tien_mat_thuc_te, ghi_chu } = {}) => {
        const response = await cashierService.closeShift({
            tien_mat_thuc_te,
            ghi_chu: ghi_chu || 'Khóa sổ ca thu ngân trực tiếp tại quầy',
        })
        const closing = buildClosingRecord(response, defaultCashierName)
        await Promise.all([fetchLiveCashierData(), loadShiftClosings()])
        AppToast.success(
            `Đã khóa sổ ca thành công. Mã khóa sổ: ${closing.maKyKhoaSo} — Doanh thu: ${closing.tongThuDichVu.toLocaleString('vi-VN')} đ`
        )
    }

    const handleQrPaymentDetected = async (detectedPayload) => {
        const { nextInvoices } = await fetchLiveCashierData()
        const targetId = form?.invoiceId || form?.id
        const refreshed = form?.isCombined ? null : findInvoiceById(nextInvoices, targetId)
        const paidDetail = Array.isArray(detectedPayload) ? detectedPayload[0] : detectedPayload
        const amountPaid = resolveCheckoutQrAmount(paidDetail || refreshed || form, form)

        if (refreshed) {
            const mapped = mapInvoiceToVoucher(refreshed, defaultCashierName)
            setForm(mapped)
            setLastCompletedPayment({
                invoiceId: mapped.invoiceId,
                maPhieu: mapped.maPhieu,
                hoTenBN: mapped.hoTenBN,
                amount: amountPaid,
                method: 'Chuyển khoản',
                paidAt: formatClinicDateTimeVn(mapped.ngayThanhToan || new Date()),
            })
            handleCloseQr()
            return
        }

        setForm((prev) => ({
            ...prev,
            daThu: true,
            combinedPaid: prev.isCombined,
            trangThai: prev.isCombined ? prev.trangThai : 'da_thu',
            hinhThuc: 'Chuyển khoản',
        }))
        setLastCompletedPayment({
            invoiceId: targetId || null,
            maPhieu: form?.maPhieu || 'HD',
            hoTenBN: form?.hoTenBN || 'Người bệnh',
            amount: amountPaid,
            method: 'Chuyển khoản',
            paidAt: formatClinicDateTimeVn(paidDetail?.ngay_thanh_toan || new Date()),
        })
        handleCloseQr()
    }

    const handleConfirmQrPayment = async (inv) => {
        return withSubmitLock(async () => {
            if (inv?.isCombined || form?.isCombined) {
                const target = inv?.isCombined ? inv : form
                const invoiceIds = await materializeCombinedTargets(target)
                const amountToPay = resolveCheckoutQrAmount(target, form)
                await payUnpaidInvoices(invoiceIds, {
                    method: 'chuyen_khoan',
                    note: 'Thanh toán qua quét mã VietQR gộp',
                    fallbackAmount: amountToPay,
                })
                await fetchLiveCashierData()
                setForm((prev) => ({
                    ...prev,
                    daThu: true,
                    combinedPaid: true,
                    combinedInvoiceIds: invoiceIds,
                    hinhThuc: 'Chuyển khoản',
                }))
                setLastCompletedPayment({
                    invoiceId: invoiceIds[0] || null,
                    maPhieu: target?.maPhieu || form?.maPhieu || 'GOP',
                    hoTenBN: target?.hoTenBN || form?.hoTenBN || 'Người bệnh',
                    amount: amountToPay,
                    method: 'Chuyển khoản',
                    paidAt: formatClinicDateTimeVn(new Date()),
                })
                handleCloseQr()
                AppToast.success('Đã xác nhận thanh toán chuyển khoản VietQR gộp')
                return
            }

            const invoiceRef = inv?.invoiceId || inv?.id || form?.invoiceId || form?.id
            if (!invoiceRef) return
            const amountToPay = resolveCheckoutQrAmount(inv, form)
            const paid = await cashierService.payInvoice(invoiceRef, {
                phuong_thuc_thanh_toan: 'chuyen_khoan',
                so_tien_khach_tra: Math.max(0, Number(amountToPay || 0)),
                ghi_chu: inv?.tenPhieu || form?.tenPhieu || 'Thanh toán qua quét mã VietQR',
            })
            const refreshed = await reloadInvoiceIntoForm(paid?.id || invoiceRef, (prev) => ({
                ...prev,
                daThu: true,
                trangThai: 'da_thu',
                hinhThuc: 'Chuyển khoản',
                isUnbilledEncounter: false,
            }))
            setLastCompletedPayment({
                invoiceId: paid?.id || invoiceRef,
                maPhieu: refreshed?.maPhieu || paid?.ma_hoa_don || inv?.maPhieu || form?.maPhieu,
                hoTenBN: refreshed?.hoTenBN || inv?.hoTenBN || form?.hoTenBN,
                amount: amountToPay,
                method: 'Chuyển khoản',
                paidAt: formatClinicDateTimeVn(paid?.ngay_thanh_toan || new Date()),
            })
            handleCloseQr()
            AppToast.success('Đã xác nhận thanh toán chuyển khoản VietQR')
        })
    }

    const handleSwitchQrToCash = useCallback(() => {
        handleCloseQr()
        setForm((prev) => ({ ...prev, hinhThuc: 'Tiền mặt' }))
        AppToast.info('Đã chuyển sang phương thức Tiền mặt')
    }, [handleCloseQr])

    const handleProceedNextPending = useCallback(async () => {
        const currentRef = String(form?.invoiceId || form?.id || '')
        const nextUnpaid = allVouchers.find((v) => !v.daThu && String(v.invoiceId || v.id) !== currentRef)
        if (nextUnpaid) {
            await handleSelectVoucher(nextUnpaid)
            return
        }
        setLastCompletedPayment(null)
        setForm(buildEmptyVoucher())
        syncUrlState({ invoiceId: null, modal: null }, { replace: true })
    }, [allVouchers, form?.invoiceId, form?.id, buildEmptyVoucher, syncUrlState, handleSelectVoucher])

    const handleResetForm = useCallback(() => {
        setLastCompletedPayment(null)
        setForm(buildEmptyVoucher())
        syncUrlState({ invoiceId: null, modal: null }, { replace: true })
    }, [buildEmptyVoucher, syncUrlState])

    return {
        clinicData,
        patients,
        khoanThuCatalog,
        paymentMethods: PAYMENT_METHOD_OPTIONS,
        activeCashierTab,
        setActiveCashierTab,
        cashierClosings,
        handleDailyClosing,
        allVouchers,
        filteredVouchers,
        pendingTotalCount,
        totalThu,
        paidCount,
        ...filters,
        invoiceViewMode,
        setInvoiceViewMode,
        liveUnbilled,
        handleSelectPatientAutoFill,
        groupedPatients,
        ...expansion,
        form,
        setForm,
        buildEmptyVoucher,
        handleResetForm,
        handleRefreshCashierData,
        isRefreshing,
        handleSelectVoucher,
        handleSelectPatientCombined,
        handlePayAllForPatient,
        handleOpenQr,
        handleCloseQr,
        handleSwitchQrToCash,
        isQrModalOpen,
        setIsQrModalOpen,
        qrInvoice,
        isReceiptModalOpen,
        setIsReceiptModalOpen,
        isSubmitting,
        handleSaveAsPending,
        lastCompletedPayment,
        clearLastCompletedPayment: () => setLastCompletedPayment(null),
        hasNextPendingVoucher,
        handleProceedNextPending,
        pendingCancelVoucher,
        requestDeleteVoucher,
        cancelDeleteVoucher,
        confirmDeleteVoucher,
        newItemName,
        setNewItemName,
        newItemAmount,
        setNewItemAmount,
        newItemNote,
        setNewItemNote,
        handleAddLineItem,
        handleRemoveLineItem,
        handleSaveVoucher,
        handleDeleteVoucher: requestDeleteVoucher,
        handleConfirmQrPayment,
        handleQrPaymentDetected,
    }
}
