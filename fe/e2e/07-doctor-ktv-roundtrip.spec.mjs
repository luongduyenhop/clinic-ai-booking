import { test, expect } from '@playwright/test'

const PASSWORD = process.env.E2E_DEMO_PASSWORD || 'Demo@12345678'
const DOCTOR_EMAIL = process.env.E2E_DOCTOR_EMAIL || 'doctor.demo@clinic-ai.test'
const KTV_EMAIL = process.env.E2E_KTV_EMAIL || 'ktv.demo@clinic-ai.test'
const SERVICE_NAME = process.env.E2E_CLS_SERVICE || 'Siêu âm tuyến giáp Doppler màu'
const PNG_1PX = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
)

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

test('07. Bác sĩ chỉ định CLS → KTV tiếp nhận, trả kết quả có ảnh, duyệt → Bác sĩ xem kết quả sau F5', async ({ browser }) => {
    test.setTimeout(240_000)

    const doctorContext = await browser.newContext()
    const doctor = await doctorContext.newPage()
    const doctorErrors = watchServerErrors(doctor)
    await staffLogin(doctor, DOCTOR_EMAIL)
    await doctor.goto('/doctor')

    await expect(doctor.getByRole('link', { name: /Bàn làm việc Cận lâm sàng/ })).toHaveCount(0)

    await doctor.getByRole('button', { name: 'Mở hồ sơ' }).first().click()
    await expect(doctor).toHaveURL(/encounterId=ticket-\d+/)
    const encounterUrl = doctor.url()
    const patientName = (await doctor.locator('h1').filter({ hasNotText: 'Bàn khám lâm sàng' }).first().innerText()).trim()

    await doctor.getByRole('button', { name: 'Tất cả bình thường' }).click()
    await doctor.getByRole('navigation', { name: 'Các bước khám' }).getByRole('button', { name: /Chỉ định CLS/ }).click()
    await doctor.getByPlaceholder('Gõ tên hoặc mã: công thức máu, siêu âm…').fill(SERVICE_NAME)
    await doctor.getByLabel(SERVICE_NAME).check()
    await doctor.getByRole('button', { name: /Gửi 1 chỉ định sang phòng KTV/ }).click()
    await expect(doctor.getByText(/Đã gửi 1 chỉ định Cận lâm sàng/)).toBeVisible({ timeout: 15_000 })
    await doctor.getByRole('button', { name: 'Ở lại ca này' }).click()

    const ktvContext = await browser.newContext()
    const ktv = await ktvContext.newPage()
    const ktvErrors = watchServerErrors(ktv)
    await staffLogin(ktv, KTV_EMAIL)
    await ktv.goto('/staff/paraclinical-work')
    await expect(ktv.getByRole('heading', { name: /Điều phối cận lâm sàng/i })).toBeVisible({ timeout: 15_000 })
    await ktv.getByRole('tab', { name: /Chẩn đoán hình ảnh|CĐHA/ }).click()
    await ktv.getByLabel('Tìm chỉ định').fill(patientName)
    await ktv.getByRole('complementary', { name: 'Danh sách chỉ định' }).getByRole('button', { name: new RegExp(SERVICE_NAME) }).first().click()

    await ktv.getByRole('button', { name: /Tiếp nhận & bắt đầu/ }).click()
    await expect(ktv.getByText('Đã tiếp nhận, chuyển sang Đang làm')).toBeVisible({ timeout: 15_000 })

    await ktv.locator('input[type="file"][accept*="image/png"]').setInputFiles({
        name: 'sieu-am-giap.png',
        mimeType: 'image/png',
        buffer: PNG_1PX,
    })
    await expect(ktv.getByRole('button', { name: 'Xem phóng to ảnh 1' })).toBeVisible({ timeout: 15_000 })

    await ktv.locator('textarea[name="mo_ta"]').fill('Tuyến giáp hai thùy kích thước bình thường, nhu mô đồng nhất.')
    await ktv.locator('textarea[name="ket_luan"]').fill('Hình ảnh siêu âm tuyến giáp bình thường.')
    await ktv.getByRole('button', { name: /Hoàn tất kết quả/ }).click()
    await expect(ktv.getByText(/chờ duyệt & trả/)).toBeVisible({ timeout: 15_000 })

    await doctor.reload()
    await doctor.getByRole('navigation', { name: 'Các bước khám' }).getByRole('button', { name: /Chỉ định CLS/ }).click()
    await expect(doctor.getByText('Hình ảnh siêu âm tuyến giáp bình thường.')).toHaveCount(0)

    await ktv.getByRole('button', { name: 'Duyệt & Trả kết quả' }).click()
    await ktv.getByRole('dialog').getByRole('button', { name: 'Duyệt & Trả kết quả' }).click()
    await expect(ktv.getByText('Đã duyệt & trả kết quả — kết quả đã khóa')).toBeVisible({ timeout: 15_000 })

    await doctor.goto(encounterUrl)
    await doctor.reload()
    await expect(doctor.getByText(/Hình ảnh siêu âm tuyến giáp bình thường/).first()).toBeVisible({ timeout: 30_000 })

    expect(doctorErrors).toEqual([])
    expect(ktvErrors).toEqual([])
    await doctorContext.close()
    await ktvContext.close()
})
