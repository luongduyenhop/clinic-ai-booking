import { useCallback, useEffect, useState } from 'react'
import cashierService from '../../services/cashierService'
import { ArrowsClockwise, EmptyState, FloppyDisk } from '../common/ClinicIcon'

export default function CashierClosingTab({ cashierClosings, onDailyClosing }) {
    const [shiftSummary, setShiftSummary] = useState(null)
    const [loadingSummary, setLoadingSummary] = useState(true)

    const loadShiftPreview = useCallback(async () => {
        setLoadingSummary(true)
        try {
            const data = await cashierService.getShiftSummary()
            setShiftSummary(data || null)
        } catch {
            setShiftSummary(null)
        } finally {
            setLoadingSummary(false)
        }
    }, [])

    useEffect(() => {
        loadShiftPreview()
    }, [loadShiftPreview, cashierClosings.length])

    const cashNet = Number(shiftSummary?.tong_tien_mat || 0)
    const transferNet = Number(shiftSummary?.tong_chuyen_khoan || 0)
    const refundTotal = Number(shiftSummary?.tong_tien_hoan || 0)
    const revenueNet = Number(shiftSummary?.tong_doanh_thu || 0)
    const receiptCount = Number(shiftSummary?.so_phieu_thu || 0)
    const expenseCount = Number(shiftSummary?.so_phieu_chi || 0)
    const sepayToday = Number(shiftSummary?.tong_sepay_trong_ngay || 0)
    const sepayCount = Number(shiftSummary?.so_giao_dich_sepay_trong_ngay || 0)

    return (
        <div className="space-y-4">
            <div className="medpro-card overflow-hidden">
                <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 border-b border-clinic-border">
                    <div>
                        <h2 className="text-subheading text-clinic-text">
                            Tổng kết dự kiến ca trực hiện tại (chưa khóa sổ)
                        </h2>
                        <p className="text-xs text-clinic-text-secondary mt-0.5 tabular-nums">
                            {loadingSummary
                                ? 'Đang đồng bộ số liệu ca hiện tại...'
                                : `${receiptCount} phiếu thu · ${expenseCount} phiếu chi/hoàn đang chờ chốt ca`}
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            disabled={loadingSummary}
                            onClick={loadShiftPreview}
                            className="medpro-btn-outline h-9 px-3 text-xs"
                        >
                            <ArrowsClockwise size={14} className={loadingSummary ? 'animate-spin' : ''} />
                            <span>Làm mới</span>
                        </button>
                        {onDailyClosing && (
                            <button
                                type="button"
                                onClick={onDailyClosing}
                                className="medpro-btn-primary h-9 px-3.5 text-xs"
                            >
                                <FloppyDisk size={14} weight="regular" />
                                <span>Khóa sổ ca hôm nay</span>
                            </button>
                        )}
                    </div>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-clinic-border tabular-nums">
                    <div className="p-4">
                        <div className="text-xs text-clinic-text-secondary">Tiền mặt trong két (ròng)</div>
                        <div className="text-heading text-clinic-text mt-1">
                            {cashNet.toLocaleString('vi-VN')} đ
                        </div>
                    </div>
                    <div className="p-4">
                        <div className="text-xs text-clinic-text-secondary">Chuyển khoản VietQR</div>
                        <div className="text-heading text-clinic-text mt-1">
                            {transferNet.toLocaleString('vi-VN')} đ
                        </div>
                    </div>
                    <div className="p-4">
                        <div className="text-xs text-clinic-text-secondary">Đã hoàn tiền trong ca</div>
                        <div className={`text-heading mt-1 ${refundTotal > 0 ? 'text-clinic-warning' : 'text-clinic-text'}`}>
                            {refundTotal.toLocaleString('vi-VN')} đ
                        </div>
                    </div>
                    <div className="p-4 bg-clinic-surface-subtle/60">
                        <div className="text-xs font-medium text-clinic-text">Doanh thu ròng dự kiến</div>
                        <div className={`text-heading mt-1 ${revenueNet > 0 ? 'text-clinic-success' : 'text-clinic-navy'}`}>
                            {revenueNet.toLocaleString('vi-VN')} đ
                        </div>
                    </div>
                </div>
                <div className="px-4 py-2.5 border-t border-clinic-border text-xs text-clinic-text-secondary tabular-nums">
                    Chuyển khoản tự động (SePay) hôm nay:{' '}
                    <span className="font-semibold text-clinic-text">{sepayToday.toLocaleString('vi-VN')} đ</span>
                    {' '}({sepayCount} giao dịch, toàn phòng khám, chỉ để đối soát, không cộng vào tiền mặt của ca)
                </div>
            </div>

            <div className="medpro-card overflow-hidden">
                <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 border-b border-clinic-border">
                    <h2 className="text-subheading text-clinic-text">
                        Nhật ký khóa sổ và đối soát doanh thu ca trực
                    </h2>
                </div>

                {cashierClosings.length === 0 ? (
                    <div className="py-8 px-4 flex flex-col items-center justify-center gap-3">
                        <EmptyState
                            icon="Receipt"
                            title="Chưa có kỳ khóa sổ nào trong phiên làm việc"
                            description="Đối chiếu số liệu dự kiến ở trên, sau đó bấm Khóa sổ ca hôm nay để chốt doanh thu và kiểm đếm tiền mặt trong két."
                        />
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="medpro-table">
                            <thead>
                                <tr>
                                    <th>Mã kỳ khóa sổ</th>
                                    <th>Thời điểm khóa sổ</th>
                                    <th>Thu ngân phụ trách</th>
                                    <th>Doanh thu ròng ca</th>
                                    <th>Tiền mặt thực tế trong két</th>
                                    <th>Cơ chế</th>
                                    <th>Trạng thái</th>
                                </tr>
                            </thead>
                            <tbody className="tabular-nums">
                                {cashierClosings.map((closing) => (
                                    <tr key={closing.id}>
                                        <td className="font-mono font-semibold text-clinic-accent-hover">{closing.maKyKhoaSo}</td>
                                        <td className="text-xs text-clinic-text-secondary">{closing.ngayKhoaSo}</td>
                                        <td className="font-medium text-clinic-text">{closing.nguoiKhoaSo}</td>
                                        <td className="font-medium text-clinic-text">
                                            {(closing.tongThuDichVu || 0).toLocaleString('vi-VN')} đ
                                        </td>
                                        <td className="font-semibold text-clinic-navy">
                                            {(closing.tonQuyCuoiNgay ?? closing.tongThuDichVu ?? 0).toLocaleString('vi-VN')} đ
                                        </td>
                                        <td className="text-xs text-clinic-text-secondary">{closing.cheDo}</td>
                                        <td>
                                            <span
                                                className={
                                                    closing.trangThai?.includes('Đã khóa')
                                                        ? 'medpro-badge-success'
                                                        : 'medpro-badge-warning'
                                                }
                                            >
                                                {closing.trangThai}
                                            </span>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    )
}
