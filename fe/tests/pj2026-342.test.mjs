import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const source = await readFile(new URL('../src/components/doctor/cls/IndicatorResultForm.jsx', import.meta.url), 'utf8')

function labTableHead() {
    const start = source.indexOf('function LabIndicatorForm')
    assert.ok(start >= 0, 'LabIndicatorForm must exist')
    const tableStart = source.indexOf('<table', start)
    const theadEnd = source.indexOf('</thead>', tableStart)
    assert.ok(tableStart >= 0 && theadEnd > tableStart, 'LabIndicatorForm must render a table header')
    return source.slice(tableStart, theadEnd)
}

test('PJ2026-342: bảng chỉ số xét nghiệm co theo khung, không ép độ rộng tối thiểu', () => {
    const head = labTableHead()
    const tableTag = head.slice(0, head.indexOf('>') + 1)
    assert.match(tableTag, /\bw-full\b/)
    assert.doesNotMatch(tableTag, /min-w-\[/)
})

test('PJ2026-342: cột Đánh giá có độ rộng cố định để nhãn cảnh báo không bị cắt', () => {
    const head = labTableHead()
    assert.match(head, /<th className="w-28">Đánh giá<\/th>/)
    assert.match(head, /<th className="w-28">Kết quả<\/th>/)
    assert.match(head, /<th className="w-16">Đơn vị<\/th>/)
})
