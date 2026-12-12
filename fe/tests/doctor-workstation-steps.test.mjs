import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { SPECIALTY_EXAMS, findSpecialtyExam, validateSpecialtyExam } from '../src/utils/constants/clinical.js'

test('validateSpecialtyExam accepts completed Khoa Mat exam and reports missing items or notes', () => {
    const matSpec = findSpecialtyExam('KHOA_MAT')
    assert.equal(matSpec.key, 'mat')
    assert.equal(matSpec.items.length, 6)

    assert.match(
        validateSpecialtyExam({ khoa: 'mat', items: {} }, 'KHOA_MAT'),
        /chưa thực hiện khám chuyên khoa/,
    )

    const partialItems = {
        [matSpec.items[0]]: { status: 'BT', note: '' },
        [matSpec.items[1]]: { status: 'BT', note: '' },
    }
    assert.match(
        validateSpecialtyExam({ khoa: 'mat', items: partialItems }, 'KHOA_MAT'),
        /đã khám 2\/6 mục/,
    )

    const allNormal = Object.fromEntries(matSpec.items.map((label) => [label, { status: 'BT', note: '' }]))
    assert.equal(validateSpecialtyExam({ khoa: 'mat', items: allNormal }, 'KHOA_MAT'), null)
    assert.equal(validateSpecialtyExam({ khoa: 'noi-khoa', items: allNormal }, 'KHOA_MAT'), null)

    const missingNote = {
        ...allNormal,
        [matSpec.items[0]]: { status: 'BAT', note: '   ' },
    }
    assert.match(
        validateSpecialtyExam({ khoa: 'mat', items: missingNote }, 'KHOA_MAT'),
        /Cần mô tả mục bất thường/,
    )
})

test('validateSpecialtyExam works across every specialty catalog definition', () => {
    for (const spec of SPECIALTY_EXAMS) {
        const items = Object.fromEntries(spec.items.map((label) => [label, { status: 'BT', note: '' }]))
        assert.equal(validateSpecialtyExam({ khoa: spec.key, items }, spec.deptCode), null)
    }
})

test('useDoctorWorkstationLogic initializes formik before validateClinicalStep with reactive deps', async () => {
    const source = await readFile(new URL('../src/hooks/useDoctorWorkstationLogic.jsx', import.meta.url), 'utf8')
    const formikIdx = source.indexOf('const formik = useFormik(')
    const validateIdx = source.indexOf('const validateClinicalStep = useCallback(')
    assert.ok(formikIdx > -1 && validateIdx > -1, 'Expected formik and validateClinicalStep declarations')
    assert.ok(formikIdx < validateIdx, 'formik must be initialized before validateClinicalStep')
    assert.ok(source.includes('khamChuyenKhoa'), 'validateClinicalStep must depend on kham_chuyen_khoa')
    assert.ok(source.includes('pickedOrdersRef.current'), 'handleStepChange must read latest pickedOrdersRef')
    assert.ok(!source.includes('encounter.thoi_gian_bat_dau ='), 'handleComplete must not mutate Redux encounter')
})

test('ExamWorkstationPage props match ExamStepTabs, StepOrders, StepDiagnosis, StepPrescription, and ExamActionBar', async () => {
    const [pageSource, tabsSource, ordersSource, diagnosisSource, rxSource, barSource] = await Promise.all([
        readFile(new URL('../src/pages/doctor/ExamWorkstationPage.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/components/doctor/exam/ExamStepTabs.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/components/doctor/exam/StepOrders.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/components/doctor/exam/StepDiagnosis.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/components/doctor/exam/StepPrescription.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/components/doctor/exam/ExamActionBar.jsx', import.meta.url), 'utf8'),
    ])

    assert.ok(tabsSource.includes('counts = {}') && pageSource.includes('counts={{'))
    assert.ok(ordersSource.includes('onSubmit,') && pageSource.includes('onSubmit={handleCreateOrders}'))
    assert.ok(ordersSource.includes('picked: externalPicked') && pageSource.includes('picked={pickedOrders}'))
    assert.ok(ordersSource.includes('onPickedChange,') && pageSource.includes('onPickedChange={setPickedOrders}'))
    assert.ok(diagnosisSource.includes('encounter,') && pageSource.includes('encounter={encounter}'))
    assert.ok(diagnosisSource.includes('onSendPickedOrders,') && pageSource.includes('onSendPickedOrders='))
    assert.ok(diagnosisSource.includes('onGoToStepOrders,') && pageSource.includes('onGoToStepOrders='))
    assert.ok(rxSource.includes('onOpenRxModal') && pageSource.includes('onOpenRxModal='))
    assert.ok(barSource.includes('onPostponeForCls') && pageSource.includes('onPostponeForCls={handlePostponeForCls}'))
})
