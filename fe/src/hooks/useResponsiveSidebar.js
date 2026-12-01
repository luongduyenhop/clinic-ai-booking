import { useEffect, useState } from 'react'

export const NARROW_SIDEBAR_QUERY = '(max-width: 1023px)'

const matchesNarrow = () =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia(NARROW_SIDEBAR_QUERY).matches
        : false

export function useResponsiveSidebar() {
    const [isCollapsed, setIsCollapsed] = useState(matchesNarrow)

    useEffect(() => {
        if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined
        const mql = window.matchMedia(NARROW_SIDEBAR_QUERY)
        const onChange = (event) => setIsCollapsed(event.matches)
        mql.addEventListener('change', onChange)
        return () => mql.removeEventListener('change', onChange)
    }, [])

    return [isCollapsed, setIsCollapsed]
}
