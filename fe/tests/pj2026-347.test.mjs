import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { test } from 'node:test'

test('PJ2026-347: ComplianceAndAuditPage includes KY_THUAT_VIEN filter and GMT+7 header', async () => {
    const page = await readFile(new URL('../src/pages/admin/ComplianceAndAuditPage.jsx', import.meta.url), 'utf8')
    assert.match(page, /value="KY_THUAT_VIEN"/)
    assert.match(page, /Thời gian \(GMT\+7\)/)
})
