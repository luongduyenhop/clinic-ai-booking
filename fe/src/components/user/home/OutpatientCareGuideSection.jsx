import { CLINIC_BRAND } from '../../../utils/constants/clinicBrand'

const PATIENT_JOURNEY_STEPS = [
    {
        step: '1',
        title: 'Đặt lịch hoặc hỏi gợi ý chuyên khoa',
        description: 'Chọn bác sĩ và giờ còn trống. Chưa rõ khoa nào thì mô tả triệu chứng để được gợi ý.',
    },
    {
        step: '2',
        title: 'Đến quầy lễ tân tầng 1',
        description: 'Đến trước giờ hẹn 15 phút, đọc mã hẹn để lễ tân xác nhận và chỉ phòng khám.',
    },
    {
        step: '3',
        title: 'Khám và làm cận lâm sàng',
        description: 'Bác sĩ khám trực tiếp. Xét nghiệm máu, siêu âm hay nội soi nếu cần đều làm tại chỗ.',
    },
    {
        step: '4',
        title: 'Nhận đơn thuốc và thanh toán',
        description: 'Trả bằng tiền mặt, thẻ hoặc chuyển khoản QR. Đơn thuốc và kết quả được lưu trong hồ sơ của bạn.',
    },
]

const GUIDE_SECTIONS = [
    {
        title: 'Giấy tờ cần mang',
        items: [
            'Căn cước công dân gắn chip hoặc tài khoản VNeID mức 2.',
            'Đơn thuốc đang dùng và kết quả xét nghiệm, siêu âm, phim chụp trong 6 tháng gần nhất.',
        ],
    },
    {
        title: 'Nếu cần lấy máu hoặc nội soi',
        items: [
            'Nhịn ăn ít nhất 8 tiếng, chỉ uống nước lọc. Không uống sữa, cà phê, nước ngọt khi xét nghiệm đường huyết, mỡ máu hoặc siêu âm bụng.',
            'Không uống rượu bia hay chất kích thích trong 24 tiếng trước khi lấy mẫu.',
            'Báo điều dưỡng nếu bạn đang mang thai, nghi có thai hoặc từng dị ứng thuốc.',
        ],
    },
]

function GuideChecklistBlock({ title, items, hasBottomBorder }) {
    return (
        <div className={hasBottomBorder ? 'pb-6 border-b border-clinic-border' : ''}>
            <h3 className="text-heading text-clinic-text">{title}</h3>
            <ul className="mt-3 space-y-2 text-body text-clinic-text-secondary">
                {items.map((text) => (
                    <li key={text} className="flex items-start gap-3">
                        <span className="mt-2.5 w-1 h-1 rounded-full bg-clinic-text-muted shrink-0" aria-hidden="true" />
                        <span>{text}</span>
                    </li>
                ))}
            </ul>
        </div>
    )
}

export default function OutpatientCareGuideSection() {
    return (
        <section id="huong-dan-kham" className="bg-clinic-canvas py-12 sm:py-16 scroll-mt-20">
            <div className="public-container">
                <h2 className="text-title text-clinic-text">Quy trình khám và chuẩn bị trước khi đến</h2>

                <div className="mt-6 grid lg:grid-cols-[0.95fr_1.05fr] gap-8 lg:gap-12 items-start">
                    <div className="medpro-card p-5 sm:p-6">
                        <h3 className="text-heading text-clinic-text">Khám tại {CLINIC_BRAND.fullName} gồm 4 bước</h3>

                        <ol className="mt-2 divide-y divide-clinic-border">
                            {PATIENT_JOURNEY_STEPS.map((item) => (
                                <li key={item.step} className="py-4 flex items-start gap-3">
                                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-sm bg-clinic-surface-subtle text-label text-clinic-text-secondary tabular-nums">
                                        {item.step}
                                    </span>
                                    <div>
                                        <p className="text-subheading text-clinic-text">{item.title}</p>
                                        <p className="mt-1 text-body text-clinic-text-secondary">{item.description}</p>
                                    </div>
                                </li>
                            ))}
                        </ol>

                        <dl className="pt-4 border-t border-clinic-border space-y-2 text-body">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <dt className="text-clinic-text-secondary">Giờ khám, thứ 2 đến thứ 7</dt>
                                <dd className="font-medium text-clinic-text tabular-nums">07:30 – 11:30 · 13:30 – 17:30</dd>
                            </div>
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <dt className="text-clinic-text-secondary">Lấy máu buổi sáng từ</dt>
                                <dd className="font-medium text-clinic-text tabular-nums">07:30</dd>
                            </div>
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <dt className="text-clinic-text-secondary">Tổng đài</dt>
                                <dd className="font-medium text-clinic-text tabular-nums">
                                    <a href={CLINIC_BRAND.hotlineHref} className="hover:text-clinic-accent">{CLINIC_BRAND.hotline}</a>
                                </dd>
                            </div>
                        </dl>
                    </div>

                    <div className="space-y-6 lg:pt-6">
                        {GUIDE_SECTIONS.map((section, index) => (
                            <GuideChecklistBlock
                                key={section.title}
                                title={section.title}
                                items={section.items}
                                hasBottomBorder={index < GUIDE_SECTIONS.length - 1}
                            />
                        ))}
                    </div>
                </div>
            </div>
        </section>
    )
}
