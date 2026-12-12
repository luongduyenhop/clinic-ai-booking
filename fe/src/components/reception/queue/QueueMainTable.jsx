import { Table, Button, Tooltip, Dropdown, Empty } from 'antd'
import {
    ClockCircleOutlined,
    SwapOutlined,
    PlayCircleOutlined,
    CloseCircleOutlined,
    HistoryOutlined,
    SoundOutlined,
    PrinterOutlined,
    MoreOutlined,
} from '../../common/ClinicIcon'

const getQueueTypeTag = (record) => {
    const rawType = String(record.loai_hang_doi || '').toLowerCase().trim()
    if (rawType === 'cap_cuu' || record.isEmergency) {
        return { label: 'Cấp cứu', badgeClass: 'status-badge status-badge-danger font-semibold' }
    }
    if (rawType === 'dung_hen') {
        return { label: 'Đúng hẹn', badgeClass: 'status-badge status-badge-info' }
    }
    if (rawType === 'den_som') {
        return { label: 'Đến sớm', badgeClass: 'status-badge status-badge-neutral' }
    }
    if (rawType === 'den_muon' || rawType === 'tre_hen') {
        return { label: 'Đến muộn', badgeClass: 'status-badge status-badge-warning' }
    }
    if (rawType === 'tra_ket_qua' || rawType === 'co_ket_qua_cls' || rawType === 'sau_cls' || rawType === 'kham_lai' || rawType.includes('cls') || /sau_cls|co_ket_qua|tra_cls|lab return/i.test(record.notes || record.priorityReason || record.patientName || '')) {
        return { label: 'Trả KQ CLS', badgeClass: 'status-badge status-badge-info' }
    }
    if (rawType === 'tai_kham' || rawType === 'tai_kham_trong_ngay') {
        return { label: 'Tái khám', badgeClass: 'status-badge status-badge-neutral' }
    }
    return { label: 'Vãng lai', badgeClass: 'status-badge status-badge-neutral' }
}

export default function QueueMainTable({
    dataSource,
    loading,
    patients,
    selectedRoomObject,
    selectedRoomId,
    searchQuery,
    activeTab,
    onCallNumber,
    onResume,
    onMarkAbsent,
    onOpenPatientDrawer,
    onPrintReceipt,
    onOpenActionModal,
    onOpenHistoryModal,
    onResetAllFilters,
    canMutateQueue = true,
}) {
    const columns = [
        {
            title: 'Số thứ tự',
            dataIndex: 'ticketNumber',
            key: 'ticketNumber',
            width: 100,
            render: (_, record) => {
                const number = record.ticketNumber || record.ma_so_thu_tu || '01'
                const isEmergencyLevel = record.muc_do_uu_tien === 1 || record.isEmergency || /cấp cứu|cap_cuu/i.test(record.priorityReason || record.notes || '')
                const queueTag = getQueueTypeTag(record)

                return (
                    <div className="flex flex-col gap-1 items-start">
                        <span className="text-sm font-semibold text-clinic-accent font-mono tabular-nums">
                            {number}
                        </span>
                        <div className="flex flex-wrap items-center gap-1">
                            {isEmergencyLevel && (
                                <span className="status-badge status-badge-danger font-semibold">
                                    Ưu tiên
                                </span>
                            )}
                            {queueTag && (
                                <span className={queueTag.badgeClass}>
                                    {queueTag.label}
                                </span>
                            )}
                            {Boolean(record.thoi_gian_xep_hang_lai) && (
                                <span className="status-badge status-badge-warning">
                                    Xếp lại
                                </span>
                            )}
                        </div>
                    </div>
                )
            },
        },
        {
            title: 'Bệnh nhân',
            key: 'patient',
            width: 205,
            render: (_, record) => {
                const patient = patients.find((pat) => pat.id === record.patientId)
                const patientName = record.patientName || patient?.fullName || 'Bệnh nhân'
                const patientPhone = record.phone || patient?.phone || ''
                const patientCode = patient?.patientCode || (record.patientId ? `BN-${record.patientId}` : '')
                return (
                    <div className="min-w-0">
                        <button
                            type="button"
                            onClick={() => onOpenPatientDrawer(record.patientId)}
                            className="font-semibold text-clinic-navy hover:text-clinic-accent hover:underline text-left cursor-pointer block break-words leading-snug"
                        >
                            {patientName}
                        </button>
                        <div className="text-clinic-text-secondary text-caption flex flex-wrap items-center gap-1.5 mt-0.5 tabular-nums">
                            {patientPhone && <span>{patientPhone}</span>}
                            {patientPhone && patientCode && <span>·</span>}
                            {patientCode && <span className="font-mono text-clinic-text-muted">{patientCode}</span>}
                        </div>
                    </div>
                )
            },
        },
        {
            title: 'Buồng khám và bác sĩ',
            key: 'room_doctor',
            render: (_, record) => {
                const roomName = record.roomName || record.phong_kham || 'Buồng khám chung'
                const doctorName = record.doctorName || 'Bác sĩ trực buồng'
                return (
                    <div className="min-w-0">
                        <div className="font-medium text-clinic-text text-caption leading-snug">
                            {roomName}
                        </div>
                        <div className="text-clinic-text-secondary text-caption mt-0.5 leading-snug">
                            {doctorName}
                        </div>
                    </div>
                )
            },
        },
        {
            title: 'Tiếp nhận và chờ',
            key: 'time_wait',
            width: 130,
            render: (_, record) => {
                const statusString = String(record.status || '').toLowerCase()
                const isWaiting = statusString === 'waiting' || statusString === 'dang_cho' || statusString === 'cho_kham' || statusString === 'called' || statusString === 'da_goi'
                const isOverdue = record.waitTimeMinutes > 60
                const isWarning = record.waitTimeMinutes > 30 && !isOverdue
                return (
                    <div className="tabular-nums whitespace-nowrap">
                        <div className="text-clinic-text-secondary text-caption">
                            Vào lúc <strong className="text-clinic-text font-medium">{record.checkInTime || '--:--'}</strong>
                        </div>
                        {isWaiting && (
                            <div className="mt-1">
                                <span
                                    className={`status-badge ${
                                        isOverdue
                                            ? 'status-badge-danger font-semibold'
                                            : isWarning
                                            ? 'status-badge-warning'
                                            : 'status-badge-neutral'
                                    }`}
                                >
                                    Chờ {record.waitTimeMinutes || 0} phút
                                </span>
                            </div>
                        )}
                    </div>
                )
            },
        },
        {
            title: 'Trạng thái',
            key: 'status',
            width: 112,
            render: (_, record) => {
                const statusString = String(record.status || '').toLowerCase()
                const isInConsultation = statusString === 'in_consultation' || statusString === 'dang_kham'
                const isDeferred = statusString === 'deferred' || statusString === 'tam_hoan'
                const isCompleted = statusString === 'completed' || statusString === 'da_kham'
                const isAbsent = statusString === 'bo_kham'
                const isClosed = statusString === 'da_dong_ve' || statusString === 'cancelled'
                const isCalled = record.callCount > 0

                return (
                    <div className="whitespace-nowrap">
                        <div>
                            {isInConsultation ? (
                                <span className="status-badge status-badge-info font-semibold">Đang khám</span>
                            ) : isDeferred ? (
                                <span className="status-badge status-badge-warning font-semibold">Tạm hoãn</span>
                            ) : isCompleted ? (
                                <span className="status-badge status-badge-success">Đã khám</span>
                            ) : isAbsent ? (
                                <span className="status-badge status-badge-neutral">Vắng mặt</span>
                            ) : isClosed ? (
                                <span className="status-badge status-badge-danger">Đã đóng</span>
                            ) : isCalled ? (
                                <span className="status-badge status-badge-info">Đã gọi ({record.callCount})</span>
                            ) : (
                                <span className="status-badge status-badge-neutral">Đang chờ</span>
                            )}
                        </div>
                        {record.callCount > 0 && !isCompleted && !isAbsent && !isClosed && (
                            <div className="text-caption text-clinic-text-muted mt-0.5 tabular-nums">
                                Đã gọi {record.callCount} lần
                            </div>
                        )}
                    </div>
                )
            },
        },
        {
            title: 'Thao tác',
            key: 'actions',
            align: 'right',
            width: 185,
            render: (_, record) => {
                const statusString = String(record.status || '').toLowerCase()
                const isInConsultation = statusString === 'in_consultation' || statusString === 'dang_kham'
                const isDeferred = statusString === 'deferred' || statusString === 'tam_hoan'
                const isCompleted = statusString === 'completed' || statusString === 'da_kham'
                const isAbsent = statusString === 'bo_kham'
                const isClosed = statusString === 'da_dong_ve' || statusString === 'cancelled'
                const isTerminal = isCompleted || isAbsent || isClosed

                const menuItems = [
                    {
                        key: 'history',
                        label: 'Lịch sử chặng và thao tác',
                        icon: <HistoryOutlined />,
                        onClick: () => onOpenHistoryModal(record),
                    },
                    {
                        key: 'print',
                        label: 'Xem và in phiếu nhiệt mini (80mm)',
                        icon: <PrinterOutlined />,
                        onClick: () => onPrintReceipt(record),
                    },
                    ...(canMutateQueue
                        ? [
                              {
                                  type: 'divider',
                              },
                              {
                                  key: 'defer',
                                  label: 'Tạm hoãn lượt khám',
                                  icon: <ClockCircleOutlined />,
                                  disabled: isInConsultation || isTerminal || isDeferred,
                                  onClick: () => onOpenActionModal(record, 'DEFER'),
                              },
                              {
                                  key: 'absent',
                                  label: 'Bệnh nhân vắng mặt',
                                  icon: <CloseCircleOutlined />,
                                  disabled: isInConsultation || isTerminal,
                                  onClick: () => onMarkAbsent(record),
                              },
                              {
                                  key: 'cancel',
                                  label: 'Hủy lượt khám',
                                  icon: <CloseCircleOutlined />,
                                  danger: true,
                                  disabled: isInConsultation || isTerminal,
                                  onClick: () => onOpenActionModal(record, 'CANCEL'),
                              },
                          ]
                        : []),
                ]

                return (
                    <div className="flex items-center justify-end gap-1 whitespace-nowrap">
                        {canMutateQueue &&
                            (isDeferred ? (
                                <Button
                                    size="small"
                                    type="primary"
                                    className="medpro-btn-primary text-xs font-semibold"
                                    icon={<PlayCircleOutlined />}
                                    onClick={() => onResume(record)}
                                >
                                    Tiếp tục
                                </Button>
                            ) : !isTerminal ? (
                                <Button
                                    size="small"
                                    type="primary"
                                    icon={<SoundOutlined />}
                                    className="medpro-btn-primary text-xs font-semibold"
                                    onClick={() => onCallNumber(record)}
                                >
                                    {record.callCount > 0 ? `Gọi lại (${record.callCount})` : 'Gọi số'}
                                </Button>
                            ) : null)}

                        <Tooltip title="Xem và in phiếu nhiệt STT (80mm)">
                            <Button
                                size="small"
                                icon={<PrinterOutlined />}
                                aria-label="In phiếu nhiệt"
                                className="text-xs text-clinic-accent"
                                onClick={() => onPrintReceipt(record)}
                            />
                        </Tooltip>

                        {canMutateQueue && !isInConsultation && !isTerminal && (
                            <Button
                                size="small"
                                icon={<SwapOutlined />}
                                className="text-xs"
                                onClick={() => onOpenActionModal(record, 'TRANSFER')}
                                title="Chuyển buồng"
                            >
                                Chuyển
                            </Button>
                        )}

                        <Dropdown menu={{ items: menuItems }} trigger={['click']} placement="bottomRight">
                            <Button
                                size="small"
                                icon={<MoreOutlined />}
                                aria-label="Thao tác khác"
                                className="text-xs text-clinic-text-secondary"
                            />
                        </Dropdown>
                    </div>
                )
            },
        },
    ]

    return (
        <div className="[&_.ant-table]:!border-0 [&_.ant-table]:!rounded-none [&_.ant-table]:!shadow-none [&_.ant-table-container]:!border-0 [&_.ant-table-container]:!rounded-none [&_.ant-table-pagination]:!px-4 [&_.ant-table-pagination]:!my-2.5">
            <Table
                columns={columns}
                dataSource={dataSource}
                rowKey="id"
                loading={loading}
                pagination={{
                    pageSize: 12,
                    showSizeChanger: true,
                    pageSizeOptions: ['12', '20', '50'],
                    showTotal: (total) => `Tổng số: ${total} lượt khám`,
                }}
                size="small"
                locale={{
                    emptyText: (
                        <div className="py-8 text-center">
                            <Empty
                                description={
                                    <div className="space-y-1">
                                        <p className="font-semibold text-clinic-navy text-sm">
                                            Không có bệnh nhân nào trong hàng đợi
                                        </p>
                                        <p className="text-caption text-clinic-text-muted">
                                            {selectedRoomId !== null
                                                ? selectedRoomObject?.doctorId
                                                    ? `Buồng khám ${selectedRoomObject?.name} (${selectedRoomObject?.doctorName}) hiện chưa có bệnh nhân nào trong hàng đợi.`
                                                    : `Buồng khám ${selectedRoomObject?.name} hôm nay chưa có Bác sĩ vào ca trực theo Lịch làm việc.`
                                                : 'Hiện tại chưa có người bệnh nào cần điều phối ở danh mục này.'}
                                        </p>
                                    </div>
                                }
                            >
                                {(selectedRoomId !== null || searchQuery || activeTab !== 'WAITING') && (
                                    <Button
                                        type="primary"
                                        size="small"
                                        onClick={onResetAllFilters}
                                        className="medpro-btn-primary text-xs font-semibold mt-2"
                                    >
                                        Đặt lại tất cả bộ lọc
                                    </Button>
                                )}
                            </Empty>
                        </div>
                    ),
                }}
            />
        </div>
    )
}
