export default function RoomDepartmentFilter({
    departmentTabs,
    selectedDepartmentTab,
    onSelectDepartmentTab,
    selectedRoomId,
    onSelectAllRooms,
    displayRooms,
    visibleRooms,
    roomWaitingCounts,
    getRoomsForTab,
    onSelectRoom,
    showRoomGrid = false,
}) {
    const totalAllWaiting = displayRooms.reduce((sum, room) => sum + (roomWaitingCounts[room.id] || 0), 0)
    const shouldRenderRoomGrid = Boolean(selectedDepartmentTab) || selectedRoomId !== null || showRoomGrid

    return (
        <div className="px-4 py-2 border-b border-clinic-border bg-clinic-bg space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 tabular-nums">
                <div className="flex flex-wrap items-center gap-1.5">
                    <button
                        type="button"
                        onClick={() => {
                            onSelectDepartmentTab('')
                            if (selectedRoomId !== null) {
                                onSelectAllRooms()
                            }
                        }}
                        className={`px-2.5 py-1 rounded-sm text-caption font-medium transition-colors cursor-pointer inline-flex items-center gap-1.5 border ${
                            !selectedDepartmentTab
                                ? 'bg-clinic-navy text-clinic-surface border-clinic-navy font-semibold'
                                : 'bg-clinic-surface text-clinic-text-secondary border-clinic-border hover:border-clinic-border-strong'
                        }`}
                    >
                        <span>Tất cả chuyên khoa</span>
                        <span
                            className={`text-caption px-1 rounded-sm font-mono ${
                                !selectedDepartmentTab
                                    ? 'bg-clinic-accent text-clinic-surface'
                                    : totalAllWaiting > 0
                                    ? 'bg-clinic-accent-subtle text-clinic-accent'
                                    : 'bg-clinic-bg-muted text-clinic-text-secondary'
                            }`}
                        >
                            {totalAllWaiting}
                        </span>
                    </button>

                    {departmentTabs.map((department) => {
                        const isDepartmentActive = selectedDepartmentTab === department.id
                        const departmentRooms = getRoomsForTab(department.id)
                        const departmentWaitingTotal = departmentRooms.reduce(
                            (sum, room) => sum + (roomWaitingCounts[room.id] || 0),
                            0
                        )

                        return (
                            <button
                                type="button"
                                key={department.id}
                                onClick={() => {
                                    onSelectDepartmentTab(department.id)
                                    if (selectedRoomId) {
                                        const activeRoom = displayRooms.find((room) => room.id === selectedRoomId)
                                        if (activeRoom && !departmentRooms.some((room) => room.id === activeRoom.id)) {
                                            onSelectAllRooms()
                                        }
                                    }
                                }}
                                className={`px-2.5 py-1 rounded-sm text-caption font-medium transition-colors cursor-pointer inline-flex items-center gap-1.5 border ${
                                    isDepartmentActive
                                        ? 'bg-clinic-navy text-clinic-surface border-clinic-navy font-semibold'
                                        : 'bg-clinic-surface text-clinic-text-secondary border-clinic-border hover:border-clinic-border-strong'
                                }`}
                            >
                                <span>{department.name}</span>
                                <span
                                    className={`text-caption px-1 rounded-sm font-mono ${
                                        isDepartmentActive
                                            ? 'bg-clinic-accent text-clinic-surface'
                                            : departmentWaitingTotal > 0
                                            ? 'bg-clinic-accent-subtle text-clinic-accent'
                                            : 'bg-clinic-bg-muted text-clinic-text-secondary'
                                    }`}
                                >
                                    {departmentWaitingTotal}
                                </span>
                            </button>
                        )
                    })}
                </div>

                {(selectedRoomId !== null || Boolean(selectedDepartmentTab)) && (
                    <button
                        type="button"
                        onClick={() => {
                            onSelectDepartmentTab('')
                            onSelectAllRooms()
                        }}
                        className="text-caption font-medium text-clinic-accent hover:underline cursor-pointer whitespace-nowrap shrink-0"
                    >
                        Xóa lọc chuyên khoa
                    </button>
                )}
            </div>

            {shouldRenderRoomGrid && (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 pt-2 border-t border-clinic-border">
                    {visibleRooms.map((room) => {
                        const isSelected = selectedRoomId === room.id
                        const waitingCount = roomWaitingCounts[room.id] || 0
                        const isOverload = waitingCount >= 10

                        return (
                            <button
                                type="button"
                                key={room.id}
                                onClick={() => onSelectRoom(room)}
                                title={`${room.name} - ${room.doctorName}`}
                                className={`px-3 py-2 rounded-md border text-left transition cursor-pointer flex flex-col justify-between gap-1 ${
                                    isSelected
                                        ? 'border-clinic-accent bg-clinic-surface-alt'
                                        : isOverload
                                        ? 'border-clinic-danger-border bg-clinic-danger-bg'
                                        : 'border-clinic-border bg-clinic-surface hover:border-clinic-accent'
                                }`}
                            >
                                <div className="flex items-center justify-between gap-2 tabular-nums">
                                    <span className="text-caption font-mono font-semibold text-clinic-navy">
                                        {room.code}
                                    </span>
                                    <span
                                        className={`text-caption font-semibold ${
                                            isOverload
                                                ? 'text-clinic-danger'
                                                : waitingCount > 0
                                                ? 'text-clinic-accent'
                                                : 'text-clinic-text-muted'
                                        }`}
                                    >
                                        {waitingCount} chờ
                                    </span>
                                </div>
                                <div className="text-caption font-medium text-clinic-text truncate">
                                    {room.name}
                                </div>
                                <div className="text-caption text-clinic-text-secondary truncate">
                                    {room.doctorName}
                                </div>
                            </button>
                        )
                    })}
                </div>
            )}
        </div>
    )
}
