import { useEffect, useState } from 'react'
import { Modal, InputNumber, Input, Spin, Alert } from 'antd'
import cashierService from '../../services/cashierService'
import { formatCurrency } from '../../utils/helpers/formatCurrency'
import { toFriendlyErrorMessage } from '../../utils/helpers/clientErrorHelper'
import { computeCashDiff } from '../../utils/helpers/receptionInvoiceMapping'

export default function CloseShiftModal({ open, onClose, onSubmit }) {
    const [summary, setSummary] = useState(null)
    const [loading, setLoading] = useState(true)
    const [loadError, setLoadError] = useState('')
    const [actualCash, setActualCash] = useState(null)
    const [note, setNote] = useState('')
    const [submitting, setSubmitting] = useState(false)
    const [submitError, setSubmitError] = useState('')

    useEffect(() => {
        let active = true
        cashierService
            .getShiftSummary()
            .then((data) => {
                if (!active) return
                setSummary(data || null)
                setActualCash(Number(data?.tong_tien_mat || 0))
            })
            .catch((err) => {
                if (active) setLoadError(toFriendlyErrorMessage(err, 'Không tải được tổng kết ca'))
            })
            .finally(() => {
                if (active) setLoading(false)
            })
        return () => {
            active = false
        }
    }, [])

    const systemCash = Number(summary?.tong_tien_mat || 0)
    const diff = computeCashDiff(systemCash, actualCash)
    const needsNote = diff !== 0 && !note.trim()
    const nothingToClose = summary && Number(summary.so_phieu_thu || 0) + Number(summary.so_phieu_chi || 0) === 0

    const handleOk = async () => {
        if (needsNote) {
            setSubmitError('Tiền mặt thực tế lệch với hệ thống: bắt buộc ghi chú giải trình.')
            return
        }
        setSubmitting(true)
        setSubmitError('')
        try {
            await onSubmit({
                tien_mat_thuc_te: actualCash == null ? undefined : Number(actualCash),
                ghi_chu: note.trim() || 'Khóa sổ ca thu ngân trực tiếp tại quầy',
            })
            onClose()
        } catch (err) {
            setSubmitError(toFriendlyErrorMessage(err, 'Không thể khóa sổ ca trực'))
        } finally {
            setSubmitting(false)
        }
    }

    const rows = summary
        ? [
              ['Tiền mặt (ròng, đã trừ hoàn)', summary.tong_tien_mat],
              ['Chuyển khoản', summary.tong_chuyen_khoan],
              ...(Number(summary.tong_the_pos || 0) > 0 ? [['Thẻ POS', summary.tong_the_pos]] : []),
              ...(Number(summary.tong_vi_dien_tu || 0) > 0 ? [['Ví điện tử', summary.tong_vi_dien_tu]] : []),
              ['Đã hoàn tiền trong ca', summary.tong_tien_hoan],
              ['Doanh thu ròng', summary.tong_doanh_thu],
          ]
        : []

    return (
        <Modal
            open={open}
            title="Khóa sổ ca thu ngân"
            okText="Xác nhận khóa sổ"
            cancelText="Đóng"
            onOk={handleOk}
            onCancel={onClose}
            confirmLoading={submitting}
            okButtonProps={{ disabled: loading || Boolean(loadError) || nothingToClose }}
            destroyOnHidden
        >
            {loading ? (
                <div className="py-6 flex justify-center">
                    <Spin />
                </div>
            ) : loadError ? (
                <Alert type="error" showIcon title={loadError} />
            ) : (
                <div className="space-y-3 text-sm">
                    {nothingToClose && (
                        <Alert type="info" showIcon title="Không có phiếu thu/chi nào chưa khóa sổ trong ca hiện tại." />
                    )}
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1 tabular-nums">
                        {rows.map(([label, value]) => (
                            <div key={label} className="contents">
                                <span className="text-clinic-text-secondary">{label}</span>
                                <span className="text-right font-semibold">{formatCurrency(Number(value || 0))}</span>
                            </div>
                        ))}
                        <span className="text-clinic-text-secondary">Số phiếu thu / chi</span>
                        <span className="text-right font-semibold">
                            {summary?.so_phieu_thu || 0} / {summary?.so_phieu_chi || 0}
                        </span>
                    </div>
                    <div>
                        <label className="block text-xs font-semibold mb-1" htmlFor="close-shift-cash">
                            Tiền mặt thực tế kiểm đếm trong két
                        </label>
                        <InputNumber
                            id="close-shift-cash"
                            className="!w-full"
                            min={0}
                            step={1000}
                            value={actualCash}
                            onChange={(v) => setActualCash(v)}
                            formatter={(v) => `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}
                            parser={(v) => String(v || '').replace(/\./g, '')}
                        />
                        <div className={`text-xs mt-1 ${diff === 0 ? 'text-clinic-success' : 'text-clinic-danger'}`}>
                            Chênh lệch so với hệ thống: {formatCurrency(diff)}
                        </div>
                    </div>
                    <div>
                        <label className="block text-xs font-semibold mb-1" htmlFor="close-shift-note">
                            Ghi chú {diff !== 0 ? '(bắt buộc khi lệch quỹ)' : '(tùy chọn)'}
                        </label>
                        <Input.TextArea
                            id="close-shift-note"
                            rows={2}
                            maxLength={500}
                            value={note}
                            status={needsNote ? 'error' : undefined}
                            onChange={(e) => setNote(e.target.value)}
                        />
                    </div>
                    {submitError && <Alert type="error" showIcon title={submitError} />}
                </div>
            )}
        </Modal>
    )
}
