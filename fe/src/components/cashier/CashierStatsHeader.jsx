import { Receipt, FloppyDisk } from '../common/ClinicIcon'

export default function CashierStatsHeader({
    activeCashierTab,
    setActiveCashierTab,
    allVouchersCount,
    cashierClosingsCount,
}) {
    return (
        <div className="border-b border-clinic-border flex flex-wrap items-center justify-between gap-2 tabular-nums">
            <div className="flex flex-wrap items-center gap-1 -mb-px">
                <button
                    type="button"
                    onClick={() => setActiveCashierTab('THU_CHI')}
                    className={`px-3.5 py-2.5 text-label font-medium transition-colors flex items-center gap-2 cursor-pointer border-b-2 ${
                        activeCashierTab === 'THU_CHI'
                            ? 'border-clinic-accent text-clinic-navy font-semibold'
                            : 'border-transparent text-clinic-text-secondary hover:text-clinic-navy'
                    }`}
                >
                    <Receipt size={15} weight="regular" />
                    <span>Thu viện phí và hóa đơn ({allVouchersCount})</span>
                </button>
                <button
                    type="button"
                    onClick={() => setActiveCashierTab('KHOA_SO')}
                    className={`px-3.5 py-2.5 text-label font-medium transition-colors flex items-center gap-2 cursor-pointer border-b-2 ${
                        activeCashierTab === 'KHOA_SO'
                            ? 'border-clinic-accent text-clinic-navy font-semibold'
                            : 'border-transparent text-clinic-text-secondary hover:text-clinic-navy'
                    }`}
                >
                    <FloppyDisk size={15} weight="regular" />
                    <span>Khóa sổ và đối soát cuối ngày ({cashierClosingsCount})</span>
                </button>
            </div>
        </div>
    )
}
