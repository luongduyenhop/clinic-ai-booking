import { test, expect } from '@playwright/test'

const PATIENT_EMAIL = process.env.E2E_PATIENT_EMAIL || 'patient@test.com'
const PATIENT_PASSWORD = process.env.E2E_PATIENT_PASSWORD || 'Patient@123456'

test('01. Benh nhan xem dat lich, AI Triage va dang nhap cong benh nhan', async ({ page }) => {
    const pageErrors = []
    page.on('pageerror', (err) => pageErrors.push(err.message))

    await page.goto('/')
    await expect(page.getByRole('link', { name: /Đặt lịch/i }).first()).toBeVisible()

    await page.goto('/dat-lich')
    await expect(page.getByRole('heading').first()).toBeVisible()

    await page.goto('/khao-sat-trieu-chung')
    await expect(page.getByRole('heading').first()).toBeVisible()

    await page.goto('/login')
    await page.locator('input[name="usernameOrEmail"]').fill(PATIENT_EMAIL)
    await page.locator('input[name="password"]').fill(PATIENT_PASSWORD)
    await page.getByRole('button', { name: 'Đăng nhập' }).click()

    await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15_000 })
    await page.goto('/benh-nhan/lich-hen')
    await expect(page).toHaveURL(/\/benh-nhan\/lich-hen/)
    await expect(page.getByRole('heading').first()).toBeVisible()

    await page.goto('/benh-nhan/hoa-don')
    await expect(page).toHaveURL(/\/benh-nhan\/hoa-don/)
    await expect(page.getByRole('heading').first()).toBeVisible()

    expect(pageErrors).toEqual([])
})
