import { AlertOutlined } from '../../common/ClinicIcon'

export default function CheckInQuotaBanner({
    isNearQuota,
    isOverQuota,
    todayCheckInCount,
    maxDailyQuota,
    quotaPercent,
}) {
    if (!isNearQuota && !isOverQuota) return null

    return (
        <div
            className={`p-4 rounded-md border flex items-start gap-3 text-body leading-relaxed ${
                isOverQuota
                    ? 'bg-clinic-danger-bg border-clinic-danger-border text-clinic-danger'
                    : 'bg-clinic-warning-bg border-clinic-warning-border text-clinic-warning'
            }`}
        >
            <AlertOutlined
                className={`text-base shrink-0 mt-0.5 ${isOverQuota ? 'text-clinic-danger' : 'text-clinic-warning'}`}
            />
            <div className="flex-1">
                <div className="text-subheading tabular-nums">
                    {isOverQuota
                        ? `Hạn ngạch tiếp đón trong ngày đã đạt ngưỡng (${todayCheckInCount}/${maxDailyQuota} lượt - ${quotaPercent}%)`
                        : `Cảnh báo công suất tiếp đón gần đầy (${todayCheckInCount}/${maxDailyQuota} lượt - ${quotaPercent}%)`}
                </div>
                <div className="mt-1">
                    {isOverQuota ? (
                        <span>
                            Công suất tiếp đón hôm nay đã đạt ngưỡng quy định. Bệnh nhân cấp cứu, tái khám chỉ định vẫn được tiếp nhận bình thường.
                        </span>
                    ) : (
                        <span>
                            Phòng khám đang tiến gần hạn ngạch tiếp nhận trong ngày ({quotaPercent}%). Lễ tân vui lòng chủ động thông báo cho người bệnh về thời gian chờ.
                        </span>
                    )}
                </div>
            </div>
            <div className="w-24 shrink-0 bg-clinic-surface p-2 rounded-md border border-clinic-border text-center font-mono tabular-nums">
                <div className="text-caption font-medium text-clinic-text-secondary">Tiếp nhận</div>
                <div className={`text-subheading ${isOverQuota ? 'text-clinic-danger' : 'text-clinic-warning'}`}>
                    {todayCheckInCount}/{maxDailyQuota}
                </div>
            </div>
        </div>
    )
}
