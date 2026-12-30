import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    // Found up front, so that a fresh clone doesn't reload in the middle of a test
    optimizeDeps: {
        include: [
            '@google/genai', 'clsx', 'file-saver', 'idb-keyval', 'immer', 'jszip', 'lucide-react', 'react',
            'react-dom/client', 'react/jsx-dev-runtime', 'sonner', 'tailwind-merge', 'zod', 'zustand',
            'zustand/middleware',
        ],
    },
    test: {
        projects: [
            {
                // Checks of the build and server settings
                test: { name: 'node', environment: 'node', include: ['tests/unit/**/*.node.test.ts'] },
            },
            {
                // The app's code runs in a real browser: it relies on DOMParser, CSSOM and IndexedDB
                extends: true,
                test: {
                    name: 'browser',
                    include: ['tests/unit/**/*.test.{ts,tsx}'],
                    exclude: ['tests/unit/**/*.node.test.ts'],
                    browser: {
                        enabled: true,
                        headless: true,
                        screenshotFailures: false,
                        provider: playwright(),
                        instances: [{ browser: 'chromium' }],
                    },
                },
            },
        ],
    },
});
