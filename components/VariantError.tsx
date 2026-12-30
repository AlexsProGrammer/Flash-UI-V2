/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { useProjectStore } from '../store';
import { useShallow } from 'zustand/react/shallow';
import { Variant } from '../types';
import { canRetry, retryVariant } from '../lib/ai/jobs';
import { cn } from '../utils';
import { showUndo } from '../utils/toastNotifications';

interface VariantErrorProps {
    projectId: string;
    variant: Variant;
    /** Shown on top of a design that still works, instead of in its place */
    banner?: boolean;
}

const BUTTON = 'text-xs rounded px-2.5 py-1 border border-white/15 text-white/80 hover:text-white hover:bg-white/10 transition-colors';

export const VariantError = ({ projectId, variant, banner }: VariantErrorProps) => {
    const { settings, toggleSettingsModal, deleteVariant, setVariantError } = useProjectStore(
        useShallow(s => ({
            settings: s.settings,
            toggleSettingsModal: s.toggleSettingsModal,
            deleteVariant: s.deleteVariant,
            setVariantError: s.setVariantError,
        }))
    );
    const error = variant.error;
    if (!error) return null;

    const otherModels = Object.entries(settings.models).filter(([id]) => id !== variant.settings.model);

    return (
        <div
            className={cn(
                'flex items-center gap-3 text-center',
                banner
                    ? 'flex-wrap justify-center bg-[#18181b]/95 border border-amber-500/30 rounded-lg px-3 py-2 shadow-xl'
                    // Clicks next to the buttons pass through, so that a card can be opened
                    : 'w-full h-full flex-col justify-center bg-[#09090b] p-4 pointer-events-none [&_button]:pointer-events-auto [&_button]:relative [&_button]:z-30 [&_select]:pointer-events-auto [&_select]:relative [&_select]:z-30'
            )}
            // Inside a dashboard card, a click would otherwise open the editor
            onClick={banner ? e => e.stopPropagation() : undefined}
        >
            <AlertTriangle size={banner ? 14 : 24} className="text-amber-400 shrink-0" />
            <p className="text-xs text-amber-200">{error.message}</p>

            <div className="flex flex-wrap items-center justify-center gap-2" onClick={e => e.stopPropagation()}>
                {!!variant.pendingRequest?.done?.length && canRetry(projectId, variant.id) && (
                    <button className={BUTTON} onClick={() => retryVariant(projectId, variant.id, { resume: true })}>Continue</button>
                )}
                {canRetry(projectId, variant.id) && (
                    <button className={BUTTON} onClick={() => retryVariant(projectId, variant.id)}>Retry</button>
                )}
                {error.kind === 'key' && (
                    <button className={BUTTON} onClick={() => toggleSettingsModal(true)}>Open settings</button>
                )}
                {error.kind === 'model' && (otherModels.length > 0 ? (
                    <select
                        value=""
                        aria-label="Change model"
                        onChange={e => retryVariant(projectId, variant.id, { model: e.target.value })}
                        className={cn(BUTTON, 'bg-[#18181b]')}
                    >
                        <option value="" disabled>Change model</option>
                        {otherModels.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                    </select>
                ) : (
                    <button className={BUTTON} onClick={() => toggleSettingsModal(true)}>Change model</button>
                ))}
                {error.kind === 'cut-off' && canRetry(projectId, variant.id) && (
                    <button className={BUTTON} onClick={() => retryVariant(projectId, variant.id, { simpler: true })}>
                        Try a simpler version
                    </button>
                )}
                {/* A working design is never removed from here, only the message */}
                {banner ? (
                    <button className={BUTTON} onClick={() => setVariantError(projectId, variant.id, undefined)}>Dismiss</button>
                ) : (
                    <button className={BUTTON} onClick={() => {
                        const undo = deleteVariant(projectId, variant.id);
                        if (undo) showUndo('Design removed', undo);
                    }}>Remove</button>
                )}
            </div>
        </div>
    );
};
