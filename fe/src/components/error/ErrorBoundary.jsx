import { Component } from 'react'
import { WarningCircle } from '../common/ClinicIcon'

export default class ErrorBoundary extends Component {
    constructor(props) {
        super(props)
        this.state = { hasError: false, error: null }
    }

    static getDerivedStateFromError(error) {
        return { hasError: true, error }
    }

    componentDidCatch(error, errorInfo) {
        console.error('ErrorBoundary caught an error:', error, errorInfo)
    }

    handleReload = () => {
        window.location.reload()
    }

    render() {
        if (this.state.hasError) {
            return (
                <div className="min-h-screen flex items-center justify-center bg-clinic-canvas p-6">
                    <div className="max-w-md w-full medpro-card p-8 text-center">
                        <div className="w-12 h-12 bg-clinic-danger-bg border border-clinic-danger-border text-clinic-danger rounded-lg flex items-center justify-center mx-auto mb-4">
                            <WarningCircle size={24} weight="fill" />
                        </div>
                        <h2 className="text-heading text-clinic-text mb-2">Đã xảy ra sự cố hiển thị</h2>
                        <p className="text-body text-clinic-text-secondary mb-6">
                            Hệ thống gặp lỗi ngoài dự kiến. Bạn có thể tải lại trang hoặc quay về trang chủ.
                        </p>
                        <div className="flex flex-col sm:flex-row gap-2.5 justify-center">
                            <button
                                type="button"
                                onClick={this.handleReload}
                                className="medpro-btn-primary px-5 min-h-10 cursor-pointer"
                            >
                                Tải lại trang
                            </button>
                            <a href="/" className="medpro-btn-secondary px-5 min-h-10">
                                Về trang chủ
                            </a>
                        </div>
                    </div>
                </div>
            )
        }

        return this.props.children
    }
}
