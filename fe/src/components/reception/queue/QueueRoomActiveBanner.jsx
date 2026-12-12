export default function QueueRoomActiveBanner({
    selectedRoomObject,
    selectedDepartmentTab,
    departmentTabs,
    queueCount,
    onClearRoomFilter,
}) {
    if (selectedRoomObject) {
        return (
            <div className="bg-clinic-surface-alt border-b border-clinic-info-border px-4 py-1.5 flex items-center justify-between gap-3 text-caption text-clinic-navy tabular-nums">
                <div className="min-w-0 flex-1 truncate">
                    Buồng khám: <strong>{selectedRoomObject.name} ({selectedRoomObject.code})</strong> · Bác sĩ: <strong>{selectedRoomObject.doctorName}</strong> · <strong>{queueCount}</strong> lượt khám
                </div>
                <button
                    type="button"
                    onClick={onClearRoomFilter}
                    className="text-clinic-accent hover:underline font-medium cursor-pointer shrink-0 whitespace-nowrap"
                >
                    Bỏ lọc buồng
                </button>
            </div>
        )
    }

    if (selectedDepartmentTab) {
        const departmentName = departmentTabs.find((department) => department.id === selectedDepartmentTab)?.name
        return (
            <div className="bg-clinic-surface-subtle border-b border-clinic-border px-4 py-1.5 flex items-center justify-between gap-3 text-caption text-clinic-text-secondary tabular-nums">
                <div className="min-w-0 flex-1 truncate">
                    Chuyên khoa: <strong className="text-clinic-navy">{departmentName}</strong> · <strong className="text-clinic-navy">{queueCount}</strong> lượt khám
                </div>
            </div>
        )
    }

    return null
}
