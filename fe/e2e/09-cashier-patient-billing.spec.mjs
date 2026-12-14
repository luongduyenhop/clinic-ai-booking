import { test, expect } from '@playwright/test'

const PASSWORD = process.env.E2E_DEMO_PASSWORD || ''
const API_BASE = process.env.E2E_API_URL || 'http://localhost:8000/api/v1'
const RECEPTION_EMAIL = process.env.E2E_RECEPTION_EMAIL || 'letan.demo@clinic-ai.test'
const RECEPTION_PASSWORD = process.env.E2E_RECEPTION_PASSWORD || PASSWORD
const DOCTOR_EMAIL = process.env.E2E_DOCTOR_EMAIL || 'doctor.demo@clinic-ai.test'
const DOCTOR_PASSWORD = process.env.E2E_DOCTOR_PASSWORD || PASSWORD
const PATIENT_EMAIL = process.env.E2E_PATIENT_EMAIL || 'patient01@clinic-ai.test'
const PATIENT_PASSWORD = process.env.E2E_PATIENT_PASSWORD || PASSWORD

async function apiLogin(request, email, password) {
    const res = await request.post(`${API_BASE}/auth/login`, { data: { email, password } })
    expect(res.ok(), `Đăng nhập API ${email}`).toBeTruthy()
    const data = (await res.json()).data
    return { headers: { Authorization: `Bearer ${data.access_token}` }, user: data.user }
}

async function apiCall(request, method, path, auth, data) {
    const res = await request[method](`${API_BASE}${path}`, { headers: auth.headers, data })
    expect(res.ok(), `${method.toUpperCase()} ${path} → ${res.status()} ${await res.text()}`).toBeTruthy()
    return (await res.json()).data
}

async function lockEncounterForPatient(request) {
    const doctor = await apiLogin(request, DOCTOR_EMAIL, DOCTOR_PASSWORD)
    const reception = await apiLogin(request, RECEPTION_EMAIL, RECEPTION_PASSWORD)
    const patient = await apiLogin(request, PATIENT_EMAIL, PATIENT_PASSWORD)
    const profile = await apiCall(request, 'get', '/patient/profile', patient)
    const clinicHour = (new Date().getUTCHours() + 7) % 24
    const ticket = await apiCall(request, 'post', '/reception/walk-in', reception, {
        benh_nhan_id: profile.id,
        bac_si_id: doctor.user.bac_si_id,
        ca_kham: clinicHour < 12 ? 'sang' : 'chieu',
        ly_do_kham: 'E2E 09 - khám và thu viện phí',
    })
    const encounter = await apiCall(request, 'post', '/clinical/encounters', doctor, {
        lich_kham_id: ticket.lich_kham_id,
        ly_do_vao_kham: 'E2E 09 - khám và thu viện phí',
    })
    const icd = (await apiCall(request, 'get', '/medical/icd10?q=J00', doctor))[0]
    await apiCall(request, 'post', `/clinical/encounters/${encounter.id}/diagnoses`, doctor, {
        ma_icd10: icd.ma,
        ten_benh_chan_doan: icd.ten,
        loai_chan_doan: 'chinh',
    })
    await apiCall(request, 'post', `/clinical/encounters/${encounter.id}/complete`, doctor, {
        ket_luan_dieu_tri: 'Ổn định, theo dõi tại nhà',
    })
    const invoices = await apiCall(request, 'get', '/patient/invoices', patient)
    const invoice = invoices.find((item) => item.luot_kham_id === encounter.id)
    expect(invoice, 'Khóa bệnh án phải tự tạo hóa đơn chờ thu').toBeTruthy()
    expect(invoice.trang_thai).toBe('chua_thu')
    expect(invoice.so_hoa_don_in).toBeNull()
    return { invoice, patientName: profile.ho_ten }
}

test('09. Khóa bệnh án → hóa đơn → lễ tân thu tiền mặt → biên lai → bệnh nhân xem hóa đơn đã thanh toán', async ({ page, request }) => {
    const pageErrors = []
    const serverErrors = []
    page.on('pageerror', (err) => pageErrors.push(err.message))
    page.on('response', (res) => {
        if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`)
    })

    const { invoice, patientName } = await lockEncounterForPatient(request)
    const amountText = `${Number(invoice.so_tien_phai_thu).toLocaleString('vi-VN')} đ`

    await page.goto('/staff/login')
    await page.getByLabel('Email').fill(RECEPTION_EMAIL)
    await page.getByLabel('Mật khẩu').fill(RECEPTION_PASSWORD)
    await page.getByRole('button', { name: 'Đăng nhập' }).click()
    await page.waitForURL((url) => !url.pathname.startsWith('/staff/login'), { timeout: 15_000 })

    await page.goto('/reception/cashier')
    await expect(page.getByRole('heading', { name: 'Thu viện phí', exact: true })).toBeVisible({ timeout: 10_000 })
    await page.getByLabel('Tìm mã phiếu thu hoặc tên bệnh nhân').fill(invoice.ma_hoa_don)
    await page.getByRole('button', { name: /^Tất cả \(\d+\)$/ }).click()
    await page.getByRole('button', { name: new RegExp(invoice.ma_hoa_don) }).first().click()

    await page.getByRole('button', { name: `Xác nhận thu ${amountText}` }).click()
    await expect(page.getByText('Đã thu viện phí và cập nhật biên lai')).toBeVisible({ timeout: 15_000 })

    await page.getByRole('button', { name: 'In biên lai' }).first().click()
    const receipt = page.getByRole('dialog', { name: 'Biên lai thu viện phí' })
    await expect(receipt.getByRole('heading', { name: 'Biên lai thu viện phí', exact: true })).toBeVisible()
    await expect(receipt.getByText(/^BL-\d{4}-\d{6}$/)).toBeVisible()
    await expect(receipt.getByText(`Mã hóa đơn: ${invoice.ma_hoa_don}`)).toBeVisible()
    await expect(receipt.getByText('Tại quầy')).toBeVisible()
    await expect(receipt.getByText('Chưa bao gồm tiền thuốc', { exact: false })).toBeVisible()
    await expect(receipt.getByText('Phạm Thu Trang')).toHaveCount(0)
    const receiptNo = (await receipt.getByText(/^BL-\d{4}-\d{6}$/).textContent()).trim()
    await receipt.getByRole('button', { name: 'Đóng', exact: true }).click()

    await page.context().clearCookies()
    await page.evaluate(() => {
        window.localStorage.clear()
        window.sessionStorage.clear()
    })
    await page.goto('/login')
    await page.locator('input[name="usernameOrEmail"]').fill(PATIENT_EMAIL)
    await page.locator('input[name="password"]').fill(PATIENT_PASSWORD)
    await page.getByRole('button', { name: 'Đăng nhập' }).click()
    await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15_000 })

    await page.goto('/benh-nhan/hoa-don')
    const card = page.locator('article').filter({ hasText: invoice.ma_hoa_don })
    await expect(card).toBeVisible({ timeout: 10_000 })
    await expect(card.getByText(`Số biên lai: ${receiptNo}`)).toBeVisible()
    await expect(card.getByText('Phương thức: Tiền mặt')).toBeVisible()
    await expect(card.getByRole('button', { name: 'In / Tải biên lai' })).toBeVisible()
    expect(patientName).toBeTruthy()

    expect(serverErrors).toEqual([])
    expect(pageErrors).toEqual([])
})
