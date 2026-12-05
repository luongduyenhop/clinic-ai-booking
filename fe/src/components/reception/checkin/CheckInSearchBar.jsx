import { Input, Button, Tag, Spin } from 'antd'
import {
    SearchOutlined,
    UserAddOutlined,
    PhoneOutlined,
    ThunderboltOutlined,
    CalendarOutlined,
} from '../../common/ClinicIcon'
import { getAppointmentStatusMeta } from '../../../utils/helpers/checkInHelpers'
import { formatDoctorName } from '../../../utils/doctorHelper'
import { onActivateKeyDown } from '../../../utils/helpers/a11yHelpers'

export default function CheckInSearchBar({
    searchKeyword,
    setSearchKeyword,
    isSearching,
    isSearchOpen,
    setIsSearchOpen,
    searchContainerRef,
    hasSearchResults,
    searchAppointmentResults,
    searchPatientResults,
    patientNotFoundForPhone,
    selectedPatient,
    isQuickWalkInOpen,
    setIsQuickWalkInOpen,
    openQuickWalkInWithSeed,
    setIsCreatePatientOpen,
    handleSelectAppointmentSearchResult,
    handleSelectPatient,
}) {
    return (
        <div className="medpro-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="relative flex-1 min-w-0 w-full sm:min-w-[260px]" ref={searchContainerRef}>
                    <Input
                        prefix={<SearchOutlined className="text-clinic-text-muted mr-1" />}
                        suffix={isSearching ? <Spin size="small" /> : null}
                        placeholder="Tìm theo SĐT, tên bệnh nhân, CCCD hoặc mã lịch hẹn (LK-...)..."
                        aria-label="Tìm theo SĐT, tên bệnh nhân, CCCD hoặc mã lịch hẹn"
                        value={searchKeyword}
                        onFocus={() => {
                            if (searchKeyword.trim().length > 0) {
                                setIsSearchOpen(true)
                            }
                        }}
                        onChange={(e) => {
                            setSearchKeyword(e.target.value)
                            setIsSearchOpen(e.target.value.trim().length > 0)
                        }}
                        className="rounded-[6px]"
                        allowClear
                    />

                    {isSearchOpen && hasSearchResults && searchKeyword.trim().length > 0 && (
                        <div className="absolute top-10 left-0 right-0 bg-clinic-surface border border-clinic-border rounded-[6px] z-30 p-2 max-h-80 overflow-y-auto space-y-2 shadow-sm">
                            {searchAppointmentResults.length > 0 && (
                                <div className="space-y-1">
                                    <div className="px-3 py-1 text-[11px] font-semibold text-clinic-navy bg-clinic-surface-tint rounded-[4px] flex justify-between items-center tabular-nums">
                                        <span className="flex items-center gap-1.5">
                                            <CalendarOutlined /> Lịch hẹn hôm nay ({searchAppointmentResults.length})
                                        </span>
                                        <span className="text-[11px] text-clinic-cta font-normal">Chọn để tiếp nhận</span>
                                    </div>
                                    {searchAppointmentResults.map((app) => {
                                        const statusMeta = getAppointmentStatusMeta(app)

                                        return (
                                            <div
                                                key={app.id}
                                                role="button"
                                                tabIndex={0}
                                                onClick={() => handleSelectAppointmentSearchResult(app, statusMeta)}
                                                onKeyDown={onActivateKeyDown(() => handleSelectAppointmentSearchResult(app, statusMeta))}
                                                className="p-2.5 rounded-[6px] hover:bg-clinic-surface-tint border border-clinic-border flex items-center justify-between cursor-pointer transition text-xs"
                                            >
                                                <div className="space-y-0.5">
                                                    <div className="font-semibold text-clinic-navy flex items-center gap-2 flex-wrap tabular-nums">
                                                        <span className="text-clinic-cta">{app.ma_lich_kham || `APT-${app.id}`}</span>
                                                        <span>·</span>
                                                        <span>{app.ten_benh_nhan}</span>
                                                        <Tag color={statusMeta.tagColor} className="text-[10px] mr-0 font-medium">
                                                            {statusMeta.label}
                                                        </Tag>
                                                    </div>
                                                    <div className="text-clinic-text-secondary text-[11px] flex items-center gap-2 flex-wrap tabular-nums">
                                                        <span>SĐT: <strong className="text-clinic-navy">{app.so_dien_thoai || 'N/A'}</strong></span>
                                                        <span>·</span>
                                                        <span>Giờ khám: <strong className="text-clinic-navy">{app.gio_kham || 'Theo ca'}</strong></span>
                                                        <span>·</span>
                                                        <span>
                                                            Khoa: <strong className="text-clinic-navy">{app.chuyen_khoa || 'Chưa gán khoa'}</strong>{' '}
                                                            {app.ten_bac_si ? `(${formatDoctorName(app.ten_bac_si)})` : ''}
                                                        </span>
                                                        {app.phong_kham && (
                                                            <>
                                                                <span>·</span>
                                                                <span>Phòng: <strong className="text-clinic-cta">{app.phong_kham}</strong></span>
                                                            </>
                                                        )}
                                                        {app.ticket_id && (
                                                            <>
                                                                <span>·</span>
                                                                <span className="text-clinic-success font-semibold">Vé #{app.ticket_id}</span>
                                                            </>
                                                        )}
                                                    </div>
                                                </div>
                                                <Button size="small" type={statusMeta.btnType} className={statusMeta.btnClass}>
                                                    {statusMeta.btnText}
                                                </Button>
                                            </div>
                                        )
                                    })}
                                </div>
                            )}

                            {searchPatientResults.length > 0 && (
                                <div className="space-y-1">
                                    <div className="px-3 py-1 text-[11px] font-semibold text-clinic-text-secondary bg-clinic-bg rounded-[4px] tabular-nums">
                                        Hồ sơ bệnh nhân ({searchPatientResults.length})
                                    </div>
                                    {searchPatientResults.map((p) => (
                                        <div
                                            key={p.id}
                                            role="button"
                                            tabIndex={0}
                                            onClick={() => handleSelectPatient(p)}
                                            onKeyDown={onActivateKeyDown(() => handleSelectPatient(p))}
                                            className="p-2.5 rounded-[6px] hover:bg-clinic-surface-tint border border-clinic-border flex items-center justify-between cursor-pointer transition text-xs"
                                        >
                                            <div>
                                                <div className="font-semibold text-clinic-navy flex items-center gap-2">
                                                    <span>{p.fullName || p.ho_ten}</span>
                                                    {p.isDuplicateSuspect && (
                                                        <Tag color="red" className="mr-0 text-[10px]">
                                                            Nghi vấn trùng
                                                        </Tag>
                                                    )}
                                                </div>
                                                <div className="text-clinic-text-secondary text-[11px] mt-0.5 tabular-nums">
                                                    Mã: <strong>{p.patientCode || p.ma_dinh_danh_y_te || `BN-${p.id}`}</strong> · SĐT:{' '}
                                                    <strong>{p.phone || p.so_dien_thoai}</strong> · CCCD: {p.identityCard || p.cccd_so || 'Chưa có'}
                                                </div>
                                            </div>
                                            <Button size="small" type="primary" className="medpro-btn-primary !h-7 !px-3 text-xs font-semibold">
                                                Chọn tiếp nhận
                                            </Button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:shrink-0">
                    {!selectedPatient && (
                        <button
                            type="button"
                            onClick={() =>
                                isQuickWalkInOpen
                                    ? setIsQuickWalkInOpen(false)
                                    : openQuickWalkInWithSeed(searchKeyword)
                            }
                            className="medpro-btn-outline min-h-9 h-9 px-3 text-xs"
                        >
                            <ThunderboltOutlined />
                            <span>{isQuickWalkInOpen ? 'Ẩn form vãng lai' : 'Tiếp nhận vãng lai'}</span>
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => setIsCreatePatientOpen(true)}
                        className="medpro-btn-primary min-h-9 h-9 px-3.5 text-xs"
                    >
                        <UserAddOutlined />
                        <span>Tạo hồ sơ mới</span>
                    </button>
                </div>
            </div>

            {isSearchOpen && patientNotFoundForPhone && searchKeyword.trim().length > 0 && (
                <div className="p-3 rounded-[6px] bg-clinic-surface-tint border border-clinic-info-border text-clinic-navy flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2">
                        <PhoneOutlined className="text-clinic-cta" />
                        <span className="tabular-nums">
                            Số điện thoại <strong>{searchKeyword}</strong> chưa có hồ sơ bệnh nhân.
                        </span>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            className="medpro-btn-primary h-7 px-3 text-xs"
                            onClick={() => openQuickWalkInWithSeed(searchKeyword)}
                        >
                            Cấp số vãng lai (điền sẵn SĐT)
                        </button>
                        <button
                            type="button"
                            className="medpro-btn-outline h-7 px-3 text-xs"
                            onClick={() => setIsCreatePatientOpen(true)}
                        >
                            Lập hồ sơ đầy đủ
                        </button>
                    </div>
                </div>
            )}
        </div>
    )
}
