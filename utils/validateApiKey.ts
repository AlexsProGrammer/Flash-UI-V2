/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

const STORAGE_KEY = 'flashui_gemini_key';

export const getEnvGeminiKey = (): string => {
    try {
        // @ts-ignore
        return (process.env.GEMINI_API_KEY || '').trim();
    } catch {
        return '';
    }
};

export const getStoredGeminiKey = (): string => {
    try {
        return (localStorage.getItem(STORAGE_KEY) || '').trim();
    } catch {
        return '';
    }
};

/** An empty key removes the saved one, so the env key applies again. */
export const storeGeminiKey = (key: string) => {
    if (key.trim()) localStorage.setItem(STORAGE_KEY, key.trim());
    else localStorage.removeItem(STORAGE_KEY);
};

/** A key saved in Settings wins over the env key. */
export const getGeminiApiKey = (): string => getStoredGeminiKey() || getEnvGeminiKey();
