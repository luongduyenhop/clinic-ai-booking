import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { test } from 'node:test'

test('PJ2026-345: chuyen-khoa route maps to departments catalog instead of dichVu fallback', async () => {
    const hook = await readFile(new URL('../src/hooks/useCatalogManagementLogic.js', import.meta.url), 'utf8')
    assert.match(hook, /loaiDanhMuc === 'chuyen-khoa'/)
    assert.match(hook, /effectiveKhoaPhongView = isDepartmentRoute \? 'departments' : activeKhoaPhongView/)
})

test('PJ2026-346 & PJ2026-347: DashboardAdminPage maps analytics .items, cashier route, and live audit logs', async () => {
    const page = await readFile(new URL('../src/pages/admin/DashboardAdminPage.jsx', import.meta.url), 'utf8')
    assert.ok(!page.includes("'/staff/cashier'"), 'DashboardAdminPage must link to /reception/cashier')
    assert.ok(!page.includes('"/staff/cashier"'), 'DashboardAdminPage must link to /reception/cashier')
    assert.match(page, /diseasesRes\.value\?\.items/)
    assert.match(page, /servicesRes\.value\?\.items/)
    assert.match(page, /roomRes\.value\?\.items/)
    assert.match(page, /med\.so_luot_ke/)
    assert.match(page, /auditService\.getAuditLogs/)
    assert.match(page, /isDateWithinRange/)
})

test('PJ2026-347: ComplianceAndAuditPage includes KY_THUAT_VIEN filter and GMT+7 header', async () => {
    const page = await readFile(new URL('../src/pages/admin/ComplianceAndAuditPage.jsx', import.meta.url), 'utf8')
    assert.match(page, /value="KY_THUAT_VIEN"/)
    assert.match(page, /Thời gian \(GMT\+7\)/)
})

test('PJ2026-348: VoucherEditorForm supports cash tendered change and CashierClosingTab previews shift summary', async () => {
    const editor = await readFile(new URL('../src/components/cashier/VoucherEditorForm.jsx', import.meta.url), 'utf8')
    const closing = await readFile(new URL('../src/components/cashier/CashierClosingTab.jsx', import.meta.url), 'utf8')
    assert.match(editor, /cash-tendered-input/)
    assert.match(editor, /Tiền thối lại/)
    assert.match(closing, /cashierService\.getShiftSummary/)
    assert.match(closing, /Doanh thu ròng dự kiến/)
})
