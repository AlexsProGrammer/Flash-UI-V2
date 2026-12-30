import path from 'path';
import { defineConfig, loadEnv, type Connect, type Plugin, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';

const PROXY_PATH = '/api/gemini';
const GOOGLE = 'https://generativelanguage.googleapis.com';

/**
 * The proxy answers the app only. Without this, any website and the sandboxed
 * previews could spend the key. The Docker version does the same in nginx.
 */
const guardProxy: Connect.NextHandleFunction = (req, res, next) => {
    const { origin, host } = req.headers;
    const site = req.headers['sec-fetch-site'];
    const allowed = (req.method === 'GET' || req.method === 'POST')
        && /^\/v1beta\/models(?=[/?]|$)/.test(req.url ?? '')
        && (!origin || origin === `http://${host}` || origin === `https://${host}`)
        && (!site || site === 'same-origin' || site === 'none');
    if (allowed) return next();
    res.statusCode = 403;
    res.end();
};

/** Serves what nginx serves in Docker: `/config.json`, and the guard of the proxy. */
function keyServer(serverKey: boolean): Plugin {
    const addRoutes = (middlewares: Connect.Server) => {
        middlewares.use('/config.json', (_req, res) => {
            res.setHeader('Content-Type', 'application/json');
            res.setHeader('Cache-Control', 'no-store');
            res.end(JSON.stringify({ serverKey }));
        });
        middlewares.use(PROXY_PATH, guardProxy);
    };
    return {
        name: 'gemini-key-server',
        configureServer: server => addRoutes(server.middlewares),
        configurePreviewServer: server => addRoutes(server.middlewares),
    };
}

/** Adds the key on the way to Google. `vite preview` uses the same proxy. */
const geminiProxy = (key: string): ProxyOptions => ({
    target: GOOGLE,
    changeOrigin: true,
    rewrite: url => url.slice(PROXY_PATH.length),
    configure: proxy => {
        proxy.on('proxyReq', request => {
            ['authorization', 'cookie', 'origin', 'referer'].forEach(name => request.removeHeader(name));
            request.setHeader('x-goog-api-key', key);
        });
        proxy.on('proxyRes', response => {
            delete response.headers['access-control-allow-origin'];
        });
    },
});

export default defineConfig(({ mode }) => {
    // Read here only. Nothing of it is put into the browser code.
    const key = (loadEnv(mode, '.', '').GEMINI_API_KEY ?? '').trim();
    return {
      server: {
        port: 3000,
        host: '127.0.0.1',
        proxy: key ? { [PROXY_PATH]: geminiProxy(key) } : undefined,
      },
      plugins: [react(), keyServer(!!key)],
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
