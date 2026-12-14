import { useEffect, useState } from 'react'
import { patientPortalService } from '../../services/user/PatientPortalService'
import PatientPageHeader from '../../components/user/patient/PatientPageHeader'
import {
    PatientEmpty,
    PatientError,
    PatientLoading,
} from '../../components/user/patient/PatientPageState'
import { CaretDown, Printer, StatusBadge } from '../../components/common/ClinicIcon'
import { AppToast } from '../../components/common/AppNotification'
import {
    DRUG_EXCLUSION_NOTE,
    formatInvoiceAmount,
    formatInvoiceDateVn,
    formatPaymentMethodVn,
    printPatientInvoiceReceipt,
    resolveReceiptAction,
} from '../../utils/helpers/patientInvoiceReceipt'

export default function PatientBillingPage() {
    const [invoices, setInvoices] = useState([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [expandedIds, setExpandedIds] = useState({})
    const [reloadKey, setReloadKey] = useState(0)

    const load = () => {
        setLoading(true)
        setError('')
        setReloadKey((prev) => prev + 1)
    }

    useEffect(() => {
        let active = true
        patientPortalService
            .getInvoices()
            .then((response) => {
                if (active) setInvoices(response?.data?.data || [])
            })
            .catch((e) => {
                if (active) setError(e.response?.data?.message || 'Không thể truy vấn hóa đơn của bạn')
            })
            .finally(() => {
                if (active) setLoading(false)
            })
        return () => {
            active = false
        }
    }, [reloadKey])

    const toggleExpand = (invoiceId) => {
        setExpandedIds((prev) => ({
            ...prev,
            [invoiceId]: !prev[invoiceId],
        }))
    }

    const handlePrintReceipt = (invoice) => {
        const opened = printPatientInvoiceReceipt(invoice)
        if (!opened) {
            AppToast.warning(
                'Trình duyệt đang chặn cửa sổ in biên lai. Vui lòng cho phép popup để in hoặc lưu PDF.'
            )
        }
    }

    return (
        <div className="space-y-5">
            <PatientPageHeader
                title="Hóa đơn và viện phí"
                description="Tra cứu chi tiết bảng kê viện phí, phí khám lâm sàng và dịch vụ cận lâm sàng theo từng đợt khám."
            />

            {loading ? (
                <PatientLoading />
            ) : error ? (
                <PatientError message={error} onRetry={load} />
            ) : invoices.length === 0 ? (
                <PatientEmpty
                    icon="Receipt"
                    title="Chưa có hóa đơn"
                    description="Bạn chưa có hóa đơn viện phí nào được phát hành."
                />
            ) : (
                <div className="space-y-4">
                    {invoices.map((invoice) => {
                        const isExpanded = Boolean(expandedIds[invoice.id])
                        const lineItems = Array.isArray(invoice.chi_tiet) ? invoice.chi_tiet : []
                        const formattedDate = formatInvoiceDateVn(invoice.ngay_thanh_toan)
                        const receiptAction = resolveReceiptAction(invoice)
                        const refundedAmount = Number(invoice.so_tien_da_hoan || 0)

                        return (
                            <article key={invoice.id} className="medpro-card p-5 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <strong className="font-mono text-sm text-clinic-navy tabular-nums">
                                        {invoice.ma_hoa_don}
                                    </strong>
                                    <StatusBadge status={invoice.trang_thai} />
                                </div>

                                <div className="space-y-1 text-sm text-clinic-text-secondary">
                                    <p>
                                        Số tiền phải thu:{' '}
                                        <strong className="text-clinic-navy tabular-nums">
                                            {formatInvoiceAmount(invoice.so_tien_phai_thu)}
                                        </strong>
                                    </p>
                                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
                                        <span>Đã thu: {formatInvoiceAmount(invoice.thuc_thu)}</span>
                                        <span aria-hidden="true">·</span>
                                        <span>
                                            Ngày thanh toán:{' '}
                                            <span className="whitespace-nowrap font-medium text-clinic-text tabular-nums">
                                                {formattedDate}
                                            </span>
                                        </span>
                                    </p>
                                    {receiptAction === 'RECEIPT' && (
                                        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
                                            <span>Số biên lai: {invoice.so_hoa_don_in || 'Đang cập nhật'}</span>
                                            <span aria-hidden="true">·</span>
                                            <span>Phương thức: {formatPaymentMethodVn(invoice.phuong_thuc_thanh_toan)}</span>
                                            {refundedAmount > 0 && (
                                                <>
                                                    <span aria-hidden="true">·</span>
                                                    <span>Đã hoàn trả: {formatInvoiceAmount(refundedAmount)}</span>
                                                </>
                                            )}
                                        </p>
                                    )}
                                </div>

                                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-clinic-border">
                                    <button
                                        type="button"
                                        aria-expanded={isExpanded}
                                        onClick={() => toggleExpand(invoice.id)}
                                        className="inline-flex min-h-10 items-center gap-1.5 rounded-[6px] border border-clinic-border bg-clinic-surface px-3 py-1.5 text-xs font-semibold text-clinic-navy transition-colors hover:border-clinic-cta hover:text-clinic-cta cursor-pointer"
                                    >
                                        <span>{isExpanded ? 'Thu gọn chi tiết' : 'Xem chi tiết'}</span>
                                        <CaretDown
                                            size={14}
                                            className={`transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                                        />
                                    </button>
                                    {receiptAction !== 'NONE' && (
                                        <button
                                            type="button"
                                            onClick={() => handlePrintReceipt(invoice)}
                                            className="inline-flex min-h-10 items-center gap-1.5 rounded-[6px] border border-clinic-cta/30 bg-clinic-accent-subtle px-3 py-1.5 text-xs font-semibold text-clinic-cta transition-colors hover:bg-clinic-cta hover:text-clinic-surface cursor-pointer"
                                        >
                                            <Printer size={15} />
                                            <span>{receiptAction === 'RECEIPT' ? 'In / Tải biên lai' : 'Xem bảng kê'}</span>
                                        </button>
                                    )}
                                </div>

                                {isExpanded && (
                                    <div className="rounded-[6px] border border-clinic-border bg-clinic-surface-tint p-3.5 space-y-3">
                                        {lineItems.length > 0 ? (
                                            <div className="overflow-x-auto">
                                                <table className="w-full min-w-[360px] text-left text-xs">
                                                    <thead>
                                                        <tr className="border-b border-clinic-border text-clinic-text-secondary">
                                                            <th className="py-1.5 pr-3 font-semibold">Khoản thu</th>
                                                            <th className="py-1.5 px-2 text-right font-semibold whitespace-nowrap">SL</th>
                                                            <th className="py-1.5 px-2 text-right font-semibold whitespace-nowrap">Đơn giá</th>
                                                            <th className="py-1.5 pl-2 text-right font-semibold whitespace-nowrap">Thành tiền</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y divide-clinic-border">
                                                        {lineItems.map((line) => (
                                                            <tr key={line.id || line.ten_khoan_thu}>
                                                                <td className="py-2 pr-3 text-clinic-text">
                                                                    <div className="font-medium">{line.ten_khoan_thu}</div>
                                                                    {line.ghi_chu && (
                                                                        <div className="text-xs text-clinic-text-secondary">
                                                                            {line.ghi_chu}
                                                                        </div>
                                                                    )}
                                                                </td>
                                                                <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap">
                                                                    {line.so_luong}
                                                                </td>
                                                                <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap">
                                                                    {formatInvoiceAmount(line.don_gia)}
                                                                </td>
                                                                <td className="py-2 pl-2 text-right font-medium text-clinic-navy tabular-nums whitespace-nowrap">
                                                                    {formatInvoiceAmount(line.thanh_tien)}
                                                                </td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        ) : (
                                            <p className="text-xs text-clinic-text-secondary">
                                                Chi tiết từng dịch vụ được lưu tại chứng từ Quầy Thu ngân.
                                            </p>
                                        )}

                                        <p className="text-xs text-clinic-text-secondary">{DRUG_EXCLUSION_NOTE}</p>
                                        <div className="grid grid-cols-2 gap-2 border-t border-clinic-border pt-2.5 text-xs sm:grid-cols-4">
                                            <div>
                                                <span className="block text-clinic-text-secondary">Tổng tiền</span>
                                                <strong className="text-clinic-text tabular-nums">
                                                    {formatInvoiceAmount(invoice.tong_tien ?? invoice.so_tien_phai_thu)}
                                                </strong>
                                            </div>
                                            <div>
                                                <span className="block text-clinic-text-secondary">Miễn giảm</span>
                                                <strong className="text-clinic-text tabular-nums">
                                                    {formatInvoiceAmount(invoice.mien_giam || 0)}
                                                </strong>
                                            </div>
                                            <div>
                                                <span className="block text-clinic-text-secondary">Phải thu</span>
                                                <strong className="text-clinic-navy tabular-nums">
                                                    {formatInvoiceAmount(invoice.so_tien_phai_thu)}
                                                </strong>
                                            </div>
                                            <div>
                                                <span className="block text-clinic-text-secondary">Đã thu</span>
                                                <strong className="text-clinic-success tabular-nums">
                                                    {formatInvoiceAmount(invoice.thuc_thu)}
                                                </strong>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </article>
                        )
                    })}
                </div>
            )}

            <p className="medpro-card bg-clinic-surface-tint border-clinic-border p-4 text-xs leading-5 text-clinic-text-secondary">
                Hóa đơn điện tử được cập nhật ngay sau khi hoàn tất thủ tục tại Quầy Thu ngân Tầng 1 (hỗ trợ tiền mặt và chuyển khoản VietQR).
            </p>
        </div>
    )
}
