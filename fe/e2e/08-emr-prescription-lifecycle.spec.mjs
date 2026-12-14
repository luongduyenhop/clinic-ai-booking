import { test, expect } from '@playwright/test'

const PASSWORD = process.env.E2E_DEMO_PASSWORD || 'Demo@12345678'
const DOCTOR_EMAIL = process.env.E2E_DOCTOR_EMAIL || 'doctor.demo@clinic-ai.test'
const ICD_KEYWORD = process.env.E2E_ICD_KEYWORD || 'J02'
const DRUG_KEYWORD = process.env.E2E_DRUG_KEYWORD || 'Paracetamol'

async function staffLogin(page, email) {
    await page.goto('/staff/login')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Mật khẩu').fill(PASSWORD)
    await page.getByRole('button', { name: 'Đăng nhập' }).click()
    await page.waitForURL((url) => !url.pathname.startsWith('/staff/login'), { timeout: 15_000 })
}

function watchServerErrors(page) {
    const errors = []
    page.on('pageerror', (err) => errors.push(err.message))
    page.on('response', (res) => {
        if (res.status() >= 500) errors.push(`${res.status()} ${res.url()}`)
    })
    return errors
}

async function confirmAllergyIfAsked(page) {
    const confirm = page.getByRole('button', { name: 'Tôi xác nhận vẫn kê' })
    if (await confirm.isVisible({ timeout: 2_000 }).catch(() => false)) {
        await confirm.click()
    }
}

test('08. Bác sĩ khám → chẩn đoán → kê đơn → bắt buộc ký → khóa bệnh án → không sửa được nữa', async ({ page }) => {
    test.setTimeout(240_000)
    const errors = watchServerErrors(page)
    const steps = () => page.getByRole('navigation', { name: 'Các bước khám' })

    await staffLogin(page, DOCTOR_EMAIL)
    await page.goto('/doctor')
    await page.getByRole('button', { name: 'Mở hồ sơ' }).last().click()
    await expect(page).toHaveURL(/encounterId=ticket-\d+/)
    const encounterUrl = page.url()

    await expect(page.getByRole('button', { name: 'Hồ sơ cũ' })).toBeVisible({ timeout: 15_000 })
    const callIn = page.getByRole('button', { name: 'Gọi vào khám' })
    if (await callIn.waitFor({ state: 'visible', timeout: 5_000 }).then(() => true).catch(() => false)) {
        await callIn.click()
        await expect(page.getByText(/Đã bắt đầu phiên khám/)).toBeVisible({ timeout: 15_000 })
        await expect(page.getByRole('button', { name: /Gọi vào khám|Đang gọi/ })).toHaveCount(0, { timeout: 15_000 })
    }

    await page.getByRole('button', { name: 'Tất cả bình thường' }).click()

    await steps().getByRole('button', { name: /Chẩn đoán/ }).click()
    const icdSearch = page.getByLabel('Tìm mã bệnh WHO ICD-10')
    await icdSearch.fill(ICD_KEYWORD)
    await page.locator('.ant-select-item-option').first().click()
    await expect(page.getByText('Đặt làm chính')).toHaveCount(0)

    await steps().getByRole('button', { name: /Đơn thuốc/ }).click()
    const drugSearch = page.getByLabel('Thêm thuốc điều trị')
    await drugSearch.fill(DRUG_KEYWORD)
    await page.locator('.ant-select-item-option').first().click()
    await confirmAllergyIfAsked(page)
    await expect(page.getByLabel(/^Xóa /).first()).toBeVisible({ timeout: 10_000 })

    await page.keyboard.press('Control+s')
    await expect(page.getByText('Đã lưu hồ sơ khám lên máy chủ.')).toBeVisible({ timeout: 10_000 })

    await page.getByRole('button', { name: 'Hoàn tất và khóa bệnh án' }).click()
    await expect(page.getByText(/Đơn thuốc chưa được ký/)).toBeVisible({ timeout: 10_000 })
    await page.getByRole('button', { name: 'Đến Bước 4: Đơn thuốc' }).click()

    await page.getByRole('button', { name: 'Ký số đơn thuốc' }).click()
    await page.getByRole('button', { name: /Xác nhận ký số \(SIGNED\)/ }).click()
    await confirmAllergyIfAsked(page)
    await expect(page.getByText('Đã ký số và khóa đơn thuốc điện tử thành công.')).toBeVisible({ timeout: 20_000 })
    await expect(drugSearch).toBeDisabled()

    await page.getByRole('button', { name: 'Hoàn tất và khóa bệnh án' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Khóa bệnh án' }).click()
    await expect(page.getByText(/Đã hoàn tất khám và khóa bệnh án/)).toBeVisible({ timeout: 20_000 })

    await page.goto(encounterUrl)
    await page.reload()
    await expect(page.getByRole('button', { name: 'Hoàn tất và khóa bệnh án' })).toHaveCount(0)
    await steps().getByRole('button', { name: /Chẩn đoán/ }).click()
    await expect(page.getByLabel('Tìm mã bệnh WHO ICD-10')).toBeDisabled()

    expect(errors).toEqual([])
})
