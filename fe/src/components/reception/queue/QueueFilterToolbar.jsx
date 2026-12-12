export default function QueueFilterToolbar({
    activeTab,
    onTabChange,
    tabCounts,
    roomsCount = 0,
    showRoomGrid = false,
    onToggleRoomGrid,
}) {
    const statusTabs = [
        { key: 'ALL', label: `Tất cả (${tabCounts.ALL})` },
        { key: 'WAITING', label: `Đang chờ (${tabCounts.WAITING})` },
        { key: 'IN_CONSULTATION', label: `Đang khám (${tabCounts.IN_CONSULTATION})` },
        { key: 'DEFERRED', label: `Tạm hoãn (${tabCounts.DEFERRED})` },
        { key: 'COMPLETED', label: `Hoàn tất (${tabCounts.COMPLETED})` },
        { key: 'WAITLIST', label: `Danh sách chờ (${tabCounts.WAITLIST})` },
    ]

    return (
        <div className="px-4 border-b border-clinic-border bg-clinic-surface flex flex-wrap items-center justify-between gap-2 tabular-nums">
            <div className="flex flex-wrap items-center gap-1">
                {statusTabs.map((tab) => {
                    const isActive = activeTab === tab.key
                    return (
                        <button
                            key={tab.key}
                            type="button"
                            onClick={() => onTabChange(tab.key)}
                            className={`min-h-9 px-2.5 text-caption transition-colors cursor-pointer inline-flex items-center border-b-2 whitespace-nowrap ${
                                isActive
                                    ? 'border-clinic-accent text-clinic-navy font-semibold'
                                    : 'border-transparent text-clinic-text-secondary hover:text-clinic-text font-medium'
                            }`}
                        >
                            {tab.label}
                        </button>
                    )
                })}
            </div>

            {onToggleRoomGrid && (
                <button
                    type="button"
                    onClick={onToggleRoomGrid}
                    className="text-caption font-medium text-clinic-accent hover:text-clinic-accent-hover hover:underline cursor-pointer whitespace-nowrap py-1.5"
                >
                    {showRoomGrid ? 'Ẩn lưới buồng' : `Lưới buồng (${roomsCount})`}
                </button>
            )}
        </div>
    )
}
