import { EmptyState, FloppyDisk } from '../common/ClinicIcon'

export default function CashierClosingTab({ cashierClosings, onDailyClosing }) {
    return (
        <div className="medpro-card p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-clinic-border">
                <h2 className="text-sm font-semibold text-clinic-navy">
                    Nhật ký khóa sổ và đối soát doanh thu ca trực
                </h2>
            </div>

            {cashierClosings.length === 0 ? (
                <div className="py-10 flex flex-col items-center justify-center gap-3">
                    <EmptyState
                        icon="Receipt"
                        title="Chưa có kỳ khóa sổ nào trong phiên làm việc"
                        description="Khi hết ca trực, bấm Khóa sổ ca hôm nay để chốt doanh thu và kiểm đếm tiền mặt trong két."
                    />
                    {onDailyClosing && (
                        <button
                            type="button"
                            onClick={onDailyClosing}
                            className="medpro-btn-primary h-10 px-4 text-xs"
                        >
                            <FloppyDisk size={15} weight="bold" />
                            <span>Khóa sổ ca hôm nay</span>
                        </button>
                    )}
                </div>
            ) : (
                <div className="overflow-x-auto border border-clinic-border rounded-[6px]">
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
                                    <td className="font-mono font-bold text-clinic-cta">{closing.maKyKhoaSo}</td>
                                    <td className="text-xs font-semibold text-clinic-text">{closing.ngayKhoaSo}</td>
                                    <td className="font-bold text-clinic-navy">{closing.nguoiKhoaSo}</td>
                                    <td className="font-medium text-clinic-text">
                                        {(closing.tongThuDichVu || 0).toLocaleString('vi-VN')} đ
                                    </td>
                                    <td className="font-bold text-clinic-navy">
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
    )
}
