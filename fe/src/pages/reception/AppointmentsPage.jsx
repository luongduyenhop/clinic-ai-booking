import { useState, useEffect, useCallback } from 'react'
import { useSelector, useDispatch } from 'react-redux'
import {
    Table,
    Input,
    Select,
    DatePicker,
    Button,
    Tag,
    Space,
    Segmented,
    message,
    Modal,
    Drawer,
    Card,
    Empty,
    Spin,
} from 'antd'
import {
    SearchOutlined,
    PlusOutlined,
    CalendarOutlined,
    TableOutlined,
    CheckCircleOutlined,
    SyncOutlined,
    ThunderboltOutlined,
    ExclamationCircleOutlined,
    CheckOutlined,
    UserDeleteOutlined,
    QrcodeOutlined,
} from '../../components/common/ClinicIcon'
import dayjs from 'dayjs'
import AppointmentFormModal from '../../components/reception/AppointmentFormModal'
import AppointmentDetailModal from '../../components/reception/AppointmentDetailModal'
import CheckInReceiptModal from '../../components/reception/CheckInReceiptModal'
import { APPOINTMENT_STATUS_LABELS } from '../../utils/constants/receptionConstants'
import { formatDoctorName } from '../../utils/doctorHelper'
import { normalizeStaffRole } from '../../utils/constants/staffRoles'
import {
    fetchAppointmentsAsync,
    fetchReceptionDataAsync,
    checkInAppointmentAsync,
    confirmAppointmentAsync,
    markAppointmentNoShowAsync,
    processUnconfirmedAppointmentsAsync,
    searchAppointmentsAsync,
} from '../../redux/actions/reception/receptionAction'

export default function AppointmentsPage() {
    const dispatch = useDispatch()
    const authRole = useSelector((state) => state.app?.auth?.role)
    const normalizedRole = normalizeStaffRole(authRole)
    const canMutateReception = ['ADMIN', 'LE_TAN'].includes(normalizedRole)
    const canMarkNoShow = ['ADMIN', 'LE_TAN', 'BAC_SI'].includes(normalizedRole)
    const {
        appointments = [],
        appointmentsPagination = {},
        patients = [],
        departments = [],
        doctors = [],
        rooms = [],
        loading,
    } = useSelector((state) => state.reception)

    const [viewMode, setViewMode] = useState('TABLE')
    const [searchQuery, setSearchQuery] = useState('')
    const [debouncedSearch, setDebouncedSearch] = useState('')
    const [selectedDate, setSelectedDate] = useState(() => dayjs().format('YYYY-MM-DD'))
    const [selectedShift, setSelectedShift] = useState('')
    const [selectedDep, setSelectedDep] = useState('')
    const [selectedDoctor, setSelectedDoctor] = useState('')
    const [selectedStatus, setSelectedStatus] = useState('')

    const [page, setPage] = useState(1)
    const [pageSize, setPageSize] = useState(15)

    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
    const [selectedAppointment, setSelectedAppointment] = useState(null)

    const [checkingInId, setCheckingInId] = useState(null)
    const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false)
    const [selectedTicketForPrint, setSelectedTicketForPrint] = useState(null)

    const [confirmingId, setConfirmingId] = useState(null)
    const [isProcessingUnconfirmed, setIsProcessingUnconfirmed] = useState(false)

    const [noShowAppointment, setNoShowAppointment] = useState(null)
    const [noShowNote, setNoShowNote] = useState('')
    const [isNoShowLoading, setIsNoShowLoading] = useState(false)

    const [isQuickSearchOpen, setIsQuickSearchOpen] = useState(false)
    const [quickSearchText, setQuickSearchText] = useState('')
    const [quickSearchResults, setQuickSearchResults] = useState([])
    const [isQuickSearching, setIsQuickSearching] = useState(false)

    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(searchQuery.trim())
            setPage(1)
        }, 350)
        return () => clearTimeout(timer)
    }, [searchQuery])

    const loadAppointments = useCallback(() => {
        dispatch(
            fetchAppointmentsAsync({
                queryDate: selectedDate || undefined,
                caKham: selectedShift || undefined,
                specialtyId: selectedDep || undefined,
                doctorId: selectedDoctor || undefined,
                status: selectedStatus || undefined,
                search: debouncedSearch || undefined,
                page,
                pageSize,
            })
        )
    }, [dispatch, selectedDate, selectedShift, selectedDep, selectedDoctor, selectedStatus, debouncedSearch, page, pageSize])

    useEffect(() => {
        dispatch(fetchReceptionDataAsync())
    }, [dispatch])

    useEffect(() => {
        loadAppointments()
    }, [loadAppointments])

    const handleClearFilters = () => {
        setSearchQuery('')
        setDebouncedSearch('')
        setSelectedDate(dayjs().format('YYYY-MM-DD'))
        setSelectedShift('')
        setSelectedDep('')
        setSelectedDoctor('')
        setSelectedStatus('')
        setPage(1)
    }

    const handleOneTouchCheckIn = async (record) => {
        try {
            setCheckingInId(record.id)
            const result = await dispatch(
                checkInAppointmentAsync({ appointmentId: record.id })
            ).unwrap()

            const ticket = result?.ticket || result
            const ticketNum = ticket?.ticketNumber || ticket?.ma_so_thu_tu || ticket?.so_thu_tu_kham || 'STT'
            const roomName = ticket?.roomName || record.phong_kham || 'Buồng khám'
            const patName = record.ten_benh_nhan || record.patientName || ticket?.patientName || 'bệnh nhân'

            message.success({
                content: `Đã check-in thành công cho ${patName}! Cấp số #${ticketNum} vào ${roomName}.`,
                duration: 4,
            })

            setSelectedTicketForPrint(ticket)
            setIsReceiptModalOpen(true)
            loadAppointments()
        } catch {
        } finally {
            setCheckingInId(null)
        }
    }

    const handleConfirmAppointment = async (record) => {
        try {
            setConfirmingId(record.id)
            await dispatch(confirmAppointmentAsync({ appointmentId: record.id })).unwrap()
            message.success(`Đã xác nhận giữ chỗ cho lịch hẹn ${record.appointmentCode || record.ma_lich_kham}!`)
            loadAppointments()
        } catch {
        } finally {
            setConfirmingId(null)
        }
    }

    const handleConfirmNoShow = async () => {
        if (!noShowAppointment) return
        try {
            setIsNoShowLoading(true)
            const result = await dispatch(
                markAppointmentNoShowAsync({
                    appointmentId: noShowAppointment.id,
                    ghiChu: noShowNote.trim() || 'Người bệnh không đến khám hết ca trực',
                })
            ).unwrap()

            if (result?.da_khoa_tai_khoan) {
                Modal.warning({
                    title: 'Cảnh báo vi phạm No-show!',
                    content: result?.canh_bao || 'Người bệnh đã vi phạm No-show 3 lần. Hệ thống đã tự động khóa quyền tự đặt lịch trực tuyến!',
                })
            } else {
                message.warning('Đã ghi nhận người bệnh vắng mặt (No-show)')
            }

            setNoShowAppointment(null)
            setNoShowNote('')
            loadAppointments()
        } catch {
        } finally {
            setIsNoShowLoading(false)
        }
    }

    const handleProcessUnconfirmed = () => {
        Modal.confirm({
            title: 'Quét tự động hủy ca chưa xác nhận & Đôn Waitlist?',
            icon: <ExclamationCircleOutlined className="text-clinic-warning" />,
            content: (
                <div className="text-xs text-clinic-text-secondary space-y-1.5 mt-2">
                    <p>
                        Hệ thống sẽ quét các lịch hẹn ở trạng thái <strong>Chờ xác nhận</strong> cách giờ khám <strong>dưới 02 tiếng</strong> mà người bệnh chưa phản hồi.
                    </p>
                    <p>
                        Các lịch này sẽ chuyển sang trạng thái <strong>Tự động hủy</strong>, đồng thời hệ thống tự động thông báo giữ slot khám 30 phút cho người đứng đầu <strong>Danh sách chờ (Waitlist)</strong>.
                    </p>
                </div>
            ),
            okText: 'Xác nhận quét tự động',
            cancelText: 'Bỏ qua',
            okButtonProps: { className: '!bg-clinic-warning hover:!bg-clinic-navy !border-clinic-warning font-bold' },
            onOk: async () => {
                setIsProcessingUnconfirmed(true)
                try {
                    const result = await dispatch(processUnconfirmedAppointmentsAsync({ hoursThreshold: 2.0 })).unwrap()
                    message.success(`Hoàn tất: Đã hủy ${result?.so_lich_tu_dong_huy ?? 0} ca chưa xác nhận, đôn ${result?.so_nguoi_don_waitlist ?? 0} người từ Waitlist!`)
                    loadAppointments()
                } catch {
                } finally {
                    setIsProcessingUnconfirmed(false)
                }
            },
        })
    }

    const handleQuickSearch = async () => {
        if (!quickSearchText.trim()) {
            message.info('Vui lòng nhập Mã hẹn, SĐT hoặc Tên bệnh nhân')
            return
        }
        setIsQuickSearching(true)
        try {
            const results = await dispatch(
                searchAppointmentsAsync({
                    q: quickSearchText.trim(),
                    queryDate: selectedDate || undefined,
                })
            ).unwrap()
            setQuickSearchResults(Array.isArray(results) ? results : [])
        } catch {
        } finally {
            setIsQuickSearching(false)
        }
    }

    const columns = [
        {
            title: 'Mã lịch hẹn',
            dataIndex: 'appointmentCode',
            key: 'appointmentCode',
            width: 185,
            render: (code, record) => {
                const displayCode = code || record.ma_lich_kham || `APT-${record.id}`
                const isWalkIn = String(displayCode).toUpperCase().includes('WLK') || record.loai_hang_doi === 'vang_lai' || record.isWalkIn
                return (
                    <div className="space-y-1">
                        <span className="font-mono font-bold text-clinic-cta block text-xs tabular-nums">{displayCode}</span>
                        {isWalkIn ? (
                            <span className="medpro-badge-warning">
                                Vãng lai
                            </span>
                        ) : (
                            <span className="medpro-badge-info">
                                Đặt trước
                            </span>
                        )}
                    </div>
                )
            },
        },
        {
            title: 'Bệnh nhân',
            key: 'patient',
            width: 210,
            render: (_, record) => {
                const pat = patients.find((p) => p.id === (record.patientId || record.benh_nhan_id))
                const fullName = record.ten_benh_nhan || pat?.fullName || 'N/A'
                const phone = record.so_dien_thoai || pat?.phone || ''
                const code = pat?.patientCode || (record.benh_nhan_id ? `BN-${record.benh_nhan_id}` : '')
                return (
                    <div>
                        <div className="font-bold text-clinic-navy text-xs">{fullName}</div>
                        <div className="text-clinic-text-muted text-xs flex items-center gap-1.5 mt-0.5 tabular-nums">
                            <span>{phone}</span>
                            {code && (
                                <>
                                    <span>·</span>
                                    <span className="font-mono text-clinic-text-secondary">{code}</span>
                                </>
                            )}
                        </div>
                    </div>
                )
            },
        },
        {
            title: 'Khung giờ khám',
            dataIndex: 'timeSlot',
            key: 'timeSlot',
            width: 145,
            render: (slot, record) => {
                const timeStr = slot || record.gio_kham || 'Theo ca'
                const dateStr = record.appointmentDate || record.ngay_kham || selectedDate
                const shiftLabel = record.ca_kham === 'sang' ? 'Ca sáng' : (record.ca_kham === 'chieu' ? 'Ca chiều' : '')
                return (
                    <div className="tabular-nums">
                        <span className="font-semibold text-clinic-navy block text-xs">{timeStr}</span>
                        <div className="text-xs text-clinic-text-muted flex items-center gap-1">
                            <span>{dateStr}</span>
                            {shiftLabel && <span className="text-clinic-cta font-medium">({shiftLabel})</span>}
                        </div>
                    </div>
                )
            },
        },
        {
            title: 'Chuyên khoa & Bác sĩ',
            key: 'specialty',
            render: (_, record) => {
                const dep = departments.find((d) => d.id === (record.departmentId || record.chuyen_khoa_id))
                const doc = doctors.find((d) => d.id === (record.doctorId || record.bac_si_id))
                const room = rooms.find((r) => r.id === record.roomId)
                const depName = record.ten_chuyen_khoa || dep?.name || 'Khám chuyên khoa'
                const rawDocName = record.ten_bac_si || doc?.name || ''
                const docName = rawDocName ? formatDoctorName(rawDocName) : 'Theo phân bổ'
                const roomName = record.phong_kham || room?.name || ''
                return (
                    <div className="text-xs">
                        <span className="font-semibold text-clinic-navy block">{depName}</span>
                        <span className="text-clinic-text-secondary text-xs">
                            {docName} {roomName && `(${roomName})`}
                        </span>
                    </div>
                )
            },
        },
        {
            title: 'Trạng thái',
            dataIndex: 'status',
            key: 'status',
            width: 175,
            render: (status, record) => {
                const rawSt = String(status || record.trang_thai_lich || '').toLowerCase()
                let cfg = APPOINTMENT_STATUS_LABELS[rawSt] || APPOINTMENT_STATUS_LABELS[rawSt.toUpperCase()] || { label: status || 'Chờ khám', color: 'default' }

                if (rawSt === 'da_dat' || rawSt === 'booked' || rawSt === 'da_xac_nhan' || rawSt === 'confirmed') {
                    cfg = { label: 'Đã xác nhận', color: 'blue' }
                } else if (rawSt === 'da_tiep_nhan' || rawSt === 'da_den' || rawSt === 'checked_in') {
                    cfg = { label: 'Đã tiếp nhận', color: 'green' }
                } else if (rawSt === 'dang_kham') {
                    cfg = { label: 'Đang khám', color: 'processing' }
                } else if (rawSt === 'da_kham') {
                    cfg = { label: 'Đã khám', color: 'purple' }
                } else if (rawSt === 'cho_xac_nhan') {
                    cfg = { label: 'Chờ xác nhận', color: 'gold' }
                } else if (rawSt === 'no_show' || rawSt === 'vang_mat') {
                    cfg = { label: 'Vắng mặt', color: 'default' }
                } else if (rawSt === 'tu_dong_huy') {
                    cfg = { label: 'Tự động hủy', color: 'red' }
                } else if (rawSt === 'da_huy') {
                    cfg = { label: 'Đã hủy', color: 'red' }
                }

                const queueStatusMap = {
                    cho_kham: { label: 'Chờ khám', color: 'cyan' },
                    dang_kham: { label: 'Đang khám', color: 'processing' },
                    tam_hoan: { label: 'Tạm hoãn', color: 'gold' },
                    da_dong_ve: { label: 'Đã đóng vé', color: 'default' },
                    da_kham: { label: 'Đã khám', color: 'green' },
                    bo_kham: { label: 'Bỏ khám', color: 'default' },
                }
                const rawQueueSt = String(record.trang_thai_hang_doi || '').toLowerCase()
                const queueCfg = queueStatusMap[rawQueueSt]

                return (
                    <Space orientation="vertical" size={2}>
                        <Tag color={cfg.color} className="font-semibold text-xs">
                            {cfg.label}
                        </Tag>
                        {queueCfg && (
                            <Tag color={queueCfg.color} className="text-xs font-medium m-0">
                                Hàng đợi: {queueCfg.label}
                            </Tag>
                        )}
                        {record.so_thu_tu_kham && (
                            <span className="text-xs font-mono font-bold text-clinic-success tabular-nums">
                                STT: #{record.so_thu_tu_kham}
                            </span>
                        )}
                    </Space>
                )
            },
        },
        {
            title: 'Thao tác',
            key: 'actions',
            width: 220,
            align: 'right',
            render: (_, record) => {
                const rawSt = String(record.status || record.trang_thai_lich || '').toLowerCase()
                const isPendingConfirm = rawSt === 'cho_xac_nhan'
                const isConfirmed = rawSt === 'da_dat' || rawSt === 'booked' || rawSt === 'confirmed' || rawSt === 'da_xac_nhan'

                return (
                    <Space size="small">
                        {canMutateReception && isPendingConfirm && (
                            <Button
                                size="small"
                                type="primary"
                                icon={<CheckOutlined />}
                                loading={confirmingId === record.id}
                                className="medpro-btn-primary text-xs font-bold"
                                onClick={() => handleConfirmAppointment(record)}
                            >
                                Xác nhận
                            </Button>
                        )}

                        {isConfirmed && (
                            <>
                                {canMutateReception && (
                                    <Button
                                        size="small"
                                        type="primary"
                                        icon={<CheckCircleOutlined />}
                                        loading={checkingInId === record.id}
                                        className="medpro-btn-primary text-xs font-bold"
                                        onClick={() => handleOneTouchCheckIn(record)}
                                    >
                                        Check-in
                                    </Button>
                                )}
                                {canMarkNoShow && (
                                    <Button
                                        size="small"
                                        icon={<UserDeleteOutlined />}
                                        className="text-clinic-warning border-clinic-warning-border hover:bg-clinic-warning-bg text-xs"
                                        onClick={() => setNoShowAppointment(record)}
                                    >
                                        Vắng mặt
                                    </Button>
                                )}
                            </>
                        )}

                        <Button
                            size="small"
                            onClick={() => setSelectedAppointment(record)}
                            className="medpro-btn-outline !h-8 !px-3 text-xs"
                        >
                            Chi tiết
                        </Button>
                    </Space>
                )
            },
        },
    ]

    return (
        <div className="space-y-4">
            <div className="medpro-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h2 className="text-heading text-clinic-text">
                            Quản lý lịch hẹn tiếp đón
                        </h2>
                        <span className="text-xs text-clinic-text-secondary">
                            Quản lý vòng đời lịch khám: Tra cứu nhanh tại quầy, xác nhận lịch hẹn, check-in cấp số thứ tự và ghi nhận vắng mặt.
                        </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            icon={<SearchOutlined />}
                            onClick={() => setIsQuickSearchOpen(true)}
                            className="medpro-btn-outline !h-8 !px-3 text-xs font-semibold"
                        >
                            Tra cứu nhanh
                        </Button>
                        {canMutateReception && (
                            <Button
                                icon={<ThunderboltOutlined />}
                                onClick={handleProcessUnconfirmed}
                                loading={isProcessingUnconfirmed}
                                title="Quét lịch quá hạn"
                                aria-label="Quét lịch quá hạn"
                                className="medpro-btn-secondary !w-8 !h-8 !p-0 flex items-center justify-center"
                            />
                        )}
                        <Button
                            icon={<SyncOutlined spin={loading} />}
                            onClick={loadAppointments}
                            title="Làm mới"
                            aria-label="Làm mới"
                            className="medpro-btn-outline !w-8 !h-8 !p-0 flex items-center justify-center"
                        />
                        <Segmented
                            value={viewMode}
                            onChange={setViewMode}
                            options={[
                                { label: 'Bảng dữ liệu', value: 'TABLE', icon: <TableOutlined /> },
                                { label: 'Khung giờ khám', value: 'SCHEDULE_SLOTS', icon: <CalendarOutlined /> },
                            ]}
                        />
                        {canMutateReception && (
                            <Button
                                type="primary"
                                icon={<PlusOutlined />}
                                onClick={() => setIsCreateModalOpen(true)}
                                className="medpro-btn-primary !h-8 !px-4 text-xs font-bold"
                            >
                                Đặt lịch mới
                            </Button>
                        )}
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-2 border-t border-clinic-border text-xs">
                    <div>
                        <Input
                            prefix={<SearchOutlined className="text-clinic-text-muted" />}
                            placeholder="Mã hẹn, tên BN, SĐT..."
                            aria-label="Tìm theo mã hẹn, tên bệnh nhân hoặc SĐT"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            onPressEnter={() => {
                                setDebouncedSearch(searchQuery.trim())
                                setPage(1)
                            }}
                            allowClear
                        />
                    </div>
                    <div>
                        <DatePicker
                            className="w-full"
                            format="DD/MM/YYYY"
                            value={selectedDate ? dayjs(selectedDate) : null}
                            onChange={(date) => {
                                setSelectedDate(date ? date.format('YYYY-MM-DD') : '')
                                setPage(1)
                            }}
                            placeholder="Chọn ngày khám"
                            aria-label="Chọn ngày khám"
                        />
                    </div>
                    <div>
                        <Select
                            className="w-full"
                            aria-label="Lọc theo ca khám"
                            value={selectedShift}
                            onChange={(val) => {
                                setSelectedShift(val ?? '')
                                setPage(1)
                            }}
                            options={[
                                { value: '', label: 'Tất cả ca khám' },
                                { value: 'sang', label: 'Ca sáng' },
                                { value: 'chieu', label: 'Ca chiều' },
                            ]}
                        />
                    </div>
                    <div>
                        <Select
                            className="w-full"
                            aria-label="Lọc theo chuyên khoa"
                            value={selectedDep}
                            onChange={(val) => {
                                setSelectedDep(val ?? '')
                                setPage(1)
                            }}
                            options={[
                                { value: '', label: 'Tất cả chuyên khoa' },
                                ...departments.map((d) => ({ value: d.id, label: d.name })),
                            ]}
                        />
                    </div>
                    <div>
                        <Select
                            className="w-full"
                            aria-label="Lọc theo bác sĩ"
                            value={selectedDoctor}
                            onChange={(val) => {
                                setSelectedDoctor(val ?? '')
                                setPage(1)
                            }}
                            options={[
                                { value: '', label: 'Tất cả bác sĩ' },
                                ...doctors.map((d) => ({ value: d.id, label: d.name })),
                            ]}
                        />
                    </div>
                    <div>
                        <Select
                            className="w-full"
                            aria-label="Lọc theo trạng thái lịch"
                            value={selectedStatus}
                            onChange={(val) => {
                                setSelectedStatus(val ?? '')
                                setPage(1)
                            }}
                            options={[
                                { value: '', label: 'Tất cả trạng thái' },
                                { value: 'cho_xac_nhan', label: 'Chờ xác nhận' },
                                { value: 'da_xac_nhan', label: 'Đã xác nhận' },
                                { value: 'da_tiep_nhan', label: 'Đã tiếp nhận' },
                                { value: 'dang_kham', label: 'Đang khám' },
                                { value: 'da_kham', label: 'Đã khám xong' },
                                { value: 'no_show', label: 'Vắng mặt' },
                                { value: 'tu_dong_huy', label: 'Tự động hủy' },
                                { value: 'da_huy', label: 'Đã hủy' },
                            ]}
                        />
                    </div>
                </div>

                <div className="flex items-center justify-between text-xs text-clinic-text-secondary pt-1 tabular-nums">
                    <span>
                        Tổng số: <strong className="text-clinic-navy">{appointmentsPagination?.totalItems ?? appointments.length}</strong> lịch hẹn
                        {selectedDate && <span className="ml-1 text-clinic-text-muted">(Ngày: {dayjs(selectedDate).format('DD/MM/YYYY')})</span>}
                    </span>
                    {(searchQuery || selectedShift || selectedDep || selectedDoctor || selectedStatus || selectedDate !== dayjs().format('YYYY-MM-DD')) && (
                        <button
                            type="button"
                            onClick={handleClearFilters}
                            className="text-clinic-cta hover:underline font-semibold cursor-pointer"
                        >
                            Đặt lại bộ lọc về hôm nay
                        </button>
                    )}
                </div>
            </div>

            {viewMode === 'TABLE' ? (
                <div className="medpro-card overflow-hidden">
                    <Table
                        columns={columns}
                        dataSource={appointments}
                        rowKey={(r) => r.id || r.ma_lich_kham}
                        pagination={{
                            current: appointmentsPagination?.page || page,
                            pageSize: appointmentsPagination?.pageSize || pageSize,
                            total: appointmentsPagination?.totalItems || appointments.length,
                            showSizeChanger: true,
                            pageSizeOptions: ['10', '15', '20', '50'],
                            onChange: (p, s) => {
                                setPage(p)
                                setPageSize(s)
                            },
                        }}
                        size="middle"
                        loading={loading}
                        locale={{ emptyText: 'Không có lịch hẹn nào phù hợp với bộ lọc' }}
                    />
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    {['07:30', '08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '13:30', '14:00', '14:30', '15:00', '15:30'].map(
                        (slotPrefix) => {
                            const appsInSlot = appointments.filter((a) => {
                                const timeStr = a.timeSlot || a.gio_kham || ''
                                return timeStr.startsWith(slotPrefix)
                            })
                            return (
                                <div key={slotPrefix} className="medpro-card p-4 space-y-3">
                                    <div className="flex items-center justify-between border-b border-clinic-border pb-2 tabular-nums">
                                        <span className="font-bold text-clinic-navy text-xs flex items-center gap-1.5">
                                            <CalendarOutlined /> Khung giờ: {slotPrefix}
                                        </span>
                                        <span className={appsInSlot.length > 2 ? 'medpro-badge-danger text-xs' : 'medpro-badge-info text-xs'}>
                                            {appsInSlot.length} lịch
                                        </span>
                                    </div>

                                    <div className="space-y-2">
                                        {appsInSlot.length === 0 ? (
                                            <div className="text-center py-4 text-clinic-text-subtle text-xs">
                                                Khung giờ còn trống
                                            </div>
                                        ) : (
                                            appsInSlot.map((app) => {
                                                const pat = patients.find((p) => p.id === (app.patientId || app.benh_nhan_id))
                                                const doc = doctors.find((d) => d.id === (app.doctorId || app.bac_si_id))
                                                const rawSt = String(app.status || app.trang_thai_lich || '').toLowerCase()
                                                const isArrived = rawSt === 'da_den' || rawSt === 'da_tiep_nhan' || rawSt === 'checked_in'
                                                const canCheckIn = canMutateReception && (rawSt === 'da_dat' || rawSt === 'da_xac_nhan' || rawSt === 'cho_xac_nhan' || rawSt === 'booked' || rawSt === 'confirmed')
                                                const patName = app.ten_benh_nhan || pat?.fullName || 'Bệnh nhân'
                                                const slotBadge = isArrived
                                                    ? { text: 'Đã đến', cls: 'medpro-badge-success text-xs' }
                                                    : rawSt === 'dang_kham'
                                                      ? { text: 'Đang khám', cls: 'medpro-badge-info text-xs' }
                                                      : rawSt === 'da_kham'
                                                        ? { text: 'Đã khám', cls: 'medpro-badge-success text-xs' }
                                                        : rawSt === 'no_show' || rawSt === 'vang_mat'
                                                          ? { text: 'Vắng mặt', cls: 'medpro-badge-neutral text-xs' }
                                                          : rawSt === 'da_huy' || rawSt === 'tu_dong_huy'
                                                            ? { text: 'Đã hủy', cls: 'medpro-badge-danger text-xs' }
                                                            : { text: 'Đã xác nhận', cls: 'medpro-badge-info text-xs' }

                                                return (
                                                    <div
                                                        key={app.id}
                                                        className="p-2.5 rounded-[6px] bg-clinic-bg hover:bg-clinic-surface-tint border border-clinic-border text-xs space-y-1.5 transition"
                                                    >
                                                        <div className="flex justify-between items-center gap-1.5">
                                                            <span className="font-bold text-clinic-navy truncate">{patName}</span>
                                                            <span className={slotBadge.cls}>
                                                                {slotBadge.text}
                                                            </span>
                                                        </div>
                                                        <div className="text-xs text-clinic-text-secondary">
                                                            {formatDoctorName(app.ten_bac_si || doc?.name) || 'Theo phân bổ ca'}
                                                        </div>
                                                        {canCheckIn && (
                                                            <Button
                                                                size="small"
                                                                type="primary"
                                                                icon={<CheckCircleOutlined />}
                                                                loading={checkingInId === app.id}
                                                                onClick={(e) => {
                                                                    e.stopPropagation()
                                                                    handleOneTouchCheckIn(app)
                                                                }}
                                                                className="medpro-btn-primary w-full text-xs font-bold"
                                                            >
                                                                Check-in 1 chạm
                                                            </Button>
                                                        )}
                                                    </div>
                                                )
                                            })
                                        )}
                                    </div>
                                </div>
                            )
                        }
                    )}
                </div>
            )}

            <Modal
                title={
                    <div className="flex items-center gap-2 text-clinic-warning font-bold">
                        <UserDeleteOutlined />
                        <span>Ghi nhận người bệnh Vắng mặt (No-Show)</span>
                    </div>
                }
                open={Boolean(noShowAppointment)}
                onCancel={() => {
                    setNoShowAppointment(null)
                    setNoShowNote('')
                }}
                footer={[
                    <Button key="back" onClick={() => setNoShowAppointment(null)}>
                        Bỏ qua
                    </Button>,
                    <Button
                        key="submit"
                        type="primary"
                        className="!bg-clinic-warning hover:!bg-clinic-navy !border-clinic-warning font-semibold text-clinic-surface"
                        loading={isNoShowLoading}
                        onClick={handleConfirmNoShow}
                    >
                        Xác nhận vi phạm No-Show
                    </Button>,
                ]}
            >
                {noShowAppointment && (
                    <div className="space-y-3 py-2 text-xs">
                        <div className="p-3 bg-clinic-warning-bg rounded-[6px] border border-clinic-warning-border text-clinic-navy space-y-1 tabular-nums">
                            <p>
                                <strong>Lịch khám:</strong> {noShowAppointment.ma_lich_kham || `APT-${noShowAppointment.id}`} - {noShowAppointment.gio_kham} ngày {noShowAppointment.ngay_kham}
                            </p>
                            <p>
                                <strong>Bệnh nhân:</strong> {noShowAppointment.ten_benh_nhan} (SĐT: {noShowAppointment.so_dien_thoai || 'N/A'})
                            </p>
                        </div>
                        <div>
                            <label className="block font-semibold text-clinic-navy mb-1">Ghi chú xác minh từ Lễ tân / Bác sĩ:</label>
                            <Input.TextArea
                                rows={3}
                                placeholder="Ví dụ: Đã gọi điện 3 lần người bệnh không nhấc máy, ca trực đã kết thúc..."
                                value={noShowNote}
                                onChange={(e) => setNoShowNote(e.target.value)}
                            />
                        </div>
                    </div>
                )}
            </Modal>

            <Drawer
                title={
                    <div className="flex items-center gap-2">
                        <QrcodeOutlined className="text-clinic-cta" />
                        <span className="font-bold text-clinic-navy">Tra cứu nhanh Lịch hẹn tại Quầy tiếp đón</span>
                    </div>
                }
                placement="right"
                size={520}
                open={isQuickSearchOpen}
                onClose={() => setIsQuickSearchOpen(false)}
            >
                <div className="space-y-4 text-xs">
                    <p className="text-clinic-text-secondary">
                        Nhập Mã lịch hẹn (APT-...), Số điện thoại hoặc Họ tên người bệnh để tra cứu tức thì thông tin đăng ký khám trong ngày.
                    </p>
                    <div className="flex gap-2">
                        <Input
                            placeholder="Gõ mã APT, SĐT, hoặc Tên bệnh nhân..."
                            value={quickSearchText}
                            onChange={(e) => setQuickSearchText(e.target.value)}
                            onPressEnter={handleQuickSearch}
                            allowClear
                        />
                        <Button
                            type="primary"
                            icon={<SearchOutlined />}
                            onClick={handleQuickSearch}
                            loading={isQuickSearching}
                            className="medpro-btn-primary !h-8 !px-4 text-xs font-bold"
                        >
                            Tra cứu
                        </Button>
                    </div>

                    <div className="pt-2">
                        {isQuickSearching ? (
                            <div className="text-center py-8">
                                <Spin />
                                <p className="text-clinic-text-muted mt-2">Đang tìm kiếm lịch hẹn...</p>
                            </div>
                        ) : quickSearchResults.length === 0 ? (
                            <Empty description="Chưa có kết quả tra cứu phù hợp" className="py-8" />
                        ) : (
                            <div className="space-y-3">
                                {quickSearchResults.map((item) => {
                                    const rawStatus = String(item.trang_thai_lich || item.trang_thai || '').toLowerCase()
                                    const isAlreadyQueued =
                                        Boolean(item.ticket_id) ||
                                        Boolean(item.so_thu_tu_kham) ||
                                        item.is_checked_in === true ||
                                        ['da_tiep_nhan', 'checked_in', 'da_den', 'dang_kham', 'da_kham'].includes(rawStatus) ||
                                        Boolean(item.trang_thai_hang_doi)
                                    const isEnded = ['da_huy', 'tu_dong_huy', 'no_show', 'vang_mat', 'da_kham', 'dang_kham'].includes(rawStatus)
                                    const canCheckIn = canMutateReception && !isAlreadyQueued && !isEnded

                                    let badgeLabel = item.trang_thai || 'Đã xác nhận'
                                    let badgeClass = 'medpro-badge-info'
                                    if (rawStatus === 'da_kham') {
                                        badgeLabel = 'Đã khám'
                                        badgeClass = 'medpro-badge-success'
                                    } else if (isAlreadyQueued) {
                                        badgeLabel = 'Đã tiếp nhận'
                                        badgeClass = 'medpro-badge-success'
                                    } else if (rawStatus === 'tu_dong_huy') {
                                        badgeLabel = 'Tự động hủy'
                                        badgeClass = 'medpro-badge-danger'
                                    } else if (rawStatus === 'da_huy') {
                                        badgeLabel = 'Đã hủy'
                                        badgeClass = 'medpro-badge-danger'
                                    } else if (rawStatus === 'no_show' || rawStatus === 'vang_mat') {
                                        badgeLabel = 'Vắng mặt'
                                        badgeClass = 'medpro-badge-neutral'
                                    }

                                    return (
                                        <Card key={item.lich_kham_id || item.id} size="small" className="border-clinic-border rounded-[6px] hover:border-clinic-cta transition">
                                            <div className="flex justify-between items-start gap-2">
                                                <div>
                                                    <span className="font-mono font-bold text-clinic-cta text-xs block tabular-nums">
                                                        {item.ma_lich_kham}
                                                    </span>
                                                    <div className="font-bold text-clinic-navy mt-0.5">{item.ten_benh_nhan}</div>
                                                    <div className="text-clinic-text-muted text-xs tabular-nums">SĐT: {item.so_dien_thoai}</div>
                                                </div>
                                                <span className={`${badgeClass} font-semibold`}>
                                                    {badgeLabel}
                                                </span>
                                            </div>

                                            <div className="mt-2.5 pt-2 border-t border-clinic-border space-y-1 text-clinic-text-secondary text-xs">
                                                <div><strong>Chuyên khoa:</strong> {item.ten_chuyen_khoa}</div>
                                                <div><strong>Bác sĩ:</strong> {item.ten_bac_si}</div>
                                                <div><strong>Phòng khám:</strong> {item.phong_kham || 'Theo điều phối'}</div>
                                                <div><strong>Giờ khám:</strong> <span className="font-bold text-clinic-navy tabular-nums">{item.gio_kham}</span> ({item.ngay_kham})</div>
                                            </div>

                                            {isAlreadyQueued ? (
                                                <div className="mt-3 px-3 py-2 bg-clinic-success-bg border border-clinic-success-border rounded-[6px] text-clinic-success text-xs font-semibold flex items-center justify-between">
                                                    <span className="inline-flex items-center gap-1.5">
                                                        <CheckCircleOutlined />
                                                        <span>Đã tiếp nhận vào hàng đợi</span>
                                                    </span>
                                                    {item.so_thu_tu_kham && (
                                                        <span className="font-mono bg-clinic-success text-clinic-surface px-2 py-0.5 rounded-[4px] text-xs tabular-nums">
                                                            STT: #{item.so_thu_tu_kham}
                                                        </span>
                                                    )}
                                                </div>
                                            ) : canCheckIn ? (
                                                <Button
                                                    type="primary"
                                                    size="small"
                                                    icon={<CheckCircleOutlined />}
                                                    loading={checkingInId === (item.lich_kham_id || item.id)}
                                                    onClick={() => handleOneTouchCheckIn({ ...item, id: item.lich_kham_id || item.id })}
                                                    className="medpro-btn-primary w-full mt-3 text-xs font-bold"
                                                >
                                                    Xác nhận Check-in ngay (Cấp STT)
                                                </Button>
                                            ) : null}
                                        </Card>
                                    )
                                })}
                            </div>
                        )}
                    </div>
                </div>
            </Drawer>

            <AppointmentFormModal open={isCreateModalOpen} onClose={() => setIsCreateModalOpen(false)} />
            <AppointmentDetailModal
                appointment={selectedAppointment}
                open={Boolean(selectedAppointment)}
                onClose={() => {
                    setSelectedAppointment(null)
                    loadAppointments()
                }}
                onCheckInClick={(app) => {
                    handleOneTouchCheckIn(app)
                }}
            />
            <CheckInReceiptModal
                open={isReceiptModalOpen}
                onClose={() => setIsReceiptModalOpen(false)}
                queueEntry={selectedTicketForPrint}
            />
        </div>
    )
}
