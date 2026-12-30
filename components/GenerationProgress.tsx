/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useEffect, useRef, useState } from 'react';
import { cancelVariant } from '../lib/ai/jobs';
import { useProjectStore } from '../store';
import { cn } from '../utils';

const formatTime = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** Seconds since `start`, updated once a second. */
function useElapsed(start: number | undefined): number {
    const [now, setNow] = useState(Date.now);
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, []);
    return start ? Math.max(0, Math.floor((now - start) / 1000)) : 0;
}

interface GenerationProgressProps {
    projectId: string;
    variantId: string;
    /** The smaller version on a dashboard card */
    compact?: boolean;
    /** Shown above the code */
    children?: React.ReactNode;
}

/**
 * The step, time and code of a running request. It covers its parent until there
 * is a page to show, then it is a small bar on top of the page.
 */
export const GenerationProgress = ({ projectId, variantId, compact, children }: GenerationProgressProps) => {
    const stream = useProjectStore(state => state.streams[variantId]);
    const elapsed = useElapsed(stream?.startedAt);
    const codeRef = useRef<HTMLPreElement>(null);
    const hasPage = !!stream?.preview;

    useEffect(() => {
        if (codeRef.current) codeRef.current.scrollTop = codeRef.current.scrollHeight;
    }, [stream?.code, hasPage]);

    const header = (
        <div className={cn('text-indigo-400 font-mono flex items-center gap-2', compact ? 'text-xs' : 'text-sm')}>
            {/* The bar on a card has no room for the dot */}
            {!(compact && hasPage) && <span className="w-2 h-2 rounded-full bg-indigo-500 animate-ping shrink-0" />}
            <span role="status" className="truncate">{stream?.step}</span>
            <span className="text-white/60 tabular-nums shrink-0">{formatTime(elapsed)}</span>
            <button
                onClick={e => { e.stopPropagation(); cancelVariant(projectId, variantId); }}
                className="pointer-events-auto relative z-30 ml-auto font-sans text-xs text-white/60 hover:text-white border border-white/10 hover:border-white/30 rounded px-2 py-0.5 shrink-0"
            >
                Cancel
            </button>
        </div>
    );

    if (hasPage) {
        return (
            <div className={cn('absolute bottom-3 left-3 right-3 z-30 bg-[#09090b]/95 border border-white/10 rounded-lg px-3 py-2 shadow-xl', compact && 'pointer-events-none')}>
                {header}
            </div>
        );
    }

    return (
        <div className={cn('absolute inset-0 z-30 bg-[#09090b] overflow-hidden flex flex-col', compact ? 'p-4 pointer-events-none' : 'p-6')}>
            <div className="mb-3">{header}</div>
            {children}
            <pre ref={codeRef} className={cn('min-h-0 font-mono text-green-400/80 overflow-hidden whitespace-pre-wrap break-all opacity-80 mask-image-b', compact ? 'text-[10px]' : 'text-xs')}>
                {stream?.code}
            </pre>
        </div>
    );
};
