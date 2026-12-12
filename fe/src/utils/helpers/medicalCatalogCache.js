const CATALOG_CACHE_TTL_MS = 60000
let cachedCatalog = null
let cachedAt = 0
let inFlightCatalogPromise = null

export function clearMedicalCatalogCache() {
    cachedCatalog = null
    cachedAt = 0
    inFlightCatalogPromise = null
}

export function getFreshCachedCatalog() {
    if (cachedCatalog && Date.now() - cachedAt < CATALOG_CACHE_TTL_MS) {
        return cachedCatalog
    }
    return null
}

function defaultCountSync(specialties, doctors) {
    const countsBySpecialty = doctors.reduce((acc, doctor) => {
        if (doctor.specialtyId) {
            acc[doctor.specialtyId] = (acc[doctor.specialtyId] || 0) + 1
        }
        return acc
    }, {})
    return specialties.map((item) => ({
        ...item,
        doctorCount: countsBySpecialty[item.id] ?? 0,
    }))
}

export async function loadSharedMedicalCatalog({
    force = false,
    catalogApi,
    syncCounts = defaultCountSync,
} = {}) {
    if (!force) {
        const fresh = getFreshCachedCatalog()
        if (fresh) return fresh
        if (inFlightCatalogPromise) return inFlightCatalogPromise
    }

    const requestPromise = Promise.all([catalogApi.getSpecialties(), catalogApi.getDoctors()])
        .then(([specialties, doctors]) => {
            const result = { specialties: syncCounts(specialties, doctors), doctors }
            cachedCatalog = result
            cachedAt = Date.now()
            return result
        })
        .finally(() => {
            if (inFlightCatalogPromise === requestPromise) {
                inFlightCatalogPromise = null
            }
        })

    inFlightCatalogPromise = requestPromise
    return requestPromise
}
