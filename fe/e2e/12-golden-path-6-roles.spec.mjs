import { test, expect } from '@playwright/test'

const PASSWORD = process.env.E2E_DEMO_PASSWORD || ''
const API_BASE = process.env.E2E_API_URL || 'http://localhost:8000/api/v1'
const PATIENT_EMAIL = process.env.E2E_PATIENT_EMAIL || 'patient01@clinic-ai.test'
const PATIENT_PASSWORD = process.env.E2E_PATIENT_PASSWORD || PASSWORD
const RECEPTION_EMAIL = process.env.E2E_RECEPTION_EMAIL || 'letan.demo@clinic-ai.test'
const RECEPTION_PASSWORD = process.env.E2E_RECEPTION_PASSWORD || PASSWORD
const DOCTOR_EMAIL = process.env.E2E_DOCTOR_EMAIL || 'doctor.demo@clinic-ai.test'
const DOCTOR_PASSWORD = process.env.E2E_DOCTOR_PASSWORD || PASSWORD
const KTV_EMAIL = process.env.E2E_KTV_EMAIL || 'ktv.demo@clinic-ai.test'
const KTV_PASSWORD = process.env.E2E_KTV_PASSWORD || PASSWORD
const CASHIER_EMAIL = process.env.E2E_CASHIER_EMAIL || 'thungan.demo@clinic-ai.test'
const CASHIER_PASSWORD = process.env.E2E_CASHIER_PASSWORD || PASSWORD
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || 'admin.demo@clinic-ai.test'
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || PASSWORD

const SERVICE_NAME = process.env.E2E_CLS_SERVICE || 'Siêu âm tuyến giáp Doppler màu'
const ICD_KEYWORD = process.env.E2E_ICD_KEYWORD || 'J02'
const DRUG_KEYWORD = process.env.E2E_DRUG_KEYWORD || 'Paracetamol'
const CLS_CONCLUSION = 'E2E 12: hình ảnh siêu âm tuyến giáp bình thường.'

test.use({ timezoneId: process.env.E2E_TIMEZONE || 'Asia/Ho_Chi_Minh' })

async function apiLogin(request, email, password) {
    const res = await request.post(`${API_BASE}/auth/login`, { data: { email, password } })
    expect(res.ok(), `Đăng nhập API ${email}`).toBeTruthy()
    const data = (await res.json()).data
    return { headers: { Authorization: `Bearer ${data.access_token}` }, user: data.user }
}

async function apiData(request, path, auth) {
    const res = await request.get(`${API_BASE}${path}`, { headers: auth.headers })
    expect(res.ok(), `GET ${path} → ${res.status()}`).toBeTruthy()
    return (await res.json()).data
}

function watchErrors(page) {
    const errors = []
    page.on('pageerror', (err) => errors.push(err.message))
    page.on('response', (res) => {
        if (res.status() >= 500) errors.push(`${res.status()} ${res.url()}`)
    })
    return errors
}

async function staffLogin(page, email, password) {
    await page.goto('/staff/login')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Mật khẩu').fill(password)
    await page.getByRole('button', { name: 'Đăng nhập' }).click()
    await page.waitForURL((url) => !url.pathname.startsWith('/staff/login'), { timeout: 15_000 })
}

async function patientLogin(page) {
    await page.goto('/login')
    await page.locator('input[name="usernameOrEmail"]').fill(PATIENT_EMAIL)
    await page.locator('input[name="password"]').fill(PATIENT_PASSWORD)
    await page.getByRole('button', { name: 'Đăng nhập' }).click()
    await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15_000 })
}

async function confirmAllergyIfAsked(page) {
    const confirm = page.getByRole('button', { name: 'Tôi xác nhận vẫn kê' })
    if (await confirm.waitFor({ state: 'visible', timeout: 2_000 }).then(() => true).catch(() => false)) {
        await confirm.click()
    }
}

async function sendToCls(doctor) {
    await doctor.getByRole('button', { name: 'Tất cả bình thường' }).click()
    await doctor.getByRole('navigation', { name: 'Các bước khám' }).getByRole('button', { name: /Chỉ định CLS/ }).click()
    await doctor.getByPlaceholder('Gõ tên hoặc mã: công thức máu, siêu âm…').fill(SERVICE_NAME)
    await doctor.getByLabel(SERVICE_NAME).check()
    await doctor.getByRole('button', { name: /Gửi 1 chỉ định sang phòng KTV/ }).click()
    await expect(doctor.getByText(/Đã gửi 1 chỉ định Cận lâm sàng/)).toBeVisible({ timeout: 15_000 })
    await doctor.getByRole('button', { name: 'Ở lại ca này' }).click()
}

async function freeExamRoom(doctor) {
    for (let round = 0; round < 3; round += 1) {
        await doctor.goto('/doctor')
        const busy = doctor.getByText(/^Đang khám dở:/).first()
        if (!(await busy.waitFor({ state: 'visible', timeout: 5_000 }).then(() => true).catch(() => false))) return
        await doctor.locator('div').filter({ has: busy }).getByRole('button', { name: 'Mở hồ sơ' }).first().click()
        await expect(doctor).toHaveURL(/encounterId=/)
        await sendToCls(doctor)
    }
}

function clinicToday() {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: process.env.E2E_TIMEZONE || 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(new Date())
}

async function firstFreeSlotToday(request, doctorId) {
    const res = await request.get(`${API_BASE}/appointments/doctors/${doctorId}/slots?query_date=${clinicToday()}`)
    expect(res.ok(), `Lấy khung giờ bác sĩ ${doctorId}`).toBeTruthy()
    const data = (await res.json()).data
    const free = data.slots.find((item) => item.status === 'available')
    return { slot: free?.time_str || null, doctorName: data.doctor_name, specialtyName: data.specialty_name }
}

test('12. Luồng vàng 6 vai trò: đặt lịch → tiếp đón → gọi số → khám + CLS → KTV → kê đơn → ký + khóa → thu tiền → bệnh nhân xem → admin', async ({ browser, request }) => {
    test.setTimeout(480_000)

    const doctorApi = await apiLogin(request, DOCTOR_EMAIL, DOCTOR_PASSWORD)
    const { slot, doctorName, specialtyName } = await firstFreeSlotToday(request, doctorApi.user.bac_si_id)
    test.skip(!slot, 'Ngoài giờ khám hoặc bác sĩ demo đã kín lịch hôm nay: chạy lại trong giờ khám (07:30–17:00)')
    const patientApi = await apiLogin(request, PATIENT_EMAIL, PATIENT_PASSWORD)
    const patientName = (await apiData(request, '/patient/profile', patientApi)).ho_ten
    const reason = `E2E 12 ${Date.now().toString(36)} - đau đầu, chóng mặt buổi sáng`
    const errors = []
    const open = async (email, password) => {
        const ctx = await browser.newContext()
        const page = await ctx.newPage()
        errors.push(watchErrors(page))
        if (email === PATIENT_EMAIL) await patientLogin(page)
        else await staffLogin(page, email, password)
        return page
    }

    const patient = await open(PATIENT_EMAIL, PATIENT_PASSWORD)
    await patient.goto('/dat-lich')
    await expect(patient.getByRole('heading', { name: 'Đặt lịch khám' })).toBeVisible({ timeout: 15_000 })
    await patient.getByRole('group', { name: 'Chuyên khoa' }).getByRole('button').filter({ hasText: specialtyName.replace(/^Khoa\s+/i, '') }).first().click()
    await patient.getByRole('group', { name: 'Bác sĩ' }).getByRole('button').filter({ hasText: doctorName.split(' ').slice(-3).join(' ') }).first().click()
    await patient.getByRole('button', { name: 'Chọn ngày giờ' }).click()
    await patient.getByRole('group', { name: 'Ngày khám trong 7 ngày tới' }).getByRole('button').first().click()
    await patient.getByRole('button', { name: slot, exact: true }).click()
    await patient.getByRole('button', { name: 'Nhập thông tin' }).click()
    await patient.locator('#booking-reason').fill(reason)
    await patient.locator('input[name="accepted"]').check()
    await patient.getByRole('button', { name: 'Xác nhận đặt lịch' }).click()
    const codeText = patient.getByText(/LK-\d{8}-BS\d+/).first()
    await expect(codeText).toBeVisible({ timeout: 15_000 })
    const appointmentCode = (await codeText.innerText()).match(/LK-\d{8}-BS\d+/)[0]

    const reception = await open(RECEPTION_EMAIL, RECEPTION_PASSWORD)
    await reception.goto('/reception/check-in')
    const row = reception.locator('div.p-3').filter({ hasText: appointmentCode })
    await expect(row).toBeVisible({ timeout: 15_000 })
    await row.getByRole('button', { name: 'Tiếp nhận' }).click()
    await reception.getByRole('button', { name: 'Cấp STT khám và xem phiếu in' }).click()
    const okText = reception.getByText(/Tiếp nhận thành công! Số thứ tự khám: /)
    await expect(okText).toBeVisible({ timeout: 15_000 })
    const ticketNo = (await okText.innerText()).split('Số thứ tự khám:')[1].trim()

    await reception.goto('/reception/queue')
    await reception.getByText('Mọi ca', { exact: true }).click()
    await reception.getByPlaceholder('Tìm số vé, tên BN, SĐT...').fill(patientName)
    const queueRow = reception.getByRole('row').filter({ hasText: patientName }).filter({ hasText: ticketNo })
    await expect(queueRow.first()).toBeVisible({ timeout: 15_000 })
    await queueRow.first().getByRole('button', { name: 'Gọi số' }).click()
    await expect(reception.getByText(/Đã phát loa gọi số vé/)).toBeVisible({ timeout: 15_000 })

    const doctor = await open(DOCTOR_EMAIL, DOCTOR_PASSWORD)
    await freeExamRoom(doctor)
    await doctor.goto('/doctor')
    await doctor.locator('[aria-label="Hàng đợi bệnh nhân"]').getByRole('button').filter({ hasText: reason }).first().click()
    await expect(doctor).toHaveURL(/encounterId=/)
    await doctor.getByRole('button', { name: 'Gọi vào khám' }).click()
    await expect(doctor.getByText(/Đã bắt đầu phiên khám/)).toBeVisible({ timeout: 15_000 })
    await expect(doctor.getByRole('button', { name: /Gọi vào khám|Đang gọi/ })).toHaveCount(0, { timeout: 15_000 })
    const encounterUrl = doctor.url()
    const steps = () => doctor.getByRole('navigation', { name: 'Các bước khám' })
    await sendToCls(doctor)

    const ktv = await open(KTV_EMAIL, KTV_PASSWORD)
    await ktv.goto('/staff/paraclinical-work')
    await expect(ktv.getByRole('heading', { name: /Điều phối cận lâm sàng/i })).toBeVisible({ timeout: 15_000 })
    await ktv.getByRole('tab', { name: /Chẩn đoán hình ảnh|CĐHA/ }).click()
    await ktv.getByLabel('Tìm chỉ định').fill(patientName)
    await ktv.getByRole('complementary', { name: 'Danh sách chỉ định' }).getByRole('button', { name: new RegExp(SERVICE_NAME) }).first().click()
    await ktv.getByRole('button', { name: /Tiếp nhận & bắt đầu/ }).click()
    await expect(ktv.getByText('Đã tiếp nhận, chuyển sang Đang làm')).toBeVisible({ timeout: 15_000 })
    await ktv.locator('textarea[name="mo_ta"]').fill('Tuyến giáp hai thùy kích thước bình thường, nhu mô đồng nhất.')
    await ktv.locator('textarea[name="ket_luan"]').fill(CLS_CONCLUSION)
    await ktv.getByRole('button', { name: /Hoàn tất kết quả/ }).click()
    await expect(ktv.getByText(/chờ duyệt & trả/)).toBeVisible({ timeout: 15_000 })
    await ktv.getByRole('button', { name: 'Duyệt & Trả kết quả' }).click()
    await ktv.getByRole('dialog').getByRole('button', { name: 'Duyệt & Trả kết quả' }).click()
    await expect(ktv.getByText('Đã duyệt & trả kết quả — kết quả đã khóa')).toBeVisible({ timeout: 15_000 })

    await doctor.goto(encounterUrl)
    await doctor.reload()
    await expect(doctor.getByText(CLS_CONCLUSION).first()).toBeVisible({ timeout: 30_000 })
    await steps().getByRole('button', { name: /Chẩn đoán/ }).click()
    await doctor.getByLabel('Tìm mã bệnh WHO ICD-10').fill(ICD_KEYWORD)
    await doctor.locator('.ant-select-item-option').first().click()
    await steps().getByRole('button', { name: /Đơn thuốc/ }).click()
    const drugSearch = doctor.getByLabel('Thêm thuốc điều trị')
    await drugSearch.fill(DRUG_KEYWORD)
    await doctor.locator('.ant-select-item-option').first().click()
    await confirmAllergyIfAsked(doctor)
    await expect(doctor.getByLabel(/^Xóa /).first()).toBeVisible({ timeout: 10_000 })
    const drugName = (await doctor.getByLabel(/^Xóa /).first().getAttribute('aria-label')).replace(/^Xóa\s+/, '').trim()
    await doctor.keyboard.press('Control+s')
    await expect(doctor.getByText('Đã lưu hồ sơ khám lên máy chủ.')).toBeVisible({ timeout: 10_000 })
    await doctor.getByRole('button', { name: 'Ký số đơn thuốc' }).click()
    await doctor.getByRole('button', { name: /Xác nhận ký số \(SIGNED\)/ }).click()
    await confirmAllergyIfAsked(doctor)
    await expect(doctor.getByText('Đã ký số và khóa đơn thuốc điện tử thành công.')).toBeVisible({ timeout: 20_000 })
    await doctor.getByRole('button', { name: 'Hoàn tất và khóa bệnh án' }).click()
    await doctor.getByRole('dialog').getByRole('button', { name: 'Khóa bệnh án' }).click()
    await expect(doctor.getByText(/Đã hoàn tất khám và khóa bệnh án/)).toBeVisible({ timeout: 20_000 })

    const invoices = await apiData(request, '/patient/invoices', patientApi)
    const invoice = invoices.filter((item) => item.trang_thai === 'chua_thu').sort((a, b) => b.id - a.id)[0]
    expect(invoice, 'Khóa bệnh án phải tự tạo hóa đơn chờ thu').toBeTruthy()
    const amountText = `${Number(invoice.so_tien_phai_thu).toLocaleString('vi-VN')} đ`

    const cashier = await open(CASHIER_EMAIL, CASHIER_PASSWORD)
    await cashier.goto('/reception/cashier')
    await expect(cashier.getByRole('heading', { name: 'Thu viện phí', exact: true })).toBeVisible({ timeout: 10_000 })
    await cashier.getByLabel('Tìm mã phiếu thu hoặc tên bệnh nhân').fill(invoice.ma_hoa_don)
    await cashier.getByRole('button', { name: /^Tất cả \(\d+\)$/ }).click()
    await cashier.getByRole('button', { name: new RegExp(invoice.ma_hoa_don) }).first().click()
    await cashier.getByText('Chuyển khoản QR', { exact: true }).click()
    await cashier.getByRole('button', { name: `Mở mã QR ${amountText}` }).click()
    const qr = cashier.getByRole('dialog', { name: 'Thanh toán chuyển khoản QR' })
    await expect(qr).toBeVisible({ timeout: 10_000 })
    await qr.getByRole('button', { name: 'Đóng cửa sổ QR' }).click()
    await cashier.getByText('Tiền mặt', { exact: true }).first().click()
    await cashier.getByRole('button', { name: `Xác nhận thu ${amountText}` }).click()
    await expect(cashier.getByText('Đã thu viện phí và cập nhật biên lai')).toBeVisible({ timeout: 15_000 })

    await patient.goto('/benh-nhan/hoa-don')
    const card = patient.locator('article').filter({ hasText: invoice.ma_hoa_don })
    await expect(card).toBeVisible({ timeout: 10_000 })
    await expect(card.getByText(/Số biên lai: BL-/)).toBeVisible()
    await patient.goto('/benh-nhan/benh-an')
    await expect(patient.getByText(reason).first()).toBeVisible({ timeout: 15_000 })
    await patient.goto('/benh-nhan/don-thuoc')
    await expect(patient.getByText(drugName).first()).toBeVisible({ timeout: 15_000 })
    await expect(patient.getByText('Đã ký điện tử').first()).toBeVisible()
    await patient.goto('/benh-nhan/ket-qua-can-lam-sang')
    await expect(patient.getByText(CLS_CONCLUSION).first()).toBeVisible({ timeout: 15_000 })

    const admin = await open(ADMIN_EMAIL, ADMIN_PASSWORD)
    await admin.goto('/admin')
    await expect(admin.getByText(/^Đã thu \(/).first()).toBeVisible({ timeout: 10_000 })
    await admin.goto('/admin/tuan-thu?tab=AUDIT')
    await expect(admin.getByText(/Nhật ký kiểm toán \(\d+\)/)).toBeVisible({ timeout: 10_000 })

    expect(errors.flat()).toEqual([])
})
