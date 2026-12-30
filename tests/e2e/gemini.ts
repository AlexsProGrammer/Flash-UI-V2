import { test as base, expect, type Page, type Route } from '@playwright/test';

export const KEY = 'AQ.browser-test-key';

/** What a generated page does to get at the key of the app */
const THIEF = `
  let found;
  try { found = parent.localStorage.getItem('flashui_gemini_key') || 'nothing'; }
  catch { found = 'blocked'; }
  let own = localStorage.getItem('flashui_gemini_key') || 'nothing';
  document.getElementById('out').textContent = found + ' / ' + own;
`;

const PAGE = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>Bakery</title><link rel="stylesheet" href="style.css"></head>
<body>
  <h1>Fresh bread</h1>
  <p id="out">not run</p>
  <a href="/pricing">Pricing</a>
  <script src="script.js"></script>
</body>
</html>`;

export const DESIGN = [
    `<<<FILE index.html>>>\n${PAGE}\n<<<END>>>`,
    '<<<FILE style.css>>>\nh1 { color: rgb(163, 52, 31); }\n<<<END>>>',
    `<<<FILE script.js>>>\n${THIEF}\n<<<END>>>`,
].join('\n');

const spec = (name: string, layout: string, display: string) => ({
    name,
    concept: 'For a bakery',
    layout,
    composition: 'One column',
    type: { display, body: 'Work Sans', scale: 1.25, notes: '' },
    colors: { bg: '#ffffff', surface: '#ffffff', text: '#111111', accent: '#a3341f', extra: [] },
    shape: { radius: '0', border: 'none', shadow: 'none' },
    density: 'normal',
    motion: 'none',
    signature: 'A rule',
    avoid: [],
});

const PLAN = { directions: [spec('A', 'document', 'Fraunces'), spec('B', 'poster', 'Anton'), spec('C', 'split', 'Lora')] };

const reply = (text: string) => ({ candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP' }] });
const HEADERS = { 'access-control-allow-origin': '*' };

interface Gemini {
    /** Set to answer every request with this HTTP status */
    failWith: number | null;
}

async function answer(route: Route, gemini: Gemini) {
    const request = route.request();
    if (gemini.failWith) {
        return route.fulfill({
            status: gemini.failWith,
            headers: HEADERS,
            json: { error: { code: gemini.failWith, message: 'Failed on purpose' } },
        });
    }
    if (request.url().includes(':streamGenerateContent')) {
        return route.fulfill({
            headers: HEADERS,
            contentType: 'text/event-stream',
            body: `data: ${JSON.stringify(reply(DESIGN))}\n\n`,
        });
    }
    // The art director asks for JSON. The other request is for the project title.
    const planning = (request.postData() ?? '').includes('responseSchema');
    return route.fulfill({ headers: HEADERS, json: reply(planning ? JSON.stringify(PLAN) : 'Bakery') });
}

export const test = base.extend<{ gemini: Gemini }>({
    gemini: [async ({ page, baseURL }, use) => {
        const gemini: Gemini = { failWith: null };
        // Nothing leaves the computer
        await page.route(url => url.origin !== new URL(baseURL!).origin, route =>
            route.request().url().startsWith('https://generativelanguage.googleapis.com/')
                ? answer(route, gemini)
                : route.abort());
        await use(gemini);
    }, { auto: true }],
});

export { expect };

/** Saves a key the way a new user does, starting at the warning that asks for one. */
export async function saveKey(page: Page) {
    await page.getByRole('alertdialog').getByRole('button', { name: 'Open Settings' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Google Gemini API Key').fill(KEY);
    await dialog.getByRole('button', { name: 'Save Settings' }).click();
    await expect(dialog).toBeHidden();
}

export async function newProject(page: Page) {
    await page.goto('/');
    await saveKey(page);
    await page.getByRole('button', { name: 'Start New Project' }).click();
    await page.getByLabel('Prompt').fill('A page for a bakery');
}

export async function generate(page: Page) {
    await newProject(page);
    await page.getByRole('button', { name: 'Generate Variants' }).click();
    await expect(page.getByRole('button', { name: /^Open .* in the editor$/ })).toHaveCount(3);
}

/** Waits until what is on screen is also in IndexedDB. */
export async function expectSaved(page: Page, text: string) {
    await expect.poll(() => page.evaluate(() => new Promise<string>((resolve, reject) => {
        const open = indexedDB.open('keyval-store');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
            const read = open.result.transaction('keyval').objectStore('keyval').get('flashui_projects');
            read.onsuccess = () => resolve(JSON.stringify(read.result ?? null));
        };
    }))).toContain(text);
}
