import { useState } from 'react'
import { useCashierPageLogic } from '../../hooks/useCashierPageLogic'
import CashierStatsHeader from '../../components/cashier/CashierStatsHeader'
import CashierClosingTab from '../../components/cashier/CashierClosingTab'
import PatientVoucherGroups from '../../components/cashier/PatientVoucherGroups'
import AllVouchersTable from '../../components/cashier/AllVouchersTable'
import VoucherEditorForm from '../../components/cashier/VoucherEditorForm'
import ConfirmCancelInvoiceModal from '../../components/cashier/ConfirmCancelInvoiceModal'
import VietQrModal from '../../components/common/VietQrModal'
import ReceiptModal from '../../components/common/ReceiptModal'
import CloseShiftModal from '../../components/cashier/CloseShiftModal'
import {
    ArrowsClockwise,
    MagnifyingGlass,
    Calendar,
} from '../../components/common/ClinicIcon'

export default function CashierManagementPage() {
    const {
        clinicData,
        khoanThuCatalog,
        activeCashierTab,
        setActiveCashierTab,
        cashierClosings,
        handleDailyClosing,
        filteredVouchers,
        pendingTotalCount,
        totalThu,
        paidCount,
        searchText,
        setSearchText,
        statusFilter,
        setStatusFilter,
        datePreset,
        fromDate,
        toDate,
        shiftFilter,
        setShiftFilter,
        handleSelectDatePreset,
        handleFromDateChange,
        handleToDateChange,
        handleResetFilters,
        invoiceViewMode,
        setInvoiceViewMode,
        groupedPatients,
        expandedPatients,
        togglePatient,
        toggleExpandAll,
        isAllExpanded,
        form,
        setForm,
        handleRefreshCashierData,
        isRefreshing,
        handleSelectVoucher,
        handleSelectPatientCombined,
        handlePayAllForPatient,
        handleOpenQr,
        handleCloseQr,
        handleSwitchQrToCash,
        isQrModalOpen,
        qrInvoice,
        isReceiptModalOpen,
        setIsReceiptModalOpen,
        isSubmitting,
        handleSaveAsPending,
        lastCompletedPayment,
        hasNextPendingVoucher,
        handleProceedNextPending,
        pendingCancelVoucher,
        requestDeleteVoucher,
        cancelDeleteVoucher,
        confirmDeleteVoucher,
        newItemName,
        setNewItemName,
        newItemAmount,
        setNewItemAmount,
        newItemNote,
        setNewItemNote,
        handleAddLineItem,
        handleRemoveLineItem,
        handleSaveVoucher,
        handleConfirmQrPayment,
        handleQrPaymentDetected,
    } = useCashierPageLogic()
    const [showAdvancedFilters, setShowAdvancedFilters] = useState(false)
    const activeExtraFilterCount =
        (datePreset !== 'ALL' ? 1 : 0) +
        (shiftFilter !== 'ALL' ? 1 : 0) +
        (fromDate || toDate ? 1 : 0)
    const [isCloseShiftOpen, setIsCloseShiftOpen] = useState(false)
    const [mobilePanel, setMobilePanel] = useState('LIST')

    const openDetailOnMobile = () => {
        setMobilePanel('DETAIL')
    }

    return (
        <div className="space-y-3">
            <CashierStatsHeader
                activeCashierTab={activeCashierTab}
                setActiveCashierTab={setActiveCashierTab}
                allVouchersCount={filteredVouchers.length}
                cashierClosingsCount={cashierClosings.length}
                onDailyClosing={() => setIsCloseShiftOpen(true)}
            />

            {isCloseShiftOpen && (
                <CloseShiftModal
                    open={isCloseShiftOpen}
                    onClose={() => setIsCloseShiftOpen(false)}
                    onSubmit={handleDailyClosing}
                />
            )}

            {activeCashierTab === 'KHOA_SO' ? (
                <CashierClosingTab
                    cashierClosings={cashierClosings}
                    onDailyClosing={() => setIsCloseShiftOpen(true)}
                />
            ) : (
                <>
                    <div className="lg:hidden grid grid-cols-2 gap-1 p-1 rounded-[8px] bg-clinic-bg-muted border border-clinic-border">
                        <button
                            type="button"
                            onClick={() => setMobilePanel('LIST')}
                            aria-pressed={mobilePanel === 'LIST'}
                            className={`h-10 rounded-[6px] text-xs font-semibold transition cursor-pointer ${
                                mobilePanel === 'LIST'
                                    ? 'bg-clinic-navy text-clinic-surface'
                                    : 'text-clinic-text-secondary hover:text-clinic-navy'
                            }`}
                        >
                            Danh sách ({filteredVouchers.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setMobilePanel('DETAIL')}
                            aria-pressed={mobilePanel === 'DETAIL'}
                            className={`h-10 rounded-[6px] text-xs font-semibold transition cursor-pointer ${
                                mobilePanel === 'DETAIL'
                                    ? 'bg-clinic-navy text-clinic-surface'
                                    : 'text-clinic-text-secondary hover:text-clinic-navy'
                            }`}
                        >
                            Chi tiết &amp; Thu tiền
                        </button>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
                        <div
                            className={`lg:col-span-5 xl:col-span-4 medpro-card flex-col lg:h-[calc(100vh-132px)] overflow-hidden ${
                                mobilePanel === 'LIST' ? 'flex' : 'hidden lg:flex'
                            }`}
                        >
                            <div className="px-3.5 pt-3 pb-2.5 border-b border-clinic-border space-y-2.5">
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 min-w-0">
                                        <h2 className="text-xs font-semibold text-clinic-navy tabular-nums whitespace-nowrap">
                                            Hóa đơn ({filteredVouchers.length})
                                        </h2>
                                        {pendingTotalCount > 0 && (
                                            <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-clinic-warning-bg text-clinic-warning tabular-nums whitespace-nowrap">
                                                {pendingTotalCount} chờ thu
                                            </span>
                                        )}
                                    </div>
                                    <button
                                        type="button"
                                        disabled={isRefreshing}
                                        onClick={handleRefreshCashierData}
                                        className="inline-flex items-center gap-1 h-9 sm:h-auto px-2 sm:px-0 text-xs font-semibold text-clinic-cta hover:underline cursor-pointer shrink-0 whitespace-nowrap disabled:opacity-60"
                                    >
                                        <ArrowsClockwise size={13} weight="bold" />
                                        <span>{isRefreshing ? 'Đang tải...' : 'Làm mới'}</span>
                                    </button>
                                </div>

                                <div className="grid grid-cols-12 gap-2">
                                    <div className="col-span-7 relative">
                                        <MagnifyingGlass
                                            size={14}
                                            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-clinic-text-muted pointer-events-none"
                                        />
                                        <input
                                            type="text"
                                            aria-label="Tìm mã phiếu thu hoặc tên bệnh nhân"
                                            value={searchText}
                                            onChange={(e) => setSearchText(e.target.value)}
                                            placeholder="Tìm tên BN, mã phiếu..."
                                            className="medpro-input !py-0 h-9 sm:h-8 !pl-8 text-xs"
                                        />
                                    </div>
                                    <div className="col-span-5">
                                        <select
                                            aria-label="Lọc trạng thái phiếu thu"
                                            value={statusFilter}
                                            onChange={(e) => setStatusFilter(e.target.value)}
                                            className="medpro-input !py-0 h-9 sm:h-8 !px-2 text-xs font-medium"
                                        >
                                            <option value="ALL">Tất cả TT</option>
                                            <option value="PENDING">Chờ thu</option>
                                            <option value="PAID">Đã thu</option>
                                        </select>
                                    </div>
                                </div>

                                <div className="flex items-center justify-between gap-2 text-xs">
                                    <button
                                        type="button"
                                        onClick={() => setShowAdvancedFilters((prev) => !prev)}
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] border border-clinic-border bg-clinic-surface hover:bg-clinic-surface-subtle text-clinic-text-secondary hover:text-clinic-navy font-medium cursor-pointer"
                                    >
                                        <Calendar size={13} />
                                        <span>Bộ lọc ngày và ca</span>
                                        {activeExtraFilterCount > 0 && (
                                            <span className="px-1.5 py-0.5 rounded-sm bg-clinic-accent text-clinic-on-chrome text-xs font-semibold tabular-nums">
                                                {activeExtraFilterCount}
                                            </span>
                                        )}
                                    </button>
                                    {(fromDate || toDate || shiftFilter !== 'ALL' || statusFilter !== 'ALL' || searchText) && (
                                        <button
                                            type="button"
                                            onClick={handleResetFilters}
                                            className="text-xs text-clinic-cta hover:underline font-medium cursor-pointer"
                                        >
                                            Xóa lọc
                                        </button>
                                    )}
                                </div>

                                {showAdvancedFilters && (
                                    <div className="p-2.5 rounded-md bg-clinic-surface-subtle space-y-2 text-xs">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="inline-flex items-center gap-0.5 p-0.5 bg-clinic-surface rounded-[6px] border border-clinic-border">
                                                {[
                                                    { value: 'ALL', label: 'Tất cả' },
                                                    { value: 'TODAY', label: 'Hôm nay' },
                                                    { value: 'THIS_MONTH', label: 'Tháng này' },
                                                ].map((preset) => (
                                                    <button
                                                        key={preset.value}
                                                        type="button"
                                                        onClick={() => handleSelectDatePreset(preset.value)}
                                                        className={`px-2 py-1 rounded-[4px] font-medium transition cursor-pointer whitespace-nowrap ${
                                                            datePreset === preset.value
                                                                ? 'bg-clinic-navy text-clinic-surface font-semibold'
                                                                : 'text-clinic-text-secondary hover:text-clinic-navy'
                                                        }`}
                                                    >
                                                        {preset.label}
                                                    </button>
                                                ))}
                                            </div>
                                            <select
                                                aria-label="Lọc theo ca thu tiền"
                                                value={shiftFilter}
                                                onChange={(e) => setShiftFilter(e.target.value)}
                                                className="medpro-input !py-0 !w-auto h-8 !px-2 text-xs font-medium"
                                            >
                                                <option value="ALL">Mọi ca</option>
                                                <option value="sang">Ca sáng</option>
                                                <option value="chieu">Ca chiều</option>
                                            </select>
                                        </div>

                                        <div className="grid grid-cols-12 gap-2 items-center">
                                            <input
                                                type="date"
                                                aria-label="Từ ngày"
                                                title="Từ ngày"
                                                value={fromDate}
                                                onChange={(e) => handleFromDateChange(e.target.value)}
                                                className="col-span-6 medpro-input !py-0 h-8 !px-2 text-xs tabular-nums"
                                            />
                                            <input
                                                type="date"
                                                aria-label="Đến ngày"
                                                title="Đến ngày"
                                                value={toDate}
                                                onChange={(e) => handleToDateChange(e.target.value)}
                                                className="col-span-6 medpro-input !py-0 h-8 !px-2 text-xs tabular-nums"
                                            />
                                        </div>
                                    </div>
                                )}

                                <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                                    <div className="inline-flex items-center gap-0.5 p-0.5 bg-clinic-bg-muted rounded-[6px] border border-clinic-border">
                                        <button
                                            type="button"
                                            onClick={() => setInvoiceViewMode('BY_PATIENT')}
                                            className={`px-2.5 py-1 rounded-[4px] font-medium transition cursor-pointer whitespace-nowrap ${
                                                invoiceViewMode === 'BY_PATIENT'
                                                    ? 'bg-clinic-surface text-clinic-navy font-semibold'
                                                    : 'text-clinic-text-secondary hover:text-clinic-navy'
                                            }`}
                                        >
                                            Theo BN ({groupedPatients.length})
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setInvoiceViewMode('FLAT_LIST')}
                                            className={`px-2.5 py-1 rounded-[4px] font-medium transition cursor-pointer whitespace-nowrap ${
                                                invoiceViewMode === 'FLAT_LIST'
                                                    ? 'bg-clinic-surface text-clinic-navy font-semibold'
                                                    : 'text-clinic-text-secondary hover:text-clinic-navy'
                                            }`}
                                        >
                                            Tất cả ({filteredVouchers.length})
                                        </button>
                                    </div>
                                    {invoiceViewMode === 'BY_PATIENT' && groupedPatients.length > 0 && (
                                        <button
                                            type="button"
                                            onClick={toggleExpandAll}
                                            className="text-xs text-clinic-text-secondary hover:text-clinic-cta font-medium cursor-pointer whitespace-nowrap shrink-0"
                                        >
                                            {isAllExpanded ? 'Thu gọn' : 'Mở hết'}
                                        </button>
                                    )}
                                </div>
                            </div>

                            <div className="flex-1 overflow-y-auto max-h-[60vh] lg:max-h-none">
                                {invoiceViewMode === 'BY_PATIENT' ? (
                                    <PatientVoucherGroups
                                        groupedPatients={groupedPatients}
                                        expandedPatients={expandedPatients}
                                        togglePatient={togglePatient}
                                        form={form}
                                        isSubmitting={isSubmitting}
                                        onSelectPatientCombined={async (group) => {
                                            await handleSelectPatientCombined(group)
                                            openDetailOnMobile()
                                        }}
                                        onSelectVoucher={async (voucher) => {
                                            await handleSelectVoucher(voucher)
                                            openDetailOnMobile()
                                        }}
                                        onOpenQr={handleOpenQr}
                                        onPayAllForPatient={handlePayAllForPatient}
                                    />
                                ) : (
                                    <AllVouchersTable
                                        filteredVouchers={filteredVouchers}
                                        form={form}
                                        onSelectVoucher={async (voucher) => {
                                            await handleSelectVoucher(voucher)
                                            openDetailOnMobile()
                                        }}
                                        onOpenQr={handleOpenQr}
                                    />
                                )}
                            </div>

                            <div className="px-3.5 py-2.5 bg-clinic-bg-muted/70 border-t border-clinic-border flex items-center justify-between gap-2 text-xs tabular-nums">
                                <span className="text-clinic-text-secondary">
                                    Đã thu <strong className="text-clinic-navy">{paidCount}/{filteredVouchers.length}</strong> phiếu
                                </span>
                                <span className="font-semibold text-clinic-navy">
                                    Thực thu: <strong className="text-clinic-success">{totalThu.toLocaleString('vi-VN')} đ</strong>
                                </span>
                            </div>
                        </div>

                        <div
                            className={`lg:col-span-7 xl:col-span-8 ${
                                mobilePanel === 'DETAIL' ? 'block' : 'hidden lg:block'
                            }`}
                        >
                            <VoucherEditorForm
                                form={form}
                                setForm={setForm}
                                khoanThuCatalog={khoanThuCatalog}
                                newItemName={newItemName}
                                setNewItemName={setNewItemName}
                                newItemAmount={newItemAmount}
                                setNewItemAmount={setNewItemAmount}
                                newItemNote={newItemNote}
                                setNewItemNote={setNewItemNote}
                                onAddLineItem={handleAddLineItem}
                                onRemoveLineItem={handleRemoveLineItem}
                                onSaveVoucher={handleSaveVoucher}
                                onSaveAsPending={handleSaveAsPending}
                                onDeleteVoucher={requestDeleteVoucher}
                                onOpenQr={handleOpenQr}
                                onOpenReceiptModal={() => setIsReceiptModalOpen(true)}
                                isSubmitting={isSubmitting}
                                lastCompletedPayment={lastCompletedPayment}
                                hasNextPendingVoucher={hasNextPendingVoucher}
                                onProceedNextPending={handleProceedNextPending}
                                onBackToListMobile={() => setMobilePanel('LIST')}
                            />
                        </div>
                    </div>
                </>
            )}

            <VietQrModal
                isOpen={isQrModalOpen}
                onClose={handleCloseQr}
                onSwitchToCash={handleSwitchQrToCash}
                invoice={qrInvoice || form}
                bankBin={clinicData?.clinicSettings?.bankInfo?.bankBin || undefined}
                bankName={clinicData?.clinicSettings?.bankInfo?.bankName || undefined}
                accountNumber={clinicData?.clinicSettings?.bankInfo?.accountNumber || undefined}
                accountName={clinicData?.clinicSettings?.bankInfo?.accountName || undefined}
                onConfirmPayment={handleConfirmQrPayment}
                onPaymentDetected={handleQrPaymentDetected}
            />

            <ReceiptModal
                isOpen={isReceiptModalOpen}
                onClose={() => setIsReceiptModalOpen(false)}
                voucher={form}
                clinicInfo={clinicData?.clinicSettings || {}}
            />

            <ConfirmCancelInvoiceModal
                key={pendingCancelVoucher?.invoiceId || 'none'}
                voucher={pendingCancelVoucher}
                isSubmitting={isSubmitting}
                onCancel={cancelDeleteVoucher}
                onConfirm={confirmDeleteVoucher}
            />
        </div>
    )
}
