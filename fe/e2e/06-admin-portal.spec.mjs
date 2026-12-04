import { test, expect } from '@playwright/test'
import { attachDemoOverlay, demoClick, demoFill, showStep } from './demoVideoHelper.mjs'

const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || 'admin@clinic.com'
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || 'Admin@123456'

test('06. Admin dang nhap, xem Dashboard BI, Danh muc Khoa phong va Phan quyen RBAC', async ({ page }) => {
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
    await demoFill(page, page.getByLabel('Email'), ADMIN_EMAIL, '1/4 Nhập Email Quản trị viên', 400)
    await demoFill(page, page.getByLabel('Mật khẩu'), ADMIN_PASSWORD, '1/4 Nhập mật khẩu', 400)
    await demoClick(page, page.getByRole('button', { name: 'Đăng nhập' }), '1/4 Đăng nhập tài khoản Admin', 1000)

    await page.waitForURL((url) => !url.pathname.startsWith('/staff/login'), { timeout: 15_000 })
    await page.goto('/admin')
    await expect(page.getByRole('heading', { name: /Hiệu suất bác sĩ/i })).toBeVisible({ timeout: 10_000 })
    await expect(page.getByRole('heading', { name: /Tải trọng công suất buồng khám/i })).toBeVisible()
    await showStep(page, '2/4 Dashboard Điều hành & BI', 1400)

    await page.goto('/admin/danh-muc/khoa-phong')
    await expect(page.getByRole('button', { name: /Nạp dữ liệu \(Import\)/i })).toBeVisible({ timeout: 10_000 })
    await showStep(page, '3/4 Quản trị Danh mục Khoa phòng & Buồng khám', 1400)

    await page.goto('/admin/phan-quyen')
    await expect(page.getByRole('heading', { name: /Ma trận phân quyền:/i })).toBeVisible({ timeout: 10_000 })
    await showStep(page, '4/4 Ma trận Phân quyền Vai trò (RBAC)', 1400)

    expect(serverErrors).toEqual([])
    expect(pageErrors).toEqual([])
})
