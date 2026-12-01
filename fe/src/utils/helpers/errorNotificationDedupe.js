const DEDUPE_WINDOW_MS = 4000
const recentMessages = new Map()

const normalize = (text) => String(text || '').trim()

export function markErrorNotified(text) {
    const key = normalize(text)
    if (key) recentMessages.set(key, Date.now())
}

export function wasErrorRecentlyNotified(text, windowMs = DEDUPE_WINDOW_MS) {
    const key = normalize(text)
    if (!key) return false
    const at = recentMessages.get(key)
    if (at == null) return false
    if (Date.now() - at > windowMs) {
        recentMessages.delete(key)
        return false
    }
    return true
}

export function installMessageDedupe(messageApi) {
    if (!messageApi || messageApi.__dedupeInstalled) return messageApi
    for (const level of ['error', 'warning']) {
        const original = messageApi[level]
        if (typeof original !== 'function') continue
        messageApi[level] = (content, ...rest) => {
            const text = typeof content === 'string' ? content : content?.content
            if (typeof text === 'string' && wasErrorRecentlyNotified(text)) return undefined
            return original.call(messageApi, content, ...rest)
        }
    }
    messageApi.__dedupeInstalled = true
    return messageApi
}
