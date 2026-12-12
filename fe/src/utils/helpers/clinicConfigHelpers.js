export const PERMISSION_MODULES_23 = [
    { stt: 1, maPhanHe: 'SYS_ADMIN', tenPhanHe: 'Quản trị hệ thống & Cấu hình phòng khám' },
    { stt: 2, maPhanHe: 'PATIENT_MGT', tenPhanHe: 'Hồ sơ bệnh nhân & Thẻ định danh y tế' },
    { stt: 3, maPhanHe: 'APPOINTMENT', tenPhanHe: 'Quản lý lịch hẹn & Đặt khám trực tuyến' },
    { stt: 4, maPhanHe: 'RECEPTION', tenPhanHe: 'Tiếp đón - Đăng ký khám & Cấp số tự động' },
    { stt: 5, maPhanHe: 'CLINICAL_EXAM', tenPhanHe: 'Khám bệnh lâm sàng (Nội, Ngoại, TMH, Răng, Mắt)' },
    { stt: 6, maPhanHe: 'PHYSICAL_ROOM', tenPhanHe: 'Quản lý Buồng khám vật lý & Lưu lượng phòng' },
    { stt: 7, maPhanHe: 'PRESCRIPTION', tenPhanHe: 'Kê đơn thuốc điện tử & Liên thông Cổng Dược QG' },
    { stt: 8, maPhanHe: 'CASHIER_BILLING', tenPhanHe: 'Thu ngân - Viện phí & Quyết toán VietQR NAPAS 247' },
    { stt: 9, maPhanHe: 'PARACLINICAL_ORDER', tenPhanHe: 'Chỉ định Cận lâm sàng & Phiếu phẫu thủ thuật' },
    { stt: 10, maPhanHe: 'LAB_TESTING', tenPhanHe: 'Xét nghiệm Huyết học - Sinh hóa - Nước tiểu (LIS)' },
    { stt: 11, maPhanHe: 'DIAGNOSTIC_IMAGING', tenPhanHe: 'Chẩn đoán hình ảnh (X-quang, Siêu âm, Nội soi PACS)' },
    { stt: 12, maPhanHe: 'FUNCTIONAL_TESTING', tenPhanHe: 'Thăm dò chức năng (Điện tim ECG, Hô hấp ký)' },
    { stt: 13, maPhanHe: 'SHIFT_SCHEDULING', tenPhanHe: 'Lịch trực Phòng khám & Điều phối bác sĩ' },
    { stt: 14, maPhanHe: 'CATALOG_MANAGEMENT', tenPhanHe: 'Quản lý Danh mục Y tế (Khoa, Dịch vụ, Thuốc, ICD-10)' },
    { stt: 15, maPhanHe: 'ROLE_RBAC', tenPhanHe: 'Phân quyền Vai trò & Quản trị Nhân sự phòng khám' },
    { stt: 16, maPhanHe: 'SERVICE_PACKAGES', tenPhanHe: 'Gói Dịch vụ & Chương trình sức khỏe doanh nghiệp' },
    { stt: 17, maPhanHe: 'TREATMENT_COURSES', tenPhanHe: 'Liệu trình Điều trị Y học cổ truyền & Phục hồi chức năng' },
    { stt: 18, maPhanHe: 'CORPORATE_HEALTH', tenPhanHe: 'Khám sức khỏe Định kỳ Doanh nghiệp theo Thông tư 32' },
    { stt: 19, maPhanHe: 'PRINT_TEMPLATES', tenPhanHe: 'Quản lý Mẫu in & Biểu mẫu Y tế chuẩn Bộ Y Tế' },
    { stt: 20, maPhanHe: 'COMPLIANCE_AUDIT', tenPhanHe: 'Tuân thủ Pháp lý TT32/2023 & Nhật ký kiểm toán EMR' },
    { stt: 21, maPhanHe: 'AI_TRIAGE_CONFIG', tenPhanHe: 'Phân luồng Triệu chứng AI & Cảnh báo Cấp cứu Red Flags' },
    { stt: 22, maPhanHe: 'PORTAL_CONTENT', tenPhanHe: 'Cổng thông tin Bệnh nhân, Tin tức & Cẩm nang Y khoa' },
    { stt: 23, maPhanHe: 'ANALYTICS_REPORTS', tenPhanHe: 'Báo cáo Quản trị Doanh thu & Thống kê Mặt bệnh ICD-10' },
]

export const DEFAULT_NAVIGATION_CONFIG = {
    headerWorkflowTabs: [
        {
            label: 'Tổng quan',
            path: '/admin',
            icon: 'ChartBar',
            hasDropdown: true,
            dropdownTitle: 'ĐIỀU HÀNH VÀ BÁO CÁO QUẢN TRỊ',
            submenu: [
                {
                    label: 'Tổng quan phòng khám',
                    path: '/admin',
                    icon: 'HouseLine',
                    desc: 'Công suất khoa phòng, hiệu suất bác sĩ và chỉ số vận hành',
                },
                {
                    label: 'Báo cáo Thống kê Tổng hợp',
                    path: '/admin/bao-cao',
                    icon: 'ChartBar',
                    desc: 'Phân tích doanh thu, dịch vụ kỹ thuật & cơ cấu bệnh tật',
                },
            ],
        },
        {
            label: 'Danh mục Y tế',
            path: '/admin/danh-muc/khoa-phong',
            icon: 'Folders',
            hasDropdown: true,
            dropdownTitle: 'QUẢN TRỊ DANH MỤC NỀN TẢNG (MASTER DATA)',
            submenu: [
                {
                    label: 'Danh mục Chuyên khoa',
                    path: '/admin/danh-muc/chuyen-khoa',
                    icon: 'FirstAid',
                    desc: 'Cấu hình danh sách chuyên khoa lâm sàng & vị trí khu vực',
                },
                {
                    label: 'Khoa phòng & Buồng khám',
                    path: '/admin/danh-muc/khoa-phong',
                    icon: 'Buildings',
                    desc: 'Cấu hình chuyên khoa, buồng khám & trạng thái hoạt động',
                },
                {
                    label: 'Dịch vụ Kỹ thuật & Giá niêm yết',
                    path: '/admin/danh-muc/dich-vu',
                    icon: 'Stethoscope',
                    desc: 'Quản lý bảng giá dịch vụ khám, xét nghiệm & CĐHA',
                },
                {
                    label: 'Danh mục Thuốc kê đơn (BYT)',
                    path: '/admin/danh-muc/thuoc-vat-tu',
                    icon: 'Pill',
                    desc: 'Danh mục hoạt chất, hàm lượng, đường dùng phục vụ kê đơn',
                },
                {
                    label: 'Danh mục Bệnh lý Quốc tế (ICD-10)',
                    path: '/admin/danh-muc/benh',
                    icon: 'Heartbeat',
                    desc: 'Chuẩn hóa mã bệnh ICD-10 theo quy định Bộ Y tế',
                },
                {
                    label: 'Danh mục chung & Đơn vị tính',
                    path: '/admin/danh-muc/chung',
                    icon: 'SlidersHorizontal',
                    desc: 'Đơn vị tính, khoản thu viện phí, gõ tắt & địa chỉ',
                },
                {
                    label: 'Biểu mẫu & Mẫu in Y tế',
                    path: '/admin/quan-ly-mau/mau-in',
                    icon: 'Printer',
                    desc: 'Mẫu phiếu khám, đơn thuốc quốc gia, biên lai & báo cáo',
                },
            ],
        },
        {
            label: 'Nhân sự & RBAC',
            path: '/admin/nhan-vien',
            icon: 'ShieldCheck',
            hasDropdown: true,
            dropdownTitle: 'QUẢN TRỊ NHÂN SỰ, CCHN & PHÂN QUYỀN',
            submenu: [
                {
                    label: 'Hồ sơ Nhân sự & Chứng chỉ CCHN',
                    path: '/admin/nhan-vien',
                    icon: 'Users',
                    desc: 'Quản lý bác sĩ, nhân viên y tế, lịch trực & kiểm soát hạn CCHN',
                },
                {
                    label: 'Ma trận Phân quyền Vai trò (RBAC)',
                    path: '/admin/phan-quyen',
                    icon: 'ShieldCheck',
                    desc: 'Thiết lập quyền truy cập chi tiết cho từng vai trò',
                },
                {
                    label: 'Phân lịch trực & Ma trận Ca khám',
                    path: '/admin/nhan-vien?tab=phan-lich',
                    icon: 'CalendarPlus',
                    desc: 'Phân ca làm việc, điều phối buồng khám và quản lý slot khám thời gian thực',
                },
                {
                    label: 'Duyệt đơn nghỉ phép Bác sĩ',
                    path: '/admin/nhan-vien?tab=nghi-phep',
                    icon: 'CalendarCheck',
                    desc: 'Phê duyệt nghỉ phép & tự động điều phối ca trực',
                },
                {
                    label: 'Tra cứu Hồ sơ Bệnh nhân (Master)',
                    path: '/admin/benh-nhan',
                    icon: 'IdentificationCard',
                    desc: 'Tra cứu danh mục hồ sơ hành chính người bệnh toàn viện',
                },
            ],
        },
        {
            label: 'Tuân thủ & Cấu hình',
            path: '/admin/tuan-thu',
            icon: 'Gear',
            hasDropdown: true,
            dropdownTitle: 'TUÂN THỦ PHÁP LÝ, AUDIT LOG & CẤU HÌNH',
            submenu: [
                {
                    label: 'Giám sát Liên thông Quốc gia (TT26/TT32)',
                    path: '/admin/tuan-thu',
                    icon: 'Scales',
                    desc: 'Trạng thái đồng bộ Đơn thuốc Quốc gia & Hồ sơ sức khỏe',
                },
                {
                    label: 'Nhật ký Kiểm toán Truy cập EMR (Audit)',
                    path: '/admin/lich-su-hoat-dong',
                    icon: 'ClipboardText',
                    desc: 'Ghi vết bảo mật và kiểm toán thao tác dữ liệu y tế',
                },
                {
                    label: 'Cấu hình Hệ thống Phòng khám',
                    path: '/admin/cai-dat',
                    icon: 'Gear',
                    desc: 'Thông tin pháp lý cơ sở KCB, thông số ca làm việc & cổng kết nối',
                },
            ],
        },
    ],
    sidebarSections: [
        {
            id: 'pillar-executive',
            title: 'Điều hành và thống kê',
            menus: [
                {
                    id: 'dashboard',
                    title: 'Tổng quan',
                    icon: 'HouseLine',
                    path: '/admin',
                },
                {
                    id: 'reports',
                    title: 'Báo cáo thống kê',
                    icon: 'ChartBar',
                    path: '/admin/bao-cao',
                },
                {
                    id: 'cashier-vietqr',
                    title: 'Thu ngân viện phí',
                    icon: 'Receipt',
                    path: '/admin/thu-ngan-vietqr',
                },
            ],
        },
        {
            id: 'pillar-catalogs',
            title: 'Quản trị danh mục y tế',
            menus: [
                {
                    id: 'catalogs',
                    title: 'Danh mục nền tảng',
                    icon: 'Folders',
                    children: [
                        { label: 'Danh mục chuyên khoa', path: '/admin/danh-muc/chuyen-khoa' },
                        { label: 'Khoa phòng, buồng khám', path: '/admin/danh-muc/khoa-phong' },
                        { label: 'Dịch vụ và giá niêm yết', path: '/admin/danh-muc/dich-vu' },
                        { label: 'Thuốc kê đơn BYT', path: '/admin/danh-muc/thuoc-vat-tu' },
                        { label: 'Danh mục bệnh ICD-10', path: '/admin/danh-muc/benh' },
                        { label: 'Danh mục chung, ĐVT', path: '/admin/danh-muc/chung' },
                        { label: 'Địa chỉ hành chính', path: '/admin/danh-muc/dia-chi' },
                    ],
                },
                {
                    id: 'templates',
                    title: 'Biểu mẫu và mẫu in',
                    icon: 'FileText',
                    children: [
                        { label: 'Mẫu in phiếu và biên lai', path: '/admin/quan-ly-mau/mau-in' },
                        { label: 'Mẫu báo cáo Sở Y tế', path: '/admin/quan-ly-mau/mau-bao-cao' },
                        { label: 'Đơn thuốc mẫu chuyên khoa', path: '/admin/quan-ly-mau/don-thuoc-mau' },
                        { label: 'Mẫu kết quả cận lâm sàng', path: '/admin/quan-ly-mau/mau-ket-qua-cls' },
                    ],
                },
            ],
        },
        {
            id: 'pillar-iam-hr',
            title: 'Nhân sự và phân quyền',
            menus: [
                {
                    id: 'users',
                    title: 'Nhân sự và phân quyền',
                    icon: 'ShieldCheck',
                    children: [
                        { label: 'Nhân sự, bác sĩ và chứng chỉ', path: '/admin/nhan-vien' },
                        { label: 'Phân lịch trực và ca khám', path: '/admin/nhan-vien?tab=phan-lich' },
                        { label: 'Phân quyền vai trò', path: '/admin/phan-quyen' },
                        { label: 'Duyệt nghỉ phép bác sĩ', path: '/admin/nhan-vien?tab=nghi-phep' },
                    ],
                },
                {
                    id: 'patients',
                    title: 'Hồ sơ bệnh nhân',
                    icon: 'IdentificationCard',
                    path: '/admin/benh-nhan',
                },
            ],
        },
        {
            id: 'pillar-compliance-settings',
            title: 'Tuân thủ và cấu hình hệ thống',
            menus: [
                {
                    id: 'compliance',
                    title: 'Tuân thủ và liên thông',
                    icon: 'Scales',
                    children: [
                        { label: 'Tổng quan tuân thủ pháp lý', path: '/admin/tuan-thu' },
                        { label: 'Đồng bộ đơn thuốc quốc gia', path: '/admin/don-thuoc-quoc-gia' },
                        { label: 'Đồng bộ sổ sức khỏe', path: '/admin/tuan-thu?tab=HSSK' },
                    ],
                },
                {
                    id: 'audit-logs',
                    title: 'Nhật ký kiểm toán',
                    icon: 'ClipboardText',
                    path: '/admin/lich-su-hoat-dong',
                },
                {
                    id: 'settings',
                    title: 'Cấu hình phòng khám',
                    icon: 'Gear',
                    path: '/admin/cai-dat',
                },
            ],
        },
    ],
    dashboardQuickModules: [
        {
            step: 'Danh mục',
            title: 'Khoa phòng, buồng khám',
            desc: 'Quản lý danh mục chuyên khoa, buồng khám lâm sàng, CLS và trạng thái vận hành',
            path: '/admin/danh-muc/khoa-phong',
            icon: 'Buildings',
            badge: 'Danh mục chuẩn',
        },
        {
            step: 'Bảng giá',
            title: 'Dịch vụ và giá niêm yết',
            desc: 'Cấu hình danh mục dịch vụ khám, xét nghiệm, chẩn đoán hình ảnh và giá thu ngân',
            path: '/admin/danh-muc/dich-vu',
            icon: 'Stethoscope',
            badge: 'Bảng giá dịch vụ',
        },
        {
            step: 'Dược và ICD-10',
            title: 'Thuốc BYT và bệnh ICD-10',
            desc: 'Danh mục thuốc kê đơn ngoại trú và từ điển bệnh lý ICD-10 chuẩn Bộ Y tế',
            path: '/admin/danh-muc/thuoc-vat-tu',
            icon: 'Pill',
            badge: 'Dược và ICD-10',
        },
        {
            step: 'Nhân sự',
            title: 'Nhân sự, lịch trực và chứng chỉ',
            desc: 'Quản lý hồ sơ bác sĩ, kiểm soát hạn chứng chỉ hành nghề và duyệt nghỉ phép',
            path: '/admin/nhan-vien',
            icon: 'Users',
            badge: 'Nhân sự',
        },
        {
            step: 'Phân quyền',
            title: 'Phân quyền vai trò',
            desc: 'Thiết lập phân quyền truy cập chi tiết theo vai trò và nguyên tắc tối thiểu',
            path: '/admin/phan-quyen',
            icon: 'ShieldCheck',
            badge: 'Phân quyền',
        },
        {
            step: 'Tuân thủ',
            title: 'Tuân thủ, kiểm toán và cấu hình',
            desc: 'Giám sát liên thông đơn thuốc quốc gia, nhật ký kiểm toán và cài đặt phòng khám',
            path: '/admin/tuan-thu',
            icon: 'Scales',
            badge: 'Quản trị',
        },
    ],
}

export function getPermissionModuleLabel(module, index = 0) {
    if (typeof module === 'string' && module.trim()) return module
    if (module && typeof module === 'object') {
        for (const value of [module.tenPhanHe, module.maPhanHe]) {
            if (typeof value === 'string' && value.trim()) return value
        }
    }
    return `Phân hệ ${index + 1}`
}

export const DEFAULT_CATALOG_ROUTE_MAP = {
    'chuyen-khoa': {
        title: 'Chuyên khoa',
        path: '/admin/danh-muc/chuyen-khoa',
        icon: 'FirstAid',
    },
    'khoa-phong': {
        title: 'Khoa phòng',
        path: '/admin/danh-muc/khoa-phong',
        icon: 'Buildings',
    },
    'dich-vu': {
        title: 'Dịch vụ',
        path: '/admin/danh-muc/dich-vu',
        icon: 'Stethoscope',
    },
    'thuoc-vat-tu': {
        title: 'Thuốc & Vật tư',
        path: '/admin/danh-muc/thuoc-vat-tu',
        icon: 'Pill',
    },
    benh: {
        title: 'Bệnh ICD-10',
        path: '/admin/danh-muc/benh',
        icon: 'Heartbeat',
    },
    chung: {
        title: 'Danh mục chung',
        path: '/admin/danh-muc/chung',
        icon: 'SlidersHorizontal',
    },
    'dia-chi': {
        title: 'Địa chỉ',
        path: '/admin/danh-muc/dia-chi',
        icon: 'MapPin',
    },
}

export const DEFAULT_GENERAL_CATALOG_SUB_TABS = [
    {
        key: 'goTat',
        label: 'Danh mục Gõ tắt',
        codeLabel: 'Mã gõ tắt',
        nameLabel: 'Nội dung diễn giải đầy đủ',
        icon: 'Lightning',
    },
    {
        key: 'donViTinh',
        label: 'Đơn vị tính',
        codeLabel: 'Mã ĐVT',
        nameLabel: 'Tên đơn vị tính',
        icon: 'Package',
    },
    {
        key: 'khoanThu',
        label: 'Danh mục Khoản thu',
        codeLabel: 'Mã khoản thu',
        nameLabel: 'Tên khoản thu viện phí',
        icon: 'CurrencyCircleDollar',
    },
    {
        key: 'phuongPhapTruDau',
        label: 'Phương pháp trừ đau',
        codeLabel: 'Mã PP',
        nameLabel: 'Tên phương pháp vô cảm / trừ đau',
        icon: 'Syringe',
    },
]

export const INITIAL_CLINIC_DATA = {
    schemaVersion: '2.0.0-database',
    patients: [],
    appointments: [],
    registrations: [],
    paraclinicalTasks: [],
    vouchers: [],
    catalogs: { khoaPhong: [], dichVu: [], thuoc: [], benhICD: [], diaChi: [] },
    staffList: [],
    roles: [],
    permissionModules: PERMISSION_MODULES_23,
    templates: [],
    complianceObligations: [],
    auditLogs: [],
    clinicSettings: {},
    masterOptions: {},
    formDefaults: {},
    navigationConfig: DEFAULT_NAVIGATION_CONFIG,
}

const ADMIN_NAV_LABEL_MAP = {
    '1. ĐIỀU HÀNH & THỐNG KÊ BI': 'Điều hành và thống kê',
    'Điều hành & thống kê BI': 'Điều hành và thống kê',
    '2. QUẢN TRỊ DANH MỤC Y TẾ': 'Quản trị danh mục y tế',
    '3. NHÂN SỰ & PHÂN QUYỀN (IAM)': 'Nhân sự và phân quyền',
    '4. TUÂN THỦ & CẤU HÌNH HỆ THỐNG': 'Tuân thủ và cấu hình hệ thống',
    'Trung tâm Điều hành BI': 'Tổng quan',
    'Trung tâm Điều hành & BI': 'Tổng quan',
    'Danh mục Chuyên khoa': 'Danh mục chuyên khoa',
    'Khoa phòng & Buồng khám': 'Khoa phòng, buồng khám',
    'Dịch vụ & Giá niêm yết': 'Dịch vụ và giá niêm yết',
    'Thuốc kê đơn (BYT)': 'Thuốc kê đơn BYT',
    'Danh mục Bệnh (ICD-10)': 'Danh mục bệnh ICD-10',
    'Danh mục chung & ĐVT': 'Danh mục chung, ĐVT',
    'Biểu mẫu & Mẫu in': 'Biểu mẫu và mẫu in',
    'Nhân sự & Phân quyền': 'Nhân sự và phân quyền',
    'Nhân sự, Bác sĩ & CCHN': 'Nhân sự, bác sĩ và chứng chỉ',
    'Phân lịch trực & Ma trận Ca': 'Phân lịch trực và ca khám',
    'Ma trận Phân quyền RBAC': 'Phân quyền vai trò',
    'Ma trận Phân quyền (RBAC)': 'Phân quyền vai trò',
    'Hồ sơ Bệnh nhân (Master)': 'Hồ sơ bệnh nhân',
    'Tuân thủ & Liên thông QG': 'Tuân thủ và liên thông',
    'Nhật ký Kiểm toán (Audit)': 'Nhật ký kiểm toán',
    'Thu Ngân & VietQR': 'Thu ngân viện phí',
    'Thuốc BYT & Bệnh ICD-10': 'Thuốc BYT và bệnh ICD-10',
    'Nhân sự, Lịch trực & CCHN': 'Nhân sự, lịch trực và chứng chỉ',
    'Tuân thủ, Audit & Cấu hình': 'Tuân thủ, kiểm toán và cấu hình',
    'HR & CCHN': 'Nhân sự',
    'IAM & RBAC': 'Phân quyền',
    'Master Data': 'Danh mục chuẩn',
    Governance: 'Quản trị',
}

export function normalizeAdminNavLabel(text) {
    if (typeof text !== 'string') return text
    const trimmed = text.trim()
    if (ADMIN_NAV_LABEL_MAP[trimmed]) return ADMIN_NAV_LABEL_MAP[trimmed]
    return trimmed.replaceAll(' & ', ' và ')
}

export function getNavigationConfig(clinicData) {
    const rawNav = clinicData?.navigationConfig
    const nav =
        rawNav && Array.isArray(rawNav.sidebarSections) && rawNav.sidebarSections.length >= 4
            ? rawNav
            : DEFAULT_NAVIGATION_CONFIG

    const enrichedSections = (nav.sidebarSections || []).map((section) => {
        const isCatalogSection = section.id === 'pillar-catalogs' || (section.title && section.title.includes('DANH MỤC Y TẾ'))
        const menus = (section.menus || []).map((menu) => {
            const isCatalogMenu =
                isCatalogSection &&
                (menu.id === 'catalogs' || (menu.title && menu.title.includes('Danh mục Nền tảng')))
            const hasChildren = Array.isArray(menu.children) && menu.children.length > 0
            if (!hasChildren && !isCatalogMenu) {
                const { children: _emptyChildren, ...leafMenu } = menu
                return {
                    ...leafMenu,
                    title: normalizeAdminNavLabel(menu.title),
                }
            }
            let children = Array.isArray(menu.children) ? menu.children : []
            if (isCatalogMenu) {
                const hasChuyenKhoa = children.some((c) => c.path === '/admin/danh-muc/chuyen-khoa')
                if (!hasChuyenKhoa) {
                    children = [{ label: 'Danh mục chuyên khoa', path: '/admin/danh-muc/chuyen-khoa' }, ...children]
                }
            }
            return {
                ...menu,
                title: normalizeAdminNavLabel(menu.title),
                children: children.map((child) => ({
                    ...child,
                    label: normalizeAdminNavLabel(child.label),
                })),
            }
        })
        return {
            ...section,
            title: normalizeAdminNavLabel(section.title),
            menus,
        }
    })

    const rawQuickModules = Array.isArray(nav.dashboardQuickModules) && nav.dashboardQuickModules.length > 0
        ? nav.dashboardQuickModules
        : DEFAULT_NAVIGATION_CONFIG.dashboardQuickModules

    const normalizedQuickModules = rawQuickModules.map((mod) => ({
        ...mod,
        step: normalizeAdminNavLabel(mod.step),
        title: normalizeAdminNavLabel(mod.title),
        desc: normalizeAdminNavLabel(mod.desc),
        badge: normalizeAdminNavLabel(mod.badge),
    }))

    return {
        ...nav,
        sidebarSections: enrichedSections,
        dashboardQuickModules: normalizedQuickModules,
    }
}

export function getMasterOptions(clinicData) {
    const raw = clinicData?.masterOptions || {}
    const catalogRouteMap =
        raw.catalogRouteMap && Object.keys(raw.catalogRouteMap).length > 0
            ? raw.catalogRouteMap
            : DEFAULT_CATALOG_ROUTE_MAP
    const generalCatalogSubTabs =
        Array.isArray(raw.generalCatalogSubTabs) && raw.generalCatalogSubTabs.length > 0
            ? raw.generalCatalogSubTabs
            : DEFAULT_GENERAL_CATALOG_SUB_TABS
    return {
        ...raw,
        catalogRouteMap,
        generalCatalogSubTabs,
    }
}

export function getFormDefaults(clinicData) {
    return clinicData?.formDefaults || {}
}

export function getProvincesFromCatalog(clinicData) {
    const diaChiList = clinicData?.catalogs?.diaChi || []
    const unique = Array.from(new Set(diaChiList.map((d) => d.tenTinh).filter(Boolean)))
    return unique.length > 0 ? unique : ['Thành phố Hà Nội']
}

export function getDistrictsByProvince(provinceName, clinicData) {
    const diaChiList = clinicData?.catalogs?.diaChi || []
    const filtered = diaChiList.filter((d) => !provinceName || d.tenTinh === provinceName)
    const unique = Array.from(new Set(filtered.map((d) => d.tenHuyen).filter(Boolean)))
    return unique.length > 0 ? unique : ['Quận Ba Đình', 'Quận Cầu Giấy', 'Quận Đống Đa']
}

export function getWardsByDistrict(provinceName, districtName, clinicData) {
    const diaChiList = clinicData?.catalogs?.diaChi || []
    const filtered = diaChiList.filter(
        (d) => (!provinceName || d.tenTinh === provinceName) && (!districtName || d.tenHuyen === districtName)
    )
    const unique = Array.from(new Set(filtered.map((d) => d.tenXa).filter(Boolean)))
    return unique.length > 0 ? unique : ['Phường Cống Vị', 'Phường Dịch Vọng', 'Phường Láng Hạ']
}

export function getAuthSeed(clinicData) {
    return clinicData?.authSeed || { user: { fullName: 'Quản trị viên Hệ thống', role: 'ADMIN' } }
}
