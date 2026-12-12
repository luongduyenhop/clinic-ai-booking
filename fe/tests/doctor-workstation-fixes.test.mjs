import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { printPrescriptionRecord, printMedicalRecord } from '../src/utils/helpers/clinicalPrint.js'

function installDocumentMock() {
    let writtenHtml = ''
    let printCalls = 0
    let focusCalls = 0
    let removed = false

    const doc = {
        open() {},
        write(html) {
            writtenHtml += html
        },
        close() {},
    }

    const contentWindow = {
        document: doc,
        addEventListener() {},
        focus() {
            focusCalls += 1
        },
        print() {
            printCalls += 1
        },
    }

    const iframe = {
        style: {},
        contentDocument: doc,
        contentWindow,
        setAttribute() {},
        remove() {
            removed = true
        },
    }

    const prevDocument = globalThis.document
    globalThis.document = {
        createElement(tag) {
            assert.equal(tag, 'iframe')
            return iframe
        },
        body: {
            appendChild(el) {
                assert.equal(el, iframe)
            },
        },
    }

    return {
        getHtml: () => writtenHtml,
        getPrintCalls: () => printCalls,
        getFocusCalls: () => focusCalls,
        isRemoved: () => removed,
        restore() {
            if (prevDocument === undefined) {
                delete globalThis.document
            } else {
                globalThis.document = prevDocument
            }
        },
    }
}

test('printPrescriptionRecord refuses empty prescription and prints immediately when drugs exist', () => {
    const emptyRes = printPrescriptionRecord({ fullName: 'Nguyễn Văn A', prescriptions: [] })
    assert.equal(emptyRes, false)

    const mock = installDocumentMock()
    try {
        const printed = printPrescriptionRecord({
            id: 12,
            patientCode: 'BN-0012',
            fullName: 'Trần Thị <script>B</script>',
            gender: 'Nữ',
            age: 34,
            phone: '0901234567',
            finalDiagnosis: 'J02.9 - Viêm họng cấp',
            doctorName: 'BS. Lê Văn C',
            prescriptions: [
                {
                    name: 'Paracetamol 500mg',
                    activeIngredient: 'Paracetamol',
                    strength: '500mg',
                    quantity: '10 Viên',
                    days: 5,
                    sang: '1',
                    trua: '',
                    chieu: '1',
                    toi: '',
                    usageNote: 'Uống sau ăn no',
                },
            ],
        })
        assert.equal(printed, true)
        assert.equal(mock.getFocusCalls(), 1)
        assert.equal(mock.getPrintCalls(), 1)
        assert.ok(mock.getHtml().includes('ĐƠN THUỐC NGOẠI TRÚ'))
        assert.ok(mock.getHtml().includes('Paracetamol 500mg'))
        assert.ok(!mock.getHtml().includes('<script>B</script>'))
        assert.ok(mock.getHtml().includes('&lt;script&gt;B&lt;/script&gt;'))
    } finally {
        mock.restore()
    }
})

test('printMedicalRecord prints immediately even when record has no prescriptions', () => {
    const mock = installDocumentMock()
    try {
        const printed = printMedicalRecord({
            id: 15,
            patientCode: 'BN-0015',
            maKcb: 'KCB-261212-0015',
            fullName: 'Phạm Văn D',
            gender: 'Nam',
            age: 42,
            vitals: { bloodPressure: '120/80', heartRate: '75' },
            finalDiagnosis: 'I10 - Tăng huyết áp',
            labTests: ['Điện tim thường'],
            prescriptions: [],
            doctorName: 'BS. Nguyễn E',
            doctorNotes: 'Theo dõi huyết áp tại nhà',
        })
        assert.equal(printed, true)
        assert.equal(mock.getFocusCalls(), 1)
        assert.equal(mock.getPrintCalls(), 1)
        assert.ok(mock.getHtml().includes('HỒ SƠ BỆNH ÁN NGOẠI TRÚ'))
        assert.ok(mock.getHtml().includes('120/80 mmHg'))
        assert.ok(mock.getHtml().includes('Không kê đơn thuốc trong lượt khám này.'))
    } finally {
        mock.restore()
    }
})

test('Doctor UI components satisfy requested labels, buttons, silent polling, and amendment ID resolution', async () => {
    const headerContent = await readFile(
        new URL('../src/components/doctor/exam/WorkstationHeaderBar.jsx', import.meta.url),
        'utf8'
    )
    assert.ok(headerContent.includes("'Bệnh án đã khóa'"))
    assert.ok(!headerContent.includes('(Chỉ đọc)'))
    assert.ok(!headerContent.includes('TT32'))

    const rxStepContent = await readFile(
        new URL('../src/components/doctor/exam/StepPrescription.jsx', import.meta.url),
        'utf8'
    )
    assert.ok(rxStepContent.includes('<span>In đơn thuốc</span>'))
    assert.ok(!rxStepContent.includes('In Đơn Chuẩn A4/A5'))
    assert.ok(!rxStepContent.includes('In đơn &amp; QR'))
    assert.ok(!rxStepContent.includes('Bản demo lưu đơn thuốc nháp'))
    assert.ok(!rxStepContent.includes('TT 04/2022/TT-BYT'))
    assert.ok(!rxStepContent.includes('TT 27/2021'))
    assert.ok(!rxStepContent.includes('Cổng Đơn Thuốc Quốc Gia'))
    assert.ok(!rxStepContent.includes('donthuocquocgia.vn'))
    assert.ok(!rxStepContent.includes('Không được phép thêm/sửa/xóa thuốc trực tiếp'))
    assert.ok(!rxStepContent.includes('tClinic'))
    assert.ok(!rxStepContent.includes('Tự động tính ngày và thứ theo số ngày hẹn'))
    assert.ok(!rxStepContent.includes('Hẹn Tái Khám Thông Minh'))
    assert.ok(!rxStepContent.includes('min-w-[920px]'))
    assert.ok(rxStepContent.includes('min-w-[780px] xl:min-w-0'))
    assert.ok(rxStepContent.includes('gap-2'))
    assert.ok(rxStepContent.includes('64px'))
    assert.ok(rxStepContent.includes('virtual={false}'))
    assert.ok(rxStepContent.includes('aria-label="Thêm thuốc điều trị"'))

    const examPageContent = await readFile(
        new URL('../src/pages/doctor/ExamWorkstationPage.jsx', import.meta.url),
        'utf8'
    )
    assert.ok(!examPageContent.includes('Thông tư 32/2023/TT-BYT'))
    assert.ok(!examPageContent.includes('chế độ chỉ đọc'))
    assert.ok(examPageContent.includes('medpro-card min-w-0'))

    const diagStepContent = await readFile(
        new URL('../src/components/doctor/exam/StepDiagnosis.jsx', import.meta.url),
        'utf8'
    )
    assert.ok(!diagStepContent.includes('cải thiện mô hình AI'))
    assert.ok(diagStepContent.includes('virtual={false}'))

    const templateContent = await readFile(
        new URL('../src/layouts/DoctorTemplate.jsx', import.meta.url),
        'utf8'
    )
    assert.ok(!templateContent.includes('Thông tư 32/2023/TT-BYT'))

    const amendmentModalContent = await readFile(
        new URL('../src/components/doctor/exam/AmendmentModal.jsx', import.meta.url),
        'utf8'
    )
    assert.ok(!amendmentModalContent.includes('Thông tư 32/2023/TT-BYT'))

    const rxPrintModalContent = await readFile(
        new URL('../src/components/doctor/PrescriptionPrintAndCopyModal.jsx', import.meta.url),
        'utf8'
    )
    assert.ok(!rxPrintModalContent.includes('Kế thừa thiết kế từ SimpleClinic'))
    assert.ok(!rxPrintModalContent.includes('TheDuckHospital'))
    assert.ok(!rxPrintModalContent.includes('TT 04/2022/TT-BYT'))

    const workstationHookContent = await readFile(
        new URL('../src/hooks/useDoctorWorkstationLogic.jsx', import.meta.url),
        'utf8'
    )
    assert.ok(!workstationHookContent.includes('Thông tư 32/2023/TT-BYT'))
    assert.ok(!workstationHookContent.includes('+10.000'))

    const stepTabsContent = await readFile(
        new URL('../src/components/doctor/exam/ExamStepTabs.jsx', import.meta.url),
        'utf8'
    )
    assert.ok(!stepTabsContent.includes('mã bệnh'))
    assert.ok(!stepTabsContent.includes('thuốc'))

    const historyContent = await readFile(
        new URL('../src/components/doctor/ExaminedHistoryTab.jsx', import.meta.url),
        'utf8'
    )
    assert.ok(!historyContent.includes('🖨 In đơn<'))
    assert.ok(!historyContent.includes('🖨 In đơn\n'))
    assert.ok(historyContent.includes('In đơn thuốc'))
    assert.ok(historyContent.includes('In hồ sơ bệnh án'))
    assert.ok(historyContent.includes('disabled={!selectedRecord.prescriptions || selectedRecord.prescriptions.length === 0}'))
    assert.ok(historyContent.includes('printPrescriptionRecord'))
    assert.ok(historyContent.includes('printMedicalRecord'))

    const sliceContent = await readFile(
        new URL('../src/redux/slices/doctor/clinicalSlice.js', import.meta.url),
        'utf8'
    )
    assert.ok(sliceContent.includes('!meta.arg?.silent'))
    assert.ok(sliceContent.includes('queueLoaded'))

    const queuePanelContent = await readFile(
        new URL('../src/components/doctor/exam/QueuePanel.jsx', import.meta.url),
        'utf8'
    )
    assert.ok(queuePanelContent.includes('!(loading && queue.length === 0)'))
    assert.ok(!queuePanelContent.includes('Phân luồng 5 bậc ưu tiên'))

    const clinicalServiceContent = await readFile(
        new URL('../src/services/doctor/ClinicalService.js', import.meta.url),
        'utf8'
    )
    assert.ok(clinicalServiceContent.includes('_resolveAmendmentServerEncounterId'))
    assert.ok(clinicalServiceContent.includes('__skipGlobalError: true'))
})
