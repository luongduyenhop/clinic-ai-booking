import { Check } from '../../common/ClinicIcon'

const BOOKING_STEP_LABELS = ['Bác sĩ', 'Ngày giờ', 'Thông tin người khám']

export default function BookingStepper({ currentStep }) {
    return (
        <ol className="grid grid-cols-3 gap-2 sm:gap-3" aria-label="Tiến trình đặt lịch">
            {BOOKING_STEP_LABELS.map((label, index) => {
                const step = index + 1
                const done = step < currentStep
                const active = step === currentStep
                const markerClass = active
                    ? 'bg-clinic-accent text-clinic-on-chrome border-clinic-accent'
                    : done
                      ? 'bg-clinic-accent-subtle text-clinic-accent-hover border-clinic-info-border'
                      : 'bg-clinic-surface text-clinic-text-muted border-clinic-border-strong'
                const labelClass = active
                    ? 'text-clinic-text font-medium'
                    : done
                      ? 'text-clinic-text-secondary'
                      : 'text-clinic-text-muted'

                return (
                    <li
                        key={label}
                        aria-current={active ? 'step' : undefined}
                        className={`flex flex-col sm:flex-row items-center gap-2 pt-3 border-t-2 ${
                            active || done ? 'border-clinic-accent' : 'border-clinic-border'
                        }`}
                    >
                        <span
                            className={`w-6 h-6 shrink-0 rounded-full border flex items-center justify-center text-caption font-medium tabular-nums ${markerClass}`}
                        >
                            {done ? <Check size={14} weight="regular" /> : step}
                        </span>
                        <span className={`text-caption sm:text-label text-center sm:text-left ${labelClass}`}>
                            {label}
                        </span>
                    </li>
                )
            })}
        </ol>
    )
}
