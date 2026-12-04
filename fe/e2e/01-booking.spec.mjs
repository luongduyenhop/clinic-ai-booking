import { test, expect } from '@playwright/test'
import { attachDemoOverlay, demoClick, demoFill, showStep } from './demoVideoHelper.mjs'

const PATIENT_EMAIL = process.env.E2E_PATIENT_EMAIL || 'patient@test.com'
const PATIENT_PASSWORD = process.env.E2E_PATIENT_PASSWORD || 'Patient@123456'

test('01. Benh nhan xem dat lich, AI Triage va dang nhap cong benh nhan', async ({ page }) => {
    const pageErrors = []
    page.on('pageerror', (err) => pageErrors.push(err.message))
    await attachDemoOverlay(page)

    await page.goto('/')
    const bookingLink = page.getByRole('link', { name: /Đặt lịch/i }).first()
    await expect(bookingLink).toBeVisible()
    await showStep(page, '1/6 Trang chủ bệnh nhân Clinic-AI', 1000)

    await demoClick(page, bookingLink, '2/6 Mở màn hình Đặt lịch khám trực tuyến', 1200)
    await page.goto('/dat-lich')
    await expect(page.getByRole('heading').first()).toBeVisible()
    await showStep(page, '3/6 Xem biểu mẫu Đặt lịch khám', 1000)

    await page.goto('/khao-sat-trieu-chung')
    await expect(page.getByRole('heading').first()).toBeVisible()
    await showStep(page, '4/6 Mở công cụ AI Triage khảo sát triệu chứng', 1100)

    await page.goto('/login')
    await demoFill(page, page.locator('input[name="usernameOrEmail"]'), PATIENT_EMAIL, '5/6 Nhập tài khoản Bệnh nhân', 400)
    await demoFill(page, page.locator('input[name="password"]'), PATIENT_PASSWORD, '5/6 Nhập mật khẩu', 400)
    await demoClick(page, page.getByRole('button', { name: 'Đăng nhập' }), '5/6 Bấm Đăng nhập Cổng Bệnh nhân', 1000)

    await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15_000 })
    await page.goto('/benh-nhan/lich-hen')
    await expect(page).toHaveURL(/\/benh-nhan\/lich-hen/)
    await expect(page.getByRole('heading').first()).toBeVisible()
    await showStep(page, '6/6 Xem Lịch hẹn & Hóa đơn của tôi', 1200)

    await page.goto('/benh-nhan/hoa-don')
    await expect(page).toHaveURL(/\/benh-nhan\/hoa-don/)
    await expect(page.getByRole('heading').first()).toBeVisible()
    await showStep(page, 'Hoàn tất luồng Bệnh nhân', 1100)

    expect(pageErrors).toEqual([])
})
