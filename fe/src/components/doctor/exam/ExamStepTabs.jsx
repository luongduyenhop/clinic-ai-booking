import { ClinicIcon } from '../../common/ClinicIcon'
import { EXAM_STEPS } from './examHelpers'

export default function ExamStepTabs({ step, locked, onChange, counts = {} }) {
    void counts

    return (
        <nav
            aria-label="Các bước khám"
            className="flex items-center gap-1 border-b border-clinic-border bg-clinic-bg-muted/70 px-3 pt-1.5 overflow-x-auto no-scrollbar"
        >
            {EXAM_STEPS.map((label, i) => {
                const n = i + 1
                const active = n === step
                const done = locked || n < step
                return (
                    <button
                        key={label}
                        type="button"
                        aria-current={active ? 'step' : undefined}
                        onClick={() => onChange(n)}
                        className={`relative flex items-center gap-2 h-9 px-3.5 rounded-t-[6px] text-xs font-semibold transition-colors cursor-pointer select-none whitespace-nowrap ${
                            active
                                ? 'bg-clinic-surface text-clinic-navy border-t border-x border-clinic-border -mb-px pb-px'
                                : 'text-clinic-text-secondary hover:text-clinic-navy hover:bg-clinic-surface/50'
                        }`}
                    >
                        <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${
                                active
                                    ? 'bg-clinic-navy text-clinic-surface'
                                    : done
                                      ? 'bg-clinic-success-bg text-clinic-success'
                                      : 'bg-clinic-border/70 text-clinic-text-secondary'
                            }`}
                        >
                            {done && !active ? <ClinicIcon name="Check" size={11} weight="bold" /> : n}
                        </span>
                        <span>{label}</span>
                    </button>
                )
            })}
        </nav>
    )
}
