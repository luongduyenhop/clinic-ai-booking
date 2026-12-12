import { ClinicIcon } from '../../common/ClinicIcon'
import { EXAM_STEPS } from './examHelpers'

export default function ExamStepTabs({ step, locked, onChange, counts = {} }) {
    const stepBadges = [
        null,
        counts.cls > 0 ? String(counts.cls) : null,
        counts.diagnosis > 0 ? String(counts.diagnosis) : null,
        counts.rx > 0 ? String(counts.rx) : null,
    ]

    return (
        <nav
            aria-label="Các bước khám"
            className="flex items-center gap-1 border-b border-clinic-border bg-clinic-surface px-4 overflow-x-auto no-scrollbar"
        >
            {EXAM_STEPS.map((label, i) => {
                const n = i + 1
                const active = n === step
                const done = locked || n < step
                const badge = stepBadges[i]
                return (
                    <button
                        key={label}
                        type="button"
                        aria-current={active ? 'step' : undefined}
                        onClick={() => onChange(n)}
                        className={`relative flex items-center gap-1.5 h-10 px-3 text-caption transition-colors cursor-pointer select-none whitespace-nowrap border-b-2 ${
                            active
                                ? 'border-clinic-accent text-clinic-navy font-semibold'
                                : 'border-transparent text-clinic-text-secondary hover:text-clinic-navy font-medium'
                        }`}
                    >
                        <span
                            className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full text-caption font-semibold tabular-nums ${
                                active
                                    ? 'bg-clinic-navy text-clinic-surface'
                                    : done
                                      ? 'bg-clinic-success-bg text-clinic-success'
                                      : 'bg-clinic-bg-muted text-clinic-text-secondary'
                            }`}
                        >
                            {done && !active ? <ClinicIcon name="Check" size={10} weight="bold" /> : n}
                        </span>
                        <span>{label}</span>
                        {badge && (
                            <span
                                className={`text-caption font-semibold px-1.5 rounded-sm shrink-0 tabular-nums ${
                                    active
                                        ? 'bg-clinic-accent-subtle text-clinic-accent'
                                        : 'bg-clinic-bg-muted text-clinic-text-secondary'
                                }`}
                            >
                                {badge}
                            </span>
                        )}
                    </button>
                )
            })}
        </nav>
    )
}
