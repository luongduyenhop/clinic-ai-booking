import { useCallback, useEffect, useState } from 'react'
import { Modal } from 'antd'
import {
    QrCode,
    Copy,
    Check,
    X,
    Bank,
    Lightning,
    Printer,
    Clock,
    WarningCircle,
    ArrowsClockwise,
} from '@phosphor-icons/react'
import { AppToast } from './AppNotification'
import { cashierService } from '../../services/cashierService'
import { toFriendlyErrorMessage } from '../../utils/helpers/clientErrorHelper'
import {
    buildCompactTransferContent,
    formatCountdownSeconds,
    resolveCheckoutQrAmount,
    resolveQrDisplayInvoiceCode,
} from '../../utils/helpers/cashierInvoiceHelpers'
import { useEscapeClose } from '../../hooks/useEscapeClose'
import {
    DEFAULT_BANK_NAME,
    DEFAULT_ACCOUNT_NUMBER,
    DEFAULT_ACCOUNT_NAME,
    resolveSepayBankCode,
    resolveVietQrBankBin,
    validateBankQrConfig,
    buildSepayQrUrl,
    buildVietQrUrl,
} from '../../utils/constants/paymentConfig'

export { resolveSepayBankCode }

const QR_SESSION_SECONDS = 900

export default function VietQrModal({
    isOpen,
    onClose,
    onConfirmPayment,
    onPaymentDetected,
    onSwitchToCash,
    invoice = {},
    bankBin = '',
    bankName = DEFAULT_BANK_NAME,
    accountNumber = DEFAULT_ACCOUNT_NUMBER,
    accountName = DEFAULT_ACCOUNT_NAME,
}) {
    const [copiedField, setCopiedField] = useState('')
    const [isConfirming, setIsConfirming] = useState(false)
    const [isCheckingNow, setIsCheckingNow] = useState(false)
    const [qrProvider, setQrProvider] = useState('SEPAY')
    const [secondsLeft, setSecondsLeft] = useState(QR_SESSION_SECONDS)
    const [pollStatus, setPollStatus] = useState('waiting')
    const [inlineError, setInlineError] = useState('')

    useEscapeClose(isOpen, onClose)

    const displayInvoiceCode = resolveQrDisplayInvoiceCode(invoice)
    const patientName = invoice.ten_benh_nhan || invoice.hoTenBN || invoice.benh_nhan?.ho_ten || 'Người bệnh'
    const amount = resolveCheckoutQrAmount(invoice)
    const isCombinedInvoice = Boolean(invoice.isCombined)
    const bankConfigCheck = validateBankQrConfig({ bankBin, bankName, accountNumber })
    const isQrBlocked = !bankConfigCheck.isValid
    const effectiveBankBin = bankConfigCheck.effectiveBankBin || resolveVietQrBankBin(bankName)
    const effectiveProvider = isCombinedInvoice || !bankConfigCheck.effectiveSepayCode ? 'VIETQR' : qrProvider
    const transferContent = buildCompactTransferContent(invoice)

    const vietQrUrl = isQrBlocked
        ? ''
        : buildVietQrUrl({
              bankBin: effectiveBankBin,
              accountNumber,
              amount,
              transferContent,
              accountName,
          })
    const sepayQrUrl = isQrBlocked
        ? ''
        : buildSepayQrUrl({
              accountNumber,
              bankName,
              bankBin: effectiveBankBin,
              amount,
              transferContent,
          })
    const activeQrUrl = effectiveProvider === 'SEPAY' ? sepayQrUrl : vietQrUrl

    const pollIdsKey = (invoice.isCombined ? invoice.combinedInvoiceIds || [] : [invoice.invoiceId ?? invoice.id])
        .map((v) => String(v ?? '').trim())
        .filter((v) => /^\d+$/.test(v))
        .join(',')

    useEffect(() => {
        if (!isOpen) return undefined
        setSecondsLeft(QR_SESSION_SECONDS)
        setPollStatus(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'waiting')
        setInlineError('')
        setCopiedField('')
        setIsConfirming(false)
        setIsCheckingNow(false)
        return undefined
    }, [isOpen, pollIdsKey])

    useEffect(() => {
        if (!isOpen) return undefined
        const onOffline = () => setPollStatus('offline')
        const onOnline = () => {
            setPollStatus((prev) => (prev === 'offline' ? 'waiting' : prev))
            setInlineError('')
        }
        window.addEventListener('offline', onOffline)
        window.addEventListener('online', onOnline)
        return () => {
            window.removeEventListener('offline', onOffline)
            window.removeEventListener('online', onOnline)
        }
    }, [isOpen])

    useEffect(() => {
        if (!isOpen || amount <= 0) return undefined
        const countdownTimer = setInterval(() => {
            setSecondsLeft((prev) => {
                if (prev <= 1) {
                    setPollStatus('timeout')
                    return 0
                }
                return prev - 1
            })
        }, 1000)
        return () => clearInterval(countdownTimer)
    }, [isOpen, amount])

    const checkPaymentStatus = useCallback(
        async (manualTrigger = false) => {
            const pollIds = pollIdsKey ? pollIdsKey.split(',') : []
            if (!isOpen || pollIds.length === 0) return false
            if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                setPollStatus('offline')
                if (manualTrigger) {
                    setInlineError('Thiết bị đang ngoại tuyến. Vui lòng kiểm tra lại kết nối mạng hoặc thu tiền mặt.')
                }
                return false
            }
            if (manualTrigger) {
                setIsCheckingNow(true)
                setInlineError('')
            }
            try {
                const details = await Promise.all(
                    pollIds.map((id) =>
                        cashierService.getInvoiceDetail(id, {
                            __skipGlobalError: true,
                            __skipGlobalLoading: true,
                        })
                    )
                )
                const allPaid = details.every((d) => d?.trang_thai === 'da_thu')
                if (allPaid) {
                    AppToast.success('Đã nhận thanh toán chuyển khoản trực tuyến')
                    if (onPaymentDetected) {
                        await onPaymentDetected(details.length === 1 ? details[0] : details)
                    }
                    onClose()
                    return true
                }
                setPollStatus((prev) => (prev === 'timeout' ? 'timeout' : 'waiting'))
                if (manualTrigger) {
                    AppToast.info('Chưa ghi nhận giao dịch mới từ ngân hàng')
                }
                return false
            } catch (err) {
                const offlineNow = !err?.response || (typeof navigator !== 'undefined' && navigator.onLine === false)
                setPollStatus(offlineNow ? 'offline' : 'error')
                if (manualTrigger) {
                    setInlineError(
                        toFriendlyErrorMessage(
                            err,
                            'Chưa thể kết nối máy chủ để kiểm tra giao dịch. Vui lòng thử lại hoặc chuyển sang Tiền mặt.'
                        )
                    )
                }
                return false
            } finally {
                if (manualTrigger) setIsCheckingNow(false)
            }
        },
        [isOpen, pollIdsKey, onPaymentDetected, onClose]
    )

    useEffect(() => {
        const pollIds = pollIdsKey ? pollIdsKey.split(',') : []
        if (!isOpen || pollIds.length === 0 || pollStatus === 'timeout' || isQrBlocked || isCombinedInvoice) {
            return undefined
        }
        const timer = setInterval(() => {
            checkPaymentStatus(false)
        }, 3000)
        return () => clearInterval(timer)
    }, [isOpen, pollIdsKey, pollStatus, isQrBlocked, isCombinedInvoice, checkPaymentStatus])

    if (!isOpen) return null

    const handleCopy = async (text, field) => {
        try {
            await navigator.clipboard.writeText(text)
            setCopiedField(field)
            setTimeout(() => setCopiedField((prev) => (prev === field ? '' : prev)), 2000)
            if (field === 'amount') {
                AppToast.success('Đã sao chép số tiền thanh toán')
            } else if (field === 'content') {
                AppToast.success('Đã sao chép nội dung chuyển khoản')
            } else {
                AppToast.success('Đã sao chép số tài khoản')
            }
        } catch {
            AppToast.error('Không thể tự động sao chép, vui lòng chép thủ công')
        }
    }

    const handleRenewSession = () => {
        setSecondsLeft(QR_SESSION_SECONDS)
        setPollStatus(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'waiting')
        setInlineError('')
        checkPaymentStatus(true)
    }

    const executeConfirm = async () => {
        if (isConfirming) return
        if (!onConfirmPayment) {
            setInlineError('Chưa kết nối xử lý xác nhận thanh toán với máy chủ.')
            return
        }
        setIsConfirming(true)
        setInlineError('')
        try {
            await onConfirmPayment(invoice)
            onClose()
        } catch (err) {
            const friendly = toFriendlyErrorMessage(
                err,
                'Không thể xác nhận thanh toán lúc này. Vui lòng kiểm tra kết nối mạng và thử lại.'
            )
            setInlineError(friendly)
            if (!err?.response) {
                setPollStatus('offline')
            }
        } finally {
            setIsConfirming(false)
        }
    }

    const handleConfirm = () => {
        if (isConfirming || isQrBlocked) return
        if (pollStatus === 'paid') {
            onClose()
            return
        }
        Modal.confirm({
            title: isCombinedInvoice ? 'Xác nhận đã đối soát thu gộp?' : 'Xác nhận thủ công đã nhận tiền?',
            content: isCombinedInvoice
                ? 'Chế độ thu gộp nhiều hóa đơn không tự động đối soát qua SePay Webhook. Chỉ xác nhận sau khi bạn đã kiểm tra sao kê ngân hàng nhận đủ tổng số tiền.'
                : 'Hệ thống chưa ghi nhận giao dịch chuyển khoản tự động. Chỉ xác nhận sau khi bạn đã kiểm tra sao kê ngân hàng.',
            okText: 'Đã kiểm tra, xác nhận thu',
            cancelText: 'Quay lại chờ',
            onOk: executeConfirm,
        })
    }

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label="Thanh toán chuyển khoản QR"
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 clinic-overlay"
        >
            <style>{`
                @media print {
                    body * {
                        visibility: hidden !important;
                    }
                    .vietqr-print-card, .vietqr-print-card * {
                        visibility: visible !important;
                    }
                    .vietqr-print-card {
                        position: fixed !important;
                        left: 0 !important;
                        top: 0 !important;
                        width: 100% !important;
                        margin: 0 !important;
                        padding: 32px !important;
                        background: #ffffff !important;
                        border: none !important;
                        box-shadow: none !important;
                        z-index: 999999 !important;
                    }
                    .no-print {
                        display: none !important;
                    }
                }
            `}</style>
            <div className="clinic-dialog relative w-full max-w-lg bg-clinic-surface rounded-lg border border-clinic-border overflow-hidden flex flex-col max-h-[92vh]">
                <div className="bg-clinic-navy px-4 sm:px-5 py-3.5 text-clinic-surface flex items-center justify-between gap-2 no-print">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-8 h-8 rounded-[6px] bg-clinic-surface/10 flex items-center justify-center text-clinic-surface shrink-0">
                            <QrCode size={18} weight="bold" />
                        </span>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2">
                                <h3 className="text-sm font-semibold truncate">Thanh toán chuyển khoản QR</h3>
                                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-clinic-surface/15 text-clinic-surface whitespace-nowrap shrink-0">
                                    NAPAS 247
                                </span>
                            </div>
                            <p className="text-xs text-clinic-on-navy-muted tabular-nums truncate">
                                {displayInvoiceCode} · {patientName}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Đóng cửa sổ QR"
                        className="w-9 h-9 rounded-[6px] hover:bg-clinic-surface/15 flex items-center justify-center text-clinic-surface transition-colors cursor-pointer shrink-0"
                    >
                        <X size={18} weight="bold" />
                    </button>
                </div>

                <div id="vietqr-print-card" className="vietqr-print-card p-4 sm:p-5 overflow-y-auto space-y-4">
                    {amount <= 0 ? (
                        <div className="flex flex-col items-center justify-center p-6 bg-clinic-success-bg rounded-[6px] border border-clinic-success-border text-center">
                            <Check size={32} weight="bold" className="text-clinic-success mb-2" />
                            <div className="text-sm font-semibold text-clinic-navy">Hóa đơn miễn giảm 100% (0 đ)</div>
                            <p className="text-xs text-clinic-text-secondary mt-1 max-w-xs">
                                Không phát sinh số tiền cần chuyển khoản. Thu ngân có thể xác nhận hoàn tất ngay.
                            </p>
                        </div>
                    ) : (
                        <>
                            <div className="flex flex-col items-center justify-center p-4 bg-clinic-bg rounded-[6px] border border-clinic-border">
                                {!isQrBlocked && !isCombinedInvoice && (
                                    <div className="inline-flex items-center gap-1 p-1 rounded-[6px] bg-clinic-bg-muted border border-clinic-border mb-3 no-print">
                                        <button
                                            type="button"
                                            onClick={() => setQrProvider('SEPAY')}
                                            className={`px-3 py-1.5 rounded-[4px] text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                                                effectiveProvider === 'SEPAY'
                                                    ? 'bg-clinic-navy text-clinic-surface'
                                                    : 'text-clinic-text-secondary hover:text-clinic-navy'
                                            }`}
                                        >
                                            <Lightning size={13} weight="fill" />
                                            <span>SePay tự động</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setQrProvider('VIETQR')}
                                            className={`px-3 py-1.5 rounded-[4px] text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                                                effectiveProvider === 'VIETQR'
                                                    ? 'bg-clinic-navy text-clinic-surface'
                                                    : 'text-clinic-text-secondary hover:text-clinic-navy'
                                            }`}
                                        >
                                            <QrCode size={13} weight="bold" />
                                            <span>VietQR chuẩn</span>
                                        </button>
                                    </div>
                                )}

                                {isQrBlocked ? (
                                    <div className="w-full max-w-sm p-3.5 rounded-[6px] border border-clinic-warning bg-clinic-surface text-xs text-clinic-text-secondary space-y-2.5 text-center">
                                        <div className="font-semibold text-clinic-navy">
                                            Không thể tạo mã VietQR do cấu hình ngân hàng chưa hợp lệ
                                        </div>
                                        <p className="leading-relaxed">
                                            {bankConfigCheck.message}
                                        </p>
                                        {onSwitchToCash && (
                                            <button
                                                type="button"
                                                onClick={onSwitchToCash}
                                                className="medpro-btn-outline h-10 px-3.5 text-xs w-full sm:w-auto no-print"
                                            >
                                                Chuyển sang Tiền mặt
                                            </button>
                                        )}
                                    </div>
                                ) : (
                                    <div className="bg-clinic-surface p-3 rounded-[6px] border border-clinic-border">
                                        <img
                                            src={activeQrUrl}
                                            alt={`Mã QR thanh toán hóa đơn ${displayInvoiceCode}`}
                                            className="w-52 h-52 object-contain"
                                            loading="lazy"
                                        />
                                    </div>
                                )}

                                <div className="mt-3 text-center tabular-nums">
                                    <div className="text-xs text-clinic-text-secondary">Số tiền cần chuyển</div>
                                    <div className="mt-1 inline-flex items-center gap-2">
                                        <span className="text-xl font-bold text-clinic-navy">
                                            {amount.toLocaleString('vi-VN')} đ
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => handleCopy(String(amount), 'amount')}
                                            className="medpro-btn-outline h-8 px-2.5 text-xs no-print"
                                            title="Sao chép số tiền"
                                        >
                                            {copiedField === 'amount' ? (
                                                <Check size={13} className="text-clinic-success" />
                                            ) : (
                                                <Copy size={13} />
                                            )}
                                            <span>{copiedField === 'amount' ? 'Đã chép' : 'Sao chép'}</span>
                                        </button>
                                    </div>
                                </div>
                            </div>

                            <div className="no-print">
                                {isCombinedInvoice ? (
                                    <div className="p-3 rounded-[6px] border border-clinic-warning bg-clinic-surface-tint text-xs space-y-2">
                                        <div className="flex items-start gap-2 text-clinic-navy font-semibold">
                                            <WarningCircle size={16} className="text-clinic-warning shrink-0 mt-0.5" />
                                            <span>Thu gộp nhiều hóa đơn — Cần đối soát thủ công</span>
                                        </div>
                                        <p className="text-clinic-text-secondary leading-relaxed">
                                            Chế độ thu gộp nhiều hóa đơn chưa hỗ trợ tự động đối soát qua SePay Webhook để tránh khớp nhầm hóa đơn. Vui lòng kiểm tra sao kê ngân hàng rồi bấm &ldquo;Xác nhận đã thu&rdquo;, hoặc thu từng hóa đơn riêng lẻ.
                                        </p>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <button
                                                type="button"
                                                disabled={isCheckingNow}
                                                onClick={() => checkPaymentStatus(true)}
                                                className="medpro-btn-outline h-8 px-2.5 text-xs"
                                            >
                                                <ArrowsClockwise size={13} />
                                                <span>{isCheckingNow ? 'Đang kiểm tra...' : 'Kiểm tra lại trạng thái'}</span>
                                            </button>
                                            {onSwitchToCash && (
                                                <button
                                                    type="button"
                                                    onClick={onSwitchToCash}
                                                    className="medpro-btn-outline h-8 px-2.5 text-xs"
                                                >
                                                    Chuyển sang Tiền mặt
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                ) : pollStatus === 'offline' || pollStatus === 'error' ? (
                                    <div className="p-3 rounded-[6px] border border-clinic-warning bg-clinic-surface-tint text-xs space-y-2">
                                        <div className="flex items-start gap-2 text-clinic-navy font-medium">
                                            <WarningCircle size={16} className="text-clinic-warning shrink-0 mt-0.5" />
                                            <span>
                                                {inlineError ||
                                                    'Mất kết nối mạng nên chưa thể kiểm tra giao dịch tự động. Vui lòng thử kiểm tra lại hoặc thu tiền mặt.'}
                                            </span>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <button
                                                type="button"
                                                disabled={isCheckingNow}
                                                onClick={() => checkPaymentStatus(true)}
                                                className="medpro-btn-outline h-9 px-3 text-xs"
                                            >
                                                <ArrowsClockwise size={14} />
                                                <span>{isCheckingNow ? 'Đang kiểm tra...' : 'Thử kiểm tra lại'}</span>
                                            </button>
                                            {onSwitchToCash && (
                                                <button
                                                    type="button"
                                                    onClick={onSwitchToCash}
                                                    className="medpro-btn-outline h-9 px-3 text-xs"
                                                >
                                                    Chuyển sang Tiền mặt
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                ) : pollStatus === 'timeout' ? (
                                    <div className="p-3 rounded-[6px] border border-clinic-warning bg-clinic-surface-tint text-xs space-y-2">
                                        <div className="flex items-start gap-2 text-clinic-navy font-medium">
                                            <Clock size={16} className="text-clinic-warning shrink-0 mt-0.5" />
                                            <span>Phiên chờ kiểm tra tự động đã hết hạn (15 phút). Bạn có thể tạo phiên chờ mới hoặc chuyển sang Tiền mặt.</span>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={handleRenewSession}
                                                className="medpro-btn-outline h-9 px-3 text-xs"
                                            >
                                                <ArrowsClockwise size={14} />
                                                <span>Tạo phiên chờ mới</span>
                                            </button>
                                            {onSwitchToCash && (
                                                <button
                                                    type="button"
                                                    onClick={onSwitchToCash}
                                                    className="medpro-btn-outline h-9 px-3 text-xs"
                                                >
                                                    Chuyển sang Tiền mặt
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                ) : (
                                    <div className="px-3 py-2.5 rounded-[6px] border border-clinic-border bg-clinic-surface-tint flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                                        <div className="flex items-center gap-2 text-clinic-navy font-medium">
                                            <Clock size={15} className="text-clinic-cta shrink-0" />
                                            <span>
                                                Đang chờ xác nhận giao dịch · Hết hạn sau{' '}
                                                <strong>{formatCountdownSeconds(secondsLeft)}</strong>
                                            </span>
                                        </div>
                                        <button
                                            type="button"
                                            disabled={isCheckingNow}
                                            onClick={() => checkPaymentStatus(true)}
                                            className="medpro-btn-outline h-8 px-2.5 text-xs shrink-0"
                                        >
                                            <ArrowsClockwise size={13} />
                                            <span>{isCheckingNow ? 'Đang kiểm tra...' : 'Kiểm tra ngay'}</span>
                                        </button>
                                    </div>
                                )}
                            </div>
                        </>
                    )}

                    {inlineError && pollStatus !== 'offline' && pollStatus !== 'error' && (
                        <div className="p-3 rounded-[6px] border border-clinic-danger-border bg-clinic-danger-bg text-xs text-clinic-danger flex flex-wrap items-center justify-between gap-2 no-print">
                            <span>{inlineError}</span>
                            {onSwitchToCash && (
                                <button
                                    type="button"
                                    onClick={onSwitchToCash}
                                    className="medpro-btn-outline h-8 px-2.5 text-xs shrink-0"
                                >
                                    Đổi sang Tiền mặt
                                </button>
                            )}
                        </div>
                    )}

                    {!isQrBlocked && (
                        <dl className="divide-y divide-clinic-border border-y border-clinic-border text-xs tabular-nums">
                            <div className="py-2.5 flex items-center justify-between gap-3">
                                <dt className="text-clinic-text-secondary flex items-center gap-1.5">
                                    <Bank size={14} className="text-clinic-cta" />
                                    <span>Ngân hàng</span>
                                </dt>
                                <dd className="font-semibold text-clinic-text text-right">{bankName}</dd>
                            </div>
                            <div className="py-2.5 flex items-center justify-between gap-3">
                                <dt className="text-clinic-text-secondary">Chủ tài khoản</dt>
                                <dd className="font-semibold text-clinic-text text-right">{accountName}</dd>
                            </div>
                            <div className="py-2.5 flex items-center justify-between gap-3">
                                <dt className="text-clinic-text-secondary">Số tài khoản</dt>
                                <dd className="flex items-center gap-2">
                                    <span className="font-bold text-clinic-navy text-sm">{accountNumber}</span>
                                    <button
                                        type="button"
                                        onClick={() => handleCopy(accountNumber, 'account')}
                                        className="medpro-btn-outline h-8 px-2.5 text-xs no-print"
                                        title="Sao chép số tài khoản"
                                    >
                                        {copiedField === 'account' ? (
                                            <Check size={13} className="text-clinic-success" />
                                        ) : (
                                            <Copy size={13} />
                                        )}
                                        <span>{copiedField === 'account' ? 'Đã chép' : 'Sao chép'}</span>
                                    </button>
                                </dd>
                            </div>
                            <div className="py-2.5 flex items-center justify-between gap-3">
                                <div className="min-w-0">
                                    <dt className="text-clinic-text-secondary">Nội dung chuyển khoản</dt>
                                    <dd className="font-bold text-clinic-navy text-sm mt-0.5 break-all">{transferContent}</dd>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => handleCopy(transferContent, 'content')}
                                    className="medpro-btn-outline h-8 px-2.5 text-xs shrink-0 no-print"
                                >
                                    {copiedField === 'content' ? (
                                        <Check size={13} className="text-clinic-success" />
                                    ) : (
                                        <Copy size={13} />
                                    )}
                                    <span>{copiedField === 'content' ? 'Đã chép' : 'Sao chép'}</span>
                                </button>
                            </div>
                        </dl>
                    )}
                </div>

                <div className="px-4 sm:px-5 py-3 bg-clinic-bg border-t border-clinic-border flex flex-wrap items-center justify-between gap-2 no-print">
                    <button
                        type="button"
                        onClick={onClose}
                        className="medpro-btn-outline h-11 sm:h-9 px-3.5 text-xs"
                    >
                        Đóng
                    </button>
                    <div className="flex flex-wrap items-center gap-2">
                        {!isQrBlocked && amount > 0 && (
                            <button
                                type="button"
                                onClick={() => window.print()}
                                className="medpro-btn-outline h-11 sm:h-9 px-3 text-xs"
                            >
                                <Printer size={14} weight="bold" />
                                <span>In mã QR</span>
                            </button>
                        )}
                        <button
                            type="button"
                            disabled={isConfirming || isQrBlocked}
                            onClick={handleConfirm}
                            className="medpro-btn-primary h-11 sm:h-9 px-4 text-xs"
                        >
                            <Check size={15} weight="bold" />
                            <span>{isConfirming ? 'Đang xử lý...' : 'Xác nhận đã thu'}</span>
                        </button>
                    </div>
                </div>
            </div>
        </div>
    )
}
