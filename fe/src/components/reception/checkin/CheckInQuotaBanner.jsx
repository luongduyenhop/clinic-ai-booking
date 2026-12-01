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
            className={`p-4 rounded-[6px] border flex items-start gap-3 text-xs leading-relaxed ${
                isOverQuota
                    ? 'bg-clinic-danger-bg border-clinic-danger-border text-clinic-danger'
                    : 'bg-clinic-warning-bg border-clinic-warning-border text-clinic-warning'
            }`}
        >
            <AlertOutlined
                className={`text-base shrink-0 mt-0.5 ${isOverQuota ? 'text-clinic-danger' : 'text-clinic-warning'}`}
            />
            <div className="flex-1">
                <div className="font-bold text-sm tabular-nums">
                    {isOverQuota
                        ? `HẠN NGẠCH TIẾP ĐÓN TRONG NGÀY ĐÃ ĐẠT NGƯỠNG (${todayCheckInCount}/${maxDailyQuota} lượt - ${quotaPercent}%)`
                        : `CẢNH BÁO CÔNG SUẤT TIẾP ĐÓN GẦN ĐẦY (${todayCheckInCount}/${maxDailyQuota} lượt - ${quotaPercent}%)`}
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
            <div className="w-24 shrink-0 bg-clinic-surface p-2 rounded-[6px] border border-clinic-border text-center font-mono font-bold tabular-nums">
                <div className="text-[10px] text-clinic-text-secondary">Tiếp nhận</div>
                <div className={`text-base ${isOverQuota ? 'text-clinic-danger' : 'text-clinic-warning'}`}>
                    {todayCheckInCount}/{maxDailyQuota}
                </div>
            </div>
        </div>
    )
}
