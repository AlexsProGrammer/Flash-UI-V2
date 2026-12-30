/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React from 'react';
import { useProjectStore } from '../../store';
import { Variant } from '../../types';
import { hasUnsavedChanges } from '../../lib/history';
import { cn } from '../../utils';

function formatTime(timestamp: number): string {
    const date = new Date(timestamp);
    const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return date.toDateString() === new Date().toDateString()
        ? time
        : `${date.toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${time}`;
}

/** The steps of a variant, newest first. */
export const HistoryList = ({ projectId, variant }: { projectId: string; variant: Variant }) => {
    const restoreStep = useProjectStore(state => state.restoreStep);
    const busy = variant.status === 'generating' || variant.status === 'streaming';
    const unsaved = hasUnsavedChanges(variant);

    if (variant.history.length === 0) {
        return <p className="px-4 pt-2 text-xs text-white/60">No steps yet. Changes to this design are listed here.</p>;
    }

    return (
        <ol className="flex flex-col gap-1 px-2">
            {variant.history.map((step, index) => {
                const current = index === variant.historyIndex && !unsaved;
                return (
                    <li key={step.id} className={cn('flex items-center gap-2 p-2 rounded-md border', current ? 'bg-white/10 border-white/10' : 'border-transparent hover:bg-white/5')}>
                        <div className="flex-1 min-w-0">
                            <div className="text-xs text-white/80 truncate" title={step.description}>{step.description}</div>
                            <div className="text-[10px] text-white/60">{formatTime(step.timestamp)}</div>
                        </div>
                        {current ? (
                            <span className="text-[10px] text-white/60">Current</span>
                        ) : (
                            <button
                                onClick={() => restoreStep(projectId, variant.id, step.id)}
                                disabled={busy}
                                className="text-[10px] rounded px-2 py-0.5 border border-white/15 text-white/70 hover:text-white hover:bg-white/10 disabled:opacity-30"
                            >
                                Restore
                            </button>
                        )}
                    </li>
                );
            }).reverse()}
        </ol>
    );
};
