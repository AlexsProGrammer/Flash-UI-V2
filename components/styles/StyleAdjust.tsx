/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Changes a design's look through its CSS variables, without the AI.
*/

import React, { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { MAKE_ADJUSTABLE_INSTRUCTION } from '../../lib/ai/prompts';
import { startRevision } from '../../lib/ai/jobs';
import {
    FONT_PAIRS, Rgb, adjustContrast, contrastRatio, formatColor, parseColor, readVariables,
    rotateHue, scaleLength, setFontPair, setVariables, toPixels
} from '../../lib/editor/tokens';
import { fontName } from '../../lib/ai/styles';
import { useProjectStore } from '../../store';
import { FileAsset, Variant } from '../../types';
import { applyToVariant } from '../editor/applyToVariant';

const STANDARD = ['--bg', '--surface', '--text', '--accent', '--radius', '--space', '--text-size', '--font-display', '--font-body'];

/** Lets the browser read colours such as `tomato` or `hsl()` */
function resolveColor(value: string): Rgb | null {
    if (!CSS.supports('color', value) || /var\(|currentcolor|transparent/.test(value)) return null;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    context.fillStyle = value;
    context.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
    return { r, g, b, a: a / 255 };
}

const color = (value: string | undefined) => value ? parseColor(value, resolveColor) : null;

interface SliderProps {
    label: string;
    min: number;
    max: number;
    step: number;
    /** Where the slider rests */
    start: number;
    format: (value: number) => string;
    onChange: (value: number) => void;
    onCommit: (value: number) => void;
}

/** Shows its value while it is moved and reports it once when it is released. */
const Slider = ({ label, min, max, step, start, format, onChange, onCommit }: SliderProps) => {
    const [moved, setMoved] = useState<number>();
    const value = moved ?? start;
    const commit = () => {
        if (moved === undefined) return;
        setMoved(undefined);
        onCommit(moved);
    };

    return (
        <label className="block">
            <span className="flex justify-between text-[10px] uppercase font-bold text-white/40 mb-1">
                {label} <span className="font-mono normal-case">{format(value)}</span>
            </span>
            <input
                type="range"
                min={min}
                max={max}
                step={step}
                value={value}
                onChange={e => { setMoved(+e.target.value); onChange(+e.target.value); }}
                onPointerUp={commit}
                onKeyUp={commit}
                onBlur={commit}
                className="w-full accent-indigo-500"
            />
        </label>
    );
};

export const StyleAdjust = ({ projectId, variant }: { projectId: string; variant: Variant }) => {
    const preview = useProjectStore(state => state.variablePreviews[variant.id]);
    const { setVariablePreview } = useProjectStore.getState();
    const variables = useMemo(() => readVariables(variant.currentFiles), [variant.currentFiles]);
    const colors = useMemo(() => Object.entries(variables).flatMap(([name, value]) => {
        const parsed = color(value);
        return parsed ? [{ name, color: parsed }] : [];
    }), [variables]);

    const busy = variant.status === 'generating' || variant.status === 'streaming';
    if (busy) return <p className="px-4 py-6 text-xs text-white/40">The style can be adjusted once the design is finished.</p>;
    if (variant.currentFiles.length === 0) return <p className="px-4 py-6 text-xs text-white/40">There is nothing to adjust yet.</p>;

    const commit = (label: string, change: (files: FileAsset[]) => FileAsset[]) => {
        applyToVariant(projectId, variant.id, change, `Adjust: ${label}`);
        setVariablePreview(variant.id, undefined);
    };

    /** A slider that turns its value into new values of variables */
    const slider = (
        label: string,
        range: Pick<SliderProps, 'min' | 'max' | 'step' | 'start' | 'format'>,
        values: (value: number) => Record<string, string>
    ) => (
        <Slider
            key={`${variant.id}-${label}`}
            label={label}
            {...range}
            onChange={value => setVariablePreview(variant.id, values(value))}
            onCommit={value => {
                if (value === range.start) setVariablePreview(variant.id, undefined);
                else commit(label, files => setVariables(files, values(value)));
            }}
        />
    );

    const percent = (value: number) => `${Math.round(value * 100)} %`;
    const factor = { min: 0.5, max: 1.75, step: 0.05, start: 1, format: percent };

    const bg = color(variables['--bg']);
    const text = color(variables['--text']);
    const space = variables['--space'];
    const radius = variables['--radius'];
    const radiusPx = radius === undefined ? null : toPixels(radius);
    const size = variables['--text-size'];
    const display = variables['--font-display'];
    const body = variables['--font-body'];

    // Also checks what a slider shows right now
    const seen = (name: string) => color(preview?.[name] ?? variables[name]);
    const textNow = seen('--text');
    const lowContrast = textNow ? ['--bg', '--surface'].flatMap(name => {
        const behind = seen(name);
        const ratio = behind && contrastRatio(textNow, behind);
        return ratio && ratio < 4.5 ? [`${ratio.toFixed(1)}:1 on ${name}`] : [];
    }) : [];

    const missing = STANDARD.some(name => !(name in variables));

    return (
        <div className="px-4 py-2 space-y-4">
            {colors.some(c => new Set([c.color.r, c.color.g, c.color.b]).size > 1) && slider(
                'Hue',
                { min: -180, max: 180, step: 5, start: 0, format: value => `${value}°` },
                degrees => Object.fromEntries(colors.map(c => [c.name, degrees ? formatColor(rotateHue(c.color, degrees)) : variables[c.name]]))
            )}
            {bg && text && slider(
                'Contrast',
                { min: 0.4, max: 1.6, step: 0.05, start: 1, format: percent },
                value => ({ '--text': formatColor(adjustContrast(text, bg, value)) })
            )}
            {lowContrast.length > 0 && (
                <p role="status" className="flex gap-2 text-xs text-amber-300">
                    <AlertTriangle size={14} className="shrink-0" />
                    Text is hard to read ({lowContrast.join(', ')}). It should be at least 4.5:1.
                </p>
            )}
            {space !== undefined && slider('Density', { ...factor, format: value => `${percent(value)} space` }, value => ({ '--space': scaleLength(space, value) }))}
            {radius !== undefined && (radiusPx !== null && radiusPx <= 40
                ? slider('Corner radius', { min: 0, max: 40, step: 1, start: radiusPx, format: value => `${value} px` }, value => ({ '--radius': `${value}px` }))
                : slider('Corner radius', factor, value => ({ '--radius': scaleLength(radius, value) })))}
            {size !== undefined && slider('Type size', { min: 0.8, max: 1.3, step: 0.025, start: 1, format: percent }, value => ({ '--text-size': scaleLength(size, value) }))}
            {(display !== undefined || body !== undefined) && (
                <label className="block">
                    <span className="block text-[10px] uppercase font-bold text-white/40 mb-1">Font pair</span>
                    <select
                        value=""
                        onChange={e => {
                            const pair = FONT_PAIRS[+e.target.value];
                            commit('Fonts', files => setFontPair(files, pair));
                        }}
                        className="w-full bg-black/30 border border-white/10 rounded px-2 py-1.5 text-xs text-white outline-none"
                    >
                        <option value="" disabled>
                            {[display, body].filter(Boolean).map(font => fontName(font!)).join(' / ')}
                        </option>
                        {FONT_PAIRS.map((pair, i) => <option key={pair.display} value={i}>{pair.display} / {pair.body}</option>)}
                    </select>
                </label>
            )}
            {missing && (
                <div className="pt-2 border-t border-white/5 space-y-2">
                    <p className="text-xs text-white/40">
                        {Object.keys(variables).length === 0 ? 'This design has no style variables.' : 'Some controls are missing, because this design has no variable for them.'}
                    </p>
                    <button
                        onClick={() => startRevision(projectId, variant.id, { instruction: MAKE_ADJUSTABLE_INSTRUCTION, description: 'Make adjustable' })}
                        className="w-full px-2 py-1.5 rounded border border-white/10 text-xs text-white/60 hover:text-white hover:bg-white/5"
                    >
                        Make adjustable (uses AI)
                    </button>
                </div>
            )}
        </div>
    );
};
