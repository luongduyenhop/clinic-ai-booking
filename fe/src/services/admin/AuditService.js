import { BaseServices } from '../BaseService'

export class AuditService extends BaseServices {
    getAuditLogs = (params = {}, config = {}) => {
        return this.get('/api/v1/admin/audit/logs', { ...config, params })
    }
}

export const auditService = new AuditService()
