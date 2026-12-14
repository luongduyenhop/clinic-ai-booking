import { http } from './BaseService'

class CashierService {
    async getUnbilledEncounters(page = 1, pageSize = 50, config = {}) {
        const response = await http.get('/api/v1/cashier/unbilled-encounters', {
            ...config,
            params: { page, page_size: pageSize }
        })
        return response.data?.data || { items: [], total: 0 }
    }

    async getInvoicePreview(luotKhamId) {
        const response = await http.get(`/api/v1/cashier/encounters/${luotKhamId}/invoice-preview`)
        return response.data?.data
    }

    async getInvoices({
        trangThai = null,
        tuKhoa = null,
        tuNgay = null,
        denNgay = null,
        caKham = null,
        page = 1,
        pageSize = 200,
        config = {},
    } = {}) {
        const params = { page, page_size: pageSize }
        if (trangThai) {
            params.trang_thai = trangThai
        }
        if (tuKhoa) {
            params.tu_khoa = tuKhoa
        }
        if (tuNgay) {
            params.tu_ngay = tuNgay
        }
        if (denNgay) {
            params.den_ngay = denNgay
        }
        if (caKham && caKham !== 'ALL') {
            params.ca_kham = caKham
        }
        const response = await http.get('/api/v1/cashier/invoices', { ...config, params })
        return response.data?.data || { items: [], total: 0 }
    }

    async getPendingBills(maKcb = null, page = 1, pageSize = 50) {
        const params = { page, page_size: pageSize }
        if (maKcb) {
            params.ma_kcb = maKcb
        }
        const response = await http.get('/api/v1/cashier/pending-bills', { params })
        return response.data?.data || { items: [], total: 0 }
    }

    async createInvoice(payload) {
        const response = await http.post('/api/v1/cashier/invoices', payload)
        return response.data?.data
    }

    async mergeInvoices({ invoiceIds, ghiChu = null }) {
        const payload = { invoice_ids: invoiceIds.map((id) => Number(id)) }
        if (ghiChu) {
            payload.ghi_chu = ghiChu
        }
        const response = await http.post('/api/v1/cashier/invoices/merge', payload)
        return response.data?.data
    }

    async unmergeInvoice(invoiceId) {
        const response = await http.post(`/api/v1/cashier/invoices/${invoiceId}/unmerge`)
        return response.data?.data
    }

    async getInvoiceDetail(invoiceId, config = {}) {
        const response = await http.get(`/api/v1/cashier/invoices/${invoiceId}`, config)
        return response.data?.data
    }

    async payInvoice(invoiceId, payload) {
        const response = await http.post(`/api/v1/cashier/invoices/${invoiceId}/pay`, payload)
        return response.data?.data
    }

    async cancelInvoice(invoiceId, lyDo) {
        const response = await http.post(`/api/v1/cashier/invoices/${invoiceId}/cancel`, null, {
            params: { ly_do: lyDo }
        })
        return response.data?.data
    }

    async refundInvoice({ invoiceId, amount = null, reason, method = 'tien_mat' }) {
        const payload = { invoice_id: invoiceId, ly_do: reason, phuong_thuc: method }
        if (amount != null && Number(amount) > 0) {
            payload.so_tien_hoan = Number(amount)
        }
        const response = await http.post('/api/v1/cashier/refund', payload)
        return response.data?.data
    }

    async getShiftSummary() {
        const response = await http.get('/api/v1/cashier/shift-summary')
        return response.data?.data
    }

    async getShiftClosings(limit = 30, config = {}) {
        const response = await http.get('/api/v1/cashier/shift-closings', { ...config, params: { limit } })
        return response.data?.data || []
    }

    async closeShift(payload) {
        const response = await http.post('/api/v1/cashier/close-shift', payload)
        return response.data?.data
    }
}

export const cashierService = new CashierService()
export default cashierService
