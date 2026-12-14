import { useState, useMemo, useEffect } from 'react'
import { useSelector, useDispatch } from 'react-redux'
import { Table, Input, Button, Space } from 'antd'
import {
    SearchOutlined,
    UserAddOutlined,
    EditOutlined,
    WarningOutlined,
    EyeOutlined,
    SyncOutlined,
} from '../../components/common/ClinicIcon'
import dayjs from 'dayjs'
import PatientFormModal from '../../components/reception/PatientFormModal'
import PatientDetailDrawer from '../../components/reception/PatientDetailDrawer'
import AppointmentFormModal from '../../components/reception/AppointmentFormModal'
import { normalizeStaffRole } from '../../utils/constants/staffRoles'
import {
    searchPatientsAsync,
    fetchAppointmentsAsync,
    fetchFlowBoardAsync,
} from '../../redux/actions/reception/receptionAction'

const MUTABLE_PATIENT_ROLES = ['ADMIN', 'LE_TAN', 'RECEPTIONIST', 'RECEPTION_SUPERVISOR']

export default function PatientsPage() {
    const dispatch = useDispatch()
    const authUser = useSelector((state) => state.app?.auth?.user)
    const normalizedRole = normalizeStaffRole(authUser?.role || authUser?.vai_tro || '')
    const canMutatePatient = MUTABLE_PATIENT_ROLES.includes(normalizedRole)

    const {
        patients = [],
        patientPagination = { page: 1, pageSize: 15, totalItems: 0 },
        appointments = [],
        queueEntries = [],
        loading,
    } = useSelector((state) => state.reception)

    const [searchQuery, setSearchQuery] = useState('')
    const [filterDuplicateOnly, setFilterDuplicateOnly] = useState(false)
    const [selectedPatientId, setSelectedPatientId] = useState(null)
    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
    const [editPatient, setEditPatient] = useState(null)
    const [newAppPatientId, setNewAppPatientId] = useState(null)

    useEffect(() => {
        dispatch(searchPatientsAsync({ search: searchQuery, page: 1, pageSize: 15 }))
        dispatch(fetchAppointmentsAsync({ pageSize: 100 }))
        dispatch(fetchFlowBoardAsync())
    }, [dispatch])

    const handleSearch = (val) => {
        setSearchQuery(val)
        dispatch(searchPatientsAsync({ search: val, page: 1, pageSize: 15 }))
    }

    const handleTableChange = (pagination) => {
        dispatch(
            searchPatientsAsync({
                search: searchQuery,
                page: pagination.current,
                pageSize: pagination.pageSize,
            })
        )
    }

    const filteredPatients = useMemo(() => {
        if (!filterDuplicateOnly) return patients
        return patients.filter((p) => p.isDuplicateSuspect)
    }, [patients, filterDuplicateOnly])

    const columns = [
        {
            title: 'Mã hồ sơ',
            dataIndex: 'patientCode',
            key: 'patientCode',
            width: 140,
            render: (code, record) => (
                <div>
                    <span className="font-mono font-bold text-clinic-cta block tabular-nums">{code || `BN-${record.id}`}</span>
                    {record.isDuplicateSuspect && (
                        <span className="medpro-badge-danger text-xs mt-0.5">
                            Trùng hồ sơ
                        </span>
                    )}
                </div>
            ),
        },
        {
            title: 'Họ và tên người bệnh',
            dataIndex: 'fullName',
            key: 'fullName',
            width: 220,
            render: (name, record) => (
                <div>
                    <span className="font-bold text-clinic-navy block">{name}</span>
                    <span className="text-xs text-clinic-text-muted tabular-nums">
                        {record.gender === 'MALE' || record.gender === 'Nam'
                            ? 'Nam'
                            : record.gender === 'FEMALE' || record.gender === 'Nữ'
                            ? 'Nữ'
                            : 'Khác'}{' '}
                        · {record.dob ? dayjs(record.dob).format('DD/MM/YYYY') : 'Chưa có ngày sinh'}
                    </span>
                </div>
            ),
        },
        {
            title: 'Liên hệ & Định danh',
            key: 'contact',
            render: (_, record) => (
                <div className="text-xs space-y-0.5 tabular-nums">
                    <div>
                        SĐT: <strong className="text-clinic-navy">{record.phone}</strong>
                    </div>
                    <div className="text-clinic-text-secondary">
                        CCCD: {record.identityCard || <span className="text-clinic-text-subtle">Chưa có</span>}
                    </div>
                    {record.address && (
                        <div className="text-clinic-text-muted text-xs truncate max-w-xs">{record.address}</div>
                    )}
                </div>
            ),
        },
        {
            title: 'Lịch sử khám',
            key: 'historyStats',
            width: 140,
            render: (_, record) => {
                const appCount = appointments.filter(
                    (a) =>
                        (a.patientId && a.patientId === record.id) ||
                        (a.benh_nhan_id && a.benh_nhan_id === record.id) ||
                        (record.phone && a.so_dien_thoai === record.phone) ||
                        (record.patientCode && a.patientCode === record.patientCode)
                ).length
                const queueCount = queueEntries.filter(
                    (q) =>
                        (q.patientId && q.patientId === record.id) ||
                        (q.benh_nhan_id && q.benh_nhan_id === record.id) ||
                        (record.phone && q.phone === record.phone) ||
                        (record.patientCode && q.patientCode === record.patientCode)
                ).length
                return (
                    <div className="text-xs text-clinic-text-secondary space-y-0.5 tabular-nums">
                        <div>
                            Lịch hẹn: <strong className="text-clinic-cta">{appCount}</strong>
                        </div>
                        <div>
                            Đã khám: <strong className="text-clinic-success">{queueCount}</strong>
                        </div>
                    </div>
                )
            },
        },
        {
            title: 'Thao tác',
            key: 'actions',
            width: 170,
            align: 'right',
            render: (_, record) => (
                <Space size="small">
                    <Button
                        size="small"
                        icon={<EyeOutlined />}
                        onClick={() => setSelectedPatientId(record.id)}
                        className="text-xs"
                    >
                        Chi tiết
                    </Button>
                    {canMutatePatient && (
                        <Button
                            size="small"
                            icon={<EditOutlined />}
                            onClick={() => setEditPatient(record)}
                            className="text-xs"
                        >
                            Sửa
                        </Button>
                    )}
                </Space>
            ),
        },
    ]

    return (
        <div className="space-y-4">
            <div className="medpro-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h2 className="text-sm lg:text-base font-extrabold text-clinic-navy font-display">
                            Danh mục Hồ sơ Bệnh nhân
                        </h2>
                        <span className="text-xs text-clinic-text-secondary">
                            Tra cứu hồ sơ hành chính trực tiếp từ CSDL, kiểm tra mã định danh CCCD và lịch sử khám chữa bệnh
                        </span>
                    </div>
                    <div className="flex gap-2">
                        <Button
                            icon={<SyncOutlined />}
                            onClick={() => {
                                dispatch(searchPatientsAsync({ search: searchQuery, page: 1, pageSize: 15 }))
                                dispatch(fetchAppointmentsAsync({ pageSize: 100 }))
                                dispatch(fetchFlowBoardAsync())
                            }}
                            title="Làm mới"
                            aria-label="Làm mới"
                            className="medpro-btn-outline !w-8 !h-8 !p-0 flex items-center justify-center"
                        />
                        {canMutatePatient && (
                            <Button
                                type="primary"
                                icon={<UserAddOutlined />}
                                onClick={() => setIsCreateModalOpen(true)}
                                className="medpro-btn-primary !h-8 !px-4 text-xs font-bold"
                            >
                                Tạo hồ sơ mới
                            </Button>
                        )}
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-clinic-border">
                    <Input
                        prefix={<SearchOutlined className="text-clinic-text-muted" />}
                        placeholder="Tìm theo tên, SĐT, CCCD hoặc mã bệnh nhân..."
                        value={searchQuery}
                        onChange={(e) => handleSearch(e.target.value)}
                        className="w-full sm:w-80"
                        allowClear
                    />
                    <Button
                        type={filterDuplicateOnly ? 'primary' : 'default'}
                        danger={filterDuplicateOnly}
                        onClick={() => setFilterDuplicateOnly(!filterDuplicateOnly)}
                        icon={<WarningOutlined />}
                        className="text-xs font-semibold"
                    >
                        {filterDuplicateOnly ? 'Hiển thị tất cả' : 'Chỉ lọc hồ sơ nghi vấn trùng'}
                    </Button>
                </div>
            </div>

            <div className="medpro-card overflow-hidden">
                <Table
                    columns={columns}
                    dataSource={filteredPatients}
                    rowKey="id"
                    loading={loading}
                    pagination={{
                        current: patientPagination.page,
                        pageSize: patientPagination.pageSize,
                        total: patientPagination.totalItems,
                        showSizeChanger: true,
                        pageSizeOptions: [10, 15, 20, 50],
                        showTotal: (total) => `Tổng cộng ${total} bệnh nhân`,
                    }}
                    onChange={handleTableChange}
                    size="middle"
                    locale={{ emptyText: 'Chưa có hồ sơ bệnh nhân nào phù hợp' }}
                />
            </div>

            {canMutatePatient && (
                <PatientFormModal
                    open={isCreateModalOpen || Boolean(editPatient)}
                    editPatient={editPatient}
                    onClose={() => {
                        setIsCreateModalOpen(false)
                        setEditPatient(null)
                    }}
                />
            )}

            <PatientDetailDrawer
                patientId={selectedPatientId}
                open={Boolean(selectedPatientId)}
                onClose={() => setSelectedPatientId(null)}
                onEditClick={
                    canMutatePatient
                        ? (pat) => {
                              setSelectedPatientId(null)
                              setEditPatient(pat)
                          }
                        : null
                }
                onNewAppointmentClick={canMutatePatient ? (patId) => setNewAppPatientId(patId) : null}
            />

            {canMutatePatient && (
                <AppointmentFormModal
                    open={Boolean(newAppPatientId)}
                    defaultPatientId={newAppPatientId}
                    onClose={() => setNewAppPatientId(null)}
                />
            )}
        </div>
    )
}
