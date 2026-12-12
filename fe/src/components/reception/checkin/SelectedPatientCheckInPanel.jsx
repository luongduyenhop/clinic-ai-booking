import { Input, Button, Tag, Select, Radio, Alert, Descriptions, Spin, Checkbox } from 'antd'
import dayjs from 'dayjs'
import { CheckCircleOutlined } from '../../common/ClinicIcon'
import { PRIORITY_REASONS } from '../../../utils/helpers/checkInHelpers'
import { formatDoctorName } from '../../../utils/doctorHelper'
import { onActivateKeyDown } from '../../../utils/helpers/a11yHelpers'

export default function SelectedPatientCheckInPanel({
    selectedPatient,
    setSelectedPatient,
    checkInMode,
    setCheckInMode,
    patientAppointments,
    selectedAppointment,
    setSelectedAppointment,
    departments,
    doctors,
    rooms,
    services,
    loadingSpecialties,
    walkInDepartmentId,
    handleWalkInDepartmentChange,
    walkInDoctorId,
    walkInDoctors,
    loadingWalkInDocs,
    handleWalkInDoctorChange,
    priorityType,
    setPriorityType,
    priorityReason,
    setPriorityReason,
    checkInNotes,
    setCheckInNotes,
    walkInAutoWaitlist,
    setWalkInAutoWaitlist,
    handleConfirmCheckIn,
    isSubmitting,
}) {
    return (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="medpro-card p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-clinic-border pb-2.5">
                    <span className="text-subheading text-clinic-text">Hồ sơ người bệnh (Bệnh nhân cũ)</span>
                    <Button size="small" onClick={() => setSelectedPatient(null)} className="rounded-md text-label">
                        Đổi bệnh nhân
                    </Button>
                </div>

                {selectedPatient.isDuplicateSuspect && (
                    <Alert
                        title="Cảnh báo nghi vấn trùng hồ sơ"
                        description="Bệnh nhân này có thông tin trùng với mã hồ sơ khác trong hệ thống. Lễ tân cần đối chiếu CCCD bản cứng trước khi tiếp tục."
                        type="error"
                        showIcon
                    />
                )}

                {selectedPatient.isBlockedBooking && (
                    <Alert
                        title="Cảnh báo: Tài khoản bị khóa tự đặt hẹn"
                        description={`Bệnh nhân có ${selectedPatient.noShowCount} lần vắng mặt không lý do.`}
                        type="warning"
                        showIcon
                    />
                )}

                <Descriptions size="small" column={1} bordered className="bg-clinic-surface rounded-md overflow-hidden">
                    <Descriptions.Item label="Họ và tên">
                        <span className="text-subheading text-clinic-text">{selectedPatient.fullName}</span>
                    </Descriptions.Item>
                    <Descriptions.Item label="Giới tính">
                        <span className="font-medium text-clinic-text">{selectedPatient.gender}</span>
                    </Descriptions.Item>
                    <Descriptions.Item label="Nhóm máu">
                        {selectedPatient.bloodType ? (
                            <Tag color="magenta" className="font-medium">{selectedPatient.bloodType}</Tag>
                        ) : (
                            <span className="text-clinic-text-muted">Chưa cập nhật</span>
                        )}
                    </Descriptions.Item>
                    <Descriptions.Item label="Năm sinh">
                        <span className="font-medium text-clinic-text tabular-nums">
                            {selectedPatient.dob
                                ? `${dayjs(selectedPatient.dob).format('YYYY')} (${dayjs().diff(dayjs(selectedPatient.dob), 'year')} tuổi) · ${dayjs(selectedPatient.dob).format('DD/MM/YYYY')}`
                                : 'Chưa cập nhật'}
                        </span>
                    </Descriptions.Item>
                    <Descriptions.Item label="Số điện thoại">
                        <span className="font-mono font-medium text-clinic-accent tabular-nums">{selectedPatient.phone || 'Chưa có'}</span>
                    </Descriptions.Item>
                    <Descriptions.Item label="Địa chỉ">
                        <span>{selectedPatient.address || 'Chưa cập nhật'}</span>
                    </Descriptions.Item>
                    <Descriptions.Item label="Tiền sử dị ứng">
                        {selectedPatient.allergies ? (
                            <Tag color="red" className="font-medium">
                                Dị ứng: {selectedPatient.allergies}
                            </Tag>
                        ) : (
                            <Tag color="green">Chưa ghi nhận dị ứng thuốc</Tag>
                        )}
                    </Descriptions.Item>
                    {selectedPatient.medicalHistory && (
                        <Descriptions.Item label="Tiền sử bệnh">
                            <span className="text-clinic-text">{selectedPatient.medicalHistory}</span>
                        </Descriptions.Item>
                    )}
                    <Descriptions.Item label="Mã hồ sơ">
                        <span className="font-mono font-medium text-clinic-text tabular-nums">{selectedPatient.patientCode}</span>
                    </Descriptions.Item>
                    <Descriptions.Item label="CCCD">
                        <span className="tabular-nums">{selectedPatient.identityCard || 'Chưa cung cấp'}</span>
                    </Descriptions.Item>
                </Descriptions>
            </div>

            <div className="lg:col-span-2 medpro-card p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-clinic-border pb-2.5 flex-wrap gap-2">
                    <span className="text-subheading text-clinic-text">Phương thức tiếp nhận</span>
                    <Radio.Group value={checkInMode} onChange={(e) => setCheckInMode(e.target.value)} buttonStyle="solid">
                        <Radio.Button value="WITH_APPOINTMENT">Check-in có lịch hẹn</Radio.Button>
                        <Radio.Button value="WALK_IN">Tiếp nhận khám trực tiếp</Radio.Button>
                    </Radio.Group>
                </div>

                {checkInMode === 'WITH_APPOINTMENT' ? (
                    <div className="space-y-4">
                        {patientAppointments.length === 0 ? (
                            <div className="p-6 text-center bg-clinic-bg rounded-md border border-dashed border-clinic-border space-y-2">
                                <p className="text-clinic-text-secondary text-body">
                                    Không tìm thấy lịch hẹn hợp lệ nào hôm nay cho bệnh nhân này.
                                </p>
                                <Button
                                    type="primary"
                                    size="small"
                                    className="medpro-btn-primary !min-h-9 !px-3 text-label"
                                    onClick={() => setCheckInMode('WALK_IN')}
                                >
                                    Chuyển sang tiếp nhận khám trực tiếp
                                </Button>
                            </div>
                        ) : (
                            <div className="space-y-2">
                                <span className="medpro-label">Chọn lịch hẹn cần check-in:</span>
                                {patientAppointments.map((app) => {
                                    const dep = departments.find((d) => d.id === (app.departmentId || app.chuyen_khoa_id))
                                    const doc = doctors.find((d) => d.id === (app.doctorId || app.bac_si_id))
                                    const room = rooms.find((r) => r.id === (app.roomId || app.phong_kham_id))
                                    const srv = services.find((s) => s.id === (app.serviceId || app.dich_vu_id))
                                    const isSelected =
                                        selectedAppointment?.id === app.id ||
                                        (selectedAppointment?.ma_lich_kham && selectedAppointment.ma_lich_kham === app.ma_lich_kham)
                                    const displayCode = app.appointmentCode || app.ma_lich_kham || `APT-${app.id}`
                                    const displayTime = app.timeSlot || app.gio_kham || 'Theo ca khám'
                                    const depName = app.ten_chuyen_khoa || dep?.name || 'Chuyên khoa'
                                    const docName = app.ten_bac_si
                                        ? formatDoctorName(app.ten_bac_si)
                                        : (doc?.name ? formatDoctorName(doc.name) : 'Theo phân bổ ca')
                                    const roomName = app.phong_kham || room?.name || 'Phòng khám'
                                    const srvName = app.ten_dich_vu || srv?.name || 'Khám bệnh chuyên khoa'

                                    return (
                                        <div
                                            key={app.id}
                                            role="button"
                                            tabIndex={0}
                                            onClick={() => setSelectedAppointment(app)}
                                            onKeyDown={onActivateKeyDown(() => setSelectedAppointment(app))}
                                            className={`p-4 rounded-md border transition cursor-pointer text-body space-y-2 ${
                                                isSelected
                                                    ? 'border-clinic-cta bg-clinic-surface-alt'
                                                    : 'border-clinic-border bg-clinic-bg hover:bg-clinic-surface-tint'
                                            }`}
                                        >
                                            <div className="flex justify-between items-center tabular-nums">
                                                <span className="text-subheading text-clinic-text">{displayCode}</span>
                                                <Tag color="blue">{displayTime}</Tag>
                                            </div>
                                            <div className="grid grid-cols-2 gap-2 text-clinic-text-secondary">
                                                <div>Chuyên khoa: <strong className="font-medium text-clinic-text">{depName}</strong></div>
                                                <div>Bác sĩ: <strong className="font-medium text-clinic-text">{docName}</strong></div>
                                                <div>Phòng khám: <strong className="font-medium text-clinic-text">{roomName}</strong></div>
                                                <div>Dịch vụ: <strong className="font-medium text-clinic-text">{srvName}</strong></div>
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="space-y-3 text-body">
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
                                value={walkInDepartmentId}
                                onChange={handleWalkInDepartmentChange}
                                options={(departments || []).map((s) => ({
                                    value: s.id,
                                    label: s.name || s.ten_chuyen_khoa || 'Chuyên khoa',
                                }))}
                            />
                        </div>

                        <div>
                            <div className="flex items-center justify-between mb-1">
                                <span className="medpro-label !mb-0">Bác sĩ tiếp nhận khám (kèm buồng khám theo ca trực):</span>
                                {loadingWalkInDocs && <Spin size="small" />}
                            </div>
                            <Select
                                className="w-full"
                                placeholder={
                                    loadingWalkInDocs
                                        ? 'Đang tải danh sách bác sĩ...'
                                        : !walkInDepartmentId
                                          ? 'Chọn chuyên khoa trước'
                                          : walkInDoctors.length === 0
                                            ? 'Khoa này chưa có bác sĩ'
                                            : 'Chọn bác sĩ hoặc để tự động'
                                }
                                allowClear
                                loading={loadingWalkInDocs}
                                disabled={!walkInDepartmentId || loadingWalkInDocs}
                                value={walkInDoctorId || undefined}
                                onChange={handleWalkInDoctorChange}
                                options={[
                                    { value: '', label: 'Tự động phân bổ bác sĩ' },
                                    ...walkInDoctors.map((d) => ({
                                        value: d.id,
                                        label: `${formatDoctorName(d.name, d.title)}${d.roomName ? ` — ${d.roomName}` : ''}${d.status === 'ON_LEAVE' ? ' (Nghỉ)' : ''}`,
                                        disabled: d.status === 'ON_LEAVE',
                                    })),
                                ]}
                            />
                        </div>
                    </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-body pt-3 border-t border-clinic-border">
                    <div>
                        <span className="medpro-label">
                            Mức độ ưu tiên <span className="text-clinic-danger">*</span>
                        </span>
                        <Select
                            className="w-full"
                            value={priorityType}
                            onChange={(val) => setPriorityType(val)}
                            options={[
                                { value: 'NORMAL', label: 'Bình thường' },
                                { value: 'PRIORITY', label: 'Ưu tiên đặc biệt' },
                            ]}
                        />
                    </div>
                    {priorityType === 'PRIORITY' ? (
                        <div>
                            <span className="medpro-label">
                                Diện ưu tiên (Theo quy định) <span className="text-clinic-danger">*</span>
                            </span>
                            <Select
                                className="w-full"
                                value={priorityReason}
                                onChange={(val) => setPriorityReason(val)}
                                options={PRIORITY_REASONS}
                            />
                        </div>
                    ) : (
                        <div>
                            <label htmlFor="ci-notes-normal" className="medpro-label">
                                {checkInMode === 'WITH_APPOINTMENT' ? 'Ghi chú điều phối' : 'Lý do khám / Triệu chứng'}
                            </label>
                            <Input
                                id="ci-notes-normal"
                                placeholder={checkInMode === 'WITH_APPOINTMENT' ? 'Lưu ý điều phối bổ sung...' : 'Ví dụ: Đau mắt đỏ, mờ mắt, tái khám...'}
                                maxLength={255}
                                value={checkInNotes}
                                onChange={(e) => setCheckInNotes(e.target.value)}
                            />
                        </div>
                    )}
                </div>

                {priorityType === 'PRIORITY' && (
                    <div className="text-body pt-1">
                        <label htmlFor="ci-notes-priority" className="medpro-label">
                            {checkInMode === 'WITH_APPOINTMENT' ? 'Ghi chú điều phối' : 'Lý do khám / Triệu chứng'}
                        </label>
                        <Input
                            id="ci-notes-priority"
                            placeholder={checkInMode === 'WITH_APPOINTMENT' ? 'Lưu ý điều phối bổ sung...' : 'Ví dụ: Đau mắt đỏ, mờ mắt, tái khám...'}
                            maxLength={255}
                            value={checkInNotes}
                            onChange={(e) => setCheckInNotes(e.target.value)}
                        />
                    </div>
                )}

                {checkInMode === 'WALK_IN' && (
                    <div className="pt-2">
                        <Checkbox
                            checked={walkInAutoWaitlist}
                            onChange={(e) => setWalkInAutoWaitlist(e.target.checked)}
                            className="text-label text-clinic-warning font-medium"
                        >
                            Đăng ký danh sách chờ nếu bác sĩ đã đủ chỉ tiêu tiếp nhận trong ca
                        </Checkbox>
                    </div>
                )}

                <div className="flex justify-end gap-2 pt-3 border-t border-clinic-border">
                    <Button className="medpro-btn-outline !min-h-10 !px-4 text-label" onClick={() => setSelectedPatient(null)}>
                        Hủy bỏ
                    </Button>
                    <Button
                        type="primary"
                        size="large"
                        icon={<CheckCircleOutlined />}
                        onClick={handleConfirmCheckIn}
                        loading={isSubmitting}
                        className="medpro-btn-primary !min-h-10 !px-6 text-label"
                    >
                        Cấp STT khám và xem phiếu in
                    </Button>
                </div>
            </div>
        </div>
    )
}
