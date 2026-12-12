import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { createSlice, createAsyncThunk } from '@reduxjs/toolkit'

const loadModule = (source) => import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))

const fakeThunk = (type) => createAsyncThunk(type, async () => [])
globalThis.__clinicalSliceDeps = {
    createSlice,
    fetchDoctorQueueAsync: fakeThunk('clinical/fetchQueue'),
    callNextPatientAsync: fakeThunk('clinical/callNext'),
    startPatientAsync: fakeThunk('clinical/startPatient'),
    recallPatientAsync: fakeThunk('clinical/recall'),
    fetchEncounterAsync: fakeThunk('clinical/fetchEncounter'),
    createOrdersAsync: fakeThunk('clinical/createOrders'),
    cancelOrderAsync: fakeThunk('clinical/cancelOrder'),
    completeEncounterAsync: fakeThunk('clinical/complete'),
    fetchServicesAsync: fakeThunk('clinical/fetchServices'),
    fetchClsWorklistAsync: fakeThunk('clinical/fetchWorklist'),
    startOrderAsync: fakeThunk('clinical/startOrder'),
    submitOrderResultAsync: fakeThunk('clinical/submitResult'),
    submitLabResultAsync: fakeThunk('clinical/submitLabResult'),
    approveOrderAsync: fakeThunk('clinical/approveOrder'),
}

const rawSlice = await readFile(new URL('../src/redux/slices/doctor/clinicalSlice.js', import.meta.url), 'utf8')
const importEnd = rawSlice.indexOf('\nconst initialState')
const sliceBody = rawSlice.slice(importEnd)
const mod = await loadModule(
    'const { createSlice, fetchDoctorQueueAsync, callNextPatientAsync, startPatientAsync, recallPatientAsync, fetchEncounterAsync, createOrdersAsync, cancelOrderAsync, completeEncounterAsync, fetchServicesAsync, fetchClsWorklistAsync, startOrderAsync, submitOrderResultAsync, submitLabResultAsync, approveOrderAsync } = globalThis.__clinicalSliceDeps;\n' +
        sliceBody
)
const clinicalReducer = mod.default
const { fetchClsWorklistAsync } = globalThis.__clinicalSliceDeps

test('clinicalSlice guards worklist against stale fetchClsWorklistAsync responses and preserves rows on error', () => {
    const initial = clinicalReducer(undefined, { type: '@@INIT' })
    const s1 = clinicalReducer(initial, fetchClsWorklistAsync.pending('req-1', { silent: false }))
    const s2 = clinicalReducer(s1, fetchClsWorklistAsync.pending('req-2', { silent: true }))

    const freshRows = [{ id: 202, ten_dich_vu: 'Siêu âm bụng', trang_thai: 'da_chi_dinh' }]
    const staleRows = [{ id: 101, ten_dich_vu: 'Dữ liệu cũ trễ mạng', trang_thai: 'da_chi_dinh' }]

    const afterFresh = clinicalReducer(s2, fetchClsWorklistAsync.fulfilled(freshRows, 'req-2', { silent: true }))
    assert.deepEqual(afterFresh.worklist, freshRows)
    assert.equal(afterFresh.worklistError, null)

    const afterStale = clinicalReducer(afterFresh, fetchClsWorklistAsync.fulfilled(staleRows, 'req-1', { silent: false }))
    assert.deepEqual(afterStale.worklist, freshRows, 'older request must not overwrite newer worklist')

    const s3 = clinicalReducer(afterStale, fetchClsWorklistAsync.pending('req-3', { silent: true }))
    const afterReject = clinicalReducer(
        s3,
        fetchClsWorklistAsync.rejected('HTTP 500', 'req-3', { silent: true }, 'Không kết nối được máy chủ')
    )
    assert.equal(afterReject.worklistError, 'Không kết nối được máy chủ')
    assert.deepEqual(afterReject.worklist, freshRows, 'existing worklist rows must stay preserved when refresh fails')
})

test('ParaclinicalWorkPage enforces selection safety, order/patient IDs, pending approval badge, auto-approve retention and Design System tokens', async () => {
    const src = await readFile(new URL('../src/pages/doctor/ParaclinicalWorkPage.jsx', import.meta.url), 'utf8')

    assert.ok(!src.includes('//') && !src.includes('/*'), 'ParaclinicalWorkPage must stay comment-free')
    assert.ok(!/\btext-\[\d+(?:\.\d+)?px\]/.test(src), 'ParaclinicalWorkPage must ban text-[Npx] arbitrary sizes')
    assert.ok(!/\brounded-\[\d+(?:\.\d+)?px\]/.test(src), 'ParaclinicalWorkPage must ban rounded-[Npx] arbitrary radii')
    assert.ok(!/\bfont-(?:extrabold|black)\b/.test(src), 'ParaclinicalWorkPage must ban faux-bold weights')
    assert.ok(!src.includes(' & ') && !src.includes('&amp;'), 'ParaclinicalWorkPage must use "và" instead of "&" in UI labels')
    assert.ok(!src.includes('generate-barcode'), 'Batch 4A must not call generate-barcode')

    assert.ok(src.includes('handleLabSubmit') && src.includes('approveOrderAsync(targetOrder.id)'), 'XET_NGHIEM auto-approve flow must remain intact')
    assert.ok(src.includes("['da_chi_dinh', 'dang_thuc_hien', 'cho_duyet'].includes(displayStatus(order))"), 'Tab badges must include cho_duyet')
    assert.ok(src.includes('#{o.id}') && src.includes('#{selected.id}'), 'Order #ID must render in both queue and sticky header')
    assert.ok(src.includes('o.benh_nhan?.ma') && src.includes('selected.benh_nhan?.ma'), 'Patient code must render in both queue and sticky header')
    assert.ok(src.includes('key={selected.id}'), 'ResultForm key must remain strictly selected.id')
    assert.ok(src.includes('isHiddenByFilter') && src.includes('isMissingFromWorklist'), 'Filter/worklist removal states must preserve selected form')
    assert.ok(
        src.includes('selectedInVisible || selectedInGroup || (pinnedOrder?.id === selectedId ? pinnedOrder : null)'),
        'Selected order resolution must never fall back to visible[0] once selectedId is set'
    )
})
