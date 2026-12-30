/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Chooses a style, and manages the style library.
*/

import React, { useMemo, useRef, useState } from 'react';
import { Copy, Download, Edit2, ImagePlus, Trash2, Upload, Blend } from 'lucide-react';
import { RANDOM_STYLES } from '../../data/styles';
import { prepareImage } from '../../lib/ai/images';
import { requireApiKey, styleFromImage } from '../../lib/ai/jobs';
import { variantName } from '../../lib/ai/styles';
import { exportStyles, importStylesFromJson } from '../../lib/export';
import { useProjectStore } from '../../store';
import { SavedStyle, StyleChoice } from '../../types';
import { cn } from '../../utils';
import { showError, showSuccess, showUndo } from '../../utils/toastNotifications';
import { MixStyles } from './MixStyles';
import { Dialog } from '../ui/Dialog';
import { SaveStyleDialog } from './SaveStyleDialog';
import { StyleCard } from './StyleCard';

export type PickerTab = 'ai' | 'discover' | 'mine' | 'project' | 'words';

const TAB_LABELS: Record<PickerTab, string> = {
    ai: 'Let the AI decide',
    discover: 'Discover',
    mine: 'My styles',
    project: 'From this project',
    words: 'Own words'
};

const FIELD = "w-full bg-black/30 border border-white/10 rounded px-3 py-2 text-sm text-white outline-none focus:border-indigo-500/50";
const TOOL = "flex items-center gap-1.5 px-3 py-1.5 rounded border border-white/10 text-xs text-white/60 hover:text-white hover:bg-white/5 disabled:opacity-30 disabled:pointer-events-none";
const USE = "w-full py-1.5 rounded bg-white/10 hover:bg-white/20 text-xs font-medium";
const ICON = "p-1.5 rounded text-white/60 hover:text-white hover:bg-white/10";
const GRID = "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3";

/** What a choice is called where it is shown */
export const choiceLabel = ({ styleDirective, styleSpec }: StyleChoice): string => styleSpec?.name ?? styleDirective;

interface StylePickerProps {
    title: string;
    tabs?: PickerTab[];
    projectId?: string;
    value?: StyleChoice;
    /** Without it, the dialog only manages the library */
    onPick?: (choice: StyleChoice) => void;
    onClose: () => void;
}

export const StylePicker = ({
    title, tabs = ['ai', 'discover', 'mine', 'project', 'words'], projectId, value, onPick, onClose
}: StylePickerProps) => {
    const [tab, setTab] = useState<PickerTab>(() => {
        const current: PickerTab | undefined = !value ? undefined
            : value.styleSpec ? 'mine'
            : !value.styleDirective ? 'ai'
            : RANDOM_STYLES.some(s => s.name === value.styleDirective) ? 'discover' : 'words';
        return current && tabs.includes(current) ? current : tabs[0];
    });
    const [words, setWords] = useState(value?.styleDirective ?? '');

    const pick = (choice: StyleChoice) => {
        onPick?.({ styleSpec: undefined, styleSource: undefined, ...choice });
        onClose();
    };

    return (
        <Dialog title={title} onClose={onClose} size="lg" dirty={tab === 'words' && words !== (value?.styleDirective ?? '')}>
            {tabs.length > 1 && (
                <div role="tablist" className="flex flex-wrap gap-4 mb-4 text-xs font-medium border-b border-white/5">
                    {tabs.map(name => (
                        <button
                            key={name}
                            role="tab"
                            aria-selected={tab === name}
                            onClick={() => setTab(name)}
                            className={cn("py-2 border-b-2", tab === name ? "text-white border-indigo-500" : "text-white/60 border-transparent hover:text-white")}
                        >
                            {TAB_LABELS[name]}
                        </button>
                    ))}
                </div>
            )}

            {tab === 'ai' && (
                <div className="py-6 text-center space-y-4">
                    <p className="text-sm text-white/60">The art director plans a style that fits your prompt.</p>
                    <button onClick={() => pick({ styleDirective: '' })} className="bg-white text-black px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-200">
                        Let the AI decide
                    </button>
                </div>
            )}
            {tab === 'discover' && <Discover selected={value?.styleDirective} onPick={styleDirective => pick({ styleDirective })} />}
            {tab === 'mine' && <MyStyles onPick={onPick && pick} />}
            {tab === 'project' && <ProjectStyles projectId={projectId} onPick={pick} />}
            {tab === 'words' && (
                <form onSubmit={e => { e.preventDefault(); pick({ styleDirective: words.trim() }); }} className="space-y-3">
                    <input
                        autoFocus
                        data-autofocus
                        value={words}
                        onChange={e => setWords(e.target.value)}
                        aria-label="Style in your own words"
                        placeholder="e.g. a quiet library catalogue"
                        className={FIELD}
                    />
                    <div className="flex justify-end">
                        <button disabled={!words.trim()} className="bg-white text-black px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-200 disabled:opacity-50">
                            Use these words
                        </button>
                    </div>
                </form>
            )}
        </Dialog>
    );
};

const Discover = ({ selected, onPick }: { selected?: string; onPick: (name: string) => void }) => {
    const [search, setSearch] = useState('');
    const query = search.trim().toLowerCase();
    const found = RANDOM_STYLES.filter(s => `${s.name} ${s.group} ${s.description}`.toLowerCase().includes(query));

    return (
        <div className="space-y-3">
            <input autoFocus data-autofocus value={search} onChange={e => setSearch(e.target.value)} aria-label="Search styles" placeholder="Search..." className={FIELD} />
            <div className={GRID}>
                {found.map(style => (
                    <button
                        key={style.name}
                        onClick={() => onPick(style.name)}
                        className={cn("text-left p-3 rounded-lg border bg-[#121214] hover:border-white/30", selected === style.name ? "border-indigo-500" : "border-white/10")}
                    >
                        <span className="block text-[9px] uppercase tracking-wider text-white/60">{style.group}</span>
                        <span className="block text-sm font-semibold my-1">{style.name}</span>
                        <span className="block text-xs text-white/60">{style.description}</span>
                    </button>
                ))}
            </div>
        </div>
    );
};

const ProjectStyles = ({ projectId, onPick }: { projectId?: string; onPick: (choice: StyleChoice) => void }) => {
    const project = useProjectStore(state => state.projects[projectId ?? '']);
    const variants = Object.values(project?.variants ?? {}).filter(v => v.styleSpec);

    if (variants.length === 0) {
        return <p className="py-8 text-center text-sm text-white/60">No design in this project has a style yet.</p>;
    }
    return (
        <div className={GRID}>
            {variants.map(v => (
                <StyleCard key={v.id} spec={v.styleSpec!} title={<div className="text-sm font-semibold truncate">{variantName(v)}</div>}>
                    <button onClick={() => onPick({ styleDirective: '', styleSpec: v.styleSpec, styleSource: variantName(v) })} className={USE}>
                        Use this style
                    </button>
                </StyleCard>
            ))}
        </div>
    );
};

const MyStyles = ({ onPick }: { onPick?: (choice: StyleChoice) => void }) => {
    const styles = useProjectStore(state => state.styles);
    const { addStyles, renameStyle, duplicateStyle, deleteStyle } = useProjectStore.getState();
    const [search, setSearch] = useState('');
    const [renaming, setRenaming] = useState<{ id: string; name: string }>();
    const [mixing, setMixing] = useState(false);
    const [image, setImage] = useState<string>();
    const fileRef = useRef<HTMLInputElement>(null);
    const imageRef = useRef<HTMLInputElement>(null);

    const all = useMemo(() => Object.values(styles).sort((a, b) => b.createdAt - a.createdAt), [styles]);
    const query = search.trim().toLowerCase();
    const found = all.filter(({ spec }) =>
        [spec.name, spec.concept, spec.layout, spec.type.display, spec.type.body].join(' ').toLowerCase().includes(query));

    const readFile = (input: HTMLInputElement) => {
        const file = input.files?.[0];
        input.value = '';
        return file;
    };

    const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = readFile(e.target);
        if (!file) return;
        try {
            const imported = await importStylesFromJson(file);
            addStyles(imported);
            showSuccess(imported.length === 1 ? 'Style imported' : `${imported.length} styles imported`);
        } catch (err) {
            showError('✕ Failed to import styles', err instanceof Error ? err.message : undefined);
        }
    };

    const handleImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = readFile(e.target);
        if (!file || !requireApiKey()) return;
        try {
            setImage(await prepareImage(file));
        } catch {
            showError('✕ The image could not be read');
        }
    };

    const submitRename = () => {
        if (renaming?.name.trim()) renameStyle(renaming.id, renaming.name.trim());
        setRenaming(undefined);
    };

    const remove = ({ id, spec }: SavedStyle) => {
        const undo = deleteStyle(id);
        if (undo) showUndo(`Deleted "${spec.name}"`, undo);
    };

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
                <input value={search} onChange={e => setSearch(e.target.value)} aria-label="Search my styles" placeholder="Search..." className={cn(FIELD, "flex-1 min-w-[140px] py-1.5 text-xs")} />
                <button onClick={() => imageRef.current?.click()} className={TOOL}><ImagePlus size={13} /> From image</button>
                <button onClick={() => setMixing(true)} disabled={all.length < 2} className={TOOL}><Blend size={13} /> Mix two</button>
                <button onClick={() => fileRef.current?.click()} className={TOOL}><Upload size={13} /> Import</button>
                <button onClick={() => exportStyles(all)} disabled={all.length === 0} className={TOOL}><Download size={13} /> Export all</button>
                <input ref={fileRef} type="file" accept=".json" className="hidden" onChange={handleImport} />
                <input ref={imageRef} type="file" accept="image/*" className="hidden" onChange={handleImage} />
            </div>
            {onPick && <p className="text-xs text-white/60">A saved style brings its own colours. Theme and brand colours don't apply to it.</p>}

            {found.length === 0 ? (
                <p className="py-8 text-center text-sm text-white/60">
                    {all.length === 0 ? 'No saved styles yet. Save one from the menu of a design.' : 'No style matches.'}
                </p>
            ) : (
                <div className={GRID}>
                    {found.map(style => (
                        <StyleCard
                            key={style.id}
                            spec={style.spec}
                            title={renaming?.id === style.id ? (
                                <input
                                    autoFocus
                                    aria-label="Style name"
                                    value={renaming.name}
                                    onChange={e => setRenaming({ ...renaming, name: e.target.value })}
                                    onBlur={submitRename}
                                    onKeyDown={e => {
                                        if (e.key === 'Enter') submitRename();
                                        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setRenaming(undefined); }
                                    }}
                                    className="w-full bg-black/50 border border-indigo-500/50 rounded px-1 text-sm text-white outline-none"
                                />
                            ) : undefined}
                        >
                            {onPick && (
                                <button onClick={() => onPick({ styleDirective: '', styleSpec: style.spec, styleSource: style.spec.name })} className={USE}>
                                    Use this style
                                </button>
                            )}
                            <div className="flex justify-end">
                                <button onClick={() => setRenaming({ id: style.id, name: style.spec.name })} className={ICON} title="Rename" aria-label="Rename"><Edit2 size={13} /></button>
                                <button onClick={() => duplicateStyle(style.id)} className={ICON} title="Duplicate" aria-label="Duplicate"><Copy size={13} /></button>
                                <button onClick={() => exportStyles([style])} className={ICON} title="Export" aria-label="Export"><Download size={13} /></button>
                                <button onClick={() => remove(style)} className={cn(ICON, "hover:text-red-400")} title="Delete" aria-label="Delete"><Trash2 size={13} /></button>
                            </div>
                        </StyleCard>
                    ))}
                </div>
            )}

            {mixing && <MixStyles styles={all} onClose={() => setMixing(false)} />}
            {image && <SaveStyleDialog load={signal => styleFromImage(image, signal)} onClose={() => setImage(undefined)} />}
        </div>
    );
};
