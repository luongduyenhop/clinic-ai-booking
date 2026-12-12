import { Link } from 'react-router-dom'
import { CLINIC_BRAND } from '../../../utils/constants/clinicBrand'

const CLINIC_FACTS = [
    {
        title: 'Gợi ý chuyên khoa theo triệu chứng',
        detail: 'Trả lời vài câu hỏi để biết nên khám khoa nào. Nếu có dấu hiệu nguy hiểm, trang sẽ nhắc bạn gọi 115 ngay.',
    },
    {
        title: 'Giữ chỗ khi bạn xác nhận lịch',
        detail: 'Giờ khám được giữ cho bạn ngay sau khi đặt, đến quầy lễ tân chỉ cần đọc mã hẹn.',
    },
    {
        title: 'Xét nghiệm và đơn thuốc tại chỗ',
        detail: 'Xét nghiệm máu, siêu âm, nội soi làm ngay tại phòng khám. Đơn thuốc điện tử được ký số.',
    },
    {
        title: 'Hồ sơ cho cả gia đình',
        detail: 'Xem lại kết quả khám, đơn thuốc, hóa đơn và lịch tái khám của bạn và người thân ở một nơi.',
    },
]

export default function ClinicIntroSection() {
    return (
        <section id="gioi-thieu" className="bg-clinic-surface py-12 sm:py-16 scroll-mt-20 border-b border-clinic-border">
            <div className="public-container grid lg:grid-cols-[0.95fr_1.1fr] gap-8 lg:gap-12 items-start">
                <figure>
                    <picture className="block rounded-lg overflow-hidden border border-clinic-border bg-clinic-surface-subtle">
                        <source srcSet="/images/clinic-consultation.webp" type="image/webp" />
                        <img
                            src="/images/clinic-consultation.jpg"
                            width={1376}
                            height={768}
                            loading="lazy"
                            alt={`Bác sĩ tư vấn cho người bệnh tại ${CLINIC_BRAND.fullName}`}
                            className="w-full h-64 sm:h-80 object-cover"
                        />
                    </picture>
                    <figcaption className="mt-2 text-caption text-clinic-text-muted">
                        Phòng tư vấn ngoại trú, cạnh khu xét nghiệm và chẩn đoán hình ảnh.
                    </figcaption>
                </figure>

                <div>
                    <h2 className="text-title text-clinic-text">Về {CLINIC_BRAND.fullName}</h2>
                    <p className="mt-4 max-w-prose text-body-lg text-clinic-text-secondary">
                        Phòng khám tại {CLINIC_BRAND.shortAddress}, khám ngoại trú, tầm soát sức khỏe định kỳ và theo dõi bệnh mạn tính cho người lớn và gia đình.
                    </p>
                    <p className="mt-3 max-w-prose text-body-lg text-clinic-text-secondary">
                        Bác sĩ đọc trước phần mô tả triệu chứng bạn gửi khi đặt lịch, nên thời gian trong phòng khám dành cho việc giải thích kết quả và hướng điều trị.
                    </p>

                    <dl className="mt-8 pt-6 border-t border-clinic-border grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-6">
                        {CLINIC_FACTS.map((item) => (
                            <div key={item.title}>
                                <dt className="text-subheading text-clinic-text">{item.title}</dt>
                                <dd className="mt-1 text-body text-clinic-text-secondary">{item.detail}</dd>
                            </div>
                        ))}
                    </dl>

                    <Link
                        to="/khao-sat-trieu-chung"
                        className="mt-8 inline-flex text-label text-clinic-accent hover:text-clinic-accent-hover hover:underline"
                    >
                        Thử gợi ý chuyên khoa theo triệu chứng
                    </Link>
                </div>
            </div>
        </section>
    )
}
