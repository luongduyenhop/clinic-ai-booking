import { test, expect } from '@playwright/test'

const PASSWORD = process.env.E2E_DEMO_PASSWORD || ''
const API_BASE = process.env.E2E_API_URL || 'http://localhost:8000/api/v1'
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || 'admin.demo@clinic-ai.test'
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || PASSWORD
const DOCTOR_EMAIL = process.env.E2E_DOCTOR_EMAIL || 'doctor.demo@clinic-ai.test'
const DOCTOR_PASSWORD = process.env.E2E_DOCTOR_PASSWORD || PASSWORD
const RECEPTION_EMAIL = process.env.E2E_RECEPTION_EMAIL || 'letan.demo@clinic-ai.test'
const RECEPTION_PASSWORD = process.env.E2E_RECEPTION_PASSWORD || PASSWORD
const PATIENT_EMAIL = process.env.E2E_PATIENT_EMAIL || 'patient01@clinic-ai.test'
const PATIENT_PASSWORD = process.env.E2E_PATIENT_PASSWORD || PASSWORD
const SEPAY_TOKEN = process.env.E2E_SEPAY_WEBHOOK_TOKEN || ''

async function apiLogin(request, email, password) {
    const res = await request.post(`${API_BASE}/auth/login`, { data: { email, password } })
    expect(res.ok(), `Đăng nhập API ${email}`).toBeTruthy()
    const data = (await res.json()).data
    return { headers: { Authorization: `Bearer ${data.access_token}` }, user: data.user }
}

async function apiData(request, method, path, auth, data) {
    const res = await request[method](`${API_BASE}${path}`, { headers: auth.headers, data })
    expect(res.ok(), `${method.toUpperCase()} ${path} → ${res.status()} ${await res.text()}`).toBeTruthy()
    return res.json()
}

async function signedPrescription(request, doctor, reception, patient) {
    const profile = (await apiData(request, 'get', '/patient/profile', patient)).data
    const clinicHour = (new Date().getUTCHours() + 7) % 24
    const ticket = (await apiData(request, 'post', '/reception/walk-in', reception, {
        benh_nhan_id: profile.id,
        bac_si_id: doctor.user.bac_si_id,
        ca_kham: clinicHour < 12 ? 'sang' : 'chieu',
        ly_do_kham: 'E2E 11 - đơn thuốc sandbox',
    })).data
    const encounter = (await apiData(request, 'post', '/clinical/encounters', doctor, {
        lich_kham_id: ticket.lich_kham_id,
        ly_do_vao_kham: 'E2E 11 - đơn thuốc sandbox',
    })).data
    const icd = (await apiData(request, 'get', '/medical/icd10?q=J00', doctor)).data[0]
    await apiData(request, 'post', `/clinical/encounters/${encounter.id}/diagnoses`, doctor, {
        ma_icd10: icd.ma, ten_benh_chan_doan: icd.ten, loai_chan_doan: 'chinh',
    })
    const rx = (await apiData(request, 'post', `/clinical/encounters/${encounter.id}/prescriptions`, doctor, {
        so_ngay_dung: 3,
        loi_dan_uong_thuoc: 'Uống sau ăn',
        danh_sach_thuoc: [{ ten_thuoc: 'Paracetamol 500mg', don_vi_tinh: 'Viên', so_luong: 6, cach_dung: 'Sáng 1, tối 1', so_ngay_dung: 3 }],
    })).data
    await apiData(request, 'post', `/clinical/prescriptions/${rx.id}/validate`, doctor)
    await apiData(request, 'post', `/clinical/prescriptions/${rx.id}/sign`, doctor, { chu_ky_so: `E2E11:${rx.id}` })
    return rx.id
}

test('11. Tích hợp ở chế độ Sandbox có nhãn, SePay không khớp được lưu, không còn trang/route giả', async ({ page, request }) => {
    const pageErrors = []
    const serverErrors = []
    page.on('pageerror', (err) => pageErrors.push(err.message))
    page.on('response', (res) => {
        if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`)
    })

    const admin = await apiLogin(request, ADMIN_EMAIL, ADMIN_PASSWORD)
    const doctor = await apiLogin(request, DOCTOR_EMAIL, DOCTOR_PASSWORD)
    const reception = await apiLogin(request, RECEPTION_EMAIL, RECEPTION_PASSWORD)
    const patient = await apiLogin(request, PATIENT_EMAIL, PATIENT_PASSWORD)

    const rxId = await signedPrescription(request, doctor, reception, patient)
    const synced = await apiData(request, 'post', `/compliance/prescriptions/${rxId}/sync`, doctor)
    expect(synced.message).toContain('Sandbox')
    expect(synced.data.bien_nhan_giao_dich.startsWith('SANDBOX-')).toBeTruthy()
    expect(synced.data.ma_don_quoc_gia.startsWith('SANDBOX-')).toBeTruthy()
    const ping = (await apiData(request, 'get', '/compliance/gateway-ping', admin)).data
    expect(ping.connected).toBe(false)
    expect(ping.mode).toBe('SANDBOX')

    const patients = await apiData(request, 'get', '/reception/patients?page=1&page_size=5', reception)
    expect(patients.meta.total_items).toBeGreaterThanOrEqual(patients.data.length)

    for (const [method, path] of [['post', '/cashier/encounters/1/create-invoice'], ['get', '/medical/academic-degrees']]) {
        const res = await request[method](`${API_BASE}${path}`, { headers: admin.headers })
        expect([404, 405], `${method} ${path}`).toContain(res.status())
    }

    if (SEPAY_TOKEN) {
        const webhook = await request.post(`${API_BASE}/webhook/sepay`, {
            headers: { Authorization: `Apikey ${SEPAY_TOKEN}` },
            data: { id: Date.now(), transferType: 'in', transferAmount: 123000, content: 'E2E11 KHONG RO NOI DUNG' },
        })
        expect(webhook.ok()).toBeTruthy()
        const unmatched = (await apiData(request, 'get', '/cashier/sepay-unmatched', reception)).data
        expect(unmatched.some((item) => item.so_tien === '123000')).toBeTruthy()
    }

    await page.goto('/staff/login')
    await page.getByLabel('Email').fill(ADMIN_EMAIL)
    await page.getByLabel('Mật khẩu').fill(ADMIN_PASSWORD)
    await page.getByRole('button', { name: 'Đăng nhập' }).click()
    await page.waitForURL((url) => !url.pathname.startsWith('/staff/login'), { timeout: 15_000 })

    await page.goto('/admin/tuan-thu?tab=DON_THUOC')
    await expect(page.getByText(/Chế độ Sandbox \(mô phỏng\)/).first()).toBeVisible({ timeout: 10_000 })
    await expect(page.getByRole('link', { name: 'HSSK' })).toHaveCount(0)
    await expect(page.getByText(/^SANDBOX-/).first()).toBeVisible({ timeout: 10_000 })

    await page.goto('/admin/tuan-thu?tab=SETTING')
    await page.getByRole('button', { name: 'Kiểm tra chế độ kết nối' }).click()
    await expect(page.getByText(/Sandbox – không kết nối cổng thật/).first()).toBeVisible({ timeout: 10_000 })
    await expect(page.getByText('200 OK')).toHaveCount(0)

    await page.goto('/admin/tin-tuc')
    await expect(page.getByText('Dữ liệu mô phỏng')).toHaveCount(0)
    await expect(page.getByText('Quản trị tin tức y tế')).toHaveCount(0)

    expect(serverErrors).toEqual([])
    expect(pageErrors).toEqual([])
})
