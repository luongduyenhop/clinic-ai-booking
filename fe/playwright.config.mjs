import { defineConfig } from '@playwright/test'

export default defineConfig({
    testDir: './e2e',
    timeout: 45_000,
    retries: 0,
    workers: 1,
    reporter: [['list']],
    outputDir: './test-results',
    use: {
        baseURL: process.env.E2E_BASE_URL || 'http://localhost:5173',
        viewport: { width: 1366, height: 768 },
        headless: true,
        video: 'on',
        screenshot: 'only-on-failure',
    },
})
