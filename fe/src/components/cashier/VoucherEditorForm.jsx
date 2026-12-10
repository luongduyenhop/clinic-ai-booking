import { useEffect, useState } from 'react'
import { QrCode, Bank, Money } from '@phosphor-icons/react'
import {
    Plus,
    Check,
    Printer,
    Trash,
    EmptyState,
    ArrowLeft,
    CheckCircle,
    ArrowRight,
} from '../common/ClinicIcon'
import { resolveInvoicePayableAmount } from '../../utils/helpers/cashierInvoiceHelpers'

const STATUS_BADGES = {
    draft: { label: 'Mới phát sinh', className: 'medpro-badge-info' },
    chua_lap_phieu: { label: 'Mới phát sinh', className: 'medpro-badge-info' },
    chua_thu: { label: 'Chờ thanh toán', className: 'medpro-badge-warning' },
    da_thu: { label: 'Đã thu tiền', className: 'medpro-badge-success' },
    hoan_tien_mot_phan: { label: 'Hoàn tiền một phần', className: 'medpro-badge-warning' },
    da_hoan_tien: { label: 'Đã hoàn tiền', className: 'medpro-badge-danger' },
    da_huy: { label: 'Đã hủy', className: 'medpro-badge-danger' },
}

const METHOD_CARDS = [
    { value: 'Tiền mặt', label: 'Tiền mặt', subtitle: 'Thu trực tiếp tại quầy', Icon: Money },
    { value: 'Chuyển khoản', label: 'Chuyển khoản QR', subtitle: 'Quét mã VietQR / SePay', Icon: QrCode },
]

export default function VoucherEditorForm({
    form,
    setForm,
    khoanThuCatalog,
    newItemName,
    setNewItemName,
    newItemAmount,
    setNewItemAmount,
    newItemNote,
    setNewItemNote,
    onAddLineItem,
    onRemoveLineItem,
    onSaveVoucher,
    onSaveAsPending,
    onDeleteVoucher,
    onOpenQr,
    onOpenReceiptModal,
    isSubmitting = false,
    lastCompletedPayment = null,
    hasNextPendingVoucher = false,
    onProceedNextPending,
    onBackToListMobile,
}) {
    const computedTotal = resolveInvoicePayableAmount(form)
    const persistedStatus = form.isCombined ? (form.combinedPaid ? 'da_thu' : 'chua_thu') : form.trangThai
    const isPersistedPaid = persistedStatus === 'da_thu'
    const isServerManaged = Boolean(form.invoiceId || form.luotKhamId || form.isCombined)
    const canEditLineItems = !isPersistedPaid && !isServerManaged
    const canSaveAsPending = !isPersistedPaid && !form.invoiceId && !form.isCombined && Boolean(form.luotKhamId)
    const canPrintOrPreview = Boolean(form.invoiceId || form.isCombined)
    const statusBadge = STATUS_BADGES[persistedStatus] || STATUS_BADGES.draft

    const showCompletionCard =
        Boolean(lastCompletedPayment) &&
        isPersistedPaid &&
        (!lastCompletedPayment.invoiceId ||
            String(lastCompletedPayment.invoiceId) === String(form.invoiceId || form.id) ||
            Boolean(form.isCombined))

    const isQrSelected = form.hinhThuc === 'Chuyển khoản'
    const formattedAmount = `${computedTotal.toLocaleString('vi-VN')} đ`
    const [cashTenderedInput, setCashTenderedInput] = useState('')

    useEffect(() => {
        setCashTenderedInput('')
    }, [form.invoiceId, form.id, form.isCombined, computedTotal])

    const hasExplicitCashInput = cashTenderedInput.trim() !== ''
    const parsedCashTendered = hasExplicitCashInput
        ? Number(cashTenderedInput.replace(/[^\d]/g, '')) || 0
        : computedTotal
    const isCashUnderpaid =
        !isPersistedPaid && !isQrSelected && computedTotal > 0 && hasExplicitCashInput && parsedCashTendered < computedTotal
    const cashChangeAmount = Math.max(0, parsedCashTendered - computedTotal)
    const quickCashOptions = [computedTotal, 200000, 500000, 1000000].filter(
        (val, idx, arr) => val >= computedTotal && arr.indexOf(val) === idx
    )

    const primaryActionLabel = isSubmitting
        ? 'Đang xử lý thanh toán...'
        : isPersistedPaid
          ? 'In biên lai'
          : isQrSelected
            ? computedTotal > 0
                ? `Mở mã QR ${formattedAmount}`
                : 'Mở mã QR thanh toán'
            : computedTotal > 0
              ? `Xác nhận thu ${formattedAmount}`
              : 'Xác nhận thu'

    const handlePrimaryAction = () => {
        if (isSubmitting || isCashUnderpaid) return
        if (isPersistedPaid) {
            onOpenReceiptModal()
            return
        }
        if (isQrSelected) {
            onOpenQr({ ...form, tongTien: computedTotal })
            return
        }
        onSaveVoucher({ tenderedAmount: parsedCashTendered })
    }

    return (
        <div className="medpro-card p-4 sm:p-5 space-y-4">
            {onBackToListMobile && (
                <div className="lg:hidden pb-2 border-b border-clinic-border">
                    <button
                        type="button"
                        onClick={onBackToListMobile}
                        className="medpro-btn-outline h-11 px-3.5 text-xs w-full justify-start"
                    >
                        <ArrowLeft size={15} weight="bold" />
                        <span>Quay lại danh sách hóa đơn</span>
                    </button>
                </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-clinic-border">
                <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-sm font-semibold text-clinic-navy">
                            Chi tiết phiếu thu viện phí
                        </h2>
                        <span className={statusBadge.className}>{statusBadge.label}</span>
                    </div>
                </div>
                {canPrintOrPreview && (
                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={onOpenReceiptModal}
                            className="medpro-btn-outline h-10 sm:h-8 px-3 text-xs"
                        >
                            <Printer size={14} />
                            <span>{isPersistedPaid ? 'In biên lai' : 'Xem bảng kê'}</span>
                        </button>
                        {!isPersistedPaid && Boolean(form.invoiceId) && (
                            <button
                                type="button"
                                disabled={isSubmitting}
                                onClick={onDeleteVoucher}
                                title="Hủy hóa đơn chưa thu"
                                aria-label="Xóa phiếu thu"
                                className="h-10 w-10 sm:h-8 sm:w-8 rounded-[6px] border border-clinic-border hover:border-clinic-danger-border hover:bg-clinic-danger-bg text-clinic-text-muted hover:text-clinic-danger flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
                            >
                                <Trash size={15} />
                            </button>
                        )}
                    </div>
                )}
            </div>

            {showCompletionCard && (
                <div className="p-4 rounded-[8px] border border-clinic-success-border bg-clinic-success-bg space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5">
                            <CheckCircle size={22} weight="fill" className="text-clinic-success shrink-0 mt-0.5" />
                            <div>
                                <div className="text-sm font-bold text-clinic-navy">
                                    Thanh toán thành công
                                </div>
                                <div className="text-xs text-clinic-text-secondary mt-0.5 tabular-nums">
                                    Chứng từ <strong>{lastCompletedPayment.maPhieu}</strong> · {lastCompletedPayment.hoTenBN}
                                </div>
                            </div>
                        </div>
                        <div className="text-right tabular-nums">
                            <div className="text-base font-bold text-clinic-success">
                                {Number(lastCompletedPayment.amount || 0).toLocaleString('vi-VN')} đ
                            </div>
                            <div className="text-xs text-clinic-text-secondary">
                                {lastCompletedPayment.method} · {lastCompletedPayment.paidAt}
                            </div>
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                            type="button"
                            onClick={onOpenReceiptModal}
                            className="medpro-btn-primary h-11 sm:h-9 px-4 text-xs"
                        >
                            <Printer size={14} weight="bold" />
                            <span>In biên lai</span>
                        </button>
                        {hasNextPendingVoucher && onProceedNextPending && (
                            <button
                                type="button"
                                onClick={onProceedNextPending}
                                className="medpro-btn-outline h-11 sm:h-9 px-4 text-xs bg-clinic-surface"
                            >
                                <span>Thu phiếu tiếp theo</span>
                                <ArrowRight size={14} weight="bold" />
                            </button>
                        )}
                    </div>
                </div>
            )}

            {form.isCombined && (
                <div className="px-3.5 py-2.5 bg-clinic-surface-tint border border-clinic-info-border rounded-[6px] flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                    <span className="text-clinic-navy font-medium">
                        Đang gộp {form.items?.length || 0} khoản dịch vụ của bệnh nhân <strong>{form.hoTenBN}</strong>
                    </span>
                    <span className="font-semibold text-clinic-navy">
                        Tổng gộp: {formattedAmount}
                    </span>
                </div>
            )}

            <dl className="p-3.5 rounded-md bg-clinic-surface-subtle grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-2.5 text-xs">
                <div className="min-w-0">
                    <dt className="text-xs text-clinic-text-muted">Người bệnh</dt>
                    <dd className="font-semibold text-clinic-navy mt-0.5 break-words">
                        {form.hoTenBN || 'Chưa chọn bệnh nhân'}
                    </dd>
                </div>
                <div className="min-w-0 tabular-nums">
                    <dt className="text-xs text-clinic-text-muted">Mã hồ sơ</dt>
                    <dd className="font-medium text-clinic-text mt-0.5">
                        <span className="whitespace-nowrap">{form.maBN || '—'}</span>
                        {form.soDienThoai && (
                            <span className="block sm:inline text-clinic-text-secondary whitespace-nowrap">
                                <span className="hidden sm:inline"> · </span>{form.soDienThoai}
                            </span>
                        )}
                    </dd>
                </div>
                <div className="min-w-0 tabular-nums">
                    <dt className="text-xs text-clinic-text-muted">Mã chứng từ</dt>
                    <dd className="font-semibold text-clinic-navy mt-0.5 whitespace-nowrap">
                        {form.maPhieu || '—'}
                    </dd>
                </div>
                <div className="sm:col-span-2 lg:col-span-3 min-w-0">
                    <dt className="text-xs text-clinic-text-muted">Nội dung thu</dt>
                    <dd className="text-clinic-text mt-0.5 break-words">
                        {form.tenPhieu || 'Chưa có nội dung chứng từ'}
                    </dd>
                </div>
            </dl>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-start">
                <div className="xl:col-span-7">
                    <span className="medpro-label block mb-1.5">Phương thức thanh toán</span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {METHOD_CARDS.map(({ value, label, subtitle, Icon }) => {
                            const active = (form.hinhThuc || 'Tiền mặt') === value
                            return (
                                <button
                                    key={value}
                                    type="button"
                                    disabled={isPersistedPaid}
                                    onClick={() => setForm({ ...form, hinhThuc: value })}
                                    aria-pressed={active}
                                    className={`min-h-[48px] px-3.5 py-2 rounded-[6px] border text-left transition-colors flex items-center gap-3 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                                        active
                                            ? 'border-clinic-cta bg-clinic-surface-tint text-clinic-navy'
                                            : 'border-clinic-border bg-clinic-surface text-clinic-text-secondary hover:border-clinic-border-strong'
                                    }`}
                                >
                                    <Icon
                                        size={19}
                                        weight={active ? 'fill' : 'regular'}
                                        className={active ? 'text-clinic-cta shrink-0' : 'text-clinic-text-muted shrink-0'}
                                    />
                                    <div className="min-w-0">
                                        <div className="text-xs font-semibold text-clinic-navy">{label}</div>
                                        <div className="text-xs text-clinic-text-muted">{subtitle}</div>
                                    </div>
                                </button>
                            )
                        })}
                    </div>
                </div>

                <div className="xl:col-span-5">
                    <label htmlFor="cashier-note-input" className="medpro-label block mb-1.5">
                        Ghi chú thu ngân (tùy chọn)
                    </label>
                    <input
                        id="cashier-note-input"
                        type="text"
                        value={form.ghiChu || ''}
                        disabled={isPersistedPaid}
                        onChange={(e) => setForm({ ...form, ghiChu: e.target.value })}
                        placeholder="Ghi chú đối chiếu tiền mặt / người nộp thay"
                        className="medpro-input !py-0 !px-3 h-12 text-xs"
                    />
                </div>
            </div>

            <div className="pt-2 border-t border-clinic-border space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-clinic-navy tabular-nums">
                        Khoản thu chi tiết ({form.items?.length || 0})
                    </h3>
                    {isServerManaged && (
                        <span className="text-xs text-clinic-text-muted inline-flex items-center gap-1">
                            <Bank size={12} />
                            <span>Đồng bộ từ chỉ định bác sĩ</span>
                        </span>
                    )}
                </div>

                {canEditLineItems && (
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                        <div className="sm:col-span-5">
                            <label className="medpro-label">Tên dịch vụ / khoản thu</label>
                            <input
                                type="text"
                                list="khoan-muc-datalist"
                                value={newItemName}
                                onChange={(e) => {
                                    setNewItemName(e.target.value)
                                    const matched = khoanThuCatalog.find((k) => k.ten === e.target.value)
                                    if (matched) setNewItemAmount(matched.donGiaMacDinh)
                                }}
                                className="medpro-input !py-0 h-10 sm:h-8 text-xs"
                            />
                            <datalist id="khoan-muc-datalist">
                                {khoanThuCatalog.map((k) => (
                                    <option key={k.id} value={k.ten} />
                                ))}
                            </datalist>
                        </div>
                        <div className="sm:col-span-3">
                            <label className="medpro-label">Đơn giá (VNĐ)</label>
                            <input
                                type="number"
                                value={newItemAmount}
                                onChange={(e) => setNewItemAmount(e.target.value)}
                                className="medpro-input !py-0 h-10 sm:h-8 text-xs tabular-nums font-medium"
                            />
                        </div>
                        <div className="sm:col-span-2">
                            <label className="medpro-label">Ghi chú</label>
                            <input
                                type="text"
                                value={newItemNote}
                                onChange={(e) => setNewItemNote(e.target.value)}
                                placeholder="Tùy chọn"
                                className="medpro-input !py-0 h-10 sm:h-8 text-xs"
                            />
                        </div>
                        <div className="sm:col-span-2">
                            <button
                                type="button"
                                onClick={onAddLineItem}
                                className="medpro-btn-outline h-10 sm:h-8 w-full text-xs"
                            >
                                <Plus size={13} weight="bold" />
                                <span>Thêm dòng</span>
                            </button>
                        </div>
                    </div>
                )}

                <div className="hidden sm:block overflow-x-auto -mx-4 sm:-mx-5 border-t border-b border-clinic-border">
                    <table className="medpro-table">
                        <thead>
                            <tr>
                                <th className="w-12">STT</th>
                                <th>Nội dung khoản thu</th>
                                <th className="text-right">Thành tiền</th>
                                <th>Phân nhóm</th>
                                {canEditLineItems && <th className="w-16 text-right">Thao tác</th>}
                            </tr>
                        </thead>
                        <tbody className="tabular-nums">
                            {(form.items || []).map((lineItem, idx) => (
                                <tr key={lineItem.id}>
                                    <td className="text-clinic-text-muted">{idx + 1}</td>
                                    <td className="font-medium text-clinic-navy">{lineItem.tenKhoan}</td>
                                    <td className="text-right font-semibold text-clinic-navy whitespace-nowrap">
                                        {Number(lineItem.soTien).toLocaleString('vi-VN')} đ
                                    </td>
                                    <td className="text-clinic-text-secondary">{lineItem.ghiChu || '—'}</td>
                                    {canEditLineItems && (
                                        <td className="text-right">
                                            <button
                                                type="button"
                                                onClick={() => onRemoveLineItem(lineItem.id)}
                                                className="inline-flex items-center gap-1 text-clinic-text-muted hover:text-clinic-danger text-xs font-medium cursor-pointer transition-colors"
                                            >
                                                <Trash size={13} />
                                                <span>Xóa</span>
                                            </button>
                                        </td>
                                    )}
                                </tr>
                            ))}
                            {(!form.items || form.items.length === 0) && (
                                <tr>
                                    <td colSpan={canEditLineItems ? 5 : 4}>
                                        <EmptyState
                                            icon="Receipt"
                                            title="Chưa có khoản thu nào"
                                            description="Chọn bệnh nhân hoặc hóa đơn chờ thu ở danh sách bên trái."
                                        />
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>

                <div className="sm:hidden space-y-2 tabular-nums">
                    {(form.items || []).map((lineItem, idx) => (
                        <div
                            key={lineItem.id}
                            className="p-3 rounded-[6px] border border-clinic-border bg-clinic-surface flex items-start justify-between gap-3"
                        >
                            <div className="min-w-0 flex-1">
                                <div className="text-xs font-semibold text-clinic-navy">
                                    {idx + 1}. {lineItem.tenKhoan}
                                </div>
                                <div className="text-xs text-clinic-text-muted mt-0.5">
                                    {lineItem.ghiChu || 'Dịch vụ y tế'}
                                </div>
                            </div>
                            <div className="text-right shrink-0 space-y-1">
                                <div className="text-xs font-bold text-clinic-navy whitespace-nowrap">
                                    {Number(lineItem.soTien).toLocaleString('vi-VN')} đ
                                </div>
                                {canEditLineItems && (
                                    <button
                                        type="button"
                                        onClick={() => onRemoveLineItem(lineItem.id)}
                                        className="text-xs text-clinic-danger font-medium cursor-pointer"
                                    >
                                        Xóa
                                    </button>
                                )}
                            </div>
                        </div>
                    ))}
                    {(!form.items || form.items.length === 0) && (
                        <div className="border border-clinic-border rounded-[6px]">
                            <EmptyState
                                icon="Receipt"
                                title="Chưa có khoản thu nào"
                                description="Chọn hóa đơn từ danh sách để thu tiền."
                            />
                        </div>
                    )}
                </div>

                {!isPersistedPaid && !isQrSelected && computedTotal > 0 && (
                    <div className="pt-3 border-t border-clinic-border space-y-2.5 tabular-nums">
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                            <div className="sm:col-span-7">
                                <label htmlFor="cash-tendered-input" className="medpro-label block mb-1">
                                    Tiền khách đưa (VNĐ)
                                </label>
                                <input
                                    id="cash-tendered-input"
                                    type="text"
                                    inputMode="numeric"
                                    value={cashTenderedInput}
                                    onChange={(e) => setCashTenderedInput(e.target.value.replace(/[^\d]/g, ''))}
                                    placeholder={computedTotal.toLocaleString('vi-VN')}
                                    className="medpro-input !py-0 h-10 text-sm font-semibold text-clinic-navy"
                                />
                            </div>
                            <div className="sm:col-span-5 flex sm:flex-col sm:items-end justify-between gap-1">
                                <span className="text-xs text-clinic-text-secondary">Tiền thối lại</span>
                                <span className={`text-base font-semibold ${isCashUnderpaid ? 'text-clinic-danger' : 'text-clinic-success'}`}>
                                    {isCashUnderpaid
                                        ? `Thiếu ${(computedTotal - parsedCashTendered).toLocaleString('vi-VN')} đ`
                                        : `${cashChangeAmount.toLocaleString('vi-VN')} đ`}
                                </span>
                            </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                            {quickCashOptions.map((amount) => (
                                <button
                                    key={amount}
                                    type="button"
                                    onClick={() => setCashTenderedInput(String(amount))}
                                    className="px-2.5 py-1 rounded-sm border border-clinic-border bg-clinic-surface-subtle hover:border-clinic-cta text-xs font-medium text-clinic-navy cursor-pointer"
                                >
                                    {amount === computedTotal ? 'Đủ tiền' : `${amount.toLocaleString('vi-VN')} đ`}
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                <div className="-mx-4 sm:-mx-5 -mb-4 sm:-mb-5 px-4 sm:px-5 py-3.5 rounded-b-lg bg-clinic-surface-subtle/80 border-t border-clinic-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 tabular-nums">
                    <div>
                        <span className="text-xs font-medium text-clinic-text-secondary block">
                            {isPersistedPaid ? 'Tổng tiền đã thu' : 'Tổng tiền cần thanh toán'}
                        </span>
                        <span className="text-xl font-semibold text-clinic-navy">
                            {formattedAmount}
                        </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        {canSaveAsPending && onSaveAsPending && (
                            <button
                                type="button"
                                disabled={isSubmitting}
                                onClick={onSaveAsPending}
                                className="medpro-btn-outline h-11 px-3.5 text-xs bg-clinic-surface"
                            >
                                Lưu chờ thu
                            </button>
                        )}
                        <button
                            type="button"
                            disabled={isSubmitting || isCashUnderpaid}
                            onClick={handlePrimaryAction}
                            className="medpro-btn-primary h-11 px-5 text-sm font-semibold w-full sm:w-auto disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                            {isPersistedPaid ? (
                                <Printer size={16} weight="bold" />
                            ) : isQrSelected ? (
                                <QrCode size={16} weight="bold" />
                            ) : (
                                <Check size={16} weight="bold" />
                            )}
                            <span>{primaryActionLabel}</span>
                        </button>
                    </div>
                </div>
            </div>
        </div>
    )
}
