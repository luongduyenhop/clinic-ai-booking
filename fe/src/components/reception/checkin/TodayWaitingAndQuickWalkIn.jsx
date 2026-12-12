import { Input, Button, Select, Spin, Checkbox } from 'antd'
import { CheckCircleOutlined, ThunderboltOutlined, CalendarOutlined } from '../../common/ClinicIcon'
import { PRIORITY_REASONS, getAppointmentStatusMeta } from '../../../utils/helpers/checkInHelpers'
import { formatDoctorName } from '../../../utils/doctorHelper'

export default function TodayWaitingAndQuickWalkIn({
    waitingCheckInAppointments,
    isQuickWalkInOpen,
    setIsQuickWalkInOpen,
    searchKeyword,
    openQuickWalkInWithSeed,
    handleSelectAppointmentSearchResult,
    quickWalkInForm,
    setQuickWalkInForm,
    departments,
    loadingSpecialties,
    handleQuickDepartmentChange,
    quickWalkInDoctors,
    loadingQuickDocs,
    quickAutoWaitlist,
    setQuickAutoWaitlist,
    handleQuickWalkInSubmit,
    isSubmitting,
}) {
    return (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className={`${isQuickWalkInOpen ? 'lg:col-span-7' : 'lg:col-span-12'} medpro-card p-4 space-y-3`}>
                <div className="flex items-center justify-between border-b border-clinic-border pb-2.5">
                    <div className="flex items-center gap-2">
                        <CalendarOutlined className="text-clinic-accent" />
                        <h2 className="text-subheading text-clinic-text tabular-nums">
                            Lịch hẹn chờ tiếp đón hôm nay ({waitingCheckInAppointments.length})
                        </h2>
                    </div>
                </div>

                {waitingCheckInAppointments.length === 0 ? (
                    <div className="py-8 px-4 text-center rounded-md bg-clinic-bg/70 space-y-2">
                        <p className="text-body font-medium text-clinic-text-secondary">
                            Hiện chưa có lịch hẹn đặt trước chờ tiếp đón trong ca trực.
                        </p>
                        {!isQuickWalkInOpen && (
                            <button
                                type="button"
                                onClick={() => openQuickWalkInWithSeed(searchKeyword)}
                                className="medpro-btn-outline min-h-9 px-3.5 text-label"
                            >
                                <ThunderboltOutlined />
                                <span>Cấp số khám cho khách vãng lai</span>
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="divide-y divide-clinic-border border border-clinic-border rounded-md bg-clinic-surface overflow-hidden">
                        {waitingCheckInAppointments.map((app) => {
                            const statusMeta = getAppointmentStatusMeta(app)
                            const appCode = app.ma_lich_kham || app.appointmentCode || `APT-${app.id}`
                            const patientName = app.ten_benh_nhan || app.patientName || 'Bệnh nhân'
                            const phone = app.so_dien_thoai || app.phone || 'Chưa có SĐT'
                            const visitTime = app.gio_kham || app.timeSlot || 'Theo ca'
                            const specialtyName = app.ten_chuyen_khoa || 'Chuyên khoa'
                            const doctorName = app.ten_bac_si ? formatDoctorName(app.ten_bac_si) : ''

                            return (
                                <div
                                    key={app.id}
                                    className="p-3 flex flex-wrap items-center justify-between gap-3 hover:bg-clinic-surface-tint transition-colors text-body"
                                >
                                    <div className="min-w-0 space-y-0.5">
                                        <div className="flex items-center gap-2 flex-wrap tabular-nums">
                                            <span className="font-medium text-clinic-accent">{appCode}</span>
                                            <span className="font-medium text-clinic-text">{patientName}</span>
                                            <span className="medpro-badge-info text-caption">{visitTime}</span>
                                        </div>
                                        <div className="text-caption text-clinic-text-secondary flex items-center gap-2 flex-wrap tabular-nums">
                                            <span>SĐT: <strong className="font-medium text-clinic-text">{phone}</strong></span>
                                            <span>·</span>
                                            <span>{specialtyName}{doctorName ? ` (${doctorName})` : ''}</span>
                                        </div>
                                    </div>
                                    <Button
                                        size="small"
                                        type="primary"
                                        onClick={() => handleSelectAppointmentSearchResult(app, statusMeta)}
                                        className="medpro-btn-primary !min-h-9 !px-3 text-label shrink-0"
                                    >
                                        Tiếp nhận
                                    </Button>
                                </div>
                            )
                        })}
                    </div>
                )}
            </div>

            {isQuickWalkInOpen && (
                <div className="lg:col-span-5 medpro-card p-4 space-y-3 text-body">
                    <div className="flex items-center justify-between gap-2 border-b border-clinic-border pb-2.5">
                        <div className="flex items-center gap-2">
                            <ThunderboltOutlined className="text-clinic-accent" />
                            <h2 className="text-subheading text-clinic-text">Tiếp nhận khám vãng lai</h2>
                        </div>
                        <button
                            type="button"
                            onClick={() => setIsQuickWalkInOpen(false)}
                            className="min-h-9 px-2 text-label text-clinic-text-muted hover:text-clinic-text cursor-pointer"
                        >
                            Đóng
                        </button>
                    </div>

                    <div className="space-y-3">
                        <div>
                            <label htmlFor="qw-full-name" className="medpro-label">
                                Họ và tên bệnh nhân <span className="text-clinic-danger">*</span>
                            </label>
                            <Input
                                id="qw-full-name"
                                placeholder="Nhập đầy đủ họ và tên bệnh nhân..."
                                maxLength={150}
                                value={quickWalkInForm.fullName}
                                onChange={(e) => setQuickWalkInForm({ ...quickWalkInForm, fullName: e.target.value })}
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                            <div>
                                <label htmlFor="qw-phone" className="medpro-label">
                                    Số điện thoại <span className="text-clinic-danger">*</span>
                                </label>
                                <Input
                                    id="qw-phone"
                                    placeholder="0912345678 (10-11 số)"
                                    maxLength={11}
                                    value={quickWalkInForm.phone}
                                    onChange={(e) => setQuickWalkInForm({ ...quickWalkInForm, phone: e.target.value.replace(/\D/g, '') })}
                                />
                            </div>
                            <div>
                                <label htmlFor="qw-gender" className="medpro-label">Giới tính</label>
                                <Select
                                    id="qw-gender"
                                    className="w-full"
                                    value={quickWalkInForm.gender}
                                    onChange={(val) => setQuickWalkInForm({ ...quickWalkInForm, gender: val })}
                                    options={[
                                        { value: 'Nam', label: 'Nam' },
                                        { value: 'Nữ', label: 'Nữ' },
                                        { value: 'Khác', label: 'Khác' },
                                    ]}
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                            <div>
                                <label htmlFor="qw-birth-year" className="medpro-label">Năm sinh</label>
                                <Input
                                    id="qw-birth-year"
                                    placeholder="Ví dụ: 1990"
                                    maxLength={4}
                                    value={quickWalkInForm.birthYear}
                                    onChange={(e) => setQuickWalkInForm({ ...quickWalkInForm, birthYear: e.target.value.replace(/\D/g, '') })}
                                />
                            </div>
                            <div>
                                <div className="flex items-center justify-between mb-1">
                                    <span className="medpro-label !mb-0">
                                        Chuyên khoa khám <span className="text-clinic-danger">*</span>
                                    </span>
                                    {loadingSpecialties && <Spin size="small" />}
                                </div>
                                <Select
                                    className="w-full"
                                    placeholder={loadingSpecialties ? 'Đang tải chuyên khoa...' : 'Chọn chuyên khoa khám...'}
                                    value={quickWalkInForm.departmentId}
                                    onChange={handleQuickDepartmentChange}
                                    options={(departments || []).map((s) => ({
                                        value: s.id,
                                        label: s.name || s.ten_chuyen_khoa || 'Chuyên khoa',
                                    }))}
                                />
                            </div>
                        </div>

                        <div>
                            <div className="flex items-center justify-between mb-1">
                                <span className="medpro-label !mb-0">Bác sĩ tiếp nhận khám (kèm buồng khám theo ca trực):</span>
                                {loadingQuickDocs && <Spin size="small" />}
                            </div>
                            <Select
                                className="w-full"
                                placeholder={
                                    loadingQuickDocs
                                        ? 'Đang tải danh sách bác sĩ...'
                                        : !quickWalkInForm.departmentId
                                          ? 'Chọn chuyên khoa trước'
                                          : quickWalkInDoctors.length === 0
                                            ? 'Khoa này chưa có bác sĩ'
                                            : 'Chọn bác sĩ hoặc để tự động'
                                }
                                allowClear
                                loading={loadingQuickDocs}
                                disabled={!quickWalkInForm.departmentId || loadingQuickDocs}
                                value={quickWalkInForm.doctorId || undefined}
                                onChange={(val) => setQuickWalkInForm({ ...quickWalkInForm, doctorId: val || null })}
                                options={[
                                    { value: '', label: 'Tự động phân bổ bác sĩ' },
                                    ...quickWalkInDoctors.map((d) => ({
                                        value: d.id,
                                        label: `${formatDoctorName(d.name, d.title)}${d.roomName ? ` — ${d.roomName}` : ''}${d.status === 'ON_LEAVE' ? ' (Nghỉ)' : ''}`,
                                        disabled: d.status === 'ON_LEAVE',
                                    })),
                                ]}
                            />
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            <div>
                                <span className="medpro-label">
                                    Mức độ ưu tiên <span className="text-clinic-danger">*</span>
                                </span>
                                <Select
                                    className="w-full"
                                    value={quickWalkInForm.priority}
                                    onChange={(val) => setQuickWalkInForm({ ...quickWalkInForm, priority: val })}
                                    options={[
                                        { value: 'NORMAL', label: 'Bình thường' },
                                        { value: 'PRIORITY', label: 'Ưu tiên đặc biệt' },
                                    ]}
                                />
                            </div>
                            {quickWalkInForm.priority === 'PRIORITY' ? (
                                <div>
                                    <span className="medpro-label">
                                        Diện ưu tiên (Theo quy định) <span className="text-clinic-danger">*</span>
                                    </span>
                                    <Select
                                        className="w-full"
                                        value={quickWalkInForm.priorityReason}
                                        onChange={(val) => setQuickWalkInForm({ ...quickWalkInForm, priorityReason: val })}
                                        options={PRIORITY_REASONS}
                                    />
                                </div>
                            ) : (
                                <div>
                                    <label htmlFor="qw-reason-normal" className="medpro-label">Lý do khám / Triệu chứng</label>
                                    <Input
                                        id="qw-reason-normal"
                                        placeholder="Ví dụ: Ho khan, đau đầu, khám định kỳ..."
                                        maxLength={255}
                                        value={quickWalkInForm.reason}
                                        onChange={(e) => setQuickWalkInForm({ ...quickWalkInForm, reason: e.target.value })}
                                    />
                                </div>
                            )}
                        </div>

                        {quickWalkInForm.priority === 'PRIORITY' && (
                            <div>
                                <label htmlFor="qw-reason-priority" className="medpro-label">Lý do khám / Triệu chứng</label>
                                <Input
                                    id="qw-reason-priority"
                                    placeholder="Ví dụ: Cấp cứu nhẹ, đau bụng dữ dội, người già đi một mình..."
                                    maxLength={255}
                                    value={quickWalkInForm.reason}
                                    onChange={(e) => setQuickWalkInForm({ ...quickWalkInForm, reason: e.target.value })}
                                />
                            </div>
                        )}

                        <div className="py-1">
                            <Checkbox
                                checked={quickAutoWaitlist}
                                onChange={(e) => setQuickAutoWaitlist(e.target.checked)}
                                className="text-label text-clinic-text-secondary font-medium"
                            >
                                Tự động đưa vào danh sách chờ nếu bác sĩ đủ chỉ tiêu ca trực
                            </Checkbox>
                        </div>

                        <Button
                            type="primary"
                            block
                            icon={<CheckCircleOutlined />}
                            onClick={handleQuickWalkInSubmit}
                            loading={isSubmitting}
                            className="medpro-btn-primary w-full !min-h-9 text-label mt-1"
                        >
                            Cấp số khám và in phiếu
                        </Button>
                    </div>
                </div>
            )}
        </div>
    )
}
