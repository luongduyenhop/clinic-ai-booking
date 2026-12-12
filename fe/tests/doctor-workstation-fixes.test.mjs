import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { printPrescriptionDocument, printMedicalRecordDocument } from '../src/utils/helpers/printMedicalDocuments.js'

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
    const prevSetTimeout = globalThis.setTimeout
    globalThis.setTimeout = (fn) => {
        fn()
        return 0
    }
    globalThis.document = {
        createElement(tag) {
            assert.equal(tag, 'iframe')
            return iframe
        },
        body: {
            appendChild(el) {
                assert.equal(el, iframe)
            },
            removeChild(el) {
                assert.equal(el, iframe)
                removed = true
            },
        },
    }

    return {
        getHtml: () => writtenHtml,
        getPrintCalls: () => printCalls,
        getFocusCalls: () => focusCalls,
        isRemoved: () => removed,
        restore() {
            globalThis.setTimeout = prevSetTimeout
            if (prevDocument === undefined) {
                delete globalThis.document
            } else {
                globalThis.document = prevDocument
            }
        },
    }
}

test('printPrescriptionDocument prints immediately and escapes HTML', () => {
    const mock = installDocumentMock()
    try {
        printPrescriptionDocument({
            encounter: {
                id: 12,
                benh_nhan_id: 12,
                ten_benh_nhan: 'Trần Thị <script>B</script>',
                tuoi: 34,
                gioi_tinh: 'Nữ',
                so_dien_thoai: '0901234567',
                ten_bac_si: 'BS. Lê Văn C',
            },
            diagnoses: [{ ma_icd10: 'J02.9', ten_benh_chan_doan: 'Viêm họng cấp', loai_chan_doan: 'chinh' }],
            prescriptionItems: [
                {
                    ten_thuoc: 'Paracetamol 500mg',
                    hoat_chat: 'Paracetamol',
                    ham_luong: '500mg',
                    so_luong: 10,
                    don_vi_tinh: 'Viên',
                    so_ngay_dung: 5,
                    sang: '1',
                    trua: '',
                    chieu: '1',
                    toi: '',
                    cach_dung: 'Uống sau ăn no',
                },
            ],
        })
        assert.equal(mock.getFocusCalls(), 1)
        assert.equal(mock.getPrintCalls(), 1)
        assert.ok(mock.getHtml().includes('Đơn Thuốc Điện Tử'))
        assert.ok(mock.getHtml().includes('Paracetamol 500mg'))
        assert.ok(!mock.getHtml().toLowerCase().includes('<script>b</script>'))
        assert.ok(mock.getHtml().includes('&lt;SCRIPT&gt;B&lt;/SCRIPT&gt;'))
    } finally {
        mock.restore()
    }
})

test('printMedicalRecordDocument prints immediately even when record has no prescriptions', () => {
    const mock = installDocumentMock()
    try {
        printMedicalRecordDocument({
            encounter: {
                id: 15,
                benh_nhan_id: 15,
                ten_benh_nhan: 'Phạm Văn D',
                gioi_tinh: 'Nam',
                tuoi: 42,
                huyet_ap_tam_thu: 120,
                huyet_ap_tam_truong: 80,
                mach_lan_phut: 75,
                ten_bac_si: 'BS. Nguyễn E',
                loi_dan_bac_si: 'Theo dõi huyết áp tại nhà',
            },
            diagnoses: [{ ma_icd10: 'I10', ten_benh_chan_doan: 'Tăng huyết áp', loai_chan_doan: 'chinh' }],
            prescriptionItems: [],
        })
        assert.equal(mock.getFocusCalls(), 1)
        assert.equal(mock.getPrintCalls(), 1)
        assert.ok(mock.getHtml().includes('Tóm Tắt Bệnh Án Ngoại Trú'))
        assert.ok(mock.getHtml().includes('120/80 mmHg'))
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
    assert.ok(rxStepContent.includes('syncPrescriptionGateway'))
    assert.ok(!rxStepContent.includes('In Đơn Chuẩn A4/A5'))
    assert.ok(!rxStepContent.includes('In đơn &amp; QR'))
    assert.ok(!rxStepContent.includes('Bản demo lưu đơn thuốc nháp'))
    assert.ok(!rxStepContent.includes('TT 04/2022/TT-BYT'))
    assert.ok(!rxStepContent.includes('TT 27/2021'))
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
    assert.ok(!rxPrintModalContent.includes('52/2017/TT-BYT'))
    assert.ok(!rxPrintModalContent.includes('32/2023/TT-BYT'))
    assert.ok(!rxPrintModalContent.includes('Khổ A4'))
    assert.ok(!rxPrintModalContent.includes('Khổ A5'))

    const bannerContent = await readFile(
        new URL('../src/components/doctor/exam/PatientBanner.jsx', import.meta.url),
        'utf8'
    )
    assert.ok(!bannerContent.includes('Chỉ đọc'))
    assert.ok(bannerContent.includes('Đã khóa'))

    const actionBarContent = await readFile(
        new URL('../src/components/doctor/exam/ExamActionBar.jsx', import.meta.url),
        'utf8'
    )
    assert.ok(!actionBarContent.includes('ICD-10:'))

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
    assert.ok(!historyContent.includes('<span>In đơn</span>'))
    assert.ok(historyContent.includes('In đơn thuốc'))
    assert.ok(historyContent.includes('In bệnh án'))
    assert.ok(historyContent.includes('disabled={!selectedRecord.prescriptions || selectedRecord.prescriptions.length === 0}'))
    assert.ok(historyContent.includes('printPrescriptionDocument'))
    assert.ok(historyContent.includes('printMedicalRecordDocument'))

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
