import { test, expect } from '@playwright/test'

const PASSWORD = process.env.E2E_DEMO_PASSWORD || ''
const API_BASE = process.env.E2E_API_URL || 'http://localhost:8000/api/v1'
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || 'admin.demo@clinic-ai.test'
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || PASSWORD
const DOCTOR_EMAIL = process.env.E2E_DOCTOR_EMAIL || 'doctor.demo@clinic-ai.test'
const DOCTOR_PASSWORD = process.env.E2E_DOCTOR_PASSWORD || PASSWORD
const CASHIER_EMAIL = process.env.E2E_CASHIER_EMAIL || 'thungan.demo@clinic-ai.test'
const CASHIER_PASSWORD = process.env.E2E_CASHIER_PASSWORD || PASSWORD

async function apiLogin(request, email, password) {
    const res = await request.post(`${API_BASE}/auth/login`, { data: { email, password } })
    expect(res.ok(), `Đăng nhập API ${email}`).toBeTruthy()
    const data = (await res.json()).data
    return { headers: { Authorization: `Bearer ${data.access_token}` }, user: data.user }
}

async function apiRaw(request, method, path, auth, data) {
    return request[method](`${API_BASE}${path}`, { headers: auth.headers, data })
}

async function apiData(request, method, path, auth, data) {
    const res = await apiRaw(request, method, path, auth, data)
    expect(res.ok(), `${method.toUpperCase()} ${path} → ${res.status()} ${await res.text()}`).toBeTruthy()
    return (await res.json()).data
}

async function uiLogin(page, email, password) {
    await page.goto('/staff/login')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Mật khẩu').fill(password)
    await page.getByRole('button', { name: 'Đăng nhập' }).click()
    await page.waitForURL((url) => !url.pathname.startsWith('/staff/login'), { timeout: 15_000 })
}

test('10. Admin quản trị (Dashboard, ma trận chỉ đọc, sửa giá có lịch sử, nhật ký) và quyền 5 nhóm nghiệp vụ', async ({ page, request }) => {
    const pageErrors = []
    const serverErrors = []
    page.on('pageerror', (err) => pageErrors.push(err.message))
    page.on('response', (res) => {
        if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`)
    })

    const admin = await apiLogin(request, ADMIN_EMAIL, ADMIN_PASSWORD)
    const doctor = await apiLogin(request, DOCTOR_EMAIL, DOCTOR_PASSWORD)
    const cashier = await apiLogin(request, CASHIER_EMAIL, CASHIER_PASSWORD)

    const day = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10)
    const doctorShift = await apiRaw(request, 'post', '/admin/shifts', doctor, {
        bac_si_id: doctor.user.bac_si_id, ngay_lam_viec: day, ca_lam_viec: 'chieu',
    })
    expect(doctorShift.status(), 'Bác sĩ không được tự phân ca').toBe(403)
    expect((await apiRaw(request, 'get', '/admin/patients', doctor)).status()).toBe(403)
    expect((await apiRaw(request, 'put', '/staff/collections/vouchers', cashier, { items: [] })).status()).toBe(403)
    const phone = `09${String(Date.now()).slice(-8)}`
    const created = await apiRaw(request, 'post', '/reception/patients', cashier, { ho_ten: 'Bệnh nhân E2E 10', so_dien_thoai: phone })
    expect(created.status(), 'Tài khoản thu ngân làm được việc tiếp đón').toBe(201)

    const services = await apiData(request, 'get', '/admin/catalog/services', admin)
    const service = services.find((item) => item.is_active !== false && Number(item.don_gia) > 0)
    expect(service, 'Cần một dịch vụ đang hoạt động').toBeTruthy()
    const oldPrice = Number(service.don_gia)
    const newPrice = oldPrice + 1000
    const historyBefore = (await apiData(request, 'get', `/admin/catalog/prices/history?service_id=${service.id}`, admin)).length

    await uiLogin(page, ADMIN_EMAIL, ADMIN_PASSWORD)
    await page.goto('/admin')
    await expect(page.getByText(/^Đã thu \(/).first()).toBeVisible({ timeout: 10_000 })
    await expect(page.getByText(/^Dự kiến:/).first()).toBeVisible()

    await page.goto('/admin/phan-quyen')
    await expect(page.getByRole('heading', { name: /Ma trận phân quyền:/i })).toBeVisible({ timeout: 10_000 })
    await expect(page.getByText('Chỉ đọc · Tham khảo')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Lưu phân quyền' })).toHaveCount(0)
    await expect(page.locator('table input[type="checkbox"]').first()).toBeDisabled()

    await page.goto('/admin/danh-muc/dich-vu')
    await page.getByPlaceholder('Tìm kiếm nhanh theo mã, tên, hoạt chất, khoa phòng...').fill(service.ma_dich_vu)
    await page.getByRole('button', { name: new RegExp(service.ma_dich_vu) }).first().click()
    const priceInput = page.locator('label:has-text("Đơn giá niêm yết (VNĐ)") + input')
    await expect(priceInput).toHaveValue(String(oldPrice))
    await priceInput.fill(String(newPrice))
    await page.getByRole('button', { name: 'Lưu danh mục' }).click()
    await expect(page.getByText('Đã lưu dữ liệu danh mục thành công')).toBeVisible({ timeout: 10_000 })

    const updated = (await apiData(request, 'get', '/admin/catalog/services', admin)).find((item) => item.id === service.id)
    expect(Number(updated.don_gia)).toBe(newPrice)
    const historyAfter = (await apiData(request, 'get', `/admin/catalog/prices/history?service_id=${service.id}`, admin)).length
    expect(historyAfter).toBeGreaterThan(historyBefore)
    await apiData(request, 'put', `/admin/catalog/services/${service.id}`, admin, { don_gia: oldPrice })

    const cashierAccountId = cashier.user.id
    await apiData(request, 'patch', `/admin/accounts/${cashierAccountId}/status`, admin, { is_active: false })
    await apiData(request, 'patch', `/admin/accounts/${cashierAccountId}/status`, admin, { is_active: true })
    const logs = await apiData(request, 'get', '/admin/audit/logs?action=LOCK_ACCOUNT&page_size=5', admin)
    expect(logs.items.some((log) => log.resource_id === cashierAccountId)).toBeTruthy()

    await page.goto('/admin/tuan-thu?tab=AUDIT')
    await expect(page.getByText(/Nhật ký kiểm toán \(\d+\)/)).toBeVisible({ timeout: 10_000 })

    await page.context().clearCookies()
    await page.evaluate(() => localStorage.clear())
    await uiLogin(page, CASHIER_EMAIL, CASHIER_PASSWORD)
    await page.goto('/reception/check-in')
    await expect(page).toHaveURL(/\/reception\/check-in/)
    await page.goto('/admin/phan-quyen')
    await expect(page).not.toHaveURL(/\/admin\/phan-quyen/)

    expect(serverErrors).toEqual([])
    expect(pageErrors).toEqual([])
})
