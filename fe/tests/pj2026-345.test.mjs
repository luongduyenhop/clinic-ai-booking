import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { test } from 'node:test'

test('PJ2026-345: chuyen-khoa route maps to departments catalog instead of dichVu fallback', async () => {
    const hook = await readFile(new URL('../src/hooks/useCatalogManagementLogic.js', import.meta.url), 'utf8')
    assert.match(hook, /loaiDanhMuc === 'chuyen-khoa'/)
    assert.match(hook, /effectiveKhoaPhongView = isDepartmentRoute \? 'departments' : activeKhoaPhongView/)
})
