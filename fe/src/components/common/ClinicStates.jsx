import { WarningCircle } from './ClinicIcon'

export function Skeleton({ className = '' }) {
    return <span aria-hidden="true" className={`clinic-skeleton ${className}`} />
}

export function LoadingRegion({ label, className = '', children }) {
    return (
        <div role="status" aria-live="polite" className={`clinic-skeleton-group ${className}`}>
            <span className="sr-only">{label}</span>
            {children}
        </div>
    )
}

export function EmptyState({ icon: Icon, title, description, actions, className = '' }) {
    return (
        <div className={`clinic-state ${className}`}>
            {Icon && <Icon size={24} weight="regular" className="text-clinic-text-muted" />}
            <p className="text-subheading text-clinic-text">{title}</p>
            {description && <p className="max-w-md text-body text-clinic-text-secondary">{description}</p>}
            {actions && <div className="mt-2 flex flex-wrap justify-center gap-2">{actions}</div>}
        </div>
    )
}

export function ErrorState({
    title = 'Chưa tải được dữ liệu',
    description,
    onRetry,
    retryLabel = 'Thử lại',
    className = '',
}) {
    return (
        <div role="alert" className={`clinic-state clinic-state-error ${className}`}>
            <WarningCircle size={24} weight="regular" className="text-clinic-danger" />
            <p className="text-subheading text-clinic-text">{title}</p>
            {description && <p className="max-w-md text-body text-clinic-text-secondary">{description}</p>}
            {onRetry && (
                <button type="button" onClick={onRetry} className="medpro-btn-secondary mt-2">
                    {retryLabel}
                </button>
            )}
        </div>
    )
}
