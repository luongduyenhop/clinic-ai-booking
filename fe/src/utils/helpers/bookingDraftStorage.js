export const DRAFT_STORAGE_KEY = 'clinic_booking_draft_v1'
export const LATEST_BOOKING_KEY = 'clinic_latest_booking_v1'
const DRAFT_TTL_MS = 30 * 60 * 1000
const LATEST_BOOKING_TTL_MS = 60 * 60 * 1000

export function readBookingDraft(storage = globalThis.sessionStorage, now = Date.now(), ownerKey = null) {
    try {
        if (!storage) return null
        const raw = storage.getItem(DRAFT_STORAGE_KEY)
        if (!raw) return null
        const parsed = JSON.parse(raw)
        if (!parsed || typeof parsed !== 'object') return null
        if (!parsed.savedAt || now - Number(parsed.savedAt) > DRAFT_TTL_MS) {
            storage.removeItem(DRAFT_STORAGE_KEY)
            return null
        }
        if (ownerKey && parsed.ownerKey !== ownerKey) {
            storage.removeItem(DRAFT_STORAGE_KEY)
            return null
        }
        return parsed
    } catch {
        return null
    }
}

export function writeBookingDraft(draft, storage = globalThis.sessionStorage, now = Date.now(), ownerKey = null) {
    try {
        if (!storage || !draft || typeof draft !== 'object') return false
        const payload = { ...draft, savedAt: now }
        if (ownerKey) payload.ownerKey = ownerKey
        storage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(payload))
        return true
    } catch {
        return false
    }
}

export function clearBookingDraft(storage = globalThis.sessionStorage) {
    try {
        if (!storage) return
        storage.removeItem(DRAFT_STORAGE_KEY)
    } catch {
        return
    }
}

export function readLatestBookingSnapshot(storage = globalThis.sessionStorage, now = Date.now(), ownerKey = null) {
    try {
        if (!storage) return null
        const raw = storage.getItem(LATEST_BOOKING_KEY)
        if (!raw) return null
        const parsed = JSON.parse(raw)
        if (!parsed || typeof parsed !== 'object' || !parsed.booking) return null
        if (!parsed.savedAt || now - Number(parsed.savedAt) > LATEST_BOOKING_TTL_MS) {
            storage.removeItem(LATEST_BOOKING_KEY)
            return null
        }
        if (ownerKey && parsed.ownerKey !== ownerKey) {
            storage.removeItem(LATEST_BOOKING_KEY)
            return null
        }
        return parsed.booking
    } catch {
        return null
    }
}

export function writeLatestBookingSnapshot(booking, storage = globalThis.sessionStorage, now = Date.now(), ownerKey = null) {
    try {
        if (!storage || !booking || typeof booking !== 'object') return false
        const payload = { booking, savedAt: now }
        if (ownerKey) payload.ownerKey = ownerKey
        storage.setItem(LATEST_BOOKING_KEY, JSON.stringify(payload))
        return true
    } catch {
        return false
    }
}

export function clearLatestBookingSnapshot(storage = globalThis.sessionStorage) {
    try {
        if (!storage) return
        storage.removeItem(LATEST_BOOKING_KEY)
    } catch {
        return
    }
}
