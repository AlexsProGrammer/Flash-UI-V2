/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

const STORAGE_KEY = 'flashui_gemini_key';

/**
 * Stands for the key of the server. The app never gets that key: requests with this
 * placeholder go to the proxy, which puts the real one in.
 */
export const PROXY_KEY = 'proxy';

let serverKey = false;

export const hasServerKey = (): boolean => serverKey;

/** Asks the server whether it has a key. Without an answer, it has none. */
export async function loadServerConfig(): Promise<void> {
    try {
        const response = await fetch('/config.json', { cache: 'no-store', signal: AbortSignal.timeout(3000) });
        serverKey = (await response.json()).serverKey === true;
    } catch {
        // A plain static host has no such file
    }
}

export const getStoredGeminiKey = (): string => {
    try {
        return (localStorage.getItem(STORAGE_KEY) || '').trim();
    } catch {
        return '';
    }
};

/** An empty key removes the saved one, so the server key applies again. */
export const storeGeminiKey = (key: string) => {
    if (key.trim()) localStorage.setItem(STORAGE_KEY, key.trim());
    else localStorage.removeItem(STORAGE_KEY);
};

/** A key saved in Settings wins over the server key. */
export const getGeminiApiKey = (): string => getStoredGeminiKey() || (serverKey ? PROXY_KEY : '');
