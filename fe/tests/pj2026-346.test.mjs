import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { test } from 'node:test'

test('PJ2026-346: DashboardAdminPage maps analytics .items, cashier route, and live audit logs', async () => {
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
