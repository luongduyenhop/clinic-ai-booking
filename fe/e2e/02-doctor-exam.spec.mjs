import { test, expect } from '@playwright/test'
import { attachDemoOverlay, demoClick, demoFill, showStep } from './demoVideoHelper.mjs'

const DOCTOR_EMAIL = process.env.E2E_DOCTOR_EMAIL || 'minh.doctor@clinic.com'
const DOCTOR_PASSWORD = process.env.E2E_DOCTOR_PASSWORD || 'Doctor@123456'

test('02. Bac si dang nhap, mo ban kham va ban can lam sang', async ({ page }) => {
    const pageErrors = []
    page.on('pageerror', (err) => pageErrors.push(err.message))
    await attachDemoOverlay(page)

    await page.goto('/staff/login')
    await demoFill(page, page.getByLabel('Email'), DOCTOR_EMAIL, '1/4 Nhập Email Bác sĩ', 400)
    await demoFill(page, page.getByLabel('Mật khẩu'), DOCTOR_PASSWORD, '1/4 Nhập mật khẩu', 400)
    await demoClick(page, page.getByRole('button', { name: 'Đăng nhập' }), '1/4 Đăng nhập tài khoản Bác sĩ', 1000)

    await page.waitForURL((url) => !url.pathname.startsWith('/staff/login'), { timeout: 15_000 })
    await expect(page.getByRole('heading').first()).toBeVisible()
    await showStep(page, '2/4 Tổng quan hàng đợi khám của Bác sĩ', 1200)

    await page.goto('/staff/exam-workstation')
    await expect(page).toHaveURL(/\/staff\/exam-workstation/)
    await expect(page.getByRole('heading').first()).toBeVisible()
    await showStep(page, '3/4 Mở Bàn khám lâm sàng', 1400)

    await page.goto('/staff/paraclinical-work')
    await expect(page).not.toHaveURL(/\/staff\/paraclinical-work/)
    await expect(page.getByRole('link', { name: /Bàn làm việc CLS/ })).toHaveCount(0)
    await showStep(page, '4/4 Bác sĩ không vào được bàn Kỹ thuật viên', 1400)

    expect(pageErrors).toEqual([])
})
