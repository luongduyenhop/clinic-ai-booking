import { Link } from 'react-router-dom'
import {
    ClinicIcon,
    DownloadSimple,
    UploadSimple,
} from '../../common/ClinicIcon'

export default function CatalogNavigationTabs({
    catalogRouteMap,
    loaiDanhMuc,
    catalogs,
    activeGeneralSubTab,
    generalSubTabs,
    setActiveGeneralSubTab,
    activeKhoaPhongView,
    setActiveKhoaPhongView,
    handleSwitchCatalogView,
    fileInputRef,
    handleImportFile,
    handleExportCatalog,
    handleOpenPriceHistory,
    handleOpenExportModal,
}) {
    const isServiceView = loaiDanhMuc === 'dich-vu'

    return (
        <div className="space-y-3">
            {Object.keys(catalogRouteMap || {}).length > 0 && (
                <div className="lg:hidden flex flex-wrap items-center gap-1 bg-clinic-surface-subtle p-1 rounded-md border border-clinic-border">
                    {Object.entries(catalogRouteMap).map(([key, meta]) => {
                        const active = loaiDanhMuc === key
                        return (
                            <Link
                                key={key}
                                to={meta.path}
                                onClick={() =>
                                    handleSwitchCatalogView(
                                        catalogs[key === 'chung' ? activeGeneralSubTab : key] || []
                                    )
                                }
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                                    active
                                        ? 'bg-clinic-navy text-clinic-surface'
                                        : 'text-clinic-text-secondary hover:text-clinic-navy'
                                }`}
                            >
                                <ClinicIcon name={meta.icon || 'Folders'} size={14} weight="regular" />
                                <span>{meta.title}</span>
                            </Link>
                        )
                    })}
                </div>
            )}

            <div className="border-b border-clinic-border pb-2.5 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-1 -mb-2.5 min-w-0">
                    {loaiDanhMuc === 'chung' &&
                        generalSubTabs.map((sub) => {
                            const active = activeGeneralSubTab === sub.key
                            const cleanLabel = String(sub.label || sub.title || '').replace(/^\s*\d+\.\s*/, '')
                            return (
                                <button
                                    key={sub.key}
                                    type="button"
                                    onClick={() => {
                                        setActiveGeneralSubTab(sub.key)
                                        handleSwitchCatalogView(catalogs[sub.key] || [])
                                    }}
                                    className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium transition-colors cursor-pointer border-b-2 whitespace-nowrap ${
                                        active
                                            ? 'border-clinic-accent text-clinic-navy font-semibold'
                                            : 'border-transparent text-clinic-text-secondary hover:text-clinic-navy'
                                    }`}
                                >
                                    <ClinicIcon name={sub.icon || 'Dot'} size={14} weight="regular" />
                                    <span>{cleanLabel}</span>
                                </button>
                            )
                        })}

                    {loaiDanhMuc === 'khoa-phong' && (
                        <>
                            <button
                                type="button"
                                onClick={() => setActiveKhoaPhongView('rooms')}
                                className={`px-3 py-2 text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 border-b-2 whitespace-nowrap ${
                                    activeKhoaPhongView === 'rooms'
                                        ? 'border-clinic-accent text-clinic-navy font-semibold'
                                        : 'border-transparent text-clinic-text-secondary hover:text-clinic-navy'
                                }`}
                            >
                                <ClinicIcon name="Buildings" size={14} weight="regular" />
                                <span>Buồng khám vật lý và phòng chức năng</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setActiveKhoaPhongView('departments')}
                                className={`px-3 py-2 text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 border-b-2 whitespace-nowrap ${
                                    activeKhoaPhongView === 'departments'
                                        ? 'border-clinic-accent text-clinic-navy font-semibold'
                                        : 'border-transparent text-clinic-text-secondary hover:text-clinic-navy'
                                }`}
                            >
                                <ClinicIcon name="Folders" size={14} weight="regular" />
                                <span>Khoa, chuyên khoa khám bệnh</span>
                            </button>
                        </>
                    )}

                    {loaiDanhMuc !== 'chung' && loaiDanhMuc !== 'khoa-phong' && (
                        <p className="text-xs text-clinic-text-secondary py-2">
                            {isServiceView
                                ? 'Quản lý đơn vị tính, giá niêm yết, thuế suất VAT và thời gian thực hiện.'
                                : 'Đồng bộ dữ liệu danh mục chuẩn dùng chung toàn phòng khám.'}
                        </p>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isServiceView && (
                        <button
                            type="button"
                            onClick={handleOpenPriceHistory}
                            className="medpro-btn-outline !py-1.5 !px-3 text-xs"
                        >
                            <ClinicIcon name="ClockCounterClockwise" size={14} weight="regular" className="text-clinic-text-secondary" />
                            <span>Lịch sử điều chỉnh giá</span>
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="medpro-btn-outline !py-1.5 !px-3 text-xs"
                    >
                        <UploadSimple size={14} weight="regular" className="text-clinic-text-secondary" />
                        <span>Nạp dữ liệu (Import)</span>
                    </button>
                    <button
                        type="button"
                        onClick={isServiceView ? handleOpenExportModal : handleExportCatalog}
                        className="medpro-btn-primary !py-1.5 !px-3 text-xs"
                    >
                        <DownloadSimple size={14} weight="regular" />
                        <span>{isServiceView ? 'Bảng giá và xuất Excel' : 'Xuất Excel'}</span>
                    </button>
                    <input ref={fileInputRef} type="file" accept=".csv,.xlsx,.json" className="hidden" onChange={handleImportFile} />
                </div>
            </div>
        </div>
    )
}
