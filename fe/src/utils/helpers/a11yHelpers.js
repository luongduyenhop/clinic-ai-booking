export function onActivateKeyDown(handler) {
    return (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            handler(event)
        }
    }
}
