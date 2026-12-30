/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useEffect, useRef, useState } from 'react';
import { useProjectStore } from '../../store';
import { SavedStyle, StyleSpec } from '../../types';
import { generateId } from '../../utils';
import { showSuccess } from '../../utils/toastNotifications';
import { Dialog } from '../ui/Dialog';
import { StyleCard } from './StyleCard';

const FIELD = "w-full bg-black/30 border border-white/10 rounded px-3 py-2 text-xs text-white outline-none focus:border-indigo-500/50";
const LABEL = "block text-[10px] uppercase font-bold text-white/60 mb-1";

/** Gets a style, and lets the user check and rename it before it is saved. */
export const SaveStyleDialog = ({ load, origin, onClose }: {
    /** Resolves to nothing if it failed, which closes the dialog */
    load: (signal: AbortSignal) => Promise<StyleSpec | undefined>;
    origin?: SavedStyle['origin'];
    onClose: () => void;
}) => {
    const [spec, setSpec] = useState<StyleSpec>();
    const loadedRef = useRef<StyleSpec>(undefined);
    const loadRef = useRef(load);
    const closeRef = useRef(onClose);
    closeRef.current = onClose;

    useEffect(() => {
        const controller = new AbortController();
        loadRef.current(controller.signal).then(result => {
            if (controller.signal.aborted) return;
            if (result) setSpec(loadedRef.current = result);
            else closeRef.current();
        });
        return () => controller.abort();
    }, []);

    const change = (changes: Partial<StyleSpec>) => setSpec(current => current && { ...current, ...changes });

    const save = (e: React.FormEvent) => {
        e.preventDefault();
        if (!spec?.name.trim()) return;
        useProjectStore.getState().addStyles([
            { id: generateId(), spec: { ...spec, name: spec.name.trim() }, createdAt: Date.now(), origin }
        ]);
        showSuccess(`Saved "${spec.name.trim()}" to My styles`);
        onClose();
    };

    return (
        <Dialog title="Save style" onClose={onClose} dirty={!!spec && (['name', 'concept', 'signature'] as const).some(key => spec[key] !== loadedRef.current?.[key])}>
            {spec ? (
                <form onSubmit={save} className="space-y-4">
                    <StyleCard spec={spec} />
                    <label className="block">
                        <span className={LABEL}>Name</span>
                        <input autoFocus data-autofocus value={spec.name} onChange={e => change({ name: e.target.value })} className={FIELD} />
                    </label>
                    <p className="text-xs text-white/60">Remove anything about this page's topic, so the style fits other pages.</p>
                    <label className="block">
                        <span className={LABEL}>Concept</span>
                        <textarea value={spec.concept} onChange={e => change({ concept: e.target.value })} rows={2} className={FIELD} />
                    </label>
                    <label className="block">
                        <span className={LABEL}>Signature detail</span>
                        <textarea value={spec.signature} onChange={e => change({ signature: e.target.value })} rows={2} className={FIELD} />
                    </label>
                    <div className="flex justify-end gap-2">
                        <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-white/60 hover:text-white">Cancel</button>
                        <button disabled={!spec.name.trim()} className="bg-white text-black px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-200 disabled:opacity-50">Save style</button>
                    </div>
                </form>
            ) : (
                <div role="status" className="py-10 flex flex-col items-center gap-4 text-sm text-white/60">
                    <span className="animate-pulse">Reading the style...</span>
                    <button onClick={onClose} className="px-3 py-1.5 rounded border border-white/10 text-xs hover:text-white">Cancel</button>
                </div>
            )}
        </Dialog>
    );
};
