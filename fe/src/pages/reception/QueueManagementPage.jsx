import { useState } from 'react'
import { useSelector } from 'react-redux'
import { useQueuePageLogic } from '../../hooks/useQueuePageLogic'
import { normalizeStaffRole } from '../../utils/constants/staffRoles'
import QueueHeaderBar from '../../components/reception/queue/QueueHeaderBar'
import RoomDepartmentFilter from '../../components/reception/queue/RoomDepartmentFilter'
import QueueFilterToolbar from '../../components/reception/queue/QueueFilterToolbar'
import QueueRoomActiveBanner from '../../components/reception/queue/QueueRoomActiveBanner'
import QueueMainTable from '../../components/reception/queue/QueueMainTable'
import QueueWaitlistTable from '../../components/reception/queue/QueueWaitlistTable'
import QueueAuditHistoryModal from '../../components/reception/queue/QueueAuditHistoryModal'
import QueueActionModal from '../../components/reception/QueueActionModal'
import PatientDetailDrawer from '../../components/reception/PatientDetailDrawer'
import CheckInReceiptModal from '../../components/reception/CheckInReceiptModal'
import { WarningCircle } from '../../components/common/ClinicIcon'

export default function QueueManagementPage() {
    const [showRoomGrid, setShowRoomGrid] = useState(false)
    const authRole = useSelector((state) => state.app?.auth?.role)
    const normalizedRole = normalizeStaffRole(authRole)
    const canMutateQueue = ['ADMIN', 'LE_TAN', 'BAC_SI'].includes(normalizedRole)
    const canMutateWaitlist = ['ADMIN', 'LE_TAN'].includes(normalizedRole)
    const {
        activeTab,
        setActiveTab,
        searchQuery,
        setSearchQuery,
        selectedDepartmentTab,
        setSelectedDepartmentTab,
        selectedRoomId,
        selectedDate,
        setSelectedDate,
        selectedShift,
        setSelectedShift,
        actionModal,
        setActionModal,
        historyModal,
        setHistoryModal,
        historyLogs,
        setHistoryLogs,
        isLoadingHistory,
        patientDrawerId,
        setPatientDrawerId,
        receiptEntry,
        setReceiptEntry,
        isRefreshing,
        displayRooms,
        departmentTabs,
        knownDepIds,
        getRoomsForTab,
        roomWaitingCounts,
        totalWaitingCount,
        visibleRooms,
        filteredQueue,
        tabCounts,
        filteredWaitlist,
        patients,
        queueLoading,
        waitlistLoading,
        queueError,
        selectedRoomObject,
        handleRefreshQueue,
        handleOpenHistoryModal,
        handleSelectRoom,
        handleSelectAllRooms,
        handleCallNumber,
        handleResume,
        handleMarkAbsent,
        handleCheckInWaitlist,
        handleCancelWaitlist,
        handleResetAllFilters,
    } = useQueuePageLogic()

    const longWaitingCount = filteredQueue.filter((entry) => {
        const st = String(entry.status || '').toLowerCase()
        const isWaiting = st === 'waiting' || st === 'cho_kham' || st === 'dang_cho' || st === 'called' || st === 'da_goi'
        return isWaiting && Number(entry.waitTimeMinutes || 0) > 30
    }).length

    const overloadedRoomsCount = displayRooms.filter((room) => (roomWaitingCounts[room.id] || 0) >= 10).length

    return (
        <div className="space-y-3">
            <section className="bg-clinic-surface border border-clinic-border rounded-md overflow-hidden">
                <QueueHeaderBar
                    totalWaitingCount={totalWaitingCount}
                    inConsultationCount={tabCounts.IN_CONSULTATION || 0}
                    longWaitingCount={longWaitingCount}
                    overloadedRoomsCount={overloadedRoomsCount}
                    selectedDate={selectedDate}
                    onDateChange={setSelectedDate}
                    selectedShift={selectedShift}
                    onShiftChange={setSelectedShift}
                    searchQuery={searchQuery}
                    onSearchChange={setSearchQuery}
                    isRefreshing={isRefreshing}
                    onRefresh={handleRefreshQueue}
                />

                <QueueFilterToolbar
                    activeTab={activeTab}
                    onTabChange={setActiveTab}
                    tabCounts={tabCounts}
                    roomsCount={displayRooms.length}
                    showRoomGrid={showRoomGrid}
                    onToggleRoomGrid={() => setShowRoomGrid((prev) => !prev)}
                />

                <RoomDepartmentFilter
                    departmentTabs={departmentTabs}
                    selectedDepartmentTab={selectedDepartmentTab}
                    onSelectDepartmentTab={setSelectedDepartmentTab}
                    selectedRoomId={selectedRoomId}
                    onSelectAllRooms={handleSelectAllRooms}
                    displayRooms={displayRooms}
                    visibleRooms={visibleRooms}
                    roomWaitingCounts={roomWaitingCounts}
                    getRoomsForTab={getRoomsForTab}
                    onSelectRoom={handleSelectRoom}
                    showRoomGrid={showRoomGrid}
                />

                <QueueRoomActiveBanner
                    selectedRoomObject={selectedRoomObject}
                    selectedDepartmentTab={selectedDepartmentTab}
                    departmentTabs={departmentTabs}
                    queueCount={filteredQueue.length}
                    onClearRoomFilter={handleSelectAllRooms}
                    knownDepCount={knownDepIds.size}
                />

                {queueError && (
                    <div className="px-4 py-2 bg-clinic-danger-bg border-b border-clinic-danger-border flex items-center justify-between gap-3 text-body text-clinic-danger">
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                            <WarningCircle size={16} weight="regular" className="shrink-0" />
                            <span className="truncate">{queueError}</span>
                        </div>
                        <button
                            type="button"
                            onClick={handleRefreshQueue}
                            disabled={isRefreshing}
                            className="medpro-btn-secondary !py-1 !px-2.5 text-caption shrink-0 whitespace-nowrap cursor-pointer"
                        >
                            {isRefreshing ? 'Đang tải...' : 'Thử lại'}
                        </button>
                    </div>
                )}

                {activeTab === 'WAITLIST' ? (
                    <QueueWaitlistTable
                        dataSource={filteredWaitlist}
                        loading={waitlistLoading}
                        selectedRoomId={selectedRoomId}
                        selectedRoomObject={selectedRoomObject}
                        onSelectAllRooms={handleSelectAllRooms}
                        onCheckInWaitlist={handleCheckInWaitlist}
                        onCancelWaitlist={handleCancelWaitlist}
                        canMutateQueue={canMutateWaitlist}
                    />
                ) : (
                    <QueueMainTable
                        dataSource={filteredQueue}
                        loading={queueLoading}
                        patients={patients}
                        selectedRoomObject={selectedRoomObject}
                        selectedRoomId={selectedRoomId}
                        searchQuery={searchQuery}
                        activeTab={activeTab}
                        onCallNumber={handleCallNumber}
                        onResume={handleResume}
                        onMarkAbsent={handleMarkAbsent}
                        onOpenPatientDrawer={setPatientDrawerId}
                        onPrintReceipt={setReceiptEntry}
                        onOpenActionModal={(entry, mode) => setActionModal({ open: true, entry, mode })}
                        onOpenHistoryModal={handleOpenHistoryModal}
                        onResetAllFilters={handleResetAllFilters}
                        canMutateQueue={canMutateQueue}
                    />
                )}
            </section>

            <QueueActionModal
                queueEntry={actionModal.entry}
                mode={actionModal.mode}
                open={actionModal.open}
                onClose={() => setActionModal({ open: false, entry: null, mode: 'DEFER' })}
                onSuccess={() => handleRefreshQueue()}
            />

            <QueueAuditHistoryModal
                open={historyModal.open}
                entry={historyModal.entry}
                logs={historyLogs}
                isLoading={isLoadingHistory}
                onClose={() => {
                    setHistoryModal({ open: false, entry: null })
                    setHistoryLogs([])
                }}
            />

            <PatientDetailDrawer
                patientId={patientDrawerId}
                open={Boolean(patientDrawerId)}
                onClose={() => setPatientDrawerId(null)}
            />

            <CheckInReceiptModal
                open={Boolean(receiptEntry)}
                onClose={() => setReceiptEntry(null)}
                queueEntry={receiptEntry}
            />
        </div>
    )
}
