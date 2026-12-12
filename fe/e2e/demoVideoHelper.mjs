const OVERLAY_SCRIPT = () => {
    const installOverlay = () => {
        if (!document.head || !document.body || document.getElementById('e2e-cursor')) return

        if (!document.getElementById('e2e-demo-style')) {
            const style = document.createElement('style')
            style.id = 'e2e-demo-style'
            style.textContent = `
                @keyframes e2e-ripple {
                    0% { transform: translate(-50%, -50%) scale(0.4); opacity: 0.95; }
                    100% { transform: translate(-50%, -50%) scale(2.6); opacity: 0; }
                }
            `
            document.head.appendChild(style)
        }

        const cursor = document.createElement('div')
        cursor.id = 'e2e-cursor'
        cursor.style.cssText = [
            'position: fixed',
            'left: -40px',
            'top: -40px',
            'width: 18px',
            'height: 18px',
            'border-radius: 9999px',
            'background: rgba(239, 68, 68, 0.92)',
            'border: 3px solid #ffffff',
            'box-shadow: 0 2px 10px rgba(0, 0, 0, 0.45)',
            'transform: translate(-50%, -50%)',
            'pointer-events: none',
            'z-index: 2147483647',
            'transition: transform 0.08s ease-out',
        ].join(';')
        document.body.appendChild(cursor)

        const banner = document.createElement('div')
        banner.id = 'e2e-step-banner'
        banner.style.cssText = [
            'position: fixed',
            'left: 14px',
            'bottom: 14px',
            'max-width: 520px',
            'padding: 8px 14px',
            'border-radius: 8px',
            'background: rgba(15, 23, 42, 0.92)',
            'color: #ffffff',
            'font-family: system-ui, -apple-system, sans-serif',
            'font-size: 13px',
            'font-weight: 600',
            'letter-spacing: 0.1px',
            'box-shadow: 0 6px 18px rgba(15, 23, 42, 0.35)',
            'border: 1px solid rgba(255, 255, 255, 0.18)',
            'pointer-events: none',
            'z-index: 2147483647',
            'display: none',
        ].join(';')
        document.body.appendChild(banner)

        const moveCursor = (x, y) => {
            cursor.style.left = `${x}px`
            cursor.style.top = `${y}px`
        }

        window.addEventListener('mousemove', (e) => moveCursor(e.clientX, e.clientY), true)
        window.addEventListener('mousedown', (e) => {
            moveCursor(e.clientX, e.clientY)
            cursor.style.transform = 'translate(-50%, -50%) scale(0.78)'
            const ripple = document.createElement('div')
            ripple.style.cssText = [
                'position: fixed',
                `left: ${e.clientX}px`,
                `top: ${e.clientY}px`,
                'width: 22px',
                'height: 22px',
                'border-radius: 9999px',
                'border: 3px solid rgba(239, 68, 68, 0.95)',
                'pointer-events: none',
                'z-index: 2147483646',
                'animation: e2e-ripple 0.45s ease-out forwards',
            ].join(';')
            document.body.appendChild(ripple)
            setTimeout(() => ripple.remove(), 480)
        }, true)
        window.addEventListener('mouseup', () => {
            cursor.style.transform = 'translate(-50%, -50%) scale(1)'
        }, true)
    }

    const startOverlay = () => {
        installOverlay()
        if (document.body) {
            new MutationObserver(() => installOverlay()).observe(document.body, {
                childList: true,
                subtree: true,
            })
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', startOverlay, { once: true })
    } else {
        startOverlay()
    }
}

export async function attachDemoOverlay(page) {
    await page.addInitScript(OVERLAY_SCRIPT)
}

async function setBannerText(page, text) {
    await page.evaluate((msg) => {
        const banner = document.getElementById('e2e-step-banner')
        if (!banner) return
        if (!msg) {
            banner.style.display = 'none'
            return
        }
        banner.textContent = msg
        banner.style.display = 'block'
    }, text)
}

export async function showStep(page, text, pauseMs = 900) {
    await setBannerText(page, text)
    if (pauseMs > 0) {
        await page.waitForTimeout(pauseMs)
    }
}

export async function demoClick(page, locator, stepText, pauseAfterMs = 1000) {
    await setBannerText(page, stepText)
    await locator.waitFor({ state: 'visible', timeout: 15_000 })
    await locator.scrollIntoViewIfNeeded()
    const box = await locator.boundingBox()
    if (box) {
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 12 })
    }
    await locator.click()
    if (pauseAfterMs > 0) {
        await page.waitForTimeout(pauseAfterMs)
    }
}

export async function demoFill(page, locator, value, stepText, pauseAfterMs = 500) {
    await setBannerText(page, stepText)
    await locator.waitFor({ state: 'visible', timeout: 15_000 })
    await locator.scrollIntoViewIfNeeded()
    const box = await locator.boundingBox()
    if (box) {
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 10 })
    }
    await locator.click()
    await locator.fill('')
    if (value) {
        await locator.pressSequentially(value, { delay: 35 })
    }
    if (pauseAfterMs > 0) {
        await page.waitForTimeout(pauseAfterMs)
    }
}
