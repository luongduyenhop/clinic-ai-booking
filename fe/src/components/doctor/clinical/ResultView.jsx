import { useState } from 'react'
import {
    LAB_TEMPLATES,
    FUNCTIONAL_TEMPLATES,
    RESULT_CLASS,
    evaluateIndicator,
    formatReference,
    FLAG_LABEL,
    LAB_DANH_GIA,
    LAB_HUONG_ARROW,
} from '../../../utils/constants/clinical'
import { ClinicIcon } from '../../common/ClinicIcon'
import { ClsImageGallery } from '../cls/ClsImageUploader'
import ClsResultPrintModal from '../cls/ClsResultPrintModal'

function IndicatorTable({ params, values }) {
    return (
        <table className="medpro-table">
            <thead>
                <tr>
                    <th>Chỉ số</th>
                    <th>Kết quả</th>
                    <th>Tham chiếu</th>
                    <th>Đánh giá</th>
                </tr>
            </thead>
            <tbody>
                {params.map((p) => {
                    const flag = evaluateIndicator(p, values?.[p.code])
                    return (
                        <tr key={p.code} className={flag ? 'bg-clinic-danger-bg/60' : ''}>
                            <td>
                                <div className="font-medium text-clinic-text">{p.name}</div>
                                <div className="text-caption font-mono text-clinic-text-muted">{p.code}</div>
                            </td>
                            <td className={`font-medium tabular-nums ${flag ? 'text-clinic-danger' : 'text-clinic-text'}`}>
                                {values?.[p.code] || '—'} {p.unit}
                            </td>
                            <td className="text-clinic-text-secondary tabular-nums">{formatReference(p)}</td>
                            <td>{flag ? <span className="status-badge status-badge-danger">{FLAG_LABEL[flag]}</span> : <span className="text-clinic-text-muted">Bình thường</span>}</td>
                        </tr>
                    )
                })}
            </tbody>
        </table>
    )
}


function LabResultTable({ rows }) {
    const critical = rows.filter((r) => r.danh_gia === 'NGUY_HIEM')
    return (
        <>
            {critical.length > 0 && (
                <div role="alert" className="clinic-callout clinic-callout-danger">
                    <ClinicIcon name="WarningCircle" size={18} weight="regular" className="mt-0.5 shrink-0" />
                    <span>{critical.length} chỉ số vượt ngưỡng nguy hiểm: {critical.map((r) => r.ten).join(', ')}</span>
                </div>
            )}
            <table className="medpro-table">
                <thead>
                    <tr>
                        <th>Chỉ số</th>
                        <th>Kết quả</th>
                        <th>Tham chiếu</th>
                        <th>Đánh giá</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((r) => {
                        const style = LAB_DANH_GIA[r.danh_gia]
                        return (
                            <tr key={r.ma} className={style?.row || ''}>
                                <td>
                                    <div className="font-medium text-clinic-text">{r.ten}</div>
                                    <div className="text-caption font-mono text-clinic-text-muted">{r.ma}</div>
                                </td>
                                <td className={`font-medium tabular-nums ${style ? style.text : 'text-clinic-text'}`}>
                                    {r.gia_tri} {r.don_vi}
                                </td>
                                <td className="text-clinic-text-secondary tabular-nums">{r.khoang_tham_chieu || '—'}</td>
                                <td>
                                    {style ? (
                                        <span className={style.badge}>
                                            <ClinicIcon name={style.icon} size={12} weight="regular" />
                                            {r.danh_gia === 'NGUY_HIEM' ? `Nguy hiểm ${LAB_HUONG_ARROW[r.huong] || ''}` : style.label}
                                        </span>
                                    ) : (
                                        <span className="text-clinic-text-muted">Bình thường</span>
                                    )}
                                </td>
                            </tr>
                        )
                    })}
                </tbody>
            </table>
        </>
    )
}

function TextBlock({ label, text }) {
    if (!text) return null
    return (
        <div>
            <div className="medpro-label">{label}</div>
            <p className="whitespace-pre-line text-body text-clinic-text-secondary">{text}</p>
        </div>
    )
}


export default function ResultView({ order }) {
    const [printOpen, setPrintOpen] = useState(false)
    if (!order) return null
    const detail = order.ket_qua_chi_tiet
    const cls = RESULT_CLASS[order.ket_qua_phan_loai]
    const printableId = order.server_order_id || order.id

    if (!detail) {
        return <p className="text-body text-clinic-text-muted">Chưa có kết quả cho chỉ định này.</p>
    }

    return (
        <div className="space-y-4">
            {(cls || printableId) && (
                <div className="flex flex-wrap items-center gap-2 text-body">
                    {cls && (
                        <>
                            <span className="text-clinic-text-secondary">Phân loại:</span>
                            <span className={cls.badge}>{cls.label}</span>
                        </>
                    )}
                    {order.nguoi_duyet && <span className="text-clinic-text-muted">· KTV duyệt: {order.nguoi_duyet}</span>}
                    {printableId && (
                        <button type="button" className="medpro-btn-secondary ml-auto" onClick={() => setPrintOpen(true)}>
                            <ClinicIcon name="Printer" size={15} weight="regular" /> In phiếu
                        </button>
                    )}
                </div>
            )}
            {printOpen && <ClsResultPrintModal orderId={printableId} open={printOpen} onClose={() => setPrintOpen(false)} />}

            {detail.loai === 'XET_NGHIEM' &&
                (detail.chi_tiet ? (
                    <LabResultTable rows={detail.chi_tiet} />
                ) : (
                    <IndicatorTable params={LAB_TEMPLATES[order.ma_dich_vu] || []} values={detail.chi_so} />
                ))}

            {detail.loai === 'TDCN' && (
                <IndicatorTable params={FUNCTIONAL_TEMPLATES[order.ma_dich_vu]?.params || []} values={detail.thong_so} />
            )}

            {detail.loai === 'NOI_SOI' &&
                Object.entries(detail.vi_tri || {}).map(([site, text]) => <TextBlock key={site} label={site} text={text} />)}

            <TextBlock label="Mô tả" text={detail.mo_ta} />
            <TextBlock label="Kết luận" text={detail.ket_luan} />
            <TextBlock label="Đề nghị" text={detail.de_nghi} />
            <TextBlock label="Ghi chú" text={detail.ghi_chu} />

            {((order.tep_dinh_kem_urls && order.tep_dinh_kem_urls.length > 0) || order.tep_dinh_kem_url) && (
                <ClsImageGallery urls={order.tep_dinh_kem_urls?.length > 0 ? order.tep_dinh_kem_urls : [order.tep_dinh_kem_url]} />
            )}
        </div>
    )
}
