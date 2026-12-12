import { formatConsultFee } from './quickBookingHelpers.js'

export function formatInvoiceAmount(value) {
    const num = Number(value ?? 0)
    if (!Number.isFinite(num) || num <= 0) return '0đ'
    return formatConsultFee(num)
}

export function formatInvoiceDateVn(value) {
    if (!value) return 'Chưa thanh toán'
    const raw = String(value).trim()
    if (!raw) return 'Chưa thanh toán'
    const datePart = raw.slice(0, 10)
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart)
    if (!match) return raw
    return `${match[3]}/${match[2]}/${match[1]}`
}

export function escapeReceiptHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
}

function resolveStatusLabel(status) {
    if (status === 'da_thu') return 'Đã thanh toán'
    if (status === 'cho_thu' || status === 'chua_thu') return 'Chờ thanh toán'
    if (status === 'huy' || status === 'da_huy') return 'Đã hủy'
    return String(status || 'Đang cập nhật')
}

export function buildInvoiceReceiptHtml(invoice) {
    const code = escapeReceiptHtml(invoice?.ma_hoa_don || 'HD')
    const statusLabel = escapeReceiptHtml(resolveStatusLabel(invoice?.trang_thai))
    const paidDate = escapeReceiptHtml(formatInvoiceDateVn(invoice?.ngay_thanh_toan))
    const items = Array.isArray(invoice?.chi_tiet) ? invoice.chi_tiet : []
    const rowsHtml =
        items.length > 0
            ? items
                  .map(
                      (line, index) => `
                <tr>
                    <td>${index + 1}</td>
                    <td>${escapeReceiptHtml(line.ten_khoan_thu || 'Dịch vụ khám chữa bệnh')}</td>
                    <td class="num">${escapeReceiptHtml(line.so_luong ?? 1)}</td>
                    <td class="num">${escapeReceiptHtml(formatInvoiceAmount(line.don_gia || 0))}</td>
                    <td class="num">${escapeReceiptHtml(formatInvoiceAmount(line.thanh_tien || 0))}</td>
                </tr>`
                  )
                  .join('')
            : `
                <tr>
                    <td>1</td>
                    <td>Dịch vụ khám và viện phí theo đợt khám</td>
                    <td class="num">1</td>
                    <td class="num">${escapeReceiptHtml(formatInvoiceAmount(invoice?.so_tien_phai_thu || 0))}</td>
                    <td class="num">${escapeReceiptHtml(formatInvoiceAmount(invoice?.so_tien_phai_thu || 0))}</td>
                </tr>`

    return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<title>Biên lai viện phí ${code}</title>
<style>
  body { font-family: "Be Vietnam Pro", Arial, sans-serif; color: #1B1F23; margin: 28px; line-height: 1.5; }
  .header { border-bottom: 2px solid #00405F; padding-bottom: 12px; margin-bottom: 18px; display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
  h1 { font-size: 20px; color: #00405F; margin: 0 0 4px; }
  .meta { font-size: 13px; color: #4B5259; }
  table { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: 13px; }
  th, td { border: 1px solid #E3E3DE; padding: 8px 10px; text-align: left; }
  th { background: #F0F0EC; color: #00405F; font-weight: 600; }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .summary { margin-top: 16px; margin-left: auto; max-width: 320px; font-size: 13px; }
  .summary-row { display: flex; justify-content: space-between; padding: 4px 0; border-bottom: 1px solid #F0F0EC; }
  .summary-row.total { font-weight: 700; color: #00405F; border-bottom: none; padding-top: 8px; }
  .note { margin-top: 22px; font-size: 12px; color: #4B5259; border-top: 1px solid #E3E3DE; padding-top: 10px; }
  @media print { body { margin: 14px; } }
</style>
</head>
<body>
  <div class="header">
    <div>
      <h1>BIÊN LAI VIỆN PHÍ ĐIỆN TỬ</h1>
      <div class="meta">Phòng khám Đa khoa MediClinic · Cổng thông tin bệnh nhân</div>
    </div>
    <div class="meta">
      <div><strong>Mã hóa đơn:</strong> ${code}</div>
      <div><strong>Trạng thái:</strong> ${statusLabel}</div>
      <div><strong>Ngày thanh toán:</strong> ${paidDate}</div>
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th style="width: 44px;">STT</th>
        <th>Khoản thu</th>
        <th class="num" style="width: 60px;">SL</th>
        <th class="num" style="width: 130px;">Đơn giá</th>
        <th class="num" style="width: 130px;">Thành tiền</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="summary">
    <div class="summary-row"><span>Tổng chi phí</span><span class="num">${escapeReceiptHtml(formatInvoiceAmount(invoice?.tong_tien ?? invoice?.so_tien_phai_thu ?? 0))}</span></div>
    <div class="summary-row"><span>Miễn giảm</span><span class="num">${escapeReceiptHtml(formatInvoiceAmount(invoice?.mien_giam || 0))}</span></div>
    <div class="summary-row"><span>Số tiền phải thu</span><span class="num">${escapeReceiptHtml(formatInvoiceAmount(invoice?.so_tien_phai_thu || 0))}</span></div>
    <div class="summary-row total"><span>Đã thanh toán</span><span class="num">${escapeReceiptHtml(formatInvoiceAmount(invoice?.thuc_thu || 0))}</span></div>
  </div>
  <p class="note">Chứng từ tra cứu điện tử từ Hệ thống MediClinic. Nếu cần hóa đơn đỏ tài chính, vui lòng liên hệ Quầy Thu ngân Tầng 1 kèm mã hóa đơn ${code}.</p>
</body>
</html>`
}

export function printPatientInvoiceReceipt(invoice) {
    const win = window.open('', '_blank', 'width=820,height=900')
    if (!win) return false
    win.document.open()
    win.document.write(buildInvoiceReceiptHtml(invoice))
    win.document.close()
    win.focus()
    win.print()
    return true
}
