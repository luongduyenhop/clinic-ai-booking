import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { configureStore } from '@reduxjs/toolkit'
import axios from 'axios'
import { createServer } from 'vite'

const storage = new Map()
globalThis.localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key),
}
globalThis.sessionStorage = {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
}

const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' })
const { default: clinicalReducer } = await server.ssrLoadModule('/src/redux/slices/doctor/clinicalSlice.js')
const {
    fetchDoctorQueueAsync,
    callNextPatientAsync,
    startPatientAsync,
    fetchEncounterAsync,
} = await server.ssrLoadModule('/src/redux/actions/doctor/clinicalAction.js')
const { clinicalService } = await server.ssrLoadModule('/src/services/doctor/ClinicalService.js')
const { http } = await server.ssrLoadModule('/src/services/BaseService.js')

after(async () => {
    await server.close()
})

const jsonResponse = (config, data, status = 200) => ({
    config,
    data: { success: true, data },
    status,
    statusText: 'OK',
    headers: {},
})

const serverError = (config, message, status = 500) => {
    throw new axios.AxiosError(
        message,
        'ERR_BAD_RESPONSE',
        config,
        null,
        { config, data: { success: false, message }, status, statusText: 'Error', headers: {} }
    )
}

const deferred = () => {
    let resolve
    const promise = new Promise((done) => {
        resolve = done
    })
    return { promise, resolve }
}

const makeWorkspacePayload = (trangThai = 'cho_kham', started = false, orders = []) => ({
    queue: [
        {
            ticket_id: 1,
            encounter_id: 'ticket-1',
            so_thu_tu_kham: '01',
            muc_do_uu_tien: 5,
            trang_thai: trangThai,
            so_lan_goi: trangThai === 'dang_kham' ? 1 : 0,
            ghi_chu: trangThai === 'dang_kham' ? 'Đang khám' : '05 - Vãng lai',
            ten_benh_nhan: 'Bệnh nhân mẫu 01 [DEMO]',
            gioi_tinh: 'Khác',
            tuoi: 36,
        },
    ],
    encounters: {
        'ticket-1': {
            id: 'ticket-1',
            ticket_id: 1,
            luot_kham_server_id: started ? 88 : null,
            thoi_gian_bat_dau: started ? '2026-12-12T03:00:00Z' : null,
            is_locked: false,
            benh_nhan: { id: 6, ho_ten: 'Bệnh nhân mẫu 01 [DEMO]', gioi_tinh: 'Khác', tuoi: 36 },
            danh_sach_chi_dinh: orders,
            danh_sach_chan_doan: [],
        },
    },
})

let store
beforeEach(() => {
    storage.clear()
    storage.set('userRole', 'BAC_SI')
    clinicalService._hydratedFromPg = false
    clinicalService._hydratePromise = null
    clinicalService._stateEpoch = 0
    clinicalService._hydrateEpoch = 0
    store = configureStore({ reducer: { clinical: clinicalReducer } })
})

test('failed callNext rolls back local state so startPatient does not fake success and revert', async () => {
    let putCalls = 0
    http.defaults.adapter = async (config) => {
        if (config.method === 'get' && config.url.includes('/workspace-state')) {
            return jsonResponse(config, makeWorkspacePayload('cho_kham', false))
        }
        if (config.method === 'put' && config.url.includes('/workspace-state')) {
            putCalls += 1
            return serverError(config, 'Đã có lỗi không mong muốn xảy ra trên máy chủ. Đội ngũ kỹ thuật đang xử lý.', 500)
        }
        return jsonResponse(config, {})
    }

    await store.dispatch(fetchDoctorQueueAsync()).unwrap()
    assert.equal(store.getState().clinical.queue[0].trang_thai, 'cho_kham')

    await assert.rejects(
        () => store.dispatch(callNextPatientAsync()).unwrap(),
        /Đã có lỗi không mong muốn xảy ra trên máy chủ/
    )
    assert.equal(putCalls, 1)

    await assert.rejects(
        () => store.dispatch(startPatientAsync('ticket-1')).unwrap(),
        /Đã có lỗi không mong muốn xảy ra trên máy chủ/
    )
    assert.equal(putCalls, 2)
    assert.equal(store.getState().clinical.queue[0].trang_thai, 'cho_kham')
})

test('startPatient persists dang_kham and preserves status across queue and encounter refresh', async () => {
    let remoteState = makeWorkspacePayload('cho_kham', false)
    http.defaults.adapter = async (config) => {
        if (config.method === 'get' && config.url.includes('/workspace-state')) {
            return jsonResponse(config, structuredClone(remoteState))
        }
        if (config.method === 'put' && config.url.includes('/workspace-state')) {
            const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data
            if (body.queue?.some((q) => q.ticket_id === 1 && q.trang_thai === 'dang_kham')) {
                remoteState = makeWorkspacePayload('dang_kham', true)
            }
            return jsonResponse(config, { saved: true })
        }
        return jsonResponse(config, {})
    }

    await store.dispatch(fetchDoctorQueueAsync()).unwrap()
    await store.dispatch(fetchEncounterAsync('ticket-1')).unwrap()

    const started = await store.dispatch(startPatientAsync('ticket-1')).unwrap()
    assert.equal(started.trang_thai, 'dang_kham')

    await Promise.all([
        store.dispatch(fetchDoctorQueueAsync()).unwrap(),
        store.dispatch(fetchEncounterAsync('ticket-1')).unwrap(),
    ])

    assert.equal(store.getState().clinical.queue[0].trang_thai, 'dang_kham')
    assert.equal(store.getState().clinical.encounter.luot_kham_server_id, 88)
    assert.ok(store.getState().clinical.encounter.thoi_gian_bat_dau)
})

test('stale workspace GET resolving after startPatient PUT cannot revert queue to cho_kham', async () => {
    let remoteState = makeWorkspacePayload('cho_kham', false)
    let getCount = 0
    const pollStarted = deferred()
    const stalePoll = deferred()

    http.defaults.adapter = async (config) => {
        if (config.method === 'get' && config.url.includes('/workspace-state')) {
            getCount += 1
            if (getCount === 1) {
                return jsonResponse(config, makeWorkspacePayload('cho_kham', false))
            }
            if (getCount === 2) {
                pollStarted.resolve()
                const payload = await stalePoll.promise
                return jsonResponse(config, payload)
            }
            return jsonResponse(config, structuredClone(remoteState))
        }
        if (config.method === 'put' && config.url.includes('/workspace-state')) {
            remoteState = makeWorkspacePayload('dang_kham', true)
            return jsonResponse(config, { saved: true })
        }
        return jsonResponse(config, {})
    }

    await store.dispatch(fetchDoctorQueueAsync()).unwrap()

    const pendingPoll = store.dispatch(fetchDoctorQueueAsync()).unwrap()
    await pollStarted.promise

    await store.dispatch(startPatientAsync('ticket-1')).unwrap()
    stalePoll.resolve(makeWorkspacePayload('cho_kham', false))
    await pendingPoll

    const refreshed = await store.dispatch(fetchDoctorQueueAsync()).unwrap()
    assert.equal(refreshed[0].trang_thai, 'dang_kham')
    assert.equal(store.getState().clinical.queue[0].trang_thai, 'dang_kham')
})

test('callNext keeps dang_kham for returned CLS ticket with completed orders', async () => {
    const completedOrders = [{ id: 10, server_order_id: 10, dich_vu_id: 1, trang_thai: 'da_co_ket_qua' }]
    let remoteState = makeWorkspacePayload('co_ket_qua_cls', true, completedOrders)
    http.defaults.adapter = async (config) => {
        if (config.method === 'get' && config.url.includes('/workspace-state')) {
            return jsonResponse(config, structuredClone(remoteState))
        }
        if (config.method === 'put' && config.url.includes('/workspace-state')) {
            remoteState = makeWorkspacePayload('dang_kham', true, completedOrders)
            return jsonResponse(config, { saved: true })
        }
        return jsonResponse(config, {})
    }

    await store.dispatch(fetchDoctorQueueAsync()).unwrap()
    assert.equal(store.getState().clinical.queue[0].trang_thai, 'co_ket_qua_cls')

    const called = await store.dispatch(callNextPatientAsync()).unwrap()
    assert.equal(called.trang_thai, 'dang_kham')
    assert.equal(store.getState().clinical.queue[0].trang_thai, 'dang_kham')
})
