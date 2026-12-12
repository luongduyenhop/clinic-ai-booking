import { useState, useEffect, useMemo, useRef } from 'react'
import { useSelector, useDispatch } from 'react-redux'
import { useLocation } from 'react-router-dom'
import { message } from 'antd'
import dayjs from 'dayjs'
import {
    checkInAppointmentAsync,
    registerWalkInAsync,
    searchPatientsAsync,
    getPatientDetailAsync,
    fetchReceptionDataAsync,
    fetchAppointmentsAsync,
    fetchShiftDashboardAsync,
    searchAppointmentsAsync,
} from '../redux/actions/reception/receptionAction'
import { receptionService } from '../services/reception/receptionService'
import { unwrapApi } from '../utils/helpers/apiHelper'
import { toFriendlyErrorMessage } from '../utils/helpers/clientErrorHelper'
import {
    DEFAULT_QUICK_WALK_IN_FORM,
    doesAppointmentMatchPatient,
    getAppointmentStatusMeta,
    isEligibleCheckInAppointment,
    isWaitlistQuotaError,
    normalizePatient,
} from '../utils/helpers/checkInHelpers'
import { openWaitlistConfirmDialog } from '../components/reception/checkin/confirmWaitlistDialog'

export function useCheckInPageLogic() {
    const location = useLocation()
    const dispatch = useDispatch()
    const {
        patients,
        appointments,
        departments,
        doctors,
        rooms,
        services,
        roomStatus = [],
        queueEntries = [],
    } = useSelector((state) => state.reception)

    const [searchKeyword, setSearchKeyword] = useState('')
    const [searchPatientResults, setSearchPatientResults] = useState([])
    const [searchAppointmentResults, setSearchAppointmentResults] = useState([])
    const [isSearching, setIsSearching] = useState(false)
    const [isSearchOpen, setIsSearchOpen] = useState(false)
    const searchContainerRef = useRef(null)
    const initialDeptLoadedRef = useRef(false)

    const [selectedPatient, setSelectedPatient] = useState(null)
    const [selectedAppointment, setSelectedAppointment] = useState(null)
    const [checkInMode, setCheckInMode] = useState('WITH_APPOINTMENT')

    const loadingSpecialties = !departments || departments.length === 0

    const [walkInDepartmentId, setWalkInDepartmentId] = useState(null)
    const [walkInDoctorId, setWalkInDoctorId] = useState(null)
    const [walkInDoctors, setWalkInDoctors] = useState([])
    const [loadingWalkInDocs, setLoadingWalkInDocs] = useState(false)
    const [priorityType, setPriorityType] = useState('NORMAL')
    const [priorityReason, setPriorityReason] = useState('nguoi_gia')
    const [checkInNotes, setCheckInNotes] = useState('')
    const [walkInAutoWaitlist, setWalkInAutoWaitlist] = useState(false)
    const [quickAutoWaitlist, setQuickAutoWaitlist] = useState(false)

    const [quickWalkInForm, setQuickWalkInForm] = useState(DEFAULT_QUICK_WALK_IN_FORM)
    const [quickWalkInDoctors, setQuickWalkInDoctors] = useState([])
    const [loadingQuickDocs, setLoadingQuickDocs] = useState(false)
    const [patientNotFoundForPhone, setPatientNotFoundForPhone] = useState(false)
    const [isQuickWalkInOpen, setIsQuickWalkInOpen] = useState(false)

    const [isCreatePatientOpen, setIsCreatePatientOpen] = useState(false)
    const [isReceiptOpen, setIsReceiptOpen] = useState(false)
    const [isEmergencyModalOpen, setIsEmergencyModalOpen] = useState(false)
    const [createdQueueEntry, setCreatedQueueEntry] = useState(null)
    const [isSubmitting, setIsSubmitting] = useState(false)

    const openQuickWalkInWithSeed = (rawSeed = searchKeyword) => {
        const trimmed = String(rawSeed || '').trim()
        const digitsOnly = trimmed.replace(/\D/g, '')
        setQuickWalkInForm((prev) => ({
            ...prev,
            phone: /^\d{6,11}$/.test(digitsOnly) ? digitsOnly : prev.phone,
            fullName:
                trimmed && !/^\d+$/.test(trimmed) && !/^(?:APT|LK|BN)-/i.test(trimmed)
                    ? trimmed
                    : prev.fullName,
        }))
        setIsQuickWalkInOpen(true)
        setIsSearchOpen(false)
    }

    useEffect(() => {
        const todayStr = dayjs().format('YYYY-MM-DD')
        dispatch(fetchReceptionDataAsync())
        dispatch(fetchAppointmentsAsync({ queryDate: todayStr, pageSize: 100 }))
        dispatch(fetchShiftDashboardAsync({ queryDate: todayStr }))
    }, [dispatch])

    const loadDoctorsForDepartment = async (depId) => {
        if (!depId) return []
        try {
            const res = await receptionService.getDoctors({
                specialty_id: Number(depId),
                page: 1,
                page_size: 100,
            })
            const data = unwrapApi(res)
            const list = Array.isArray(data) ? data : data?.items || []
            return list.map((d) => {
                const rs = (roomStatus || []).find((r) => r.bac_si_id === d.id)
                return {
                    id: d.id,
                    name: d.ho_ten || d.name,
                    title: d.hoc_vi || '',
                    roomId: d.phong_kham_id || rs?.phong_kham_id,
                    roomName: rs?.ten_phong || d.vi_tri_phong || 'Phòng khám',
                    waitingCount: rs?.so_benh_nhan_cho ?? rs?.so_nguoi_cho ?? 0,
                    status: d.is_active === false ? 'ON_LEAVE' : 'AVAILABLE',
                }
            })
        } catch {
            return []
        }
    }

    const fetchWalkInDoctors = async (depId) => {
        setLoadingWalkInDocs(true)
        const mapped = await loadDoctorsForDepartment(depId)
        setWalkInDoctors(mapped)
        setLoadingWalkInDocs(false)
    }

    const fetchQuickDoctors = async (depId) => {
        setLoadingQuickDocs(true)
        const mapped = await loadDoctorsForDepartment(depId)
        setQuickWalkInDoctors(mapped)
        setLoadingQuickDocs(false)
    }

    const fetchDoctorsForInitialDepartment = async (depId) => {
        setLoadingWalkInDocs(true)
        setLoadingQuickDocs(true)
        const mapped = await loadDoctorsForDepartment(depId)
        setWalkInDoctors(mapped)
        setQuickWalkInDoctors(mapped)
        setLoadingWalkInDocs(false)
        setLoadingQuickDocs(false)
    }

    useEffect(() => {
        const stateApp = location.state?.appointment
        const targetId = location.state?.preselectAppointmentId || stateApp?.id || stateApp?.ma_lich_kham
        const statePatient = location.state?.patient
        if (!targetId && !stateApp && !statePatient) return

        const targetApp = stateApp || appointments.find((a) =>
            String(a.id) === String(targetId) ||
            a.ma_lich_kham === targetId ||
            a.appointmentCode === targetId
        )

        if (!targetApp) {
            if (statePatient) {
                setSelectedPatient(normalizePatient(statePatient))
            }
            return
        }

        setSelectedAppointment(targetApp)
        setCheckInMode('WITH_APPOINTMENT')

        const patId = targetApp.benh_nhan_id || targetApp.patientId || targetApp.benh_nhan?.id
        let pat = statePatient || (patId ? patients.find((p) => String(p.id) === String(patId)) : null)
        if (!pat && targetApp.so_dien_thoai) {
            pat = patients.find((p) => p.phone === targetApp.so_dien_thoai)
        }

        const hydrated = pat
            ? normalizePatient(pat)
            : normalizePatient({
                id: patId || 1,
                fullName: targetApp.ten_benh_nhan || targetApp.fullName || targetApp.benh_nhan?.ho_ten || 'Bệnh nhân',
                phone: targetApp.so_dien_thoai || targetApp.phone || targetApp.benh_nhan?.so_dien_thoai || '',
                patientCode: targetApp.ma_benh_nhan || (patId ? `BN-${patId}` : 'BN-1'),
                dob: targetApp.ngay_sinh || targetApp.benh_nhan?.ngay_sinh || '',
                gender: targetApp.gioi_tinh || targetApp.benh_nhan?.gioi_tinh || 'Nam',
                address: targetApp.dia_chi || targetApp.benh_nhan?.dia_chi || '',
                identityCard: targetApp.cccd_so || targetApp.benh_nhan?.cccd_so || '',
                allergies: targetApp.di_ung_thuoc || targetApp.benh_nhan?.di_ung_thuoc || '',
                bloodType: targetApp.nhom_mau || targetApp.benh_nhan?.nhom_mau || 'O+',
                medicalHistory: targetApp.tien_su_benh || targetApp.benh_nhan?.tien_su_benh || '',
            })

        setSelectedPatient(hydrated)
        const lookupId = pat?.id || patId
        if (lookupId) {
            dispatch(getPatientDetailAsync(lookupId))
                .then((res) => {
                    if (res?.payload) {
                        setSelectedPatient((prev) => normalizePatient({ ...prev, ...res.payload }))
                    }
                })
                .catch(() => {})
        }
    }, [location.state, appointments, patients, dispatch])

    useEffect(() => {
        const handleClickOutside = (e) => {
            if (searchContainerRef.current && !searchContainerRef.current.contains(e.target)) {
                setIsSearchOpen(false)
            }
        }
        document.addEventListener('mousedown', handleClickOutside)
        return () => document.removeEventListener('mousedown', handleClickOutside)
    }, [])

    useEffect(() => {
        const cleanKw = searchKeyword.trim()
        if (!cleanKw || cleanKw.length < 1) {
            setSearchPatientResults([])
            setSearchAppointmentResults([])
            setPatientNotFoundForPhone(false)
            setIsSearching(false)
            setIsSearchOpen(false)
            return undefined
        }

        const timer = setTimeout(async () => {
            setIsSearching(true)
            try {
                const todayStr = dayjs().format('YYYY-MM-DD')
                const [pagedPatients, appts] = await Promise.allSettled([
                    dispatch(searchPatientsAsync({ search: cleanKw, page: 1, pageSize: 10 })).unwrap(),
                    dispatch(searchAppointmentsAsync({ q: cleanKw, queryDate: todayStr })).unwrap(),
                ])

                const patientItems = pagedPatients.status === 'fulfilled' ? (pagedPatients.value?.items || []) : []
                const apptItems = appts.status === 'fulfilled' ? (appts.value || []) : []

                setSearchPatientResults(patientItems)
                setSearchAppointmentResults(apptItems)
                setIsSearchOpen(true)

                const isPhone = /^(03|05|07|08|09)\d{8}$/.test(cleanKw)
                setPatientNotFoundForPhone(isPhone && patientItems.length === 0 && apptItems.length === 0)
            } catch {
                setIsSearching(false)
                return
            }
            setIsSearching(false)
        }, 350)

        return () => clearTimeout(timer)
    }, [searchKeyword, dispatch])

    useEffect(() => {
        if (!initialDeptLoadedRef.current && departments && departments.length > 0) {
            initialDeptLoadedRef.current = true
            const firstId = departments[0].id
            setWalkInDepartmentId(firstId)
            setQuickWalkInForm((prev) => ({ ...prev, departmentId: firstId }))
            fetchDoctorsForInitialDepartment(firstId)
        }
    }, [departments])

    const hasSearchResults = searchAppointmentResults.length > 0 || searchPatientResults.length > 0

    const patientAppointments = useMemo(() => {
        if (!selectedPatient) return []
        const list = appointments.filter(
            (a) => doesAppointmentMatchPatient(a, selectedPatient) && isEligibleCheckInAppointment(a)
        )

        if (selectedAppointment) {
            const alreadyInList = list.some(
                (a) => a.id === selectedAppointment.id || (a.ma_lich_kham && a.ma_lich_kham === selectedAppointment.ma_lich_kham)
            )
            if (!alreadyInList) {
                return [selectedAppointment, ...list]
            }
        }
        return list
    }, [selectedPatient, appointments, selectedAppointment])

    const waitingCheckInAppointments = useMemo(() => {
        return (appointments || []).filter((app) => getAppointmentStatusMeta(app).canCheckIn).slice(0, 12)
    }, [appointments])

    const clearSearchDropdown = () => {
        setSearchKeyword('')
        setIsSearchOpen(false)
        setSearchPatientResults([])
        setSearchAppointmentResults([])
        setPatientNotFoundForPhone(false)
    }

    const handleSelectPatient = async (pat) => {
        const norm = normalizePatient(pat)
        setSelectedPatient(norm)
        clearSearchDropdown()

        try {
            const detail = await dispatch(getPatientDetailAsync(pat.id)).unwrap()
            if (detail) {
                setSelectedPatient((prev) => normalizePatient({ ...prev, ...detail }))
            }
        } catch {
            setSelectedPatient(norm)
        }

        const matchedApp = appointments.find(
            (a) => doesAppointmentMatchPatient(a, pat) && isEligibleCheckInAppointment(a)
        )

        if (matchedApp) {
            setSelectedAppointment(matchedApp)
            setCheckInMode('WITH_APPOINTMENT')
        } else {
            setSelectedAppointment(null)
            setCheckInMode('WALK_IN')
        }
    }

    const handleSelectAppointmentSearchResult = async (app, statusMeta = null) => {
        setIsSearchOpen(false)
        clearSearchDropdown()

        if (statusMeta?.type === 'CHECKED_IN') {
            setSelectedAppointment(null)
            setCheckInMode('WALK_IN')
            message.info(`Lịch hẹn ${app.ma_lich_kham || ''} đã được check-in trước đó (STT #${app.so_thu_tu_kham || '✓'}). Đã nạp hồ sơ bệnh nhân.`)
        } else if (statusMeta?.type === 'NO_SHOW') {
            setSelectedAppointment(null)
            setCheckInMode('WALK_IN')
            message.warning(`Lịch hẹn ${app.ma_lich_kham || ''} đã bị đánh dấu No-show. Đã nạp hồ sơ để tiếp nhận vãng lai nếu người bệnh đến trễ.`)
        } else if (statusMeta?.type === 'CANCELLED') {
            setSelectedAppointment(null)
            setCheckInMode('WALK_IN')
            message.warning(`Lịch hẹn ${app.ma_lich_kham || ''} đã bị hủy. Đã nạp hồ sơ bệnh nhân.`)
        } else {
            setSelectedAppointment(app)
            setCheckInMode('WITH_APPOINTMENT')
        }

        const patId = app.benh_nhan_id || app.patientId
        let pat = patId ? patients.find((p) => p.id === patId) : null
        if (!pat && app.so_dien_thoai) {
            pat = patients.find((p) => p.phone === app.so_dien_thoai)
        }

        if (pat) {
            try {
                const detail = await dispatch(getPatientDetailAsync(pat.id)).unwrap()
                setSelectedPatient(normalizePatient({ ...pat, ...(detail || {}) }))
            } catch {
                setSelectedPatient(normalizePatient(pat))
            }
            return
        }

        if (patId) {
            try {
                const detail = await dispatch(getPatientDetailAsync(patId)).unwrap()
                if (detail) {
                    setSelectedPatient(normalizePatient(detail))
                    return
                }
            } catch {
                setSelectedPatient(normalizePatient({
                    id: patId,
                    fullName: app.ten_benh_nhan,
                    phone: app.so_dien_thoai,
                    patientCode: `BN-${patId}`,
                }))
                return
            }
            setSelectedPatient(normalizePatient({
                id: patId,
                fullName: app.ten_benh_nhan,
                phone: app.so_dien_thoai,
                patientCode: `BN-${patId}`,
            }))
            return
        }

        setSelectedPatient(normalizePatient({
            id: 0,
            fullName: app.ten_benh_nhan,
            phone: app.so_dien_thoai,
            patientCode: 'BN-MOI',
        }))
    }

    const handleWalkInDepartmentChange = (depId) => {
        setWalkInDepartmentId(depId)
        setWalkInDoctorId(null)
        fetchWalkInDoctors(depId)
    }

    const handleQuickDepartmentChange = (depId) => {
        setQuickWalkInForm((prev) => ({ ...prev, departmentId: depId, doctorId: null }))
        fetchQuickDoctors(depId)
    }

    const handleWalkInDoctorChange = (docId) => {
        setWalkInDoctorId(docId)
    }

    const executeCheckInWithAppointment = async () => {
        if (!selectedAppointment) {
            message.error('Vui lòng chọn lịch hẹn cần tiếp nhận')
            return
        }
        const result = await dispatch(
            checkInAppointmentAsync({
                payload: {
                    appointmentId: selectedAppointment.id,
                    priority: priorityType,
                    priorityReason: priorityType === 'PRIORITY' ? priorityReason : null,
                    notes: checkInNotes,
                },
            })
        ).unwrap()

        const ticketNum = result.queueEntry?.ma_so_thu_tu || result.queueEntry?.ticketNumber || result.ma_so_thu_tu || result.ticketNumber || '01'
        message.success(`Tiếp nhận thành công! Số thứ tự khám: ${ticketNum}`)
        setCreatedQueueEntry(result.queueEntry || result)
        setIsReceiptOpen(true)
        setSelectedPatient(null)
        setSelectedAppointment(null)
        setPriorityType('NORMAL')
        setPriorityReason('nguoi_gia')
        setCheckInNotes('')
    }

    const buildExistingPatientWalkInPayload = (forceWaitlist) => ({
        patientId: selectedPatient.id,
        fullName: selectedPatient.fullName,
        phone: selectedPatient.phone,
        gender: selectedPatient.gender,
        birthYear: selectedPatient.dob ? dayjs(selectedPatient.dob).year() : undefined,
        departmentId: walkInDepartmentId ? Number(walkInDepartmentId) : null,
        doctorId: walkInDoctorId ? Number(walkInDoctorId) : null,
        shift: dayjs().hour() >= 12 ? 'chieu' : 'sang',
        priority: priorityType,
        priorityReason: priorityType === 'PRIORITY' ? priorityReason : null,
        notes: (checkInNotes?.trim() || 'Khám bệnh vãng lai').slice(0, 255),
        dangKyWaitlistNeuHetCho: forceWaitlist,
    })

    const executeExistingPatientWalkIn = async () => {
        if (!walkInDepartmentId && !walkInDoctorId) {
            message.error('Vui lòng chọn chuyên khoa tiếp nhận hoặc bác sĩ tiếp nhận')
            return
        }

        try {
            const result = await dispatch(
                registerWalkInAsync({ payload: buildExistingPatientWalkInPayload(walkInAutoWaitlist) })
            ).unwrap()
            const ticketNum = result.ma_so_thu_tu || result.ticketNumber || '01'
            if (result.is_waitlist) {
                message.warning(`Ca khám đã hết lượt! Đã ghi danh vào Danh sách chờ (Waitlist): ${ticketNum}`)
            } else {
                message.success(`Đăng ký Walk-in thành công! Số thứ tự khám: ${ticketNum}`)
            }
            setCreatedQueueEntry(result)
            setIsReceiptOpen(true)
            setSelectedPatient(null)
            setWalkInAutoWaitlist(false)
        } catch (walkInErr) {
            const { errMsg, isFull } = isWaitlistQuotaError(walkInErr)
            if (!isFull) {
                message.error(errMsg || 'Lỗi khi tiếp nhận bệnh nhân')
                return
            }
            openWaitlistConfirmDialog({
                errMsg,
                onConfirm: async () => {
                    try {
                        setIsSubmitting(true)
                        const waitlistRes = await dispatch(
                            registerWalkInAsync({ payload: buildExistingPatientWalkInPayload(true) })
                        ).unwrap()
                        const ticketNum = waitlistRes.ma_so_thu_tu || waitlistRes.ticketNumber || 'WAIT-01'
                        message.warning(`Đã ghi danh vào Danh sách chờ (Waitlist): ${ticketNum}`)
                        setCreatedQueueEntry(waitlistRes)
                        setIsReceiptOpen(true)
                        setSelectedPatient(null)
                        setWalkInAutoWaitlist(false)
                    } catch (wErr) {
                        message.error(toFriendlyErrorMessage(wErr, 'Không thể ghi danh vào danh sách chờ'))
                    } finally {
                        setIsSubmitting(false)
                    }
                },
            })
        }
    }

    const handleConfirmCheckIn = async () => {
        if (!selectedPatient) {
            message.error('Vui lòng chọn hoặc tìm người bệnh')
            return
        }
        setIsSubmitting(true)
        try {
            if (checkInMode === 'WITH_APPOINTMENT') {
                await executeCheckInWithAppointment()
            } else {
                await executeExistingPatientWalkIn()
            }
        } catch (err) {
            message.error(toFriendlyErrorMessage(err, 'Lỗi khi tiếp nhận bệnh nhân'))
        } finally {
            setIsSubmitting(false)
        }
    }

    const resetQuickWalkInForm = (depId) => {
        setQuickWalkInForm({
            ...DEFAULT_QUICK_WALK_IN_FORM,
            departmentId: depId || (departments[0]?.id ?? 1),
        })
        setQuickAutoWaitlist(false)
        setSearchKeyword('')
    }

    const handleQuickWalkInSubmit = async () => {
        const cleanName = quickWalkInForm.fullName?.trim() || ''
        const cleanPhone = quickWalkInForm.phone?.trim().replace(/\s+/g, '') || ''

        if (!cleanName || cleanName.length < 2 || cleanName.length > 150) {
            message.error('Họ và tên bệnh nhân phải từ 2 đến 150 ký tự')
            return
        }
        if (!/^[0-9]{10,11}$/.test(cleanPhone)) {
            message.error('Số điện thoại không hợp lệ! Vui lòng nhập từ 10 đến 11 chữ số (VD: 0912345678)')
            return
        }

        const currentYear = new Date().getFullYear()
        if (quickWalkInForm.birthYear) {
            const yr = Number(quickWalkInForm.birthYear)
            if (isNaN(yr) || yr < 1900 || yr > currentYear) {
                message.error(`Năm sinh không hợp lệ! Vui lòng nhập từ 1900 đến ${currentYear}`)
                return
            }
        }

        const depId = quickWalkInForm.departmentId && !isNaN(quickWalkInForm.departmentId)
            ? Number(quickWalkInForm.departmentId)
            : null
        const docId = quickWalkInForm.doctorId && !isNaN(quickWalkInForm.doctorId)
            ? Number(quickWalkInForm.doctorId)
            : null

        if (!depId && !docId) {
            message.error('Vui lòng chọn chuyên khoa khám hoặc bác sĩ tiếp nhận!')
            return
        }

        const currentShift = dayjs().hour() >= 12 ? 'chieu' : 'sang'
        const targetSpec = (departments || []).find((s) => Number(s.id) === depId)
        const cleanReason = (
            quickWalkInForm.reason?.trim() || `Tiếp nhận nhanh tại quầy - Chuyên khoa ${targetSpec?.name || 'Nội'}`
        ).slice(0, 255)
        const cleanPriorityReason = quickWalkInForm.priority === 'PRIORITY'
            ? (quickWalkInForm.priorityReason || 'nguoi_gia')
            : null

        const buildPayload = (forceWaitlist) => ({
            fullName: cleanName,
            phone: cleanPhone,
            gender: quickWalkInForm.gender || 'Nam',
            birthYear: quickWalkInForm.birthYear ? Number(quickWalkInForm.birthYear) : null,
            departmentId: depId,
            doctorId: docId || undefined,
            shift: currentShift,
            priority: quickWalkInForm.priority,
            priorityReason: cleanPriorityReason,
            notes: cleanReason,
            dangKyWaitlistNeuHetCho: forceWaitlist,
        })

        setIsSubmitting(true)
        try {
            const result = await dispatch(
                registerWalkInAsync({ payload: buildPayload(quickAutoWaitlist) })
            ).unwrap()
            const ticketNum = result.ma_so_thu_tu || result.ticketNumber || '01'
            if (result.is_waitlist) {
                message.warning(`Ca khám đã hết lượt! Đã ghi danh vào Danh sách chờ (Waitlist): ${ticketNum}`)
            } else {
                message.success(`Tiếp nhận nhanh bệnh nhân vãng lai thành công! Số thứ tự: ${ticketNum}`)
            }
            setCreatedQueueEntry(result)
            setIsReceiptOpen(true)
            resetQuickWalkInForm(depId)
        } catch (quickErr) {
            const { errMsg, isFull } = isWaitlistQuotaError(quickErr)
            if (!isFull) {
                message.error(errMsg || 'Lỗi khi tiếp nhận nhanh')
                return
            }
            openWaitlistConfirmDialog({
                errMsg,
                onConfirm: async () => {
                    try {
                        setIsSubmitting(true)
                        const waitlistRes = await dispatch(
                            registerWalkInAsync({ payload: buildPayload(true) })
                        ).unwrap()
                        const ticketNum = waitlistRes.ma_so_thu_tu || waitlistRes.ticketNumber || 'WAIT-01'
                        message.warning(`Đã ghi danh vào Danh sách chờ (Waitlist): ${ticketNum}`)
                        setCreatedQueueEntry(waitlistRes)
                        setIsReceiptOpen(true)
                        resetQuickWalkInForm(depId)
                    } catch (wErr) {
                        message.error(typeof wErr === 'string' ? wErr : (wErr?.message || 'Không thể ghi danh vào danh sách chờ'))
                    } finally {
                        setIsSubmitting(false)
                    }
                },
            })
        } finally {
            setIsSubmitting(false)
        }
    }

    const maxDailyQuota = 50
    const todayCheckInCount = queueEntries.length
    const quotaPercent = Math.round((todayCheckInCount / maxDailyQuota) * 100)
    const isNearQuota = quotaPercent >= 80 && quotaPercent < 100
    const isOverQuota = quotaPercent >= 100

    return {
        departments,
        doctors,
        rooms,
        services,
        searchKeyword,
        setSearchKeyword,
        searchPatientResults,
        searchAppointmentResults,
        isSearching,
        isSearchOpen,
        setIsSearchOpen,
        searchContainerRef,
        hasSearchResults,
        patientNotFoundForPhone,
        selectedPatient,
        setSelectedPatient,
        selectedAppointment,
        setSelectedAppointment,
        checkInMode,
        setCheckInMode,
        patientAppointments,
        waitingCheckInAppointments,
        loadingSpecialties,
        walkInDepartmentId,
        walkInDoctorId,
        walkInDoctors,
        loadingWalkInDocs,
        priorityType,
        setPriorityType,
        priorityReason,
        setPriorityReason,
        checkInNotes,
        setCheckInNotes,
        walkInAutoWaitlist,
        setWalkInAutoWaitlist,
        quickAutoWaitlist,
        setQuickAutoWaitlist,
        quickWalkInForm,
        setQuickWalkInForm,
        quickWalkInDoctors,
        loadingQuickDocs,
        isQuickWalkInOpen,
        setIsQuickWalkInOpen,
        isCreatePatientOpen,
        setIsCreatePatientOpen,
        isReceiptOpen,
        setIsReceiptOpen,
        isEmergencyModalOpen,
        setIsEmergencyModalOpen,
        createdQueueEntry,
        isSubmitting,
        maxDailyQuota,
        todayCheckInCount,
        quotaPercent,
        isNearQuota,
        isOverQuota,
        openQuickWalkInWithSeed,
        handleSelectPatient,
        handleSelectAppointmentSearchResult,
        handleWalkInDepartmentChange,
        handleQuickDepartmentChange,
        handleWalkInDoctorChange,
        handleConfirmCheckIn,
        handleQuickWalkInSubmit,
    }
}
