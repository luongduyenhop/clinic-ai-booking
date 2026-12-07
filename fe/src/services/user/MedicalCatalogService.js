import { useEffect, useState } from 'react'
import { http } from '../BaseService.js'
import { toFriendlyErrorMessage } from '../../utils/helpers/clientErrorHelper.js'
import {
    clearMedicalCatalogCache,
    getFreshCachedCatalog,
    loadSharedMedicalCatalog as loadCatalogWithCache,
} from '../../utils/helpers/medicalCatalogCache.js'
import {
    formatPublicDoctorName,
    getSpecialtyClinicalMetadata,
    isAutomatedTestDoctorRecord,
    isAutomatedTestSpecialtyRecord,
} from '../../utils/helpers/quickBookingHelpers.js'

export {
    clearMedicalCatalogCache,
    formatPublicDoctorName,
    getSpecialtyClinicalMetadata,
    isAutomatedTestDoctorRecord,
    isAutomatedTestSpecialtyRecord,
}

function formatDoctorInitials(fullName = '') {
    const cleanedWords = String(fullName)
        .replace(/\[[^\]]*\]/g, ' ')
        .trim()
        .split(/\s+/)
        .filter((word) => /^[A-Za-zÀ-ỹ]/i.test(word))
    if (!cleanedWords.length) return 'BS'
    return cleanedWords.slice(-2).map((word) => word[0]).join('').toUpperCase()
}

export const medicalCatalogService = {
    async getSpecialties() {
        const response = await http.get('/api/v1/medical/specialties')
        const data = response?.data?.data
        if (!Array.isArray(data)) throw new Error('Danh sách chuyên khoa không hợp lệ')
        return data
            .filter((item) => !isAutomatedTestSpecialtyRecord(item))
            .map((item) => {
            const meta = getSpecialtyClinicalMetadata(item.ma_chuyen_khoa || item.ten_chuyen_khoa)
            return {
                id: String(item.id),
                realId: item.id,
                name: item.ten_chuyen_khoa,
                description: item.mo_ta || '',
                doctorCount: item.so_luong_bac_si ?? 0,
                room: item.vi_tri_phong || meta.floor,
                code: item.ma_chuyen_khoa,
                fee: Number(item.gia_kham_mac_dinh || meta.fee),
                services: meta.services,
                scheduleNote: 'Thứ 2 – Thứ 7 · 07:30 – 17:30',
            }
        })
    },
    async getDoctors() {
        const firstResponse = await http.get('/api/v1/medical/doctors', { params: { page: 1, page_size: 100 } })
        const firstData = firstResponse?.data?.data
        if (!Array.isArray(firstData)) throw new Error('Danh sách bác sĩ không hợp lệ')
        const totalPages = Math.min(Math.max(Number(firstResponse?.data?.meta?.total_pages || 1), 1), 20)
        const allItems = [...firstData]
        if (totalPages > 1) {
            const extraResponses = await Promise.all(
                Array.from({ length: totalPages - 1 }, (_, index) =>
                    http.get('/api/v1/medical/doctors', { params: { page: index + 2, page_size: 100 } })
                )
            )
            extraResponses.forEach((response) => {
                const pageItems = response?.data?.data
                if (Array.isArray(pageItems)) {
                    allItems.push(...pageItems)
                }
            })
        }
        const seen = new Set()
        return allItems
            .filter((item) => {
                if (!item || seen.has(item.id)) return false
                seen.add(item.id)
                return !isAutomatedTestDoctorRecord(item)
            })
            .map((item) => {
                const displayName = formatPublicDoctorName(item.ho_ten)
                return {
                    id: String(item.id),
                    realId: item.id,
                    name: displayName,
                    specialtyId: String(item.chuyen_khoa_id || ''),
                    specialty: item.chuyen_khoa,
                    experience: item.nam_kinh_nghiem ? `${item.nam_kinh_nghiem} năm kinh nghiệm` : '',
                    initials: formatDoctorInitials(displayName),
                    room: item.vi_tri_phong || '',
                    fee: Number(item.gia_kham_mac_dinh || 0),
                    degree: item.hoc_vi || '',
                }
            })
    },
}

function syncCatalogCounts(specialties, doctors) {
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

export function loadSharedMedicalCatalog({ force = false, catalogApi = medicalCatalogService } = {}) {
    return loadCatalogWithCache({ force, catalogApi, syncCounts: syncCatalogCounts })
}

export function useMedicalCatalog() {
    const [state, setState] = useState(() => {
        const fresh = getFreshCachedCatalog()
        if (fresh) {
            return { ...fresh, loading: false, error: '' }
        }
        return { specialties: [], doctors: [], loading: true, error: '' }
    })
    useEffect(() => {
        if (getFreshCachedCatalog()) return undefined
        let alive = true
        loadSharedMedicalCatalog()
            .then(({ specialties, doctors }) => {
                if (!alive) return
                setState({ specialties, doctors, loading: false, error: '' })
            })
            .catch((error) => {
                if (alive) {
                    setState({
                        specialties: [],
                        doctors: [],
                        loading: false,
                        error: toFriendlyErrorMessage(
                            error,
                            'Chưa tải được lịch khám. Bạn thử lại sau ít phút hoặc gọi 1900 6868.'
                        ),
                    })
                }
            })
        return () => {
            alive = false
        }
    }, [])
    return state
}
