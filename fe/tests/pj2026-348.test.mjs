import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { test } from 'node:test'

test('PJ2026-348: VoucherEditorForm supports cash tendered change and CashierClosingTab previews shift summary', async () => {
    const editor = await readFile(new URL('../src/components/cashier/VoucherEditorForm.jsx', import.meta.url), 'utf8')
    const closing = await readFile(new URL('../src/components/cashier/CashierClosingTab.jsx', import.meta.url), 'utf8')
    assert.match(editor, /cash-tendered-input/)
    assert.match(editor, /Tiền thối lại/)
    assert.match(closing, /cashierService\.getShiftSummary/)
    assert.match(closing, /Doanh thu ròng dự kiến/)
})
