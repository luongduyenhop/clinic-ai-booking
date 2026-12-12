import { http } from '../BaseService.js'

const PHONE_PATTERN = new RegExp('^0\\d{9}$')

class BookingService {
    async getBookings() {
        const response = await http.get('/api/v1/appointments/my-appointments')
        const items = response?.data?.data
        if (!Array.isArray(items)) throw new Error('Không nhận được danh sách lịch hẹn từ Backend')
        return items.map((item) => ({
            id: `BE-${item.id}`,
            realId: item.id,
            appointmentCode: item.ma_lich_kham,
            doctorId: String(item.bac_si?.id || ''),
            doctorName: item.bac_si?.ho_ten || 'Bác sĩ phụ trách',
            specialtyName: item.bac_si?.chuyen_khoa || '',
            appointmentDate: item.ngay_kham,
            timeSlot: item.gio_kham?.slice(0, 5) || '',
            status: item.trang_thai,
            reason: item.ly_do_kham,
        }))
    }

    async getAvailableSlots({ doctorId, appointmentDate }) {
        if (!Number.isInteger(Number(doctorId)) || !appointmentDate) throw new Error('Chưa chọn bác sĩ hoặc ngày khám hợp lệ')
        const res = await http.get(`/api/v1/appointments/doctors/${doctorId}/slots`, { params: { query_date: appointmentDate } })
        if (!Array.isArray(res?.data?.data?.slots)) throw new Error('Dữ liệu khung giờ không hợp lệ')
        return res.data.data.slots.filter((slot) => slot.status === 'available').map((slot) => ({ value: slot.time_str, available: true }))
    }

    async createBooking(payload) {
        const doctorId = Number(payload.doctorId)
        if (!Number.isInteger(doctorId) || !payload.appointmentDate || !payload.timeSlot) throw new Error('Thông tin đặt lịch chưa đầy đủ')
        const startTime = (payload.timeSlot || '').split(' - ')[0]
        const rawReason = String(payload.patient?.reason || '').trim() || 'Khám theo lịch hẹn'
        const familyMember = payload.selectedFamilyMember
        const familyTag = familyMember?.ho_ten
            ? `[Đặt hộ: ${familyMember.ho_ten}${familyMember.quan_he ? ` - ${familyMember.quan_he}` : ''}] `
            : ''
        const combinedReason = `${familyTag}${rawReason}`.slice(0, 255)
        const baseBody = {
            bac_si_id: doctorId,
            ngay_kham: payload.appointmentDate,
            gio_kham: startTime.length === 5 ? `${startTime}:00` : startTime,
            ly_do_kham: combinedReason,
            trieu_chung_ban_dau: payload.aiRecommendation?.symptoms || payload.patient?.reason || '',
            phan_tich_ai_id: payload.aiRecommendation?.analysisId || null,
        }

        const isGuest = Boolean(payload.isGuest)
        let endpoint = '/api/v1/appointments'
        let body = baseBody

        if (isGuest) {
            const guestName = String(payload.patient?.guestFullName || '').trim()
            const guestPhone = String(payload.patient?.guestPhone || '').trim()
            if (guestName.length < 2 || !PHONE_PATTERN.test(guestPhone)) {
                throw new Error('Vui lòng nhập đầy đủ họ tên và số điện thoại 10 số hợp lệ')
            }
            endpoint = '/api/v1/appointments/guest'
            body = {
                ...baseBody,
                ho_ten: guestName,
                so_dien_thoai: guestPhone,
                ngay_sinh: payload.patient?.guestDob || null,
                gioi_tinh: payload.patient?.guestGender || 'Khác',
            }
        }

        const res = await http.post(endpoint, body, { __skipGlobalError: true })
        const record = res?.data?.data
        if (!record?.id || !record?.ma_lich_kham) throw new Error('Backend chưa xác nhận lịch hẹn. Vui lòng thử lại.')
        return {
            ...payload,
            id: `BE-${record.id}`,
            realId: record.id,
            appointmentCode: record.ma_lich_kham,
            status: record.trang_thai,
            doctorName: record.bac_si?.ho_ten || '',
            specialtyName: record.bac_si?.chuyen_khoa || '',
            patientName: record.benh_nhan?.ho_ten || payload.patient?.guestFullName || '',
            patientPhone: record.benh_nhan?.so_dien_thoai || payload.patient?.guestPhone || '',
            createdAt: new Date().toISOString(),
        }
    }
}

export const bookingService = new BookingService()
