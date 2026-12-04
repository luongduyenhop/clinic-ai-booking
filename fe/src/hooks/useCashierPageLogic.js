import { useState, useMemo, useEffect, useCallback, useRef } from 'react'
import { useSelector } from 'react-redux'
import { useLocation } from 'react-router-dom'
import { AppToast } from '../components/common/AppNotification'
import { getFormDefaults } from '../utils/helpers/clinicConfigHelpers'
import { cashierService } from '../services/cashierService'
import { groupVouchersByPatient, matchesVoucherDateAndShift } from '../utils/helpers/cashierInvoiceHelpers'
import {
    CASHIER_TABS,
    DEFAULT_CASHIER_NAME,
    PAYMENT_METHOD_OPTIONS,
    buildClosingRecord,
    buildCombinedVoucher,
    buildEmptyVoucherFor,
    buildInvoiceCreatePayload,
    buildPreviewVoucher,
    collectPatients,
    findInvoiceById,
    findVoucherByRef,
    mapInvoiceLineToItem,
    mapInvoiceToVoucher,
    matchesVoucherSearch,
    matchesVoucherStatus,
    sumItemAmounts,
    toApiPaymentMethod,
} from '../utils/helpers/cashierVoucherMappers'
import { useCashierFilters } from './useCashierFilters'
import { usePatientGroupExpansion } from './usePatientGroupExpansion'

const showErrorUnlessHandled = (err, fallbackMessage) => {
    if (!err?.response) AppToast.error(err?.message || fallbackMessage)
}

const loadInvoiceItems = async (invoiceId) => {
    try {
        const detail = await cashierService.getInvoiceDetail(invoiceId)
        return detail?.chi_tiet_hoa_don ? detail.chi_tiet_hoa_don.map((line) => mapInvoiceLineToItem(line)) : null
    } catch {
        return null
    }
}

export function useCashierPageLogic() {
    const location = useLocation()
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

    const queryTab = new URLSearchParams(location.search).get('tab')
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
    const fetchSeqRef = useRef(0)

    const [form, setForm] = useState(() => buildEmptyVoucher())
    const [newItemName, setNewItemName] = useState(khoanThuCatalog[0]?.ten || 'Thu tiền công khám lâm sàng')
    const [newItemAmount, setNewItemAmount] = useState(khoanThuCatalog[0]?.donGiaMacDinh || 150000)
    const [newItemNote, setNewItemNote] = useState('')

    const fetchLiveCashierData = useCallback(async () => {
        const requestSeq = ++fetchSeqRef.current
        const [unbilledRes, invoicesRes] = await Promise.allSettled([
            cashierService.getUnbilledEncounters(),
            cashierService.getInvoices({
                tuNgay: fromDate || null,
                denNgay: toDate || null,
                caKham: shiftFilter !== 'ALL' ? shiftFilter : null,
                page: 1,
                pageSize: 200,
            }),
        ])
        const isStaleResponse = requestSeq !== fetchSeqRef.current
        if (isStaleResponse) {
            return { nextUnbilled: null, nextInvoices: null }
        }
        const nextUnbilled = unbilledRes.status === 'fulfilled' ? unbilledRes.value?.items || [] : []
        const nextInvoices = invoicesRes.status === 'fulfilled' ? invoicesRes.value?.items || [] : []
        setLiveUnbilled(nextUnbilled)
        setLiveInvoices(nextInvoices)
        return { nextUnbilled, nextInvoices }
    }, [fromDate, toDate, shiftFilter])

    const reloadInvoiceIntoForm = async (invoiceId, fallbackUpdate) => {
        const { nextInvoices } = await fetchLiveCashierData()
        const refreshed = findInvoiceById(nextInvoices, invoiceId)
        if (refreshed) {
            setForm(mapInvoiceToVoucher(refreshed, defaultCashierName))
        } else if (fallbackUpdate) {
            setForm(fallbackUpdate)
        }
    }

    useEffect(() => {
        fetchLiveCashierData()
    }, [fetchLiveCashierData])

    useEffect(() => {
        if (isKnownTab) {
            setActiveCashierTab(queryTab)
        }
    }, [queryTab, isKnownTab])

    const allVouchers = useMemo(
        () => liveInvoices.map((inv) => mapInvoiceToVoucher(inv, defaultCashierName)),
        [liveInvoices, defaultCashierName]
    )

    useEffect(() => {
        if (allVouchers.length === 0) return
        setForm((prev) => {
            if (prev?.invoiceId) {
                return allVouchers.find((v) => String(v.invoiceId) === String(prev.invoiceId)) || prev
            }
            if (prev?.luotKhamId) return prev
            return allVouchers.find((v) => !v.daThu) || allVouchers[0]
        })
    }, [allVouchers])

    const patients = useMemo(() => collectPatients(allVouchers, liveUnbilled), [allVouchers, liveUnbilled])
    const pendingBillRegistrations = useMemo(() => [], [])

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
    const totalThu = paidVouchers.reduce((sum, voucher) => sum + (Number(voucher.tongTien) || 0), 0)
    const paidCount = paidVouchers.length

    const payUnpaidInvoices = async (invoiceRefs, { method, note, fallbackAmount = 0 }) => {
        for (const ref of invoiceRefs) {
            const matched = findVoucherByRef(allVouchers, ref)
            if (matched?.daThu) continue
            await cashierService.payInvoice(ref, {
                phuong_thuc_thanh_toan: method,
                so_tien_khach_tra: Number(matched?.tongTien || fallbackAmount || 0),
                ghi_chu: note,
            })
        }
    }

    const handleSelectUnbilledEncounter = async (encounter) => {
        try {
            const preview = await cashierService.getInvoicePreview(encounter.luot_kham_id)
            if (!preview) return
            setForm(buildPreviewVoucher(buildEmptyVoucher(), preview, encounter))
            if (preview.canh_bao_gia) {
                AppToast.warning(preview.canh_bao_gia)
            } else {
                AppToast.info(`Xem trước chi phí ca khám ${encounter.ma_kcb}. Bấm "Xác nhận thu" để lập hóa đơn và thu tiền, hoặc bỏ chọn "Thu tiền khi lưu" để chỉ lập hóa đơn.`)
            }
        } catch (err) {
            showErrorUnlessHandled(err, 'Không thể xem trước hóa đơn')
        }
    }

    const handleSelectPatientAutoFill = (maBN, specificKCB) => {
        if (!maBN && !specificKCB) return
        const isSamePatient = (kcb, code) => (specificKCB && kcb === specificKCB) || (maBN && code === maBN)

        const matchedUnbilled = liveUnbilled.find((item) => isSamePatient(item.ma_kcb, item.benh_nhan?.mabn))
        if (matchedUnbilled) {
            handleSelectUnbilledEncounter(matchedUnbilled)
            return
        }

        const patientVouchers = allVouchers.filter((v) => isSamePatient(v.maKCB, v.maBN))
        const matchedVoucher = patientVouchers.find((v) => !v.daThu) || patientVouchers[0]
        if (matchedVoucher) {
            setForm({ ...matchedVoucher })
            AppToast.info(`Đã nạp hóa đơn ${matchedVoucher.maPhieu} của BN ${matchedVoucher.hoTenBN}`)
        }
    }

    const handleOpenQr = async (voucher) => {
        const target = voucher || form
        if (!target.invoiceId && target.luotKhamId) {
            try {
                const created = await cashierService.createInvoice(buildInvoiceCreatePayload(target))
                const actualAmount = Number(created.thuc_thu ?? created.tong_tien ?? target.tongTien ?? 0)
                const createdVoucher = {
                    ...target,
                    id: created.id,
                    invoiceId: created.id,
                    maPhieu: created.ma_hoa_don,
                    tongTien: actualAmount,
                    thuc_thu: actualAmount,
                }
                setForm(createdVoucher)
                setQrInvoice(createdVoucher)
                setIsQrModalOpen(true)
                await fetchLiveCashierData()
            } catch (err) {
                showErrorUnlessHandled(err, 'Không thể lập hóa đơn để tạo mã VietQR')
            }
            return
        }
        if (!target.invoiceId && !target.isCombined) {
            AppToast.warning('Vui lòng chọn một hóa đơn từ danh sách trước khi mở mã QR!')
            return
        }
        setQrInvoice(target)
        setIsQrModalOpen(true)
    }

    const handleSelectVoucher = async (voucher) => {
        setForm({ ...voucher })
        const needsItems = voucher.invoiceId && (!voucher.items || voucher.items.length === 0)
        if (!needsItems) return
        const items = await loadInvoiceItems(voucher.invoiceId)
        if (items) {
            setForm((prev) => ({ ...prev, items }))
        }
    }

    const handleSelectPatientCombined = async (group) => {
        const unpaidVouchers = group.vouchers.filter((voucher) => !voucher.daThu)
        const vouchers = unpaidVouchers.length > 0 ? unpaidVouchers : group.vouchers

        let items = []
        for (const voucher of vouchers) {
            let lines = voucher.items || []
            if (voucher.invoiceId && lines.length === 0) {
                lines = (await loadInvoiceItems(voucher.invoiceId)) || lines
            }
            items = [...items, ...lines]
        }

        setForm(buildCombinedVoucher({ group, vouchers, items, cashierName: defaultCashierName }))
    }

    const handlePayAllForPatient = async (group) => {
        const unpaidVouchers = group.vouchers.filter((voucher) => !voucher.daThu)
        if (unpaidVouchers.length === 0) {
            AppToast.info(`Tất cả hóa đơn của BN ${group.hoTenBN} đều đã được thu tiền!`)
            return
        }
        const method = toApiPaymentMethod(form?.hinhThuc)
        try {
            for (const voucher of unpaidVouchers) {
                const invoiceRef = voucher.invoiceId || voucher.id
                if (!invoiceRef) continue
                await cashierService.payInvoice(invoiceRef, {
                    phuong_thuc_thanh_toan: method,
                    so_tien_khach_tra: Number(voucher.tongTien || 0),
                    ghi_chu: `Thu gộp tất cả viện phí BN ${group.hoTenBN}`,
                })
            }
            await fetchLiveCashierData()
            AppToast.success(`Đã thu toàn bộ ${group.totalAmount.toLocaleString('vi-VN')} đ cho BN ${group.hoTenBN} thành công!`)
        } catch (err) {
            showErrorUnlessHandled(err, 'Không thể thu gộp hóa đơn!')
        }
    }

    const handleAddLineItem = () => {
        const amount = Number(newItemAmount) || 0
        if (!newItemName.trim() || amount <= 0) {
            AppToast.warning('Vui lòng nhập tên khoản thu và số tiền hợp lệ!')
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
        if (!form.daThu) {
            AppToast.warning('Vui lòng tích chọn "Đã thu tiền" trước khi xác nhận thu gộp!')
            return
        }
        try {
            await payUnpaidInvoices(form.combinedInvoiceIds, {
                method,
                note: form.ghiChu || 'Thu gộp viện phí',
                fallbackAmount: form.tongTien,
            })
            await fetchLiveCashierData()
            setForm((prev) => ({ ...prev, daThu: true, combinedPaid: true }))
            AppToast.success(`Đã thanh toán thu gộp cho BN ${form.hoTenBN} thành công!`)
        } catch (err) {
            showErrorUnlessHandled(err, 'Thu gộp viện phí thất bại!')
        }
    }

    const createInvoiceFromForm = async () => {
        try {
            const created = await cashierService.createInvoice(
                buildInvoiceCreatePayload(form, form.ghiChu || form.tenPhieu || null)
            )
            return { invoiceId: created.id }
        } catch (err) {
            showErrorUnlessHandled(err, 'Không thể lập hóa đơn viện phí!')
            return { failed: true }
        }
    }

    const handleSaveVoucher = async () => {
        const method = toApiPaymentMethod(form.hinhThuc)

        if (form.isCombined && Array.isArray(form.combinedInvoiceIds)) {
            await saveCombinedVoucher(method)
            return
        }

        const manualItems = (form.items || []).filter((item) => String(item.id || '').startsWith('VI-'))
        if (manualItems.length > 0) {
            AppToast.warning(
                `Có ${manualItems.length} khoản thu thêm tay chưa được máy chủ ghi nhận vào hóa đơn (hóa đơn chỉ gồm công khám và chỉ định CLS). Vui lòng xóa các khoản này trước khi lưu/thu tiền.`
            )
            return
        }

        let invoiceId = form.invoiceId
        if (!invoiceId && form.luotKhamId) {
            const result = await createInvoiceFromForm()
            if (result.failed) return
            invoiceId = result.invoiceId
        }
        if (!invoiceId) {
            AppToast.warning('Vui lòng chọn ca khám chờ lập hóa đơn hoặc chọn hóa đơn có sẵn ở danh sách bên trái!')
            return
        }

        const existingVoucher = allVouchers.find((v) => String(v.invoiceId) === String(invoiceId))
        const items = form.items || []
        const amountToCollect = items.length > 0 ? sumItemAmounts(items) : Number(form.tongTien || 0)

        if (form.daThu && !existingVoucher?.daThu) {
            try {
                const paid = await cashierService.payInvoice(invoiceId, {
                    phuong_thuc_thanh_toan: method,
                    so_tien_khach_tra: amountToCollect,
                    ghi_chu: form.ghiChu || form.tenPhieu || 'Thanh toán tại quầy',
                })
                await reloadInvoiceIntoForm(paid?.id || invoiceId, (prev) => ({
                    ...prev,
                    invoiceId,
                    daThu: true,
                    trangThai: 'da_thu',
                }))
                AppToast.success('Đã thu viện phí và lưu biên lai thành công!')
            } catch (err) {
                showErrorUnlessHandled(err, 'Thanh toán viện phí thất bại!')
            }
            return
        }

        await reloadInvoiceIntoForm(invoiceId)
        AppToast.success(existingVoucher?.daThu ? 'Hóa đơn này đã được thanh toán!' : 'Đã lưu hóa đơn chờ thu viện phí!')
    }

    const handleDeleteVoucher = async () => {
        if (!form.invoiceId) {
            setForm(buildEmptyVoucher())
            return
        }
        try {
            await cashierService.cancelInvoice(form.invoiceId, 'Thu ngân hủy hóa đơn chưa thu tại quầy')
            await fetchLiveCashierData()
            setForm(buildEmptyVoucher())
            AppToast.info('Đã hủy hóa đơn viện phí thành công!')
        } catch (err) {
            showErrorUnlessHandled(err, 'Không thể hủy hóa đơn này!')
        }
    }

    const handleDailyClosing = async ({ tien_mat_thuc_te, ghi_chu } = {}) => {
        const response = await cashierService.closeShift({
            tien_mat_thuc_te,
            ghi_chu: ghi_chu || 'Khóa sổ ca thu ngân trực tiếp tại quầy',
        })
        const closing = buildClosingRecord(response, defaultCashierName)
        setCashierClosings((prev) => [closing, ...prev])
        await fetchLiveCashierData()
        AppToast.success(
            `Đã khóa sổ ca thành công! Mã khóa sổ: ${closing.maKyKhoaSo} — Doanh thu: ${closing.tongThuDichVu.toLocaleString('vi-VN')} đ`
        )
    }

    const handleQrPaymentDetected = async () => {
        const { nextInvoices } = await fetchLiveCashierData()
        const refreshed = form?.isCombined ? null : findInvoiceById(nextInvoices, form?.invoiceId || form?.id)
        if (refreshed) {
            setForm(mapInvoiceToVoucher(refreshed, defaultCashierName))
            return
        }
        setForm((prev) => ({
            ...prev,
            daThu: true,
            combinedPaid: prev.isCombined,
            trangThai: prev.isCombined ? prev.trangThai : 'da_thu',
            hinhThuc: 'Chuyển khoản',
        }))
    }

    const handleConfirmQrPayment = async (inv) => {
        if (inv?.isCombined || form?.isCombined) {
            await payUnpaidInvoices(inv?.combinedInvoiceIds || form?.combinedInvoiceIds || [], {
                method: 'chuyen_khoan',
                note: 'Thanh toán qua quét mã VietQR gộp',
            })
            await fetchLiveCashierData()
            setForm((prev) => ({ ...prev, daThu: true, combinedPaid: true, hinhThuc: 'Chuyển khoản' }))
            setIsQrModalOpen(false)
            AppToast.success('Đã xác nhận thanh toán chuyển khoản VietQR gộp thành công!')
            return
        }

        const invoiceRef = inv?.invoiceId || inv?.id || form?.invoiceId || form?.id
        if (!invoiceRef) return
        const rawAmount = inv?.thuc_thu ?? inv?.thucThu ?? inv?.tong_tien ?? inv?.tongTien ?? form.tongTien ?? 0
        const paid = await cashierService.payInvoice(invoiceRef, {
            phuong_thuc_thanh_toan: 'chuyen_khoan',
            so_tien_khach_tra: Math.max(0, Number(rawAmount || 0)),
            ghi_chu: inv?.tenPhieu || form?.tenPhieu || 'Thanh toán qua quét mã VietQR',
        })
        await reloadInvoiceIntoForm(paid?.id || invoiceRef, (prev) => ({
            ...prev,
            daThu: true,
            trangThai: 'da_thu',
            hinhThuc: 'Chuyển khoản',
        }))
        setIsQrModalOpen(false)
        AppToast.success('Đã xác nhận thanh toán chuyển khoản VietQR thành công!')
    }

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
        totalThu,
        paidCount,
        ...filters,
        invoiceViewMode,
        setInvoiceViewMode,
        liveUnbilled,
        pendingBillRegistrations,
        handleSelectUnbilledEncounter,
        handleSelectPatientAutoFill,
        groupedPatients,
        ...expansion,
        form,
        setForm,
        buildEmptyVoucher,
        handleSelectVoucher,
        handleSelectPatientCombined,
        handlePayAllForPatient,
        handleOpenQr,
        isQrModalOpen,
        setIsQrModalOpen,
        qrInvoice,
        isReceiptModalOpen,
        setIsReceiptModalOpen,
        newItemName,
        setNewItemName,
        newItemAmount,
        setNewItemAmount,
        newItemNote,
        setNewItemNote,
        handleAddLineItem,
        handleRemoveLineItem,
        handleSaveVoucher,
        handleDeleteVoucher,
        handleConfirmQrPayment,
        handleQrPaymentDetected,
    }
}
