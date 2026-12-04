import { test, expect } from '@playwright/test'
import { attachDemoOverlay, demoClick, demoFill, showStep } from './demoVideoHelper.mjs'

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
    await attachDemoOverlay(page)

    await page.goto('/staff/login')
    await demoFill(page, page.getByLabel('Email'), RECEPTION_EMAIL, '1/5 Nhập Email Lễ tân', 400)
    await demoFill(page, page.getByLabel('Mật khẩu'), RECEPTION_PASSWORD, '1/5 Nhập mật khẩu', 400)
    await demoClick(page, page.getByRole('button', { name: 'Đăng nhập' }), '1/5 Đăng nhập tài khoản Lễ tân', 1000)

    await page.waitForURL((url) => !url.pathname.startsWith('/staff/login'), { timeout: 15_000 })
    await page.goto('/reception/check-in')

    const searchInput = page.getByPlaceholder(/Tìm theo SĐT, tên bệnh nhân/i)
    await expect(searchInput).toBeVisible({ timeout: 10_000 })
    await expect(page.getByRole('heading', { name: /Lịch hẹn chờ tiếp đón hôm nay/i })).toBeVisible()
    await showStep(page, '2/5 Màn hình Check-in & Lịch hẹn chờ hôm nay', 1200)

    await demoClick(
        page,
        page.getByRole('button', { name: /Tiếp nhận vãng lai/i }).first(),
        '3/5 Mở form Tiếp nhận nhanh khách vãng lai',
        1200
    )
    await expect(page.locator('#qw-full-name')).toBeVisible()
    await expect(page.locator('#qw-phone')).toBeVisible()

    await demoClick(
        page,
        page.getByRole('button', { name: 'Đóng', exact: true }),
        '4/5 Đóng form tiếp nhận vãng lai',
        900
    )
    await expect(page.locator('#qw-full-name')).toBeHidden()

    await demoFill(page, searchInput, 'Nguyen', '5/5 Tìm kiếm bệnh nhân theo tên', 1000)
    await demoFill(page, searchInput, '', 'Xóa từ khóa tìm kiếm', 600)

    expect(serverErrors).toEqual([])
    expect(pageErrors).toEqual([])
})
