import { test, expect } from '@playwright/test'

const CASHIER_EMAIL = process.env.E2E_CASHIER_EMAIL || 'thungan@clinic.com'
const CASHIER_PASSWORD = process.env.E2E_CASHIER_PASSWORD || 'ThuNgan@123456'

test('03. Thu ngan loc hoa don theo ngay/ca, xem bien lai va mo VietQR', async ({ page }) => {
    const pageErrors = []
    page.on('pageerror', (err) => pageErrors.push(err.message))

    await page.goto('/staff/login')
    await page.getByLabel('Email').fill(CASHIER_EMAIL)
    await page.getByLabel('Mật khẩu').fill(CASHIER_PASSWORD)
    await page.getByRole('button', { name: 'Đăng nhập' }).click()

    await page.waitForURL((url) => !url.pathname.startsWith('/staff/login'), { timeout: 15_000 })
    await page.goto('/reception/cashier')
    await expect(page.getByRole('heading', { name: 'Thu viện phí & Hóa đơn VietQR' })).toBeVisible()

    await page.getByRole('button', { name: 'Hôm nay', exact: true }).click()
    await page.getByRole('button', { name: 'Tháng này', exact: true }).click()
    await page.getByRole('button', { name: 'Tất cả', exact: true }).click()

    const receiptButton = page.getByRole('button', { name: 'In biên lai' })
    await expect(receiptButton).toBeVisible()
    await receiptButton.click()
    await expect(page.getByRole('heading', { name: 'BIÊN LAI THU VIỆN PHÍ' })).toBeVisible()

    const closeReceiptBtn = page.getByRole('button', { name: 'Đóng biên lai' })
    await closeReceiptBtn.evaluate((el) => el.click())
    await expect(page.getByRole('heading', { name: 'BIÊN LAI THU VIỆN PHÍ' })).toBeHidden()

    const qrButton = page.getByRole('button', { name: 'Mã QR' })
    await expect(qrButton).toBeVisible()
    await qrButton.click()
    await expect(
        page.getByText(/Thanh toán chuyển khoản QR|Đã nhận thanh toán chuyển khoản trực tuyến/i).first()
    ).toBeVisible({ timeout: 10_000 })

    expect(pageErrors).toEqual([])
})
