import PatientFormModal from '../../components/reception/PatientFormModal'
import CheckInReceiptModal from '../../components/reception/CheckInReceiptModal'
import EmergencyHandoverModal from '../../components/reception/EmergencyHandoverModal'
import CheckInQuotaBanner from '../../components/reception/checkin/CheckInQuotaBanner'
import CheckInSearchBar from '../../components/reception/checkin/CheckInSearchBar'
import SelectedPatientCheckInPanel from '../../components/reception/checkin/SelectedPatientCheckInPanel'
import TodayWaitingAndQuickWalkIn from '../../components/reception/checkin/TodayWaitingAndQuickWalkIn'
import { useCheckInPageLogic } from '../../hooks/useCheckInPageLogic'

export default function CheckInPage() {
    const logic = useCheckInPageLogic()

    return (
        <div className="space-y-4">
            <CheckInQuotaBanner
                isNearQuota={logic.isNearQuota}
                isOverQuota={logic.isOverQuota}
                todayCheckInCount={logic.todayCheckInCount}
                maxDailyQuota={logic.maxDailyQuota}
                quotaPercent={logic.quotaPercent}
            />

            <CheckInSearchBar
                searchKeyword={logic.searchKeyword}
                setSearchKeyword={logic.setSearchKeyword}
                isSearching={logic.isSearching}
                isSearchOpen={logic.isSearchOpen}
                setIsSearchOpen={logic.setIsSearchOpen}
                searchContainerRef={logic.searchContainerRef}
                hasSearchResults={logic.hasSearchResults}
                searchAppointmentResults={logic.searchAppointmentResults}
                searchPatientResults={logic.searchPatientResults}
                patientNotFoundForPhone={logic.patientNotFoundForPhone}
                selectedPatient={logic.selectedPatient}
                isQuickWalkInOpen={logic.isQuickWalkInOpen}
                setIsQuickWalkInOpen={logic.setIsQuickWalkInOpen}
                openQuickWalkInWithSeed={logic.openQuickWalkInWithSeed}
                setIsCreatePatientOpen={logic.setIsCreatePatientOpen}
                handleSelectAppointmentSearchResult={logic.handleSelectAppointmentSearchResult}
                handleSelectPatient={logic.handleSelectPatient}
            />

            {logic.selectedPatient ? (
                <SelectedPatientCheckInPanel
                    selectedPatient={logic.selectedPatient}
                    setSelectedPatient={logic.setSelectedPatient}
                    checkInMode={logic.checkInMode}
                    setCheckInMode={logic.setCheckInMode}
                    patientAppointments={logic.patientAppointments}
                    selectedAppointment={logic.selectedAppointment}
                    setSelectedAppointment={logic.setSelectedAppointment}
                    departments={logic.departments}
                    doctors={logic.doctors}
                    rooms={logic.rooms}
                    services={logic.services}
                    loadingSpecialties={logic.loadingSpecialties}
                    walkInDepartmentId={logic.walkInDepartmentId}
                    handleWalkInDepartmentChange={logic.handleWalkInDepartmentChange}
                    walkInDoctorId={logic.walkInDoctorId}
                    walkInDoctors={logic.walkInDoctors}
                    loadingWalkInDocs={logic.loadingWalkInDocs}
                    handleWalkInDoctorChange={logic.handleWalkInDoctorChange}
                    priorityType={logic.priorityType}
                    setPriorityType={logic.setPriorityType}
                    priorityReason={logic.priorityReason}
                    setPriorityReason={logic.setPriorityReason}
                    checkInNotes={logic.checkInNotes}
                    setCheckInNotes={logic.setCheckInNotes}
                    walkInAutoWaitlist={logic.walkInAutoWaitlist}
                    setWalkInAutoWaitlist={logic.setWalkInAutoWaitlist}
                    handleConfirmCheckIn={logic.handleConfirmCheckIn}
                    isSubmitting={logic.isSubmitting}
                />
            ) : (
                <TodayWaitingAndQuickWalkIn
                    waitingCheckInAppointments={logic.waitingCheckInAppointments}
                    isQuickWalkInOpen={logic.isQuickWalkInOpen}
                    setIsQuickWalkInOpen={logic.setIsQuickWalkInOpen}
                    searchKeyword={logic.searchKeyword}
                    openQuickWalkInWithSeed={logic.openQuickWalkInWithSeed}
                    handleSelectAppointmentSearchResult={logic.handleSelectAppointmentSearchResult}
                    quickWalkInForm={logic.quickWalkInForm}
                    setQuickWalkInForm={logic.setQuickWalkInForm}
                    departments={logic.departments}
                    loadingSpecialties={logic.loadingSpecialties}
                    handleQuickDepartmentChange={logic.handleQuickDepartmentChange}
                    quickWalkInDoctors={logic.quickWalkInDoctors}
                    loadingQuickDocs={logic.loadingQuickDocs}
                    quickAutoWaitlist={logic.quickAutoWaitlist}
                    setQuickAutoWaitlist={logic.setQuickAutoWaitlist}
                    handleQuickWalkInSubmit={logic.handleQuickWalkInSubmit}
                    isSubmitting={logic.isSubmitting}
                />
            )}

            <PatientFormModal
                open={logic.isCreatePatientOpen}
                initialPhone={logic.searchKeyword}
                onClose={() => logic.setIsCreatePatientOpen(false)}
                onCreatedSuccess={(newPat) => {
                    logic.handleSelectPatient(newPat)
                }}
            />

            <CheckInReceiptModal
                open={logic.isReceiptOpen}
                onClose={() => logic.setIsReceiptOpen(false)}
                queueEntry={logic.createdQueueEntry}
            />

            <EmergencyHandoverModal
                open={logic.isEmergencyModalOpen}
                onClose={() => logic.setIsEmergencyModalOpen(false)}
                defaultPatientId={logic.selectedPatient?.id}
            />
        </div>
    )
}
