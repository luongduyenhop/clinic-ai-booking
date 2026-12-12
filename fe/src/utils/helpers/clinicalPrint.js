const PRINT_CSS = `
@page { size: A4; margin: 12mm 14mm; }
html, body { margin: 0; padding: 0; background: #fff; color: #111; font-family: 'Times New Roman', Times, serif; font-size: 13px; line-height: 1.45; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.sheet { width: 100%; }
.hdr { display: flex; justify-content: space-between; gap: 16px; border-bottom: 2px solid #111; padding-bottom: 8px; }
.hdr .org .agency { font-size: 11px; font-weight: 700; text-transform: uppercase; }
.hdr .org .name { font-size: 15px; font-weight: 700; text-transform: uppercase; }
.hdr .org .addr { font-size: 11px; color: #333; }
.hdr .meta { text-align: right; font-size: 11.5px; white-space: nowrap; }
.hdr .meta b { font-family: 'Courier New', monospace; }
h1 { text-align: center; font-size: 20px; text-transform: uppercase; margin: 14px 0 4px; letter-spacing: 0.4px; }
.subtitle { text-align: center; font-size: 12px; color: #444; margin-bottom: 12px; }
.info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 16px; padding: 8px 10px; border: 1px solid #888; border-radius: 4px; margin-bottom: 12px; }
.info-grid .full { grid-column: 1 / -1; }
.pname { text-transform: uppercase; font-weight: 700; }
.section { margin-bottom: 11px; }
.section-title { font-size: 12px; font-weight: 700; text-transform: uppercase; border-bottom: 1px solid #bbb; padding-bottom: 2px; margin-bottom: 6px; }
.vitals-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin-top: 4px; }
.vital-box { border: 1px solid #bbb; padding: 4px 6px; border-radius: 3px; font-size: 12px; }
.vital-box .lbl { font-size: 10.5px; color: #444; }
.vital-box .val { font-weight: 700; }
table { width: 100%; border-collapse: collapse; margin-top: 4px; }
th, td { border: 1px solid #555; padding: 5px 6px; text-align: left; vertical-align: top; font-size: 12.5px; }
th { background: #f1f5f9; font-weight: 700; }
td.center, th.center { text-align: center; }
.med-name { font-weight: 700; }
.med-sub { font-size: 11px; color: #444; }
.note-box { border: 1px solid #999; background: #fafafa; padding: 7px 10px; border-radius: 4px; white-space: pre-line; }
.sign-row { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-top: 20px; text-align: center; page-break-inside: avoid; }
.sign-col .date-line { font-style: italic; font-size: 12px; }
.sign-col .role { font-weight: 700; text-transform: uppercase; margin-top: 2px; }
.sign-col .hint { font-style: italic; font-size: 11px; color: #444; }
.sign-col .space { height: 48px; }
.sign-col .doctor-name { font-weight: 700; }
.footer { margin-top: 16px; border-top: 1px dashed #888; padding-top: 4px; font-size: 11px; color: #555; display: flex; justify-content: space-between; }
`

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
}

function formatDateVi(dateStr) {
    if (!dateStr) return ''
    const d = new Date(dateStr)
    if (Number.isNaN(d.getTime())) return String(dateStr)
    return d.toLocaleDateString('vi-VN')
}

function formatSignatureDateLine() {
    const now = new Date()
    return `Ngày ${now.getDate()} tháng ${now.getMonth() + 1} năm ${now.getFullYear()}`
}

function formatDoseDetail(med) {
    const slots = []
    if (med.sang && String(med.sang) !== '0') slots.push(`Sáng: ${med.sang}`)
    if (med.trua && String(med.trua) !== '0') slots.push(`Trưa: ${med.trua}`)
    if (med.chieu && String(med.chieu) !== '0') slots.push(`Chiều: ${med.chieu}`)
    if (med.toi && String(med.toi) !== '0') slots.push(`Tối: ${med.toi}`)
    const slotText = slots.join(' · ')
    const usage = med.usageNote || med.dosage || ''
    if (slotText && usage && !usage.toLowerCase().includes('sáng')) {
        return `${slotText} (${usage})`
    }
    return usage || slotText || 'Theo chỉ dẫn của bác sĩ'
}

function formatClsDetail(order) {
    const raw = order?.ket_qua_chi_tiet
    if (!raw) return ''
    if (typeof raw === 'string') return raw
    if (typeof raw === 'object') {
        if (raw.ket_luan) return raw.ket_luan
        if (raw.mo_ta) return raw.mo_ta
        if (Array.isArray(raw.chi_tiet) && raw.chi_tiet.length > 0) {
            return raw.chi_tiet
                .slice(0, 6)
                .map((row) => `${row.ten_chi_so || row.chiSo || row.ma || 'Chỉ số'}: ${row.gia_tri ?? row.ketQua ?? '—'}${row.don_vi ? ` ${row.don_vi}` : ''}`)
                .join('; ')
        }
    }
    return ''
}

function buildHeaderHtml(codeLabel, codeValue, extraLine = '') {
    return `
    <div class="hdr">
        <div class="org">
            <div class="agency">SỞ Y TẾ TP. HÀ NỘI</div>
            <div class="name">PHÒNG KHÁM ĐA KHOA CLINIC-AI</div>
            <div class="addr">Số 18 Duy Tân, Cầu Giấy, Hà Nội · ĐT: 1900 2115</div>
        </div>
        <div class="meta">
            <div>${escapeHtml(codeLabel)}: <b>${escapeHtml(codeValue || '—')}</b></div>
            ${extraLine ? `<div>${escapeHtml(extraLine)}</div>` : ''}
        </div>
    </div>`
}

export function printHtmlDocument(title, bodyHtml) {
    if (typeof document === 'undefined') return
    const iframe = document.createElement('iframe')
    iframe.setAttribute('aria-hidden', 'true')
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden'
    document.body.appendChild(iframe)

    const doc = iframe.contentDocument || iframe.contentWindow?.document
    if (!doc || !iframe.contentWindow) {
        iframe.remove()
        return
    }

    doc.open()
    doc.write(
        `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>` +
            `<style>${PRINT_CSS}</style></head><body><div class="sheet">${bodyHtml}</div></body></html>`
    )
    doc.close()

    let cleaned = false
    const cleanup = () => {
        if (cleaned) return
        cleaned = true
        setTimeout(() => iframe.remove(), 500)
    }
    iframe.contentWindow.addEventListener('afterprint', cleanup)
    setTimeout(cleanup, 60000)

    iframe.contentWindow.focus()
    iframe.contentWindow.print()
}

export function printPrescriptionRecord(record) {
    const meds = record?.prescriptions || []
    if (meds.length === 0) return false

    const rxCode = record.rxCode || record.maKcb || record.patientCode || `DT-${record.id || ''}`
    const examTime = [record.completedAt, record.completedDate].filter(Boolean).join(' · ') || formatDateVi(new Date())
    const diagnosesText =
        record.diagnoses?.length > 0
            ? record.diagnoses.map((d) => `${d.ma_icd10} - ${d.ten_benh_chan_doan}`).join('; ')
            : record.finalDiagnosis || 'Chưa có chẩn đoán'

    const medRows = meds
        .map((med, idx) => {
            const subParts = [med.activeIngredient, med.strength].filter(Boolean).join(' · ')
            const daysText = med.days ? `${med.days} ngày` : '—'
            return `
            <tr>
                <td class="center">${idx + 1}</td>
                <td>
                    <div class="med-name">${escapeHtml(med.name)}</div>
                    ${subParts ? `<div class="med-sub">${escapeHtml(subParts)}</div>` : ''}
                </td>
                <td>${escapeHtml(formatDoseDetail(med))}</td>
                <td class="center">${escapeHtml(daysText)}</td>
                <td class="center"><b>${escapeHtml(med.quantity || `${med.totalQty || 1} ${med.unit || 'Viên'}`)}</b></td>
            </tr>`
        })
        .join('')

    const adviceText =
        record.medicationAdvice ||
        record.doctorNotes ||
        'Uống thuốc đúng liều lượng và thời gian theo chỉ dẫn. Tái khám ngay nếu có dấu hiệu bất thường.'

    const followUpLine = record.followUpDate
        ? `<div style="margin-top:6px;"><b>Hẹn tái khám:</b> ${escapeHtml(formatDateVi(record.followUpDate))}${
              record.followUpAdvice ? ` — ${escapeHtml(record.followUpAdvice)}` : ''
          }</div>`
        : ''

    const bodyHtml = `
        ${buildHeaderHtml('Mã đơn thuốc', rxCode, `Mã BN: ${record.patientCode || '—'}`)}
        <h1>ĐƠN THUỐC NGOẠI TRÚ</h1>
        <div class="subtitle">Thời gian khám: ${escapeHtml(examTime)}${record.department ? ` · Khoa: ${escapeHtml(record.department)}` : ''}</div>

        <div class="info-grid">
            <div>Họ và tên: <span class="pname">${escapeHtml(record.fullName)}</span></div>
            <div>Giới tính / Tuổi: <b>${escapeHtml(record.gender || '—')} · ${escapeHtml(record.age ?? '—')} tuổi</b></div>
            <div>Số điện thoại: <b>${escapeHtml(record.phone || '—')}</b></div>
            <div>Mã bệnh nhân: <b>${escapeHtml(record.patientCode || '—')}</b></div>
            ${record.allergy ? `<div class="full">Tiền sử dị ứng: <b>${escapeHtml(record.allergy)}</b></div>` : ''}
            <div class="full">Chẩn đoán (ICD-10): <b>${escapeHtml(diagnosesText)}</b></div>
        </div>

        <div class="section">
            <div class="section-title">Danh mục thuốc điều trị (${meds.length} khoản)</div>
            <table>
                <thead>
                    <tr>
                        <th class="center" style="width:36px;">STT</th>
                        <th>Tên thuốc / Hoạt chất / Hàm lượng</th>
                        <th>Cách dùng &amp; Liều dùng</th>
                        <th class="center" style="width:72px;">Số ngày</th>
                        <th class="center" style="width:92px;">Số lượng</th>
                    </tr>
                </thead>
                <tbody>${medRows}</tbody>
            </table>
        </div>

        <div class="section">
            <div class="section-title">Lời dặn của bác sĩ</div>
            <div class="note-box">${escapeHtml(adviceText)}${followUpLine}</div>
        </div>

        <div class="sign-row">
            <div class="sign-col">
                <div class="date-line">&nbsp;</div>
                <div class="role">Người nhận thuốc</div>
                <div class="hint">(Ký, ghi rõ họ tên)</div>
                <div class="space"></div>
                <div class="doctor-name">&nbsp;</div>
            </div>
            <div class="sign-col">
                <div class="date-line">${escapeHtml(formatSignatureDateLine())}</div>
                <div class="role">Bác sĩ kê đơn</div>
                <div class="hint">(Ký, ghi rõ họ tên)</div>
                <div class="space"></div>
                <div class="doctor-name">${escapeHtml(record.doctorName || 'Bác sĩ điều trị')}</div>
            </div>
        </div>

        <div class="footer">
            <span>Đơn thuốc có giá trị mua thuốc theo quy định Thông tư 52/2017/TT-BYT.</span>
            <span>In lúc ${escapeHtml(new Date().toLocaleString('vi-VN'))}</span>
        </div>`

    printHtmlDocument(`Don_thuoc_${record.patientCode || rxCode}`, bodyHtml)
    return true
}

export function printMedicalRecord(record) {
    if (!record) return false

    const recordCode = record.maKcb || record.patientCode || `HS-${record.id || ''}`
    const examTime = [record.completedAt, record.completedDate].filter(Boolean).join(' · ') || formatDateVi(new Date())
    const vitals = record.vitals || {}
    const diagnoses = record.diagnoses || []
    const clsOrders = record.clsOrders || []
    const meds = record.prescriptions || []

    const diagHtml =
        diagnoses.length > 0
            ? diagnoses
                  .map(
                      (d) =>
                          `<div>• <b>[${d.loai_chan_doan === 'chinh' ? 'Chẩn đoán chính' : 'Kèm theo'}]</b> ${escapeHtml(
                              d.ma_icd10
                          )} - ${escapeHtml(d.ten_benh_chan_doan)}${
                              d.ghi_chu_chuyen_mon ? ` (${escapeHtml(d.ghi_chu_chuyen_mon)})` : ''
                          }</div>`
                  )
                  .join('')
            : `<div><b>${escapeHtml(record.finalDiagnosis || 'Chưa có chẩn đoán')}</b></div>`

    const clsHtml =
        clsOrders.length > 0
            ? `
        <div class="section">
            <div class="section-title">III. Chỉ định &amp; Kết quả Cận lâm sàng</div>
            <table>
                <thead>
                    <tr>
                        <th class="center" style="width:36px;">STT</th>
                        <th>Dịch vụ cận lâm sàng</th>
                        <th style="width:110px;">Trạng thái</th>
                        <th>Kết quả / Ghi nhận</th>
                    </tr>
                </thead>
                <tbody>
                    ${clsOrders
                        .map((o, idx) => {
                            const statusLabel =
                                o.trang_thai === 'da_co_ket_qua' || o.trang_thai === 'da_duyet'
                                    ? 'Đã có kết quả'
                                    : o.trang_thai === 'dang_thuc_hien'
                                    ? 'Đang thực hiện'
                                    : 'Đã chỉ định'
                            return `
                            <tr>
                                <td class="center">${idx + 1}</td>
                                <td><b>${escapeHtml(o.ten_dich_vu)}</b></td>
                                <td>${escapeHtml(statusLabel)}</td>
                                <td>${escapeHtml(formatClsDetail(o) || '—')}</td>
                            </tr>`
                        })
                        .join('')}
                </tbody>
            </table>
        </div>`
            : record.labTests?.length > 0
            ? `
        <div class="section">
            <div class="section-title">III. Cận lâm sàng đã chỉ định</div>
            <div>${record.labTests.map((t) => escapeHtml(t)).join(', ')}</div>
        </div>`
            : ''

    const rxHtml =
        meds.length > 0
            ? `
        <table>
            <thead>
                <tr>
                    <th class="center" style="width:36px;">STT</th>
                    <th>Tên thuốc / Hoạt chất / Hàm lượng</th>
                    <th>Cách dùng</th>
                    <th class="center" style="width:88px;">Số lượng</th>
                </tr>
            </thead>
            <tbody>
                ${meds
                    .map((med, idx) => {
                        const subParts = [med.activeIngredient, med.strength].filter(Boolean).join(' · ')
                        return `
                        <tr>
                            <td class="center">${idx + 1}</td>
                            <td>
                                <div class="med-name">${escapeHtml(med.name)}</div>
                                ${subParts ? `<div class="med-sub">${escapeHtml(subParts)}</div>` : ''}
                            </td>
                            <td>${escapeHtml(formatDoseDetail(med))}</td>
                            <td class="center"><b>${escapeHtml(med.quantity || `${med.totalQty || 1} ${med.unit || 'Viên'}`)}</b></td>
                        </tr>`
                    })
                    .join('')}
            </tbody>
        </table>`
            : `<div class="note-box">Không kê đơn thuốc trong lượt khám này.</div>`

    const bodyHtml = `
        ${buildHeaderHtml('Mã hồ sơ', recordCode, `Mã BN: ${record.patientCode || '—'}`)}
        <h1>HỒ SƠ BỆNH ÁN NGOẠI TRÚ</h1>
        <div class="subtitle">Thời gian hoàn tất: ${escapeHtml(examTime)}${record.department ? ` · Khoa: ${escapeHtml(record.department)}` : ''}</div>

        <div class="section">
            <div class="section-title">I. Thông tin hành chính người bệnh</div>
            <div class="info-grid">
                <div>Họ và tên: <span class="pname">${escapeHtml(record.fullName)}</span></div>
                <div>Giới tính / Tuổi: <b>${escapeHtml(record.gender || '—')} · ${escapeHtml(record.age ?? '—')} tuổi</b></div>
                <div>Số điện thoại: <b>${escapeHtml(record.phone || '—')}</b></div>
                <div>BHYT: <b>${escapeHtml(record.healthInsurance || 'Không có')}</b></div>
                <div class="full">Tiền sử dị ứng: <b>${escapeHtml(record.allergy || 'Chưa ghi nhận')}</b></div>
            </div>
        </div>

        <div class="section">
            <div class="section-title">II. Hỏi bệnh &amp; Khám lâm sàng</div>
            <div style="margin-bottom:4px;"><b>Lý do vào khám:</b> ${escapeHtml(record.chiefComplaint || '—')}</div>
            ${record.historyOfPresentIllness ? `<div style="margin-bottom:4px;"><b>Bệnh sử:</b> ${escapeHtml(record.historyOfPresentIllness)}</div>` : ''}
            ${record.physicalExam ? `<div style="margin-bottom:6px;"><b>Khám toàn thân / Bộ phận:</b> ${escapeHtml(record.physicalExam)}</div>` : ''}
            <div class="vitals-grid">
                <div class="vital-box"><div class="lbl">Huyết áp</div><div class="val">${escapeHtml(vitals.bloodPressure ? `${vitals.bloodPressure} mmHg` : '—')}</div></div>
                <div class="vital-box"><div class="lbl">Nhịp tim</div><div class="val">${escapeHtml(vitals.heartRate ? `${vitals.heartRate} bpm` : '—')}</div></div>
                <div class="vital-box"><div class="lbl">Nhiệt độ</div><div class="val">${escapeHtml(vitals.temperature ? `${vitals.temperature} °C` : '—')}</div></div>
                <div class="vital-box"><div class="lbl">SpO2 / Nhịp thở</div><div class="val">${escapeHtml(
                    [vitals.spo2 ? `${vitals.spo2}%` : '', vitals.respiratoryRate ? `${vitals.respiratoryRate} l/p` : ''].filter(Boolean).join(' · ') || '—'
                )}</div></div>
            </div>
        </div>

        ${clsHtml}

        <div class="section">
            <div class="section-title">${clsHtml ? 'IV' : 'III'}. Chẩn đoán &amp; Kết luận điều trị</div>
            ${diagHtml}
            ${record.conclusion ? `<div style="margin-top:6px;"><b>Kết luận điều trị:</b> ${escapeHtml(record.conclusion)}</div>` : ''}
        </div>

        <div class="section">
            <div class="section-title">${clsHtml ? 'V' : 'IV'}. Đơn thuốc điều trị</div>
            ${rxHtml}
        </div>

        <div class="section">
            <div class="section-title">${clsHtml ? 'VI' : 'V'}. Lời dặn &amp; Hẹn tái khám</div>
            <div class="note-box">${escapeHtml(record.doctorNotes || 'Theo dõi sức khỏe và tái khám theo hẹn.')}${
                record.followUpDate
                    ? `\nHẹn tái khám: ${escapeHtml(formatDateVi(record.followUpDate))}${
                          record.followUpAdvice ? ` (${escapeHtml(record.followUpAdvice)})` : ''
                      }`
                    : ''
            }</div>
        </div>

        <div class="sign-row">
            <div class="sign-col">
                <div class="date-line">&nbsp;</div>
                <div class="role">Đại diện người bệnh</div>
                <div class="hint">(Ký, ghi rõ họ tên)</div>
                <div class="space"></div>
                <div class="doctor-name">&nbsp;</div>
            </div>
            <div class="sign-col">
                <div class="date-line">${escapeHtml(formatSignatureDateLine())}</div>
                <div class="role">Bác sĩ khám bệnh</div>
                <div class="hint">(Ký, ghi rõ họ tên)</div>
                <div class="space"></div>
                <div class="doctor-name">${escapeHtml(record.doctorName || 'Bác sĩ điều trị')}</div>
            </div>
        </div>

        <div class="footer">
            <span>Hồ sơ bệnh án điện tử lưu trữ theo Thông tư 32/2023/TT-BYT.</span>
            <span>In lúc ${escapeHtml(new Date().toLocaleString('vi-VN'))}</span>
        </div>`

    printHtmlDocument(`Ho_so_benh_an_${record.patientCode || recordCode}`, bodyHtml)
    return true
}
