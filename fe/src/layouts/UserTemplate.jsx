import { Link, Outlet } from 'react-router-dom'
import UserHeader from '../components/user/UserHeader'
import { LockKey } from '../components/common/ClinicIcon'

const CURRENT_YEAR = new Date().getFullYear()

export default function UserTemplate() {
    return (
        <div className="min-h-screen min-h-[100dvh] flex flex-col bg-clinic-surface text-clinic-text">
            <UserHeader />

            <main className="flex-1">
                <Outlet />
            </main>

            <footer className="bg-clinic-chrome-dark text-clinic-on-chrome-muted py-12 text-body">
                <div className="public-container grid sm:grid-cols-2 lg:grid-cols-4 gap-8">
                    <div className="lg:col-span-2">
                        <p className="text-heading text-clinic-on-chrome">Clinic-AI</p>
                        <p className="mt-3 max-w-md">
                            Phòng khám đa khoa ngoại trú. Đặt lịch theo giờ, gợi ý chuyên khoa theo triệu chứng, lưu hồ sơ khám điện tử.
                        </p>
                        <p className="mt-4 text-caption text-clinic-on-chrome-subtle">
                            Khu Công nghệ cao, TP. Thủ Đức, TP. Hồ Chí Minh
                        </p>
                    </div>

                    <div>
                        <h2 className="text-label text-clinic-on-chrome">Giờ làm việc và liên hệ</h2>
                        <div className="mt-4 grid gap-2">
                            <a href="tel:19006868" className="hover:text-clinic-on-chrome transition-colors tabular-nums">
                                Tổng đài 1900 6868
                            </a>
                            <a href="mailto:hotro@clinic-ai.vn" className="hover:text-clinic-on-chrome transition-colors">
                                hotro@clinic-ai.vn
                            </a>
                            <span className="tabular-nums">Sáng 07:30 – 11:30, thứ 2 – thứ 7</span>
                            <span className="tabular-nums">Chiều 13:30 – 17:30, thứ 2 – thứ 7</span>
                        </div>
                    </div>

                    <div>
                        <h2 className="text-label text-clinic-on-chrome">Liên kết</h2>
                        <div className="mt-4 grid gap-2">
                            <Link to="/dat-lich" className="hover:text-clinic-on-chrome transition-colors">Đặt lịch khám</Link>
                            <Link to="/khao-sat-trieu-chung" className="hover:text-clinic-on-chrome transition-colors">Gợi ý chuyên khoa</Link>
                            <a href="/#gioi-thieu" className="hover:text-clinic-on-chrome transition-colors">Giới thiệu phòng khám</a>
                            <a href="/#huong-dan-kham" className="hover:text-clinic-on-chrome transition-colors">Hướng dẫn khám</a>
                            <Link to="/staff/login" className="mt-2 inline-flex items-center gap-1.5 text-clinic-on-chrome hover:underline">
                                <LockKey size={16} weight="regular" />
                                <span>Đăng nhập nhân viên</span>
                            </Link>
                            <Link to="/admin" className="hover:text-clinic-on-chrome transition-colors">Cổng quản trị</Link>
                            <Link to="/doctor" className="hover:text-clinic-on-chrome transition-colors">Cổng bác sĩ</Link>
                            <Link to="/reception/dashboard" className="hover:text-clinic-on-chrome transition-colors">Cổng lễ tân</Link>
                        </div>
                    </div>
                </div>
                <div className="public-container mt-10 pt-6 border-t border-[color:var(--clinic-nav-divider)] text-caption flex flex-col md:flex-row justify-between gap-2">
                    <p>© {CURRENT_YEAR} Clinic-AI.</p>
                    <p>Gợi ý chuyên khoa chỉ để tham khảo, không thay cho chẩn đoán của bác sĩ.</p>
                </div>
            </footer>
        </div>
    )
}
