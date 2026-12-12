import { useSelector } from 'react-redux'
import { Spin } from 'antd'

export default function Loading({ forceVisible = false }) {
    const loadingCount = useSelector((state) => state.app.ui.loadingCount)

    if (!forceVisible && loadingCount <= 0) return null

    return (
        <>
            <div
                aria-hidden="true"
                className="fixed top-0 left-0 right-0 z-50 h-1 overflow-hidden bg-clinic-accent-subtle pointer-events-none"
            >
                <div className="h-full w-1/3 bg-clinic-accent clinic-route-bar-indicator" />
            </div>
            <div
                role="status"
                aria-live="polite"
                className="fixed inset-0 z-50 flex items-center justify-center bg-clinic-canvas/60 cursor-progress animate-[clinic-fade-in_160ms_ease-out_120ms_both]"
            >
                <div className="flex items-center gap-3 rounded-lg border border-clinic-border bg-clinic-surface px-4 py-3 shadow-overlay">
                    <Spin size="small" />
                    <span className="text-body text-clinic-text-secondary">
                        Đang tải dữ liệu...
                    </span>
                </div>
            </div>
        </>
    )
}
