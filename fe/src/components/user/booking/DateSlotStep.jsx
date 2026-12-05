import { CalendarCheck, CalendarX, Warning, WarningCircle } from '../../common/ClinicIcon'
import { EmptyState, ErrorState, LoadingRegion, Skeleton } from '../../common/ClinicStates'

function formatIsoToVnShort(isoDate = '') {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || '').trim())
    if (!match) return isoDate || 'dd/mm/yyyy'
    return `${match[3]}/${match[2]}/${match[1]}`
}

const WEEKDAYS = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7']
const UPCOMING_DATES = Array.from({ length: 7 }, (_, index) => {
    const date = new Date()
    date.setHours(0, 0, 0, 0)
    date.setDate(date.getDate() + index)
    const value = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    return {
        value,
        weekday: index === 0 ? 'Hôm nay' : index === 1 ? 'Ngày mai' : WEEKDAYS[date.getDay()],
        day: date.getDate(),
        month: date.getMonth() + 1,
    }
})

export default function DateSlotStep({
    appointmentDate,
    timeSlot,
    slots = [],
    loading = false,
    error = '',
    slotConflict = null,
    onDateChange = () => {},
    onSlotChange = () => {},
    onRetry,
    retryLabel = 'Thử lại',
}) {
    const conflictApplies = slotConflict?.date === appointmentDate
    const available = slots.filter((slot) => slot.available && !(conflictApplies && slot.value === slotConflict.timeSlot))
    const morning = available.filter((slot) => Number(slot.value.slice(0, 2)) < 12)
    const afternoon = available.filter((slot) => Number(slot.value.slice(0, 2)) >= 12)
    const slotsFailed = Boolean(error) && available.length === 0

    return (
        <div className="space-y-8">
            <div>
                <div className="flex flex-wrap items-end justify-between gap-3">
                    <h2 className="booking-title">Chọn ngày khám</h2>
                    <div className="flex items-center gap-2">
                        <label htmlFor="booking-other-date" className="text-label text-clinic-text-secondary">
                            Ngày khác
                        </label>
                        <div className="relative">
                            <div className="medpro-input flex items-center justify-between gap-2 tabular-nums pointer-events-none min-w-[148px]">
                                <span>{formatIsoToVnShort(appointmentDate)}</span>
                                <CalendarCheck size={16} weight="regular" className="text-clinic-text-muted shrink-0" />
                            </div>
                            <input
                                id="booking-other-date"
                                type="date"
                                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                min={UPCOMING_DATES[0].value}
                                value={appointmentDate || ''}
                                onClick={(e) => e.currentTarget.showPicker?.()}
                                onChange={(e) => onDateChange(e.target.value)}
                            />
                        </div>
                    </div>
                </div>

                <div className="mt-4 -mx-5 px-5 flex gap-2 overflow-x-auto no-scrollbar sm:mx-0 sm:px-0 md:grid md:grid-cols-7 md:overflow-visible" role="group" aria-label="Ngày khám trong 7 ngày tới">
                    {UPCOMING_DATES.map((item) => {
                        const isSelected = appointmentDate === item.value
                        return (
                            <button
                                type="button"
                                key={item.value}
                                aria-pressed={isSelected}
                                onClick={() => onDateChange(item.value)}
                                className="clinic-choice w-20 shrink-0 px-2 py-3 text-center md:w-full"
                            >
                                <span className="block text-caption text-clinic-text-muted">{item.weekday}</span>
                                <span className="block mt-0.5 text-heading text-clinic-text tabular-nums">{item.day}</span>
                                <span className="block text-caption text-clinic-text-muted tabular-nums">Tháng {item.month}</span>
                            </button>
                        )
                    })}
                </div>
            </div>

            {appointmentDate && (
                <div className="border-t border-clinic-border pt-6">
                    <div className="flex flex-wrap items-baseline justify-between gap-3">
                        <h3 className="booking-title">Chọn giờ khám</h3>
                        {!loading && available.length > 0 && (
                            <span className="text-caption text-clinic-text-muted tabular-nums">
                                Còn {available.length} giờ trống · mỗi lượt 30 phút
                            </span>
                        )}
                    </div>

                    {slotConflict && conflictApplies && (
                        <p role="alert" className="mt-4 clinic-callout clinic-callout-warning">
                            <Warning size={18} weight="regular" className="shrink-0 mt-0.5" />
                            <span>
                                Giờ <strong className="font-medium tabular-nums">{slotConflict.timeSlot}</strong> không đặt được vì trùng với một lịch hẹn khác. Bạn chọn giờ khác bên dưới.
                            </span>
                        </p>
                    )}

                    {error && !slotsFailed && !loading && (
                        <div role="alert" className="mt-4 clinic-callout clinic-callout-danger">
                            <WarningCircle size={18} weight="regular" className="shrink-0 mt-0.5" />
                            <span className="flex-1">{error}</span>
                            {onRetry && (
                                <button type="button" onClick={onRetry} className="shrink-0 text-label underline cursor-pointer">
                                    {retryLabel}
                                </button>
                            )}
                        </div>
                    )}

                    {loading ? (
                        <LoadingRegion label="Đang tải giờ trống" className="mt-5 space-y-5">
                            {[0, 1].map((group) => (
                                <div key={group}>
                                    <Skeleton className="h-4 w-40" />
                                    <div className="mt-3 grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
                                        {[0, 1, 2, 3, 4, 5].map((key) => (
                                            <Skeleton key={key} className="h-10 rounded-md" />
                                        ))}
                                    </div>
                                </div>
                            ))}
                        </LoadingRegion>
                    ) : slotsFailed ? (
                        <ErrorState
                            className="mt-5"
                            title="Chưa tải được giờ trống"
                            description={error}
                            onRetry={onRetry}
                            retryLabel={retryLabel}
                        />
                    ) : available.length === 0 ? (
                        <EmptyState
                            className="mt-5"
                            icon={CalendarX}
                            title="Bác sĩ đã kín lịch ngày này"
                            description="Bạn chọn một ngày khác ở phía trên."
                        />
                    ) : (
                        <div className="mt-5 space-y-6">
                            {morning.length > 0 && (
                                <SlotGroupSection
                                    period="Buổi sáng"
                                    timeRange="07:30 – 11:30"
                                    items={morning}
                                    selected={timeSlot}
                                    onChange={onSlotChange}
                                />
                            )}

                            {afternoon.length > 0 && (
                                <SlotGroupSection
                                    period="Buổi chiều"
                                    timeRange="13:30 – 17:00"
                                    items={afternoon}
                                    selected={timeSlot}
                                    onChange={onSlotChange}
                                />
                            )}
                        </div>
                    )}
                </div>
            )}
        </div>
    )
}

function SlotGroupSection({ period, timeRange, items, selected, onChange }) {
    return (
        <div>
            <p className="flex items-baseline gap-2">
                <span className="text-label text-clinic-text">{period}</span>
                <span className="text-caption text-clinic-text-muted tabular-nums">{timeRange}</span>
            </p>
            <div className="mt-3 grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2" role="group" aria-label={period}>
                {items.map((slot) => (
                    <button
                        type="button"
                        key={slot.value}
                        disabled={!slot.available}
                        aria-pressed={selected === slot.value}
                        onClick={() => onChange(slot.value)}
                        className="clinical-slot-btn min-h-10"
                    >
                        {slot.value}
                    </button>
                ))}
            </div>
        </div>
    )
}
