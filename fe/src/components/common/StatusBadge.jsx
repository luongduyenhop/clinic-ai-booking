import { STATUS_LABEL_MAP } from './ClinicIcon'

const STATUS_TONE = {
    active: 'success',
    pending: 'warning',
    cancelled: 'danger',
    completed: 'info',
}

export default function StatusBadge({ status, text }) {
    const normalized = String(status || '').trim()
    const displayText = text || STATUS_LABEL_MAP[normalized] || normalized
    const tone = STATUS_TONE[status] || 'neutral'

    return (
        <span className={`status-badge status-badge-${tone}`}>
            <span className="status-dot" />
            <span>{displayText}</span>
        </span>
    )
}
