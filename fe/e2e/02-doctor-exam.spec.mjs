import { test, expect } from '@playwright/test'

const DOCTOR_EMAIL = process.env.E2E_DOCTOR_EMAIL || 'minh.doctor@clinic.com'
const DOCTOR_PASSWORD = process.env.E2E_DOCTOR_PASSWORD || 'Doctor@123456'

test('02. Bac si dang nhap, mo ban kham va ban can lam sang', async ({ page }) => {
    const pageErrors = []
    page.on('pageerror', (err) => pageErrors.push(err.message))

    await page.goto('/staff/login')
    await page.getByLabel('Email').fill(DOCTOR_EMAIL)
    await page.getByLabel('Mật khẩu').fill(DOCTOR_PASSWORD)
    await page.getByRole('button', { name: 'Đăng nhập' }).click()

    await page.waitForURL((url) => !url.pathname.startsWith('/staff/login'), { timeout: 15_000 })
    await expect(page.getByRole('heading').first()).toBeVisible()

    await page.goto('/staff/exam-workstation')
    await expect(page).toHaveURL(/\/staff\/exam-workstation/)
    await expect(page.getByRole('heading').first()).toBeVisible()

    await page.goto('/staff/paraclinical-work')
    await expect(page).toHaveURL(/\/staff\/paraclinical-work/)
    await expect(page.getByRole('heading').first()).toBeVisible()

    expect(pageErrors).toEqual([])
})
