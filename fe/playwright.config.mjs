import { defineConfig } from '@playwright/test'

export default defineConfig({
    testDir: './e2e',
    timeout: 90_000,
    retries: 0,
    workers: 1,
    reporter: [['list']],
    outputDir: './test-results',
    use: {
        baseURL: process.env.E2E_BASE_URL || 'http://localhost:5173',
        viewport: { width: 1280, height: 720 },
        headless: true,
        channel: process.env.E2E_BROWSER_CHANNEL || undefined,
        launchOptions: {
            slowMo: Number(process.env.E2E_SLOW_MO ?? 350),
        },
        video: {
            mode: process.env.E2E_VIDEO || 'on',
            size: { width: 1280, height: 720 },
        },
        screenshot: 'only-on-failure',
    },
})
