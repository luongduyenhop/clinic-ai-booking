import { test, expect } from '@playwright/test'
import { attachDemoOverlay, demoClick, demoFill, showStep } from './demoVideoHelper.mjs'

const CASHIER_EMAIL = process.env.E2E_CASHIER_EMAIL || 'thungan@clinic.com'
const CASHIER_PASSWORD = process.env.E2E_CASHIER_PASSWORD || 'ThuNgan@123456'

async function expectPrintAreaOnPaper(page, areaId = 'receipt-print-area', minHeight = 300) {
    await page.emulateMedia({ media: 'print' })
    const printed = await page.evaluate((id) => {
        const area = document.getElementById(id)
        const rect = area.getBoundingClientRect()
        const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + Math.min(rect.height, 200) / 2)
        return { top: rect.top, height: rect.height, hitInside: Boolean(hit && area.contains(hit)) }
    }, areaId)
    await page.emulateMedia({ media: 'screen' })
    expect(printed.top).toBeLessThan(5)
    expect(printed.height).toBeGreaterThan(minHeight)
    expect(printed.hitInside).toBe(true)
}

test('03. Thu ngan loc hoa don theo ngay/ca, xem bien lai va mo VietQR', async ({ page }) => {
    const pageErrors = []
    const serverErrors = []
    page.on('pageerror', (err) => pageErrors.push(err.message))
    page.on('response', (res) => {
        if (res.status() >= 500) {
            serverErrors.push(`${res.status()} ${res.url()}`)
        }
    })
    await attachDemoOverlay(page)

    await page.goto('/staff/login')
    await demoFill(page, page.getByLabel('Email'), CASHIER_EMAIL, '1/8 Nhập Email Thu ngân', 400)
    await demoFill(page, page.getByLabel('Mật khẩu'), CASHIER_PASSWORD, '1/8 Nhập mật khẩu', 400)
    await demoClick(page, page.getByRole('button', { name: 'Đăng nhập' }), '1/8 Đăng nhập tài khoản Thu ngân', 1000)

    await page.waitForURL((url) => !url.pathname.startsWith('/staff/login'), { timeout: 15_000 })
    await page.goto('/reception/cashier')
    await expect(page.getByRole('heading', { name: 'Thu viện phí', exact: true })).toBeVisible({ timeout: 10_000 })
    await showStep(page, '2/8 Màn hình Thu viện phí', 1200)

    await demoClick(page, page.getByRole('button', { name: 'Bộ lọc ngày và ca' }), '3/8 Mở bộ lọc ngày và ca', 800)
    await demoClick(page, page.getByRole('button', { name: 'Hôm nay', exact: true }), '3/8 Lọc danh sách hóa đơn Hôm nay', 1000)
    await demoClick(page, page.getByRole('button', { name: 'Tháng này', exact: true }), '3/8 Lọc hóa đơn Tháng này', 1000)
    await demoClick(page, page.getByRole('button', { name: 'Tất cả', exact: true }), '3/8 Hiển thị Tất cả hóa đơn', 1000)

    const searchInput = page.getByLabel('Tìm mã phiếu thu hoặc tên bệnh nhân')
    await demoFill(page, searchInput, 'HD', '4/8 Tìm nhanh theo mã hóa đơn', 900)
    await demoFill(page, searchInput, '', '4/8 Xóa từ khóa tìm kiếm', 800)

    await page.getByRole('button', { name: /^Tất cả \(\d+\)$/ }).click()
    await page.getByLabel('Lọc trạng thái phiếu thu').selectOption('PAID')
    const paidVoucher = page.getByRole('button', { name: /Đã thu/ }).first()
    await expect(paidVoucher).toBeVisible({ timeout: 10_000 })
    await demoClick(page, paidVoucher, '5/8 Chọn một phiếu đã thu', 900)
    const receiptButton = page.getByRole('button', { name: 'In biên lai' }).first()
    await demoClick(page, receiptButton, '5/8 Mở xem Biên lai thu viện phí', 1500)
    await expect(page.getByRole('heading', { name: 'BIÊN LAI THU VIỆN PHÍ' })).toBeVisible()
    await expectPrintAreaOnPaper(page)

    const closeReceiptBtn = page.getByRole('button', { name: 'Đóng', exact: true }).last()
    await demoClick(page, closeReceiptBtn, '5/8 Đóng modal Biên lai', 900)
    await expect(page.getByRole('heading', { name: 'BIÊN LAI THU VIỆN PHÍ' })).toBeHidden()

    await page.getByLabel('Lọc trạng thái phiếu thu').selectOption('PENDING')
    await page.getByRole('button', { name: /Chờ thu|Chưa thu/ }).first().click()
    await page.getByRole('button', { name: 'Xem bảng kê' }).first().click()
    await expect(page.getByRole('dialog', { name: 'Bảng kê chi phí' })).toBeVisible()
    await expectPrintAreaOnPaper(page)
    await page.getByRole('button', { name: 'Đóng', exact: true }).last().click()
    await expect(page.getByRole('dialog', { name: 'Bảng kê chi phí' })).toBeHidden()
    const qrButton = page.getByRole('button', { name: /^Mở mã QR cho / }).first()
    await demoClick(page, qrButton, '6/8 Mở mã QR thanh toán VietQR / SePay', 1600)
    await expect(
        page.getByText(/Thanh toán chuyển khoản QR|Đã nhận thanh toán chuyển khoản trực tuyến/i).first()
    ).toBeVisible({ timeout: 10_000 })
    await expectPrintAreaOnPaper(page, 'vietqr-print-card', 150)

    const closeQrBtn = page.getByRole('button', { name: 'Đóng', exact: true }).last()
    await demoClick(page, closeQrBtn, '7/8 Đóng cửa sổ QR', 900)

    await demoClick(
        page,
        page.getByRole('button', { name: /Khóa sổ và đối soát cuối ngày/i }),
        '8/8 Chuyển sang tab Khóa sổ & đối soát cuối ngày',
        1500
    )
    await expect(page.getByRole('button', { name: 'Khóa sổ ca hôm nay' })).toBeVisible()

    expect(serverErrors).toEqual([])
    expect(pageErrors).toEqual([])
})
