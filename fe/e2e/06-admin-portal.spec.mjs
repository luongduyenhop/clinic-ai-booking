import { test, expect } from '@playwright/test'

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

    await page.goto('/staff/login')
    await page.getByLabel('Email').fill(ADMIN_EMAIL)
    await page.getByLabel('Mật khẩu').fill(ADMIN_PASSWORD)
    await page.getByRole('button', { name: 'Đăng nhập' }).click()

    await page.waitForURL((url) => !url.pathname.startsWith('/staff/login'), { timeout: 15_000 })
    await page.goto('/admin')
    await expect(page.getByRole('heading', { name: /Hiệu suất bác sĩ/i })).toBeVisible({ timeout: 10_000 })
    await expect(page.getByRole('heading', { name: /Tải trọng công suất buồng khám/i })).toBeVisible()

    await page.goto('/admin/danh-muc/khoa-phong')
    await expect(page.getByRole('button', { name: /Nạp dữ liệu \(Import\)/i })).toBeVisible({ timeout: 10_000 })

    await page.goto('/admin/phan-quyen')
    await expect(page.getByRole('heading', { name: /Ma trận phân quyền:/i })).toBeVisible({ timeout: 10_000 })

    expect(serverErrors).toEqual([])
    expect(pageErrors).toEqual([])
})
