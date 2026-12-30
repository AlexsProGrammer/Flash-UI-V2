import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
    testDir: 'tests/e2e',
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 1 : 0,
    reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
    use: { baseURL: `http://127.0.0.1:${PORT}`, trace: 'retain-on-failure' },
    projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
    webServer: {
        command: `pnpm exec vite build && pnpm exec vite preview --port ${PORT} --strictPort`,
        url: `http://127.0.0.1:${PORT}`,
        timeout: 180_000,
        // Without a server key, so a key in `.env` is never used and requests go to the faked Google
        env: { GEMINI_API_KEY: '' },
    },
});
