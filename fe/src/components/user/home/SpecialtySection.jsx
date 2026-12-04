import { Link } from 'react-router-dom'
import { useMedicalCatalog } from '../../../services/user/MedicalCatalogService'
import { buildQuickBookingPath, formatSpecialtyFeeRange } from '../../../utils/helpers/quickBookingHelpers'
import { ErrorState, LoadingRegion, Skeleton } from '../../common/ClinicStates'
import { reloadPage } from '../../../utils/helpers/reloadPage'

function SpecialtyBookLink({ specialtyId }) {
    return (
        <Link
            to={buildQuickBookingPath({ specialtyId })}
            className="text-label text-clinic-accent hover:text-clinic-accent-hover hover:underline"
        >
            Đặt lịch
        </Link>
    )
}

function SpecialtyFeeCell({ feeLabel, inline = false }) {
    return (
        <div className={inline ? 'flex items-baseline gap-2' : ''}>
            <span className="font-medium text-clinic-text tabular-nums">{feeLabel}</span>
            <span className={`text-caption text-clinic-text-muted ${inline ? '' : 'block mt-0.5'}`}>
                mỗi lượt 30 phút
            </span>
        </div>
    )
}

export default function SpecialtySection() {
    const { specialties, doctors, loading, error } = useMedicalCatalog()

    const resolveSpecialtyFeeLabel = (specialty) => {
        const matchedDoctors = doctors.filter((doc) => doc.specialtyId === specialty.id)
        return formatSpecialtyFeeRange(matchedDoctors, specialty.fee)
    }

    return (
        <section id="chuyen-khoa" className="bg-clinic-surface py-12 sm:py-16 scroll-mt-20 border-b border-clinic-border">
            <div className="public-container">
                <div className="flex flex-wrap items-end justify-between gap-4">
                    <div className="max-w-2xl">
                        <h2 className="text-title text-clinic-text">Chuyên khoa và giá khám</h2>
                        <p className="mt-1 text-body text-clinic-text-secondary">
                            Giá dưới đây là phí khám với bác sĩ. Nếu cần xét nghiệm hay thủ thuật, phòng khám báo giá trước khi làm.
                        </p>
                    </div>
                    <p className="text-caption text-clinic-text-muted tabular-nums">
                        Thứ 2 – Thứ 7 · 07:30 – 11:30 · 13:30 – 17:30
                    </p>
                </div>

                {loading && (
                    <LoadingRegion label="Đang tải danh sách chuyên khoa" className="mt-6 medpro-card divide-y divide-clinic-border">
                        {[0, 1, 2, 3, 4].map((key) => (
                            <div key={key} className="flex items-center gap-6 px-4 py-4">
                                <Skeleton className="h-4 w-32" />
                                <Skeleton className="h-3 flex-1" />
                                <Skeleton className="h-4 w-20" />
                            </div>
                        ))}
                    </LoadingRegion>
                )}

                {!loading && error && (
                    <ErrorState
                        className="mt-6"
                        title="Chưa tải được danh sách chuyên khoa"
                        description={error}
                        onRetry={reloadPage}
                    />
                )}

                {!loading && !error && specialties.length > 0 && (
                    <>
                        <div className="hidden md:block mt-6 medpro-card overflow-hidden">
                            <table className="medpro-table">
                                <thead>
                                    <tr>
                                        <th>Chuyên khoa</th>
                                        <th>Khám và điều trị</th>
                                        <th>Phòng</th>
                                        <th>Giá khám niêm yết</th>
                                        <th className="text-right">
                                            <span className="sr-only">Đặt lịch</span>
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {specialties.map((item) => (
                                        <tr key={item.id} className="align-top">
                                            <td className="font-medium text-clinic-text whitespace-nowrap">{item.name}</td>
                                            <td className="max-w-md text-clinic-text-secondary">
                                                {item.services || item.description}
                                            </td>
                                            <td className="whitespace-nowrap tabular-nums text-clinic-text-secondary">{item.room}</td>
                                            <td className="whitespace-nowrap">
                                                <SpecialtyFeeCell feeLabel={resolveSpecialtyFeeLabel(item)} />
                                            </td>
                                            <td className="text-right whitespace-nowrap">
                                                <SpecialtyBookLink specialtyId={item.id} />
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        <ul className="md:hidden mt-5 divide-y divide-clinic-border border-y border-clinic-border">
                            {specialties.map((item) => (
                                <li key={item.id} className="py-4">
                                    <div className="flex items-baseline justify-between gap-3">
                                        <h3 className="text-subheading text-clinic-text">{item.name}</h3>
                                        <span className="text-caption text-clinic-text-muted tabular-nums">{item.room}</span>
                                    </div>
                                    <p className="mt-1 text-body text-clinic-text-secondary">
                                        {item.services || item.description}
                                    </p>
                                    <div className="mt-3 flex items-center justify-between gap-3 text-body">
                                        <SpecialtyFeeCell feeLabel={resolveSpecialtyFeeLabel(item)} inline />
                                        <SpecialtyBookLink specialtyId={item.id} />
                                    </div>
                                </li>
                            ))}
                        </ul>
                    </>
                )}
            </div>
        </section>
    )
}
