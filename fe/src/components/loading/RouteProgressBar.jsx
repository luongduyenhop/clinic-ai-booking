import { useEffect, useRef, useState } from 'react'

export default function RouteProgressBar({ pathname }) {
    const [visible, setVisible] = useState(false)
    const [progress, setProgress] = useState(0)
    const prevPathRef = useRef(pathname)
    const timersRef = useRef([])

    const clearTimers = () => {
        timersRef.current.forEach((timerId) => window.clearTimeout(timerId))
        timersRef.current = []
    }

    useEffect(() => {
        const handleDocumentClick = (event) => {
            if (
                event.defaultPrevented ||
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
            ) {
                return
            }

            const anchor = event.target?.closest?.('a')
            if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return

            const href = anchor.getAttribute('href')
            if (!href || !href.startsWith('/') || href[1] === '/') return

            const nextPath = href.split('#')[0].split('?')[0]
            if (!nextPath || nextPath === window.location.pathname) return

            clearTimers()
            setVisible(true)
            setProgress(38)
            timersRef.current.push(
                window.setTimeout(() => setProgress((current) => Math.max(current, 78)), 240)
            )
            timersRef.current.push(
                window.setTimeout(() => {
                    setVisible(false)
                    setProgress(0)
                }, 8000)
            )
        }

        document.addEventListener('click', handleDocumentClick, true)
        return () => {
            document.removeEventListener('click', handleDocumentClick, true)
            clearTimers()
        }
    }, [])

    useEffect(() => {
        if (prevPathRef.current === pathname) return
        prevPathRef.current = pathname
        clearTimers()
        setVisible(true)
        setProgress(100)
        timersRef.current.push(
            window.setTimeout(() => {
                setVisible(false)
                setProgress(0)
            }, 220)
        )
    }, [pathname])

    if (!visible) return null

    return (
        <div
            role="progressbar"
            aria-label="Đang chuyển trang"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="fixed top-0 left-0 right-0 z-50 h-1 overflow-hidden bg-clinic-accent-subtle pointer-events-none"
        >
            <div
                className="h-full bg-clinic-accent transition-[width] duration-200 ease-out"
                style={{ width: `${progress}%` }}
            />
        </div>
    )
}
