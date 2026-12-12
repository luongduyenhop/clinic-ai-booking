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
                        className="rounded-md"
                        allowClear
                    />

                    {isSearchOpen && hasSearchResults && searchKeyword.trim().length > 0 && (
                        <div className="absolute top-10 left-0 right-0 bg-clinic-surface border border-clinic-border rounded-md z-30 p-2 max-h-80 overflow-y-auto space-y-2 shadow-sm">
                            {searchAppointmentResults.length > 0 && (
                                <div className="space-y-1">
                                    <div className="px-3 py-1 text-caption font-medium text-clinic-text bg-clinic-surface-tint rounded-sm flex justify-between items-center tabular-nums">
                                        <span className="flex items-center gap-1.5">
                                            <CalendarOutlined /> Lịch hẹn hôm nay ({searchAppointmentResults.length})
                                        </span>
                                        <span className="text-caption text-clinic-accent font-normal">Chọn để tiếp nhận</span>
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
                                                className="p-2.5 rounded-md hover:bg-clinic-surface-tint border border-clinic-border flex items-center justify-between cursor-pointer transition text-body"
                                            >
                                                <div className="space-y-0.5">
                                                    <div className="font-medium text-clinic-text flex items-center gap-2 flex-wrap tabular-nums">
                                                        <span className="text-clinic-accent">{app.ma_lich_kham || `APT-${app.id}`}</span>
                                                        <span>·</span>
                                                        <span>{app.ten_benh_nhan}</span>
                                                        <Tag color={statusMeta.tagColor} className="text-caption mr-0 font-medium">
                                                            {statusMeta.label}
                                                        </Tag>
                                                    </div>
                                                    <div className="text-clinic-text-secondary text-caption flex items-center gap-2 flex-wrap tabular-nums">
                                                        <span>SĐT: <strong className="font-medium text-clinic-text">{app.so_dien_thoai || 'N/A'}</strong></span>
                                                        <span>·</span>
                                                        <span>Giờ khám: <strong className="font-medium text-clinic-text">{app.gio_kham || 'Theo ca'}</strong></span>
                                                        <span>·</span>
                                                        <span>
                                                            Khoa: <strong className="font-medium text-clinic-text">{app.chuyen_khoa || 'Chưa gán khoa'}</strong>{' '}
                                                            {app.ten_bac_si ? `(${formatDoctorName(app.ten_bac_si)})` : ''}
                                                        </span>
                                                        {app.phong_kham && (
                                                            <>
                                                                <span>·</span>
                                                                <span>Phòng: <strong className="font-medium text-clinic-accent">{app.phong_kham}</strong></span>
                                                            </>
                                                        )}
                                                        {app.ticket_id && (
                                                            <>
                                                                <span>·</span>
                                                                <span className="text-clinic-success font-medium">Vé #{app.ticket_id}</span>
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
                                    <div className="px-3 py-1 text-caption font-medium text-clinic-text-secondary bg-clinic-bg rounded-sm tabular-nums">
                                        Hồ sơ bệnh nhân ({searchPatientResults.length})
                                    </div>
                                    {searchPatientResults.map((p) => (
                                        <div
                                            key={p.id}
                                            role="button"
                                            tabIndex={0}
                                            onClick={() => handleSelectPatient(p)}
                                            onKeyDown={onActivateKeyDown(() => handleSelectPatient(p))}
                                            className="p-2.5 rounded-md hover:bg-clinic-surface-tint border border-clinic-border flex items-center justify-between cursor-pointer transition text-body"
                                        >
                                            <div>
                                                <div className="font-medium text-clinic-text flex items-center gap-2">
                                                    <span>{p.fullName || p.ho_ten}</span>
                                                    {p.isDuplicateSuspect && (
                                                        <Tag color="red" className="mr-0 text-caption">
                                                            Nghi vấn trùng
                                                        </Tag>
                                                    )}
                                                </div>
                                                <div className="text-clinic-text-secondary text-caption mt-0.5 tabular-nums">
                                                    Mã: <strong className="font-medium">{p.patientCode || p.ma_dinh_danh_y_te || `BN-${p.id}`}</strong> · SĐT:{' '}
                                                    <strong className="font-medium">{p.phone || p.so_dien_thoai}</strong> · CCCD: {p.identityCard || p.cccd_so || 'Chưa có'}
                                                </div>
                                            </div>
                                            <Button size="small" type="primary" className="medpro-btn-primary !min-h-8 !px-3 text-label">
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
                            className="medpro-btn-outline min-h-9 px-3 text-label"
                        >
                            <ThunderboltOutlined />
                            <span>{isQuickWalkInOpen ? 'Ẩn form vãng lai' : 'Tiếp nhận vãng lai'}</span>
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => setIsCreatePatientOpen(true)}
                        className="medpro-btn-primary min-h-9 px-3.5 text-label"
                    >
                        <UserAddOutlined />
                        <span>Tạo hồ sơ mới</span>
                    </button>
                </div>
            </div>

            {isSearchOpen && patientNotFoundForPhone && searchKeyword.trim().length > 0 && (
                <div className="p-3 rounded-md bg-clinic-surface-tint border border-clinic-info-border text-clinic-text flex flex-wrap items-center justify-between gap-3 text-body">
                    <div className="flex items-center gap-2">
                        <PhoneOutlined className="text-clinic-accent" />
                        <span className="tabular-nums">
                            Số điện thoại <strong className="font-medium">{searchKeyword}</strong> chưa có hồ sơ bệnh nhân.
                        </span>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            className="medpro-btn-primary min-h-9 px-3 text-label"
                            onClick={() => openQuickWalkInWithSeed(searchKeyword)}
                        >
                            Cấp số vãng lai (điền sẵn SĐT)
                        </button>
                        <button
                            type="button"
                            className="medpro-btn-outline min-h-9 px-3 text-label"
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
