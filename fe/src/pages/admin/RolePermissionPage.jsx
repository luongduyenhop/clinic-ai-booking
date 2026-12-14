import { useEffect, useState } from 'react'
import { useLocation, Link } from 'react-router-dom'
import DoctorLeaveManagementTab from '../../components/admin/DoctorLeaveManagementTab'
import DoctorScheduleManagementTab from '../../components/admin/DoctorScheduleManagementTab'
import AdminStaffManagementTab from '../../components/admin/AdminStaffManagementTab'
import { adminService } from '../../services/admin/AdminService'
import { PERMISSION_MODULES_23, getPermissionModuleLabel } from '../../utils/helpers/clinicConfigHelpers'
import { onActivateKeyDown } from '../../utils/helpers/a11yHelpers'
import {
    ShieldCheck,
    UserGear,
    CalendarCheck,
    CalendarPlus,
} from '../../components/common/ClinicIcon'

const ROLE_DISPLAY_NAMES = {
    le_tan: 'Lễ tân – Thu ngân',
    thu_ngan: 'Thu ngân (quyền như Lễ tân – Thu ngân)',
}

export default function RolePermissionPage() {
    const location = useLocation()
    const searchParams = new URLSearchParams(location.search)
    const isLeaveMode = searchParams.get('tab') === 'nghi-phep' || location.pathname.includes('nghi-phep')
    const isScheduleMode = searchParams.get('tab') === 'phan-lich' || location.pathname.includes('phan-lich') || location.pathname.includes('lich-lam-viec')
    const isStaffMode = !isLeaveMode && !isScheduleMode && (location.pathname.includes('nhan-vien') || searchParams.get('tab') === 'nhan-vien')

    const [roles, setRoles] = useState([])
    const [rbacLoading, setRbacLoading] = useState(false)
    const [rbacError, setRbacError] = useState('')
    const permissionModules = PERMISSION_MODULES_23

    const [selectedRole, setSelectedRole] = useState({})

    const roleFromDb = (role) => ({
        id: role.ma_vai_tro,
        maVaiTro: role.ma_vai_tro,
        tenVaiTro: ROLE_DISPLAY_NAMES[role.ma_vai_tro] || role.ten_vai_tro,
        moTa: role.mo_ta,
        permissions: permissionModules.map((module, index) => {
            const codes = new Set(role.permission_codes || [])
            return {
                stt: index + 1,
                xem: codes.has(`${module.maPhanHe}.view`),
                them: codes.has(`${module.maPhanHe}.create`),
                sua: codes.has(`${module.maPhanHe}.update`),
                xoa: codes.has(`${module.maPhanHe}.delete`),
                inXuat: codes.has(`${module.maPhanHe}.export`),
            }
        }),
    })

    const loadRoles = async () => {
        setRbacLoading(true)
        setRbacError('')
        try {
            const data = await adminService.getRBACRolesAdmin()
            const mapped = data.map(roleFromDb)
            setRoles(mapped)
            setSelectedRole((current) => mapped.find((role) => role.id === current.id) || mapped[0] || {})
        } catch (error) {
            setRbacError(error?.response?.data?.message || 'Không tải được ma trận phân quyền từ hệ thống.')
        } finally {
            setRbacLoading(false)
        }
    }

    useEffect(() => { loadRoles() }, [])


    return (
        <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1 bg-clinic-surface-subtle p-1 rounded-md border border-clinic-border">
                    <Link
                        to="/admin/phan-quyen"
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] text-xs font-semibold transition-colors ${
                            !isStaffMode && !isLeaveMode && !isScheduleMode
                                ? 'bg-clinic-navy text-clinic-surface'
                                : 'text-clinic-text-secondary hover:text-clinic-navy'
                        }`}
                    >
                        <ShieldCheck size={14} weight={!isStaffMode && !isLeaveMode && !isScheduleMode ? 'fill' : 'duotone'} />
                        <span>Ma trận phân quyền (23 module)</span>
                    </Link>
                    <Link
                        to="/admin/nhan-vien"
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] text-xs font-semibold transition-colors ${
                            isStaffMode
                                ? 'bg-clinic-navy text-clinic-surface'
                                : 'text-clinic-text-secondary hover:text-clinic-navy'
                        }`}
                    >
                        <UserGear size={14} weight={isStaffMode ? 'fill' : 'duotone'} />
                        <span>Nhân sự và chứng chỉ CCHN</span>
                    </Link>
                    <Link
                        to="/admin/nhan-vien?tab=phan-lich"
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] text-xs font-semibold transition-colors ${
                            isScheduleMode
                                ? 'bg-clinic-navy text-clinic-surface'
                                : 'text-clinic-text-secondary hover:text-clinic-navy'
                        }`}
                    >
                        <CalendarPlus size={14} weight={isScheduleMode ? 'fill' : 'duotone'} />
                        <span>Phân lịch trực và ca khám</span>
                    </Link>
                    <Link
                        to="/admin/nhan-vien?tab=nghi-phep"
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] text-xs font-semibold transition-colors ${
                            isLeaveMode
                                ? 'bg-clinic-navy text-clinic-surface'
                                : 'text-clinic-text-secondary hover:text-clinic-navy'
                        }`}
                    >
                        <CalendarCheck size={14} weight={isLeaveMode ? 'fill' : 'duotone'} />
                        <span>Duyệt nghỉ phép và điều phối</span>
                    </Link>
                </div>
                <span className="text-xs text-clinic-text-secondary">
                    {isScheduleMode
                        ? 'Phân ca làm việc bác sĩ theo tuần, công suất slot và buồng khám'
                        : isLeaveMode
                        ? 'Phê duyệt đơn nghỉ phép, tự động khóa lịch trực và điều chuyển lịch khám'
                        : 'Quản trị vai trò, quyền hạn truy cập và kiểm soát điều kiện hành nghề'}
                </span>
            </div>

            {isStaffMode ? (
                <AdminStaffManagementTab />
            ) : isScheduleMode ? (
                <DoctorScheduleManagementTab />
            ) : isLeaveMode ? (
                <DoctorLeaveManagementTab />
            ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
                    <div className="lg:col-span-3 medpro-card overflow-hidden">
                        <div className="px-3.5 py-3 border-b border-clinic-border flex items-center justify-between gap-2">
                            <span className="text-subheading font-semibold text-clinic-navy">Danh sách vai trò ({roles.length})</span>
                            <button type="button" onClick={loadRoles} className="text-xs font-semibold text-clinic-cta hover:underline cursor-pointer">
                                Làm mới
                            </button>
                        </div>

                        {rbacError && (
                            <div role="alert" className="m-3 rounded-[6px] bg-clinic-danger-bg border border-clinic-danger-border p-3 text-xs font-medium text-clinic-danger">
                                {rbacError}
                            </div>
                        )}
                        {rbacLoading && <div className="p-3 text-xs text-clinic-text-muted">Đang tải vai trò từ hệ thống...</div>}

                        <div className="divide-y divide-clinic-border">
                            {roles.map((r) => (
                                <div
                                    key={r.id}
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => setSelectedRole({ ...r })}
                                    onKeyDown={onActivateKeyDown(() => setSelectedRole({ ...r }))}
                                    className={`px-3.5 py-3 cursor-pointer transition-colors ${
                                        selectedRole.id === r.id
                                            ? 'bg-clinic-accent-subtle text-clinic-navy'
                                            : 'bg-clinic-surface hover:bg-clinic-surface-subtle'
                                    }`}
                                >
                                    <div className="font-display font-semibold text-sm text-clinic-navy">{r.tenVaiTro}</div>
                                    <div className="text-xs text-clinic-text-secondary mt-0.5">{r.moTa}</div>
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="lg:col-span-9 medpro-card p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-clinic-border">
                            <div>
                                <h2 className="font-display font-semibold text-subheading text-clinic-navy">
                                    Ma trận phân quyền: {selectedRole.tenVaiTro}
                                </h2>
                                <p className="text-xs text-clinic-text-secondary">{selectedRole.moTa}</p>
                            </div>
                            <span className="medpro-badge-warning text-caption">Chỉ đọc · Tham khảo</span>
                        </div>

                        <p role="note" className="text-xs text-clinic-text-secondary bg-clinic-surface-subtle border border-clinic-border rounded-md px-3 py-2">
                            Bảng tham khảo. Quyền thực tế do hệ thống áp cố định theo vai trò; thay đổi bảng này không làm thay đổi quyền truy cập. Lễ tân và Thu ngân dùng chung quyền tiếp đón và thu viện phí.
                        </p>

                        <div className="overflow-x-auto overflow-y-auto max-h-[calc(100vh-230px)] border-t border-clinic-border -mx-4">
                            <table className="medpro-table w-full [&_th]:!px-2 [&_td]:!px-2">
                                <thead>
                                    <tr>
                                        <th className="w-10 text-center">STT</th>
                                        <th>Phân hệ nghiệp vụ (23 module)</th>
                                        <th className="w-14 text-center">Xem</th>
                                        <th className="w-14 text-center">Thêm</th>
                                        <th className="w-14 text-center">Sửa</th>
                                        <th className="w-14 text-center">Xóa</th>
                                        <th className="w-16 text-center whitespace-nowrap">In/Xuất</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {permissionModules.map((modName, idx) => {
                                        const perm = (selectedRole.permissions || [])[idx] || {
                                            stt: idx + 1,
                                            xem: false,
                                            them: false,
                                            sua: false,
                                            xoa: false,
                                            inXuat: false,
                                        }
                                        return (
                                            <tr key={modName.maPhanHe || idx}>
                                                <td className="tabular-nums text-center font-bold">{idx + 1}</td>
                                                <td className="font-semibold text-clinic-navy">{getPermissionModuleLabel(modName, idx)}</td>
                                                {['xem', 'them', 'sua', 'xoa', 'inXuat'].map((field) => (
                                                    <td key={field} className="text-center">
                                                        <input
                                                            type="checkbox"
                                                            checked={Boolean(perm[field])}
                                                            readOnly
                                                            disabled
                                                            aria-label={`${getPermissionModuleLabel(modName, idx)} - ${field}`}
                                                            className="w-4 h-4"
                                                        />
                                                    </td>
                                                ))}
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}
