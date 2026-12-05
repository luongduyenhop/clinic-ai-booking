import { useEffect, useRef } from 'react'

export function useEscapeClose(isOpen, onClose) {
    const onCloseRef = useRef(onClose)

    useEffect(() => {
        onCloseRef.current = onClose
    }, [onClose])

    useEffect(() => {
        if (!isOpen || typeof onCloseRef.current !== 'function') return undefined

        function handleKeyDown(event) {
            if (event.key !== 'Escape') return
            event.stopPropagation()
            onCloseRef.current?.()
        }

        document.addEventListener('keydown', handleKeyDown)
        return () => document.removeEventListener('keydown', handleKeyDown)
    }, [isOpen])
}
