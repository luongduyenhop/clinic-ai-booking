import { test, expect } from '@playwright/test'

const RECEPTION_EMAIL = process.env.E2E_RECEPTION_EMAIL || 'letan@clinic.com'
const RECEPTION_PASSWORD = process.env.E2E_RECEPTION_PASSWORD || 'LeTan@123456'

test('04. Le tan dang nhap, mo man hinh Check-in va kiem tra form vang lai', async ({ page }) => {
    const pageErrors = []
    const serverErrors = []
    page.on('pageerror', (err) => pageErrors.push(err.message))
    page.on('response', (res) => {
        if (res.status() >= 500) {
            serverErrors.push(`${res.status()} ${res.url()}`)
        }
    })

    await page.goto('/staff/login')
    await page.getByLabel('Email').fill(RECEPTION_EMAIL)
    await page.getByLabel('Mật khẩu').fill(RECEPTION_PASSWORD)
    await page.getByRole('button', { name: 'Đăng nhập' }).click()

    await page.waitForURL((url) => !url.pathname.startsWith('/staff/login'), { timeout: 15_000 })
    await page.goto('/reception/check-in')

    const searchInput = page.getByPlaceholder(/Tìm theo SĐT, tên bệnh nhân/i)
    await expect(searchInput).toBeVisible({ timeout: 10_000 })
    await expect(page.getByRole('heading', { name: /Lịch hẹn chờ tiếp đón hôm nay/i })).toBeVisible()

    await page.getByRole('button', { name: /Tiếp nhận vãng lai/i }).first().click()
    await expect(page.locator('#qw-full-name')).toBeVisible()
    await expect(page.locator('#qw-phone')).toBeVisible()

    await page.getByRole('button', { name: 'Đóng', exact: true }).click()
    await expect(page.locator('#qw-full-name')).toBeHidden()

    await searchInput.fill('Nguyen')
    await page.waitForTimeout(500)

    expect(serverErrors).toEqual([])
    expect(pageErrors).toEqual([])
})
