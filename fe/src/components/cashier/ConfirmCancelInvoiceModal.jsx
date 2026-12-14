import { useState } from 'react'
import { useEscapeClose } from '../../hooks/useEscapeClose'
import { WarningCircle, X } from '../common/ClinicIcon'
import { resolveInvoicePayableAmount } from '../../utils/helpers/cashierInvoiceHelpers'

export default function ConfirmCancelInvoiceModal({
    voucher,
    isSubmitting = false,
    onCancel,
    onConfirm,
}) {
    useEscapeClose(Boolean(voucher), onCancel)
    const [reason, setReason] = useState('')
    const trimmedReason = reason.trim()
    const reasonValid = trimmedReason.length >= 5

    if (!voucher) return null

    const amount = resolveInvoicePayableAmount(voucher)

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label="Xác nhận hủy hóa đơn chưa thu"
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 clinic-overlay"
        >
            <div className="clinic-dialog w-full max-w-md bg-clinic-surface rounded-lg border border-clinic-border overflow-hidden">
                <div className="px-4 sm:px-5 py-3.5 border-b border-clinic-border flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-clinic-navy font-semibold text-sm">
                        <WarningCircle size={18} className="text-clinic-danger shrink-0" />
                        <span>Xác nhận hủy hóa đơn</span>
                    </div>
                    <button
                        type="button"
                        onClick={onCancel}
                        aria-label="Đóng hộp thoại xác nhận hủy"
                        className="w-8 h-8 rounded-[6px] hover:bg-clinic-bg-muted flex items-center justify-center text-clinic-text-secondary cursor-pointer"
                    >
                        <X size={16} weight="bold" />
                    </button>
                </div>

                <div className="p-4 sm:p-5 space-y-3 text-xs text-clinic-text-secondary">
                    <p>
                        Bạn có chắc muốn hủy hóa đơn <strong className="text-clinic-navy">{voucher.maPhieu}</strong> của người bệnh{' '}
                        <strong className="text-clinic-navy">{voucher.hoTenBN}</strong> ({amount.toLocaleString('vi-VN')} đ)?
                    </p>
                    <p>Hóa đơn sau khi hủy sẽ không thể xác nhận thanh toán nữa.</p>
                    <label className="block">
                        <span className="medpro-label">Lý do hủy (bắt buộc, tối thiểu 5 ký tự)</span>
                        <textarea
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            rows={2}
                            maxLength={500}
                            className="medpro-input w-full"
                            placeholder="Ví dụ: Lập sai dịch vụ, bệnh nhân đổi ý không khám"
                        />
                    </label>
                </div>

                <div className="px-4 sm:px-5 py-3 bg-clinic-bg border-t border-clinic-border flex flex-wrap items-center justify-end gap-2">
                    <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={onCancel}
                        className="medpro-btn-outline h-11 sm:h-9 px-3.5 text-xs"
                    >
                        Giữ lại
                    </button>
                    <button
                        type="button"
                        disabled={isSubmitting || !reasonValid}
                        onClick={() => onConfirm(trimmedReason)}
                        className="h-11 sm:h-9 px-4 rounded-[6px] bg-clinic-danger hover:opacity-90 text-clinic-surface text-xs font-semibold cursor-pointer transition disabled:opacity-60"
                    >
                        {isSubmitting ? 'Đang hủy...' : 'Xác nhận hủy hóa đơn'}
                    </button>
                </div>
            </div>
        </div>
    )
}
