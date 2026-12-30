/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Saving in IndexedDB. Writes happen at most once per second.
*/

import { del, get, set } from 'idb-keyval';
import { toast } from 'sonner';
import { create } from 'zustand';
import type { PersistStorage, StorageValue } from 'zustand/middleware';
import type { Project, SavedStyle } from '../types';
import { showError } from '../utils/toastNotifications';

export const STORAGE_NAME = 'flashui_projects';
const WRITE_INTERVAL = 1000;
const TOAST_ID = 'save-failed';

export interface SavedState {
    projects: Record<string, Project>;
    activeProjectId: string | null;
    /** The style library. Missing in data saved before 0.0.15. */
    styles?: Record<string, SavedStyle>;
}

export const useStorageStatus = create<{
    /** Saved data has been read, or reading it failed */
    loaded: boolean;
    save: 'saved' | 'saving' | 'failed';
}>(() => ({ loaded: false, save: 'saved' }));

// Off until the saved data has been read, so it can't be overwritten with nothing
let writable = false;
let latest: SavedState | undefined;
let pending: { name: string; value: StorageValue<SavedState> } | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let lastWrite = 0;
let queue = Promise.resolve();

function flush() {
    clearTimeout(timer);
    timer = undefined;
    if (!pending) return;

    const write = pending;
    pending = undefined;
    lastWrite = Date.now();
    queue = queue.then(async () => {
        try {
            await set(write.name, write.value);
            toast.dismiss(TOAST_ID);
            if (!pending) useStorageStatus.setState({ save: 'saved' });
        } catch (e) {
            console.error('Saving failed', e);
            // Tried again with the next change, or when the page is hidden
            pending ??= write;
            if (useStorageStatus.getState().save !== 'failed') {
                const full = e instanceof DOMException && e.name === 'QuotaExceededError';
                showError(
                    full ? '✕ Your changes are not saved: browser storage is full.' : '✕ Your changes could not be saved.',
                    'Export your projects so you don\'t lose them.',
                    { id: TOAST_ID, duration: Infinity }
                );
            }
            useStorageStatus.setState({ save: 'failed' });
        }
    });
}

export const projectStorage: PersistStorage<SavedState> = {
    getItem: async name => (await get<StorageValue<SavedState>>(name)) ?? null,
    setItem: (name, value) => {
        if (!writable) return;
        // Most store changes, like opening a dialog, don't touch the saved data
        const { projects, activeProjectId, styles } = value.state;
        if (latest?.projects === projects && latest.activeProjectId === activeProjectId && latest.styles === styles) return;
        latest = value.state;

        pending = { name, value };
        if (useStorageStatus.getState().save === 'saved') useStorageStatus.setState({ save: 'saving' });
        timer ??= setTimeout(flush, Math.max(0, lastWrite + WRITE_INTERVAL - Date.now()));
    },
    removeItem: name => del(name)
};

/** Called once the saved data has been read. With an error, nothing is written. */
export function finishLoading(error?: unknown) {
    if (error) {
        console.error('Could not read saved projects', error);
        useStorageStatus.setState({ save: 'failed' });
        showError(
            '✕ Your saved projects could not be read.',
            'Nothing is saved in this session, so they are not overwritten. Reload to try again.',
            { duration: Infinity }
        );
    } else {
        writable = true;
    }
    useStorageStatus.setState({ loaded: true });
}

document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
});
window.addEventListener('pagehide', flush);

/** Calls `onFound` while another tab of the app is open. Returns a function that stops. */
export function watchOtherTabs(onFound: () => void): () => void {
    const channel = new BroadcastChannel('flashui_tabs');
    channel.onmessage = event => {
        if (event.data === 'hello') channel.postMessage('here');
        onFound();
    };
    channel.postMessage('hello');
    return () => channel.close();
}
