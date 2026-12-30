import { readFileSync } from 'node:fs';
import { version as viteVersion } from 'vite';
import { describe, expect, it } from 'vitest';
import config from '../../vite.config';

describe('the dev server', () => {
    it('only listens on this computer', () => {
        const resolved = typeof config === 'function' ? config({ command: 'serve', mode: 'test' }) : config;
        expect(resolved).toHaveProperty('server.host', '127.0.0.1');
        expect(readFileSync('docker-compose.yml', 'utf8')).toContain('"127.0.0.1:7654:3000"');
    });

    it('runs on a Vite version without the remote code execution bug', () => {
        const [major, minor, patch] = viteVersion.split('.').map(Number);
        expect(major * 1e6 + minor * 1e3 + patch).toBeGreaterThanOrEqual(6_004_006);
    });

    it('never puts the server key into the browser code', () => {
        expect(readFileSync('vite.config.ts', 'utf8')).not.toMatch(/\bdefine\s*:/);
    });
});
