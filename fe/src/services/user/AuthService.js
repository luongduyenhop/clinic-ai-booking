import { BaseServices } from '../BaseService'
import { getAuthSessionRevision } from '../../utils/auth/authStorage'

export class AuthService extends BaseServices {
    login = (body) => this.post('/api/v1/auth/login', body)

    register = (body) => this.post('/api/v1/auth/register', body, { __skipGlobalError: true })

    resendRegisterOtp = (body) => this.post('/api/v1/auth/register/resend-otp', body, { __skipGlobalError: true })

    verifyOtp = (body) => this.post('/api/v1/auth/verify-otp', body, { __skipGlobalError: true })

    requestChangePasswordOtp = () => this.post('/api/v1/auth/change-password/request-otp', {}, { __skipGlobalError: true })

    confirmChangePassword = (body) => this.post('/api/v1/auth/change-password/confirm', body, { __skipGlobalError: true })

    requestForgotPasswordOtp = (body) => this.post('/api/v1/auth/forgot-password/request-otp', body, { __skipGlobalError: true })

    resetForgotPassword = (body) => this.post('/api/v1/auth/forgot-password/reset', body, { __skipGlobalError: true })

    refreshTokens = (body) => this.post('/api/v1/auth/refresh', body)

    logout = () => this.post('/api/v1/auth/logout', {}, {
        __authRevision: getAuthSessionRevision(),
        __logoutRequest: true, __skipGlobalLoading: true, __skipGlobalError: true, timeout: 10000,
    })

    getCurrentUser = () => this.get('/api/v1/auth/me')
}

export const authService = new AuthService()
export default authService
