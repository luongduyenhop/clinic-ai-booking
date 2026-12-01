import { test, expect } from '@playwright/test'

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

    await page.goto('/staff/login')
    await page.getByLabel('Email').fill(KTV_EMAIL)
    await page.getByLabel('Mật khẩu').fill(KTV_PASSWORD)
    await page.getByRole('button', { name: 'Đăng nhập' }).click()

    await page.waitForURL((url) => !url.pathname.startsWith('/staff/login'), { timeout: 15_000 })
    await page.goto('/staff/paraclinical-work')

    await expect(
        page.getByRole('heading', { name: /Điều phối & Trả kết quả Cận lâm sàng/i })
    ).toBeVisible({ timeout: 10_000 })

    const tabList = page.getByRole('tablist', { name: 'Loại cận lâm sàng' })
    await expect(tabList).toBeVisible()
    const tabs = tabList.getByRole('tab')
    const tabCount = await tabs.count()
    if (tabCount > 1) {
        await tabs.nth(1).click()
        await tabs.nth(0).click()
    }

    const searchInput = page.getByLabel('Tìm chỉ định')
    await expect(searchInput).toBeVisible()
    await searchInput.fill('Nguyen')
    await searchInput.fill('')

    expect(serverErrors).toEqual([])
    expect(pageErrors).toEqual([])
})
