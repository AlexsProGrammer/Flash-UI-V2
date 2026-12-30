/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Loader2, Send, Trash2 } from 'lucide-react';
import { useProjectStore } from '../../store';
import { cancelElementChange, startElementChange } from '../../lib/ai/jobs';
import { THREE_VERSIONS } from '../../lib/ai/prompts';
import {
    SourceElement, StyleScope, colorVariables, duplicateElement, readElement, removeElement,
    setAttribute, setStyles, setText
} from '../../lib/editor/sourceEdits';
import { PreviewPatch, SelectedElement } from '../../lib/preview/bridge';
import { sameFiles } from '../../lib/history';
import { FileAsset, Variant } from '../../types';
import { cn } from '../../utils';
import { showUndo } from '../../utils/toastNotifications';
import { applyToVariant } from './applyToVariant';

interface InspectorProps {
    projectId: string;
    variant: Variant;
    selected: SelectedElement | null;
    onSelect: (id: string | null) => void;
    onSelectAfterReload: (id: string, tag: string) => void;
    onPatch: (patch: PreviewPatch) => void;
}

const SUGGESTIONS = ['Calmer', 'Bolder', 'More space'];

const LABEL = "text-[10px] uppercase font-bold text-white/60";
const FIELD = "w-full bg-black/30 border border-white/10 rounded px-2 py-1.5 text-xs text-white outline-none focus:border-indigo-500/50";
const BUTTON = "px-2 py-1 rounded border border-white/10 text-xs text-white/60 hover:text-white hover:bg-white/5 transition-colors disabled:opacity-30 disabled:pointer-events-none";

/**
 * A value that is shown while it is changed, and written once when the field is
 * left or the slider is released. A field that disappears writes it too.
 */
function useField(initial: string, onPreview: (value: string) => void, onCommit: (value: string) => void) {
    const [value, setValue] = useState(initial);
    const pending = useRef<string | null>(null);
    const commitRef = useRef(onCommit);
    commitRef.current = onCommit;

    useEffect(() => {
        if (pending.current === null) setValue(initial);
    }, [initial]);

    const commit = useCallback(() => {
        const next = pending.current;
        pending.current = null;
        if (next !== null) commitRef.current(next);
    }, []);
    useEffect(() => commit, [commit]);

    const change = (next: string) => {
        pending.current = next;
        setValue(next);
        onPreview(next);
    };
    return { value, change, commit };
}

function TextField({ label, initial, multiline, onPreview, onCommit }: {
    label: string;
    initial: string;
    multiline?: boolean;
    onPreview: (value: string) => void;
    onCommit: (value: string) => void;
}) {
    const { value, change, commit } = useField(initial, onPreview, onCommit);
    const props = {
        value,
        'aria-label': label,
        className: FIELD,
        onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => change(e.target.value),
        onBlur: commit
    };
    return (
        <label className="block space-y-1">
            <span className={LABEL}>{label}</span>
            {multiline
                ? <textarea {...props} rows={3} />
                : <input {...props} type="text" onKeyDown={e => { if (e.key === 'Enter') commit(); }} />}
        </label>
    );
}

function Slider({ label, initial, min, max, step = 1, unit, onPreview, onCommit }: {
    label: string;
    /** The computed value of the element */
    initial: string;
    min: number;
    max: number;
    step?: number;
    unit: string;
    onPreview: (value: string) => void;
    onCommit: (value: string) => void;
}) {
    const number = String(Math.round(parseFloat(initial) || 0));
    const { value, change, commit } = useField(number, v => onPreview(v + unit), v => onCommit(v + unit));
    return (
        <label className="block">
            <span className="flex justify-between">
                <span className={LABEL}>{label}</span>
                <span className="text-[10px] text-white/60 font-mono">{value}{unit}</span>
            </span>
            <input
                type="range"
                aria-label={label}
                min={min}
                max={Math.max(max, Number(value))}
                step={step}
                value={value}
                onChange={e => change(e.target.value)}
                onPointerUp={commit}
                onKeyUp={commit}
                onBlur={commit}
                className="w-full accent-indigo-500"
            />
        </label>
    );
}

/** `#rrggbb` for the colour input, which understands nothing else */
function toHex(color: string): string {
    const match = color.match(/^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/);
    if (!match || match[4] === '0') return '#ffffff';
    return '#' + match.slice(1, 4).map(n => Number(n).toString(16).padStart(2, '0')).join('');
}

function ColorField({ label, initial, variables, onPreview, onCommit }: {
    label: string;
    initial: string;
    variables: { name: string; value: string }[];
    onPreview: (value: string) => void;
    onCommit: (value: string) => void;
}) {
    const { value, change, commit } = useField(toHex(initial), onPreview, onCommit);
    const inputRef = useRef<HTMLInputElement>(null);

    // Fires when the colour picker is closed. React's onChange fires while it is used.
    useEffect(() => {
        const input = inputRef.current;
        input?.addEventListener('change', commit);
        return () => input?.removeEventListener('change', commit);
    }, [commit]);

    return (
        <div className="space-y-1">
            <span className={LABEL}>{label}</span>
            <div className="flex flex-wrap items-center gap-1.5">
                {variables.map(variable => (
                    <button
                        key={variable.name}
                        title={variable.name}
                        aria-label={`${label}: ${variable.name}`}
                        onClick={() => { onPreview(`var(${variable.name})`); onCommit(`var(${variable.name})`); }}
                        className="w-5 h-5 rounded-full border border-white/20 hover:scale-110 transition-transform"
                        style={{ background: variable.value }}
                    />
                ))}
                <input
                    ref={inputRef}
                    type="color"
                    aria-label={`${label}: custom`}
                    value={value}
                    onChange={e => change(e.target.value)}
                    onBlur={commit}
                    className="w-7 h-6 bg-transparent cursor-pointer"
                />
            </div>
        </div>
    );
}

function Fields({ projectId, variant, selected, element, onSelect, onSelectAfterReload, onPatch }:
    InspectorProps & { selected: SelectedElement; element: SourceElement }) {
    const { id, tag, styles } = selected;
    const [similar, setSimilar] = useState(false);
    const [chosenClass, setChosenClass] = useState('');
    const className = element.classes.includes(chosenClass) ? chosenClass : element.classes[0];
    const scope: StyleScope = similar && className ? { type: 'similar', className } : { type: 'one' };
    const variables = useMemo(() => colorVariables(variant.currentFiles), [variant.currentFiles]);

    const apply = (change: (files: FileAsset[]) => FileAsset[], description: string) =>
        applyToVariant(projectId, variant.id, change, description);

    const style = (description: string, ...properties: string[]) => {
        const values = (value: string) => Object.fromEntries(properties.map(p => [p, value]));
        return {
            onPreview: (value: string) => onPatch({ id, styles: values(value), className: scope.type === 'similar' ? scope.className : undefined }),
            onCommit: (value: string) => apply(files => setStyles(files, id, values(value), scope), description)
        };
    };

    const attribute = (name: 'src' | 'alt', description: string) => ({
        onPreview: (value: string) => onPatch({ id, attributes: { [name]: value } }),
        onCommit: (value: string) => apply(files => setAttribute(files, id, name, value), description)
    });

    const duplicate = () => apply(files => {
        const copy = duplicateElement(files, id);
        onSelectAfterReload(copy.id, tag);
        return copy.files;
    }, `Duplicate <${tag}>`);

    const remove = () => {
        const parent = selected.path[selected.path.length - 2];
        apply(files => removeElement(files, id), `Delete <${tag}>`);
        onSelect(parent?.id ?? null);
        showUndo(`Deleted <${tag}>`, () => useProjectStore.getState().undo(projectId, variant.id));
    };

    return (
        <div className="space-y-4">
            {element.textOnly && (
                <TextField
                    label="Text"
                    multiline
                    initial={element.text}
                    onPreview={text => onPatch({ id, text })}
                    onCommit={text => apply(files => setText(files, id, text), 'Edit text')}
                />
            )}
            {tag === 'img' && (
                <>
                    <TextField label="Image address" initial={element.attributes.src ?? ''} {...attribute('src', 'Change image')} />
                    <TextField label="Alt text" initial={element.attributes.alt ?? ''} {...attribute('alt', 'Change alt text')} />
                </>
            )}

            <div className="space-y-1">
                <span className={LABEL}>Apply styles to</span>
                <div className="flex gap-1">
                    <button onClick={() => setSimilar(false)} aria-pressed={scope.type === 'one'} className={cn(BUTTON, "flex-1", scope.type === 'one' && "bg-indigo-500/20 text-white border-indigo-500/50")}>
                        Only this one
                    </button>
                    <button
                        onClick={() => setSimilar(true)}
                        disabled={!className}
                        aria-pressed={scope.type === 'similar'}
                        title={className ? `Every element with the class "${className}"` : 'This element has no class'}
                        className={cn(BUTTON, "flex-1", scope.type === 'similar' && "bg-indigo-500/20 text-white border-indigo-500/50")}
                    >
                        All similar
                    </button>
                </div>
                {scope.type === 'similar' && (
                    element.classes.length > 1 ? (
                        <select aria-label="Class" value={className} onChange={e => setChosenClass(e.target.value)} className={FIELD}>
                            {element.classes.map(name => <option key={name} value={name}>.{name}</option>)}
                        </select>
                    ) : <p className="text-[10px] text-white/60 font-mono">.{className}</p>
                )}
            </div>

            <ColorField label="Text colour" initial={styles['color']} variables={variables} {...style('Change text colour', 'color')} />
            <ColorField label="Background" initial={styles['background-color']} variables={variables} {...style('Change background', 'background')} />
            <Slider label="Font size" initial={styles['font-size']} min={8} max={128} unit="px" {...style('Change font size', 'font-size')} />
            <Slider label="Weight" initial={styles['font-weight']} min={100} max={900} step={100} unit="" {...style('Change font weight', 'font-weight')} />
            <Slider label="Padding up and down" initial={styles['padding-top']} min={0} max={96} unit="px" {...style('Change padding', 'padding-top', 'padding-bottom')} />
            <Slider label="Padding left and right" initial={styles['padding-left']} min={0} max={96} unit="px" {...style('Change padding', 'padding-left', 'padding-right')} />
            <Slider label="Margin up and down" initial={styles['margin-top']} min={0} max={128} unit="px" {...style('Change margin', 'margin-top', 'margin-bottom')} />
            <Slider label="Corner radius" initial={styles['border-top-left-radius']} min={0} max={64} unit="px" {...style('Change corner radius', 'border-radius')} />

            <div className="flex gap-1">
                <button onClick={duplicate} className={cn(BUTTON, "flex-1 flex items-center justify-center gap-1.5")}><Copy size={12} /> Duplicate</button>
                <button onClick={remove} className={cn(BUTTON, "flex-1 flex items-center justify-center gap-1.5 hover:text-red-400")}><Trash2 size={12} /> Delete</button>
            </div>
        </div>
    );
}

/** The AI part: change this element, or choose between versions. */
function AskAi({ projectId, variant, elementId }: { projectId: string; variant: Variant; elementId: string }) {
    const [instruction, setInstruction] = useState('');
    const request = useProjectStore(state => state.elementRequests[variant.id]);

    const send = async (text: string, versions = 1) => {
        if (!text.trim()) return;
        const ok = await startElementChange(projectId, variant.id, { elementId, instruction: text.trim(), versions });
        // Kept after a failure, to send it again
        if (ok) setInstruction('');
    };

    if (request) {
        return (
            <div className="space-y-2" role="status">
                <p className="flex items-center gap-2 text-xs text-white/60">
                    <Loader2 size={12} className="animate-spin shrink-0" />
                    <span className="truncate" title={request.instruction}>{request.instruction}</span>
                </p>
                <button onClick={() => cancelElementChange(projectId, variant.id)} className={BUTTON}>Cancel</button>
            </div>
        );
    }

    return (
        <div className="space-y-2">
            <div className="flex gap-1">
                <input
                    type="text"
                    aria-label="Change this element"
                    placeholder="Change this element..."
                    value={instruction}
                    onChange={e => setInstruction(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') send(instruction); }}
                    className={FIELD}
                />
                <button onClick={() => send(instruction)} aria-label="Ask the AI" className="p-2 bg-indigo-500 rounded text-white hover:bg-indigo-600">
                    <Send size={12} />
                </button>
            </div>
            <div className="flex flex-wrap gap-1">
                {SUGGESTIONS.map(suggestion => (
                    <button key={suggestion} onClick={() => send(suggestion)} className={BUTTON}>{suggestion}</button>
                ))}
                {/* What is in the field says what the versions are about */}
                <button onClick={() => send(instruction.trim() ? `${instruction.trim()}. ${THREE_VERSIONS}` : THREE_VERSIONS, 3)} className={BUTTON}>
                    Three versions
                </button>
            </div>
        </div>
    );
}

function VersionPicker({ projectId, variantId }: { projectId: string; variantId: string }) {
    const suggestions = useProjectStore(state => state.suggestions[variantId]);
    const { setSuggestions } = useProjectStore.getState();
    if (!suggestions) return null;
    const { options, shown, instruction } = suggestions;

    const use = () => {
        applyToVariant(projectId, variantId, () => options[shown], `Element: ${instruction}`);
        setSuggestions(variantId, undefined);
    };

    return (
        <div className="space-y-2">
            <span className={LABEL}>Versions</span>
            <div className="flex gap-1">
                {options.map((_, i) => (
                    <button
                        key={i}
                        onClick={() => setSuggestions(variantId, { ...suggestions, shown: i })}
                        aria-pressed={i === shown}
                        className={cn(BUTTON, "flex-1", i === shown && "bg-indigo-500/20 text-white border-indigo-500/50")}
                    >
                        {i + 1}
                    </button>
                ))}
            </div>
            <div className="flex gap-1">
                <button onClick={use} className="flex-1 px-2 py-1 rounded bg-indigo-600 text-xs text-white hover:bg-indigo-700">Use this one</button>
                <button onClick={() => setSuggestions(variantId, undefined)} className={BUTTON}>Discard</button>
            </div>
        </div>
    );
}

export const Inspector = (props: InspectorProps) => {
    const { projectId, variant, selected, onSelect } = props;
    const selectedId = selected?.id;
    const element = useMemo(
        () => selectedId === undefined ? null : readElement(variant.currentFiles, selectedId),
        [variant.currentFiles, selectedId]
    );
    const suggestions = useProjectStore(state => state.suggestions[variant.id]);

    // Versions belong to the files they were made from
    const outdated = !!suggestions && !sameFiles(suggestions.base, variant.currentFiles);
    useEffect(() => {
        if (outdated) useProjectStore.getState().setSuggestions(variant.id, undefined);
    }, [outdated, variant.id]);

    return (
        <section aria-label="Inspector" className="w-full md:w-64 shrink-0 max-h-[45%] md:max-h-none md:h-full overflow-y-auto border-t md:border-t-0 md:border-l border-white/10 bg-[#09090b] p-3 space-y-4">
            {!selected || !element ? (
                <p className="text-xs text-white/60">Click an element in the preview. Double-click to edit its text. Press Escape for the parent.</p>
            ) : (
                <>
                    <nav aria-label="Path" className="flex flex-wrap items-center gap-x-1 text-[11px] font-mono text-white/60">
                        {selected.path.map((step, i) => (
                            <React.Fragment key={step.id}>
                                {i > 0 && <span>&gt;</span>}
                                <button onClick={() => onSelect(step.id)} className={cn("hover:text-white", step.id === selected.id && "text-indigo-300")}>
                                    {step.tag}
                                </button>
                            </React.Fragment>
                        ))}
                    </nav>
                    {selected.generated && (
                        <p className="text-[11px] text-amber-300">A script creates what you clicked, so its closest parent is selected.</p>
                    )}
                    {suggestions ? <VersionPicker projectId={projectId} variantId={variant.id} /> : (
                        <>
                            <AskAi key={`ai-${variant.id}:${selected.id}`} projectId={projectId} variant={variant} elementId={selected.id} />
                            <Fields key={`${variant.id}:${selected.id}`} {...props} selected={selected} element={element} />
                        </>
                    )}
                </>
            )}
        </section>
    );
};
