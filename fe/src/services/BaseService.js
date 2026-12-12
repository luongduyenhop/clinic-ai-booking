import axios from 'axios'
import { DOMAIN, REFRESH_TOKEN, TOKEN } from '../utils/constants/System'
import { resolveRoleFromAuth } from '../utils/auth/authRole'
import { AppToast } from '../components/common/AppNotification'
import { getAuthSessionRevision } from '../utils/auth/authStorage'
import { toFriendlyErrorMessage } from '../utils/helpers/clientErrorHelper.js'
import { markErrorNotified } from '../utils/helpers/errorNotificationDedupe.js'

export const http = axios.create({
    baseURL: DOMAIN,
    headers: {
        'Content-Type': 'application/json',
    },
})

function isPublicAuthPath(url) {
    const u = String(url || '').toLowerCase()
    return (
        u.includes('auth/login') ||
        u.includes('auth/register') ||
        u.includes('auth/refresh')
    )
}
let appStore = null

export const injectStore = (store) => {
    appStore = store
}

function dispatchStartLoading() {
    if (appStore) {
        appStore.dispatch({ type: 'ui/startGlobalLoading' })
    }
}

function dispatchStopLoading() {
    if (appStore) {
        appStore.dispatch({ type: 'ui/stopGlobalLoading' })
    }
}

function dispatchLogout() {
    if (appStore && !appStore.getState()?.app?.auth?.isLoggingOut) {
        appStore.dispatch({ type: 'auth/logout' })
    }
}

function dispatchHydrateTokens(payload) {
    if (appStore) {
        appStore.dispatch({ type: 'auth/hydrateTokens', payload })
    }
}
http.interceptors.request.use((config) => {
    if (config.__authRevision != null && config.__authRevision !== getAuthSessionRevision()) {
        throw new axios.CanceledError('Phiên đăng nhập đã thay đổi')
    }
    config.__authRevision ??= getAuthSessionRevision()
    if (!config.__skipGlobalLoading) {
        config.__globalLoadingCountered = true
        dispatchStartLoading()
    }

    if (!isPublicAuthPath(config.url)) {
        const token = localStorage.getItem(TOKEN)
        if (token) {
            config.headers.Authorization = `Bearer ${token}`
        }
    }
    return config
})
let isRefreshing = false
let failedQueue = []
let pendingAuthRefresh = null
export const waitForPendingAuthRefresh = () => pendingAuthRefresh || Promise.resolve()

function processQueue(error, token) {
    failedQueue.forEach((p) => {
        if (error) p.reject(error)
        else p.resolve(token)
    })
    failedQueue = []
}
http.interceptors.response.use(
    (response) => {
        if (response?.config?.__globalLoadingCountered) {
            dispatchStopLoading()
        }
        return response
    },
    async (error) => {
        const originalRequest = error.config
        const status = error.response?.status
        const shouldStopLoading = Boolean(originalRequest?.__globalLoadingCountered)
        if (status && status >= 400 && status !== 401 && !originalRequest?.__skipGlobalError) {
            const msg = toFriendlyErrorMessage(
                error,
                'Không thể kết nối máy chủ. Bạn vui lòng thử lại sau ít phút.'
            )
            markErrorNotified(msg)
            AppToast.error(msg)
        }

        if (status !== 401 || !originalRequest) {
            if (shouldStopLoading) dispatchStopLoading()
            return Promise.reject(error)
        }

        if (isPublicAuthPath(originalRequest.url) || originalRequest.__skipRefresh) {
            if (shouldStopLoading) dispatchStopLoading()
            return Promise.reject(error)
        }

        if (originalRequest.__authRevision !== getAuthSessionRevision() ||
            (appStore?.getState()?.app?.auth?.isLoggingOut && !originalRequest.__logoutRequest)) {
            if (shouldStopLoading) dispatchStopLoading()
            return Promise.reject(error)
        }

        if (originalRequest._retry) {
            dispatchLogout()
            if (shouldStopLoading) dispatchStopLoading()
            return Promise.reject(error)
        }

        if (isRefreshing) {
            return new Promise((resolve, reject) => {
                failedQueue.push({ resolve, reject })
            })
                .then((token) => {
                    originalRequest.headers.Authorization = `Bearer ${token}`
                    originalRequest.__skipGlobalLoading = true
                    originalRequest.__globalLoadingCountered = false
                    originalRequest._retry = true
                    return http(originalRequest).finally(() => {
                        if (shouldStopLoading) dispatchStopLoading()
                    })
                })
                .catch((err) => {
                    if (shouldStopLoading) dispatchStopLoading()
                    return Promise.reject(err)
                })
        }

        const accessToken = localStorage.getItem(TOKEN)
        const refreshToken = localStorage.getItem(REFRESH_TOKEN)

        if (!accessToken || !refreshToken) {
            dispatchLogout()
            if (shouldStopLoading) dispatchStopLoading()
            return Promise.reject(error)
        }

        originalRequest._retry = true
        isRefreshing = true
        const revision = getAuthSessionRevision()
        let settleRefresh
        const refreshWait = new Promise((resolve) => { settleRefresh = resolve })
        pendingAuthRefresh = refreshWait

        try {
            const { data: body } = await axios.post(
                `${DOMAIN}/api/v1/auth/refresh`,
                { accessToken, refreshToken, refresh_token: refreshToken },
                { headers: { 'Content-Type': 'application/json' }, timeout: 10000 }
            )

            if (revision !== getAuthSessionRevision()) {
                throw new Error('Phiên đăng nhập đã thay đổi')
            }

            const payload = body?.data ?? body
            const newAccess = payload?.token ?? payload?.accessToken ?? payload?.access_token
            if (body?.success === false || !newAccess) {
                throw new Error(body?.message || 'Làm mới phiên đăng nhập thất bại')
            }

            const newRefresh = payload?.refreshToken ?? payload?.refresh_token ?? refreshToken
            const newRole = resolveRoleFromAuth(payload, newAccess)

            dispatchHydrateTokens({
                accessToken: newAccess,
                refreshToken: newRefresh,
                ...(newRole != null ? { role: newRole } : {}),
            })

            processQueue(null, newAccess)
            isRefreshing = false

            originalRequest.headers.Authorization = `Bearer ${newAccess}`
            originalRequest.__skipGlobalLoading = true
            originalRequest.__globalLoadingCountered = false
            originalRequest._retry = true

            return http(originalRequest).finally(() => {
                if (shouldStopLoading) dispatchStopLoading()
            })
        } catch (refreshErr) {
            processQueue(refreshErr, null)
            isRefreshing = false
            if (revision === getAuthSessionRevision()) dispatchLogout()
            if (shouldStopLoading) dispatchStopLoading()
            return Promise.reject(refreshErr)
        } finally {
            if (pendingAuthRefresh === refreshWait) pendingAuthRefresh = null
            settleRefresh()
        }
    }
)

export class BaseServices {
    get = (url, config = {}) => http.get(url, config)

    post = (url, model, config = {}) => http.post(url, model, config)

    put = (url, model, config = {}) => http.put(url, model, config)

    patch = (url, model, config = {}) => http.patch(url, model, config)

    delete = (url, config = {}) => http.delete(url, config)
}

export const baseServices = new BaseServices()
