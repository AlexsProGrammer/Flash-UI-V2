/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React from 'react';
import { Redo2, Undo2 } from 'lucide-react';
import { useProjectStore } from '../../store';
import { useShallow } from 'zustand/react/shallow';
import { canRedo, previousStep } from '../../lib/history';
import { Variant } from '../../types';

const BUTTON = 'p-2 rounded text-white/60 hover:bg-white/5 hover:text-white transition-all disabled:opacity-30 disabled:pointer-events-none';

export const HistoryControls = ({ projectId, variant }: { projectId: string; variant: Variant }) => {
    const { undo, redo } = useProjectStore(
        useShallow(s => ({
            undo: s.undo,
            redo: s.redo,
        }))
    );
    const busy = variant.status === 'generating' || variant.status === 'streaming';

    return (
        <div className="flex items-center gap-1">
            <button onClick={() => undo(projectId, variant.id)} disabled={busy || !previousStep(variant)} className={BUTTON} title="Undo (Ctrl+Z)" aria-label="Undo">
                <Undo2 size={16} />
            </button>
            <button onClick={() => redo(projectId, variant.id)} disabled={busy || !canRedo(variant)} className={BUTTON} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
                <Redo2 size={16} />
            </button>
        </div>
    );
};
