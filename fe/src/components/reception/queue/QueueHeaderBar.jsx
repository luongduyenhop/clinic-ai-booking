import { Button, DatePicker, Segmented, Input } from 'antd'
import { SyncOutlined, SearchOutlined } from '../../common/ClinicIcon'
import dayjs from 'dayjs'

export default function QueueHeaderBar({
    totalWaitingCount = 0,
    inConsultationCount = 0,
    longWaitingCount = 0,
    overloadedRoomsCount = 0,
    selectedDate,
    onDateChange,
    selectedShift,
    onShiftChange,
    searchQuery,
    onSearchChange,
    isRefreshing,
    onRefresh,
}) {
    return (
        <div className="px-4 py-2 border-b border-clinic-border bg-clinic-surface flex flex-wrap xl:flex-nowrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 tabular-nums shrink-0">
                <span className="status-badge status-badge-neutral">
                    Đang chờ: <strong className="ml-1 text-clinic-navy">{totalWaitingCount}</strong>
                </span>
                <span className="status-badge status-badge-info">
                    Đang khám: <strong className="ml-1">{inConsultationCount}</strong>
                </span>
                {longWaitingCount > 0 && (
                    <span className="status-badge status-badge-warning">
                        {longWaitingCount} chờ &gt;30p
                    </span>
                )}
                {overloadedRoomsCount > 0 && (
                    <span className="status-badge status-badge-danger">
                        {overloadedRoomsCount} buồng quá tải
                    </span>
                )}
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 min-w-0">
                <DatePicker
                    size="small"
                    value={selectedDate ? dayjs(selectedDate) : null}
                    onChange={(date) => {
                        const formattedDate = date ? date.format('YYYY-MM-DD') : dayjs().format('YYYY-MM-DD')
                        onDateChange(formattedDate)
                    }}
                    format="DD/MM/YYYY"
                    allowClear={false}
                    className="!w-28 shrink-0 text-xs rounded-md"
                />
                <Segmented
                    size="small"
                    value={selectedShift}
                    onChange={onShiftChange}
                    options={[
                        { label: 'Mọi ca', value: 'all' },
                        { label: 'Ca sáng', value: 'sang' },
                        { label: 'Ca chiều', value: 'chieu' },
                    ]}
                    className="shrink-0 text-xs bg-clinic-bg-muted rounded-md font-medium"
                />
                <Input
                    size="small"
                    placeholder="Tìm số vé, tên BN, SĐT..."
                    prefix={<SearchOutlined className="text-clinic-text-muted" />}
                    value={searchQuery}
                    onChange={(event) => onSearchChange(event.target.value)}
                    allowClear
                    className="!w-44 shrink-0 text-xs rounded-md"
                />
                <Button
                    size="small"
                    icon={<SyncOutlined spin={isRefreshing} />}
                    onClick={onRefresh}
                    disabled={isRefreshing}
                    aria-label="Đồng bộ hàng đợi"
                    className="medpro-btn-secondary !h-7 !px-2.5 text-xs shrink-0 inline-flex items-center gap-1"
                >
                    <span>Đồng bộ</span>
                </Button>
            </div>
        </div>
    )
}
