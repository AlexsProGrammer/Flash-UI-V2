/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useMemo, useState } from 'react';
import { Variant } from '../types';
import { buildPreview } from '../lib/preview/buildPreview';
import { useProjectStore } from '../store';
import { CardPreview } from './CardPreview';
import { GenerationProgress } from './GenerationProgress';
import { VariantError } from './VariantError';
import { variantName } from '../lib/ai/styles';
import { Layers } from 'lucide-react';

interface ArtifactCardProps {
    projectId: string;
    variant: Variant;
    onOpen: (variantId: string) => void;
    /** Where the design comes from, e.g. "Style from Harbor Coffee" */
    origin?: string;
    /** Forks behind this card. They show as a stack. */
    forkCount?: number;
    onShowFamily?: (variantId: string) => void;
}

const ArtifactCard = React.memo(({ 
    projectId,
    variant, 
    onOpen,
    origin,
    forkCount = 0,
    onShowFamily
}: ArtifactCardProps) => {
    const preview = useProjectStore(state => state.streams[variant.id]?.preview);

    const [hovered, setHovered] = useState(false);

    const isGenerating = variant.status === 'generating' || variant.status === 'streaming';

    // A cut-off reply can leave files but no page
    const failedEmpty = !!variant.error && !variant.currentFiles.some(f => f.name === 'index.html');

    const spec = variant.styleSpec;
    const styleLabel = variant.styleDirective || spec?.name;

    // While a request runs, the page it has written so far is shown
    const files = (isGenerating && preview) || variant.currentFiles;
    const srcDoc = useMemo(() => buildPreview(files ?? []), [files]);

    return (
        <div className="relative">
        {forkCount > 0 && (
            <>
                <div aria-hidden className="absolute inset-0 translate-x-3 -translate-y-3 rounded-xl border border-white/5 bg-[#0d0d0f]" />
                <div aria-hidden className="absolute inset-0 translate-x-1.5 -translate-y-1.5 rounded-xl border border-white/10 bg-[#111]" />
            </>
        )}
        <div 
            className={`relative bg-[#111] border border-white/5 rounded-xl overflow-hidden transition-all duration-300 hover:border-white/20 hover:-translate-y-1 hover:shadow-2xl flex flex-col h-[320px] group ${isGenerating ? 'ring-1 ring-indigo-500/50' : ''}`}
            onPointerEnter={() => setHovered(true)}
            onPointerLeave={() => setHovered(false)}
        >
            {/* The whole card opens the design. Other controls lie above it. */}
            <button
                type="button"
                onClick={() => onOpen(variant.id)}
                aria-label={`Open ${variantName(variant)} in the editor`}
                className="absolute inset-0 z-20 rounded-xl cursor-pointer focus-visible:!-outline-offset-2"
            />
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 bg-[#09090b] border-b border-white/5 shrink-0 gap-3">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                    {variant.name ? (
                        <span className="text-xs font-semibold text-white/90 truncate">
                            {variant.name}
                        </span>
                    ) : null}
                    
                    {styleLabel && (
                        <span className="text-[9px] font-mono text-white/60 bg-white/5 px-1.5 py-0.5 rounded uppercase tracking-wider truncate border border-white/5">
                            {styleLabel}
                        </span>
                    )}
                </div>
                
                {forkCount > 0 && (
                    <button
                        onClick={() => onShowFamily?.(variant.id)}
                        className="relative z-30 justify-center flex items-center gap-1 text-[10px] text-white/60 hover:text-white bg-white/5 hover:bg-white/15 rounded-full px-2 py-0.5 shrink-0"
                        title={`Show this design and its ${forkCount === 1 ? 'fork' : `${forkCount} forks`}`}
                        aria-label={`Show family, ${forkCount === 1 ? '1 fork' : `${forkCount} forks`}`}
                    >
                        <Layers size={11} /> {forkCount}
                    </button>
                )}
                {isGenerating && (
                    <div className="flex items-center gap-2 text-[9px] text-indigo-400 font-bold uppercase tracking-widest animate-pulse shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-indigo-400" />
                        Generating
                    </div>
                )}
            </div>
            {origin && (
                <div className="px-4 py-1 text-[10px] text-white/60 bg-[#09090b] border-b border-white/5 truncate shrink-0" title={origin}>{origin}</div>
            )}

            {/* Content */}
            <div className="flex-1 relative bg-white w-full h-full">
                {isGenerating && (
                    <GenerationProgress projectId={projectId} variantId={variant.id} compact>
                        {spec && (
                            <div className="mb-3 space-y-2">
                                <p className="text-xs text-white/70 leading-relaxed">{spec.concept}</p>
                                <div className="flex gap-1.5">
                                    {[spec.colors.bg, spec.colors.surface, spec.colors.text, spec.colors.accent, ...spec.colors.extra.slice(0, 3)].map((color, i) => (
                                        <span key={i} title={color} className="w-4 h-4 rounded-full border border-white/20" style={{ backgroundColor: color }} />
                                    ))}
                                </div>
                            </div>
                        )}
                    </GenerationProgress>
                )}

                {failedEmpty ? (
                    <VariantError projectId={projectId} variant={variant} />
                ) : (
                    <>
                        <CardPreview srcDoc={srcDoc} title={`Preview of ${variantName(variant)}`} animate={hovered} />
                
                        {/* Hover Overlay */}
                        <div aria-hidden className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity flex items-center justify-center backdrop-blur-[1px]">
                            <span className="bg-white text-black px-4 py-2 rounded-full font-medium text-sm transform scale-90 group-hover:scale-100 transition-transform">
                                Open Editor
                            </span>
                        </div>

                        {variant.error && (
                            <div className="absolute inset-x-2 bottom-2 z-30">
                                <VariantError projectId={projectId} variant={variant} banner />
                            </div>
                        )}
                    </>
                )}
            </div>
        </div>
        </div>
    );
});

export default ArtifactCard;