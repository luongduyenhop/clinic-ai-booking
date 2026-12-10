import {
    StatusBadge,
    EmptyState,
    MagnifyingGlass,
} from '../../common/ClinicIcon'
import { onActivateKeyDown } from '../../../utils/helpers/a11yHelpers'

export default function CatalogTableView({
    filteredList,
    searchText,
    setSearchText,
    loaiDanhMuc,
    catalogRouteMap,
    activeCatalogKey,
    form,
    setForm,
}) {
    const catalogTitle = catalogRouteMap[loaiDanhMuc]?.title
        ? catalogRouteMap[loaiDanhMuc].title
        : loaiDanhMuc === 'chuyen-khoa'
        ? 'Chuyên khoa khám bệnh'
        : ''

    return (
        <div className="lg:col-span-7 medpro-card overflow-hidden flex flex-col h-[calc(100vh-195px)]">
            <div className="px-4 pt-3.5 pb-3 border-b border-clinic-border space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                    <h2 className="text-subheading text-clinic-text tabular-nums">
                        Danh sách bản ghi ({filteredList.length})
                        {catalogTitle ? ` · ${catalogTitle}` : ''}
                    </h2>
                </div>

                <div className="relative">
                    <MagnifyingGlass
                        size={14}
                        className="absolute left-2.5 top-1/2 -translate-y-1/2 text-clinic-text-muted pointer-events-none"
                    />
                    <input
                        type="text"
                        value={searchText}
                        onChange={(e) => setSearchText(e.target.value)}
                        placeholder="Tìm kiếm nhanh theo mã, tên, hoạt chất, khoa phòng..."
                        className="medpro-input !py-1.5 h-9 !pl-8 text-xs"
                    />
                </div>
            </div>

            <div className="flex-1 overflow-y-auto overflow-x-auto">
                <table className="medpro-table w-full [&_th]:!px-3 [&_td]:!px-3 text-xs">
                    <thead>
                        <tr>
                            <th className="w-10 text-center">STT</th>
                            <th>Mã và tên danh mục</th>
                            <th>Thông tin phụ</th>
                            <th className="whitespace-nowrap text-right">Trạng thái</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filteredList.map((item, idx) => {
                            const code =
                                item.ma || item.maTinh || item.maChuyenKhoa || item.maPhong || item.maICD || item.maThuoc || item.maDV
                            const name =
                                item.ten ||
                                item.noiDung ||
                                item.tenTinh ||
                                item.tenChuyenKhoa ||
                                item.tenPhong ||
                                item.tenBenh ||
                                item.tenThuoc ||
                                item.tenDV
                            const extra =
                                activeCatalogKey === 'thuocVatTu'
                                    ? item.hoatChat ? `${item.hoatChat} (${item.nhomThuoc || 'Kê đơn'})` : item.nhomThuoc || ''
                                    : item.donGiaMacDinh
                                    ? `${Number(item.donGiaMacDinh).toLocaleString('vi-VN')} đ`
                                    : item.donGia
                                    ? `${Number(item.donGia).toLocaleString('vi-VN')} đ`
                                    : item.quanHuyen
                                    ? `${item.quanHuyen} - ${item.phuongXa}`
                                    : item.chuyenKhoa || item.chuongBenh || item.moTa || ''

                            return (
                                <tr
                                    key={item.id}
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => setForm({ ...item })}
                                    onKeyDown={onActivateKeyDown(() => setForm({ ...item }))}
                                    className={`cursor-pointer transition-colors ${
                                        form.id === item.id ? '!bg-clinic-surface-alt' : ''
                                    }`}
                                >
                                    <td className="tabular-nums text-center text-clinic-text-secondary">{idx + 1}</td>
                                    <td>
                                        <div className="font-semibold text-clinic-navy">{name}</div>
                                        {code && (
                                            <div className="font-mono text-xs font-medium text-clinic-accent-hover mt-0.5">
                                                {code}
                                            </div>
                                        )}
                                    </td>
                                    <td className="text-xs text-clinic-text-secondary tabular-nums">{extra || '—'}</td>
                                    <td className="whitespace-nowrap text-right">
                                        <StatusBadge status={item.trangThai !== false && item.is_active !== false ? 'Hiển thị' : 'Ẩn'} compact />
                                    </td>
                                </tr>
                            )
                        })}
                        {filteredList.length === 0 && (
                            <tr>
                                <td colSpan={4}>
                                    <EmptyState icon="Folders" title="Không tìm thấy bản ghi danh mục" />
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    )
}
