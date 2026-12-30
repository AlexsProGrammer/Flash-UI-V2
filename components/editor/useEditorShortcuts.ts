/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import { useEffect } from 'react';
import { useProjectStore } from '../../store';
import { ShortcutAction } from '../../lib/preview/bridge';
import { showSuccess } from '../../utils/toastNotifications';

/** Fields and the code editor keep their own undo */
const OWN_UNDO = 'input:not([type="range"]):not([type="color"]), textarea, select, [contenteditable="true"], .monaco-editor';

/** Undo, redo or save a step of the design that is open in the editor. */
export function runShortcut(action: ShortcutAction) {
    const store = useProjectStore.getState();
    const project = store.activeProjectId ? store.projects[store.activeProjectId] : null;
    const variant = project?.activeVariantId ? project.variants[project.activeVariantId] : null;
    if (!project || !variant || document.querySelector('dialog[open]')) return;
    if (variant.status === 'generating' || variant.status === 'streaming') return;

    if (action === 'save') {
        store.saveByHand(project.id, variant.id);
        showSuccess('Saved as a step in History');
    }
    else store[action](project.id, variant.id);
}

export function useEditorShortcuts() {
    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
            const key = e.key.toLowerCase();
            let action: ShortcutAction;
            if (key === 's') action = 'save';
            else if (key === 'z' && !(e.target as Element).closest?.(OWN_UNDO)) action = e.shiftKey ? 'redo' : 'undo';
            else return;
            // Also keeps the browser's save dialog closed
            e.preventDefault();
            runShortcut(action);
        };
        // Capture, because the code editor stops some keys from bubbling up
        window.addEventListener('keydown', onKeyDown, true);
        return () => window.removeEventListener('keydown', onKeyDown, true);
    }, []);
}
