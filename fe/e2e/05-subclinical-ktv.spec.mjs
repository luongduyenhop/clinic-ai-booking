import { test, expect } from '@playwright/test'
import { attachDemoOverlay, demoClick, demoFill, showStep } from './demoVideoHelper.mjs'

const KTV_EMAIL = process.env.E2E_KTV_EMAIL || 'ktv@clinic.com'
const KTV_PASSWORD = process.env.E2E_KTV_PASSWORD || 'Ktv@123456'

test('05. KTV dang nhap, mo ban Can lam sang va loc danh sach chi dinh', async ({ page }) => {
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
    await demoFill(page, page.getByLabel('Email'), KTV_EMAIL, '1/4 Nhập Email Kỹ thuật viên', 400)
    await demoFill(page, page.getByLabel('Mật khẩu'), KTV_PASSWORD, '1/4 Nhập mật khẩu', 400)
    await demoClick(page, page.getByRole('button', { name: 'Đăng nhập' }), '1/4 Đăng nhập tài khoản KTV', 1000)

    await page.waitForURL((url) => !url.pathname.startsWith('/staff/login'), { timeout: 15_000 })
    await page.goto('/staff/paraclinical-work')

    await expect(
        page.getByRole('heading', { name: /Điều phối & Trả kết quả Cận lâm sàng/i })
    ).toBeVisible({ timeout: 10_000 })
    await showStep(page, '2/4 Mở bàn Điều phối & Trả kết quả CLS', 1200)

    const tabList = page.getByRole('tablist', { name: 'Loại cận lâm sàng' })
    await expect(tabList).toBeVisible()
    const tabs = tabList.getByRole('tab')
    const tabCount = await tabs.count()
    if (tabCount > 1) {
        await demoClick(page, tabs.nth(1), '3/4 Chuyển nhóm chỉ định Cận lâm sàng', 1100)
        await demoClick(page, tabs.nth(0), '3/4 Quay lại nhóm chỉ định đầu tiên', 1000)
    }

    const searchInput = page.getByLabel('Tìm chỉ định')
    await demoFill(page, searchInput, 'Nguyen', '4/4 Tìm chỉ định theo tên bệnh nhân', 1000)
    await demoFill(page, searchInput, '', 'Xóa bộ lọc tìm kiếm', 600)

    expect(serverErrors).toEqual([])
    expect(pageErrors).toEqual([])
})
