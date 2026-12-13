import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const readSrc = (relPath) => readFileSync(path.resolve(__dirname, '..', 'src', relPath), 'utf8')

test('StepPrescription fits 1440x900 cleanly, wires AutoComplete accessibility, and retains In đơn & QR and TT-BYT metadata', () => {
    const src = readSrc('components/doctor/exam/StepPrescription.jsx')
    assert.match(src, /min-w-\[710px\] xl:min-w-0/)
    assert.match(src, /id="prescription-drug-search"/)
    assert.match(src, /aria-label="Thêm thuốc điều trị"/)
    assert.match(src, /virtual=\{false\}/)
    assert.match(src, /In đơn &amp; QR/)
    assert.match(src, /TT 04\/2022\/TT-BYT/)
})

test('StepDiagnosis adds ICD-10 AutoComplete virtual={false} and accessible label', () => {
    const src = readSrc('components/doctor/exam/StepDiagnosis.jsx')
    assert.match(src, /id="icd10-diagnosis-search"/)
    assert.match(src, /aria-label="Tìm mã bệnh WHO ICD-10"/)
    assert.match(src, /virtual=\{false\}/)
})

test('ExaminedHistoryTab guards against printing empty prescriptions while keeping TT 32/2023 context', () => {
    const src = readSrc('components/doctor/ExaminedHistoryTab.jsx')
    assert.match(src, /Bệnh án này không có đơn thuốc để in\./)
    assert.match(src, /disabled=\{!selectedRecord\.prescriptions\?\.length\}/)
    assert.match(src, /Bệnh án này không có đơn thuốc\./)
    assert.match(src, /TT 32\/2023/)
})

test('ClinicalService aligns allowed roles across hydrate and persist, tracks _stateEpoch, preserves ID 1, and never fakes local amendments', () => {
    const src = readSrc('services/doctor/ClinicalService.js')
    assert.match(src, /const ALLOWED_CLINICAL_ROLES = new Set\(\['BAC_SI', 'DOCTOR', 'ADMIN', 'ADMINISTRATOR', 'QUAN_TRI'\]\)/)
    const roleCheckMatches = src.match(/ALLOWED_CLINICAL_ROLES\.has\(role\)/g) || []
    assert.equal(roleCheckMatches.length, 2)
    assert.match(src, /_stateEpoch = 0/)
    assert.match(src, /this\._stateEpoch !== epoch/)
    assert.match(src, /Number\(val\) > 0/)
    assert.doesNotMatch(src, /Number\(payload\.thuc_the_id\)\s*>\s*1/)
    assert.doesNotMatch(src, /id:\s*db\.nextId\+\+,\s*trang_thai:\s*'CHO_PHE_DUYET'/)
})

test('PrescriptionPrintAndCopyModal preserves K80 and A5 paper formats', () => {
    const src = readSrc('components/doctor/PrescriptionPrintAndCopyModal.jsx')
    assert.match(src, /k80:/)
    assert.match(src, /a5:/)
})
