/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useEffect } from 'react';
import { fontName } from '../../lib/ai/styles';
import { LayoutType, StyleSpec } from '../../types';
import { cn } from '../../utils';

/** Blocks of a page as [x, y, width, height] on a 48 x 32 field */
const SKETCHES: Record<LayoutType, number[][]> = {
    'editorial': [[2, 2, 44, 6], [2, 11, 13, 19], [18, 11, 13, 19], [34, 11, 12, 19]],
    'split': [[2, 2, 21, 28], [26, 6, 20, 5], [26, 14, 20, 3], [26, 20, 14, 3]],
    'poster': [[2, 2, 44, 19], [2, 24, 24, 2], [2, 28, 16, 2]],
    'index-list': [[2, 3, 44, 3], [2, 9, 44, 3], [2, 15, 44, 3], [2, 21, 44, 3], [2, 27, 44, 3]],
    'dense-tool': [[2, 2, 9, 28], [13, 2, 33, 4], [13, 8, 16, 10], [31, 8, 15, 10], [13, 20, 33, 10]],
    'horizontal': [[2, 8, 14, 18], [18, 8, 14, 18], [34, 8, 14, 18], [2, 2, 20, 3]],
    'single-column': [[14, 2, 20, 6], [14, 11, 20, 4], [14, 18, 20, 4], [14, 25, 20, 5]],
    'canvas': [[4, 4, 16, 11], [15, 11, 14, 14], [32, 3, 12, 9], [30, 20, 15, 9]],
    'document': [[10, 2, 28, 28], [13, 5, 16, 3], [13, 11, 22, 1], [13, 14, 22, 1], [13, 17, 18, 1]],
    'modular': [[2, 2, 27, 17], [31, 2, 15, 8], [31, 12, 15, 7], [2, 21, 13, 9], [17, 21, 29, 9]]
};

const loaded = new Set<string>();

/** Loads fonts from Google Fonts for the samples. A name that isn't there is ignored. */
function useFonts(...fonts: string[]) {
    // A string, so that the effect runs again only for other names
    const names = fonts.map(fontName).join('|');
    useEffect(() => {
        names.split('|').forEach(name => {
            if (!/^[a-z0-9 ]{1,60}$/i.test(name) || loaded.has(name)) return;
            loaded.add(name);
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = `https://fonts.googleapis.com/css2?family=${name.replace(/ /g, '+')}&display=swap`;
            document.head.append(link);
        });
    }, [names]);
}

/** A style at a glance: colours, fonts, layout and idea. */
export const StyleCard = ({ spec, selected, title, children }: {
    spec: StyleSpec;
    selected?: boolean;
    /** Replaces the name, e.g. with a field to rename it */
    title?: React.ReactNode;
    children?: React.ReactNode;
}) => {
    useFonts(spec.type.display, spec.type.body);
    const { bg, surface, text, accent, extra } = spec.colors;

    return (
        <div className={cn("rounded-xl border overflow-hidden flex flex-col bg-[#121214]", selected ? "border-indigo-500" : "border-white/10")}>
            <div className="p-3 flex items-start justify-between gap-2" style={{ backgroundColor: bg, color: text }}>
                <div className="min-w-0">
                    <div className="text-xl leading-tight truncate" style={{ fontFamily: `'${fontName(spec.type.display)}', serif` }}>
                        {fontName(spec.type.display)}
                    </div>
                    <div className="text-xs truncate" style={{ fontFamily: `'${fontName(spec.type.body)}', sans-serif` }}>
                        Body text in {fontName(spec.type.body)}
                    </div>
                </div>
                <svg viewBox="0 0 48 32" className="w-12 h-8 shrink-0" role="img" aria-label={`${spec.layout} layout`}>
                    {SKETCHES[spec.layout].map(([x, y, width, height], i) => (
                        <rect key={i} x={x} y={y} width={width} height={height} rx="1" style={{ fill: i === 0 ? accent : text }} opacity={i === 0 ? 1 : 0.35} />
                    ))}
                </svg>
            </div>
            <div className="p-3 flex-1 flex flex-col gap-2">
                <div className="flex gap-1.5">
                    {[bg, surface, text, accent, ...extra.slice(0, 3)].map((color, i) => (
                        <span key={i} title={color} className="w-3.5 h-3.5 rounded-full border border-white/20" style={{ backgroundColor: color }} />
                    ))}
                </div>
                {title ?? <div className="text-sm font-semibold truncate">{spec.name}</div>}
                <p className="text-xs text-white/60 leading-relaxed line-clamp-3 flex-1">{spec.concept}</p>
                {children}
            </div>
        </div>
    );
};
