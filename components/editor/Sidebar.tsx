/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useState, useMemo, useRef } from 'react';
import { useProjectStore } from '../../store';
import { useShallow } from 'zustand/react/shallow';
import { 
    ChevronLeft, Layers, Plus, MoreHorizontal, GitBranch, CheckCircle, Trash2, Edit2,
    File, FileCode, FileType, Monitor, Code, Columns2, Zap, Dices, Download, Bookmark, Palette, Shapes
} from 'lucide-react';
import { cn } from '../../utils';
import { Variant } from '../../types';
import { showError, showSuccess, showUndo } from '../../utils/toastNotifications';
import { languageOf } from '../../lib/ai/fileStream';
import { HistoryList } from './HistoryList';
import { readStyle, requireApiKey, startDerivedVariant, startMoreLikeThis } from '../../lib/ai/jobs';
import { originLabel, variantName } from '../../lib/ai/styles';
import { StylePicker } from '../styles/StylePicker';
import { SaveStyleDialog } from '../styles/SaveStyleDialog';
import { StyleAdjust } from '../styles/StyleAdjust';
import { pickRandomStyles } from '../../lib/projectDefaults';
import { downloadVariantAsZip } from '../../lib/export';
import { Dialog } from '../ui/Dialog';
import { IconButton } from '../ui/IconButton';

const ICON = "flex items-center justify-center p-1 rounded text-white/60 hover:text-white hover:bg-white/10";

/** `onNavigate` is called when something is chosen that shows in the main area. */
export const Sidebar = ({ onNavigate }: { onNavigate: () => void }) => {
    const { setViewMode, setActiveVariant, deleteVariant, renameVariant, addFile, deleteFile, renameFile, toggleFileOpen, setEditorMode, setActiveFile, editorMode } = useProjectStore(
        useShallow(s => ({
            setViewMode: s.setViewMode,
            setActiveVariant: s.setActiveVariant,
            deleteVariant: s.deleteVariant,
            renameVariant: s.renameVariant,
            addFile: s.addFile,
            deleteFile: s.deleteFile,
            renameFile: s.renameFile,
            toggleFileOpen: s.toggleFileOpen,
            setEditorMode: s.setEditorMode,
            setActiveFile: s.setActiveFile,
            editorMode: s.editorMode,
        }))
    );

    const [tab, setTab] = useState<'variants' | 'files' | 'style' | 'history'>('variants');
    // Style dialogs, by the variant they are about
    const [savingStyleOf, setSavingStyleOf] = useState<string | null>(null);
    const [applyingStyleTo, setApplyingStyleTo] = useState<string | null>(null);
    // Variant State. Set while a name is edited in the list, not in the header.
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editName, setEditName] = useState("");
    const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
    const [isRenamingHeader, setIsRenamingHeader] = useState(false);

    // Fork Modal State
    const [forkModalOpen, setForkModalOpen] = useState(false);
    const [forkSourceId, setForkSourceId] = useState<string | null>(null);
    const [forkName, setForkName] = useState("");
    const [forkInstructions, setForkInstructions] = useState("");

    // File State
    const [newFileName, setNewFileName] = useState("");
    const [isCreatingFile, setIsCreatingFile] = useState(false);
    const [editingFile, setEditingFile] = useState<string | null>(null);
    const [editFileName, setEditFileName] = useState("");
    // Enter and Escape close a field, which then also loses focus. Only the first one counts.
    const fileFieldOpen = useRef(false);

    const project = useProjectStore(s => s.activeProjectId ? s.projects[s.activeProjectId] : null);
    const variant = project?.activeVariantId ? project.variants[project.activeVariantId] : null;

    const visibleVariants = useMemo(() => {
        const activeVar = project?.activeVariantId ? project.variants[project.activeVariantId] : null;
        if (!project || !activeVar) return [];
        const allVariants = Object.values(project.variants) as Variant[];
        const familyRootId = activeVar.rootId || activeVar.id;
        return allVariants.filter(v => v.rootId === familyRootId || v.id === familyRootId);
    }, [project]);

    if (!project) return null;

    const getVariantDisplayName = variantName;
    const origin = variant ? originLabel(variant, project.variants) : undefined;

    const closeMenu = () => {
        if (menuOpenId) document.getElementById(`variant-menu-${menuOpenId}`)?.focus();
        setMenuOpenId(null);
    };

    const openSaveStyle = (variantId: string) => {
        closeMenu();
        const source = project.variants[variantId];
        if (!source?.currentFiles.length) showError('✕ This design has no files to read a style from.');
        else setSavingStyleOf(variantId);
    };

    const openForkModal = (sourceId: string) => {
        setForkSourceId(sourceId);
        setForkName("");
        setForkInstructions("");
        setForkModalOpen(true);
        closeMenu();
    };

    const handleForkVariant = () => {
        if (!forkSourceId) return;
        // Keep the form open if the AI is needed and there is no key
        if (forkInstructions.trim() && !requireApiKey()) return;
        setForkModalOpen(false);
        startDerivedVariant(project.id, forkSourceId, { kind: 'fork', name: forkName, instruction: forkInstructions });
    };

    const handleRandomVariation = () => {
        if (!variant) return;
        const usedStyles = Object.values(project.variants).map(v => (v as Variant).styleDirective);
        const [styleDirective] = pickRandomStyles(1, usedStyles);
        startDerivedVariant(project.id, variant.id, { kind: 'restyle', styleDirective });
    };

    const handleFullBuild = (sourceId: string) => {
        closeMenu();
        startDerivedVariant(project.id, sourceId, { kind: 'full-build' });
    };

    const openCreateFile = () => { fileFieldOpen.current = true; setIsCreatingFile(true); };
    const handleCancelCreateFile = () => { fileFieldOpen.current = false; setIsCreatingFile(false); setNewFileName(""); };
    const isTaken = (name: string, except?: string) =>
        !!variant?.currentFiles.some(f => f.name !== except && f.name.toLowerCase() === name.toLowerCase());
    const handleCreateFile = () => {
        if (!fileFieldOpen.current) return;
        const name = newFileName.trim();
        handleCancelCreateFile();
        if (!variant || !name) return;
        if (isTaken(name)) showError(`✕ A file called ${name} already exists.`);
        else addFile(project.id, variant.id, name, languageOf(name));
    };
    const handleFileClick = (fileName: string) => {
        if (variant) {
            const file = variant.currentFiles.find(f => f.name === fileName);
            if (file && !file.isOpen) toggleFileOpen(project.id, variant.id, fileName, true);
            setActiveFile(project.id, variant.id, fileName);
            if (editorMode === 'preview') setEditorMode('code');
            onNavigate();
        }
    };
    const handleDeleteFile = (e: React.MouseEvent, fileName: string) => {
        e.stopPropagation();
        if (!variant) return;
        const undo = deleteFile(project.id, variant.id, fileName);
        if (undo) showUndo(`Deleted ${fileName}`, undo);
    };
    const startFileRename = (e: React.MouseEvent, fileName: string) => {
        e.stopPropagation(); fileFieldOpen.current = true; setEditingFile(fileName); setEditFileName(fileName);
    };
    const submitFileRename = () => {
        if (!fileFieldOpen.current) return;
        fileFieldOpen.current = false;
        setEditingFile(null);
        const name = editFileName.trim();
        if (!variant || !editingFile || !name || name === editingFile) return;
        if (isTaken(name, editingFile)) showError(`✕ A file called ${name} already exists.`);
        else renameFile(project.id, variant.id, editingFile, name);
    };
    const startRename = (e: React.MouseEvent, variant: Variant) => {
        e.stopPropagation(); setEditingId(variant.id); setEditName(variantName(variant)); setMenuOpenId(null);
    };
    const submitRename = () => {
        if (editingId && editName.trim()) renameVariant(project.id, editingId, editName);
        setEditingId(null);
    };
    const handleDelete = (e: React.MouseEvent, v: Variant) => {
        e.stopPropagation(); 
        setMenuOpenId(null);
        const undo = deleteVariant(project.id, v.id);
        if (undo) showUndo(`Deleted "${getVariantDisplayName(v)}"`, undo);
    };

    const submitHeaderRename = () => {
        if (variant && editName.trim()) renameVariant(project.id, variant.id, editName);
        setIsRenamingHeader(false);
    };

    return (
        <div className="flex flex-col h-full bg-[#09090b]" onClick={() => setMenuOpenId(null)}>
            
            {/* Top Toolbar */}
            <div className="p-3 border-b border-white/5 flex justify-center">
                <div className="flex bg-white/5 p-0.5 rounded-lg w-full">
                    <button 
                        onClick={() => { setEditorMode('preview'); onNavigate(); }}
                        aria-pressed={editorMode === 'preview'}
                        className={cn("flex-1 flex items-center justify-center gap-1.5 px-1 py-1.5 rounded-md text-xs font-medium transition-all", editorMode === 'preview' ? "bg-white/10 text-white shadow-sm" : "text-white/60 hover:text-white")}
                    >
                        <Monitor size={14} /> Preview
                    </button>
                    <button 
                        onClick={() => { setEditorMode('code'); onNavigate(); }}
                        aria-pressed={editorMode === 'code'}
                        className={cn("flex-1 flex items-center justify-center gap-1.5 px-1 py-1.5 rounded-md text-xs font-medium transition-all", editorMode === 'code' ? "bg-white/10 text-white shadow-sm" : "text-white/60 hover:text-white")}
                    >
                        <Code size={14} /> Code
                    </button>
                    <button 
                        onClick={() => { setEditorMode('split'); onNavigate(); }}
                        aria-pressed={editorMode === 'split'}
                        className={cn("flex-1 flex items-center justify-center gap-1.5 px-1 py-1.5 rounded-md text-xs font-medium transition-all", editorMode === 'split' ? "bg-white/10 text-white shadow-sm" : "text-white/60 hover:text-white")}
                    >
                        <Columns2 size={14} /> Split
                    </button>
                </div>
            </div>

            <div className="min-h-10 flex items-center px-4 shrink-0">
                <button onClick={() => setViewMode('dashboard')} className="flex items-center gap-2 text-[10px] uppercase tracking-wider text-white/60 hover:text-white transition-colors">
                    <ChevronLeft size={12} /> Back to Dashboard
                </button>
            </div>

            {/* Header */}
            <div className="px-4 pb-4 border-b border-white/5">
                <div className="mb-2">
                    {variant && (
                        isRenamingHeader ? (
                            <input autoFocus type="text" value={editName} onChange={(e) => setEditName(e.target.value)} onBlur={submitHeaderRename} aria-label="Design name" onKeyDown={(e) => { if (e.key === 'Enter') submitHeaderRename(); else if (e.key === 'Escape') { e.preventDefault(); setIsRenamingHeader(false); } }} className="w-full bg-black/50 border border-indigo-500/50 rounded px-1 py-0.5 text-sm font-semibold text-white outline-none" />
                        ) : (
                            <div className="group flex items-center gap-2">
                                <h2 className={cn("font-semibold text-sm min-w-0", !variant.name && !variant.styleDirective ? "text-white/60 italic" : "text-white/90")}>
                                    <button
                                        title="Rename design"
                                        className="max-w-full truncate text-left"
                                        onClick={() => { setEditName(getVariantDisplayName(variant)); setIsRenamingHeader(true); }}
                                    >
                                        {getVariantDisplayName(variant)}
                                    </button>
                                </h2>
                                <Edit2 size={12} aria-hidden className="shrink-0 text-white/60 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 hover-only transition-opacity" />
                            </div>
                        )
                    )}
                </div>
                {(variant?.styleDirective || variant?.styleSpec) && <span className="inline-block bg-white/5 text-white/60 text-[10px] px-2 py-0.5 rounded border border-white/5 truncate max-w-full" title={variant.styleSpec?.concept}>{variant.styleDirective || variant.styleSpec?.name}</span>}
                {origin && <p className="mt-1 text-[10px] text-white/60 truncate" title={origin}>{origin}</p>}
                {variant && variant.currentFiles.length > 0 && (
                    <button onClick={() => openSaveStyle(variant.id)} className="mt-2 flex items-center gap-1.5 text-[11px] text-white/60 hover:text-white">
                        <Bookmark size={12} /> Save style
                    </button>
                )}
            </div>

            {/* Tabs */}
            <div className="flex gap-4 px-4 mt-2 text-xs font-medium text-white/60 border-b border-white/5">
                <button onClick={() => setTab('variants')} aria-pressed={tab === 'variants'} className={cn("hover:text-white transition-colors py-2 border-b-2", tab === 'variants' ? "text-white border-indigo-500" : "border-transparent")}>Variants</button>
                <button onClick={() => setTab('files')} aria-pressed={tab === 'files'} className={cn("hover:text-white transition-colors py-2 border-b-2", tab === 'files' ? "text-white border-indigo-500" : "border-transparent")}>Files</button>
                <button onClick={() => setTab('style')} aria-pressed={tab === 'style'} className={cn("hover:text-white transition-colors py-2 border-b-2", tab === 'style' ? "text-white border-indigo-500" : "border-transparent")}>Style</button>
                <button onClick={() => setTab('history')} aria-pressed={tab === 'history'} className={cn("hover:text-white transition-colors py-2 border-b-2", tab === 'history' ? "text-white border-indigo-500" : "border-transparent")}>History</button>
            </div>

            <div className="flex-1 overflow-y-auto py-2">
                {tab === 'variants' && (
                    <div className="flex flex-col gap-1 px-2">
                         <div className="px-2 flex items-center justify-between mb-2 mt-2">
                            <span className="text-xs font-medium text-white/60 flex items-center gap-1.5"><Layers size={12} /> Family Tree</span>
                            <IconButton label="Fork this design" onClick={() => variant && openForkModal(variant.id)} className={ICON}><Plus size={14} /></IconButton>
                        </div>
                        {visibleVariants.map(v => (
                            <div
                                key={v.id}
                                onKeyDown={e => {
                                    if (e.key !== 'Escape' || menuOpenId !== v.id) return;
                                    e.preventDefault();
                                    e.stopPropagation();
                                    closeMenu();
                                }}
                                className={cn("group relative flex items-center gap-1 pr-2 rounded-md border transition-all", project.activeVariantId === v.id ? "bg-white/10 border-white/10" : "bg-transparent border-transparent hover:bg-white/5")}
                            >
                                {editingId === v.id ? (
                                    <input
                                        autoFocus
                                        type="text"
                                        value={editName}
                                        aria-label="New design name"
                                        onChange={e => setEditName(e.target.value)}
                                        onFocus={e => e.target.select()}
                                        onBlur={submitRename}
                                        onKeyDown={e => {
                                            if (e.key === 'Enter') submitRename();
                                            else if (e.key === 'Escape') { e.preventDefault(); setEditingId(null); }
                                        }}
                                        className="flex-1 min-w-0 m-2 bg-black/50 border border-indigo-500/50 rounded px-1 py-0.5 text-xs text-white outline-none"
                                    />
                                ) : (
                                    <button
                                        onClick={() => { setActiveVariant(project.id, v.id); onNavigate(); }}
                                        aria-pressed={project.activeVariantId === v.id}
                                        className="flex-1 min-w-0 flex items-center gap-3 p-2 text-left rounded-md"
                                    >
                                        <span aria-hidden className="w-8 h-8 rounded bg-gradient-to-br from-indigo-500/20 to-purple-500/20 flex items-center justify-center border border-white/5 relative shrink-0">
                                            <span className="text-[10px] font-bold text-indigo-300">
                                                {(getVariantDisplayName(v)).charAt(0)}
                                            </span>
                                            {project.activeVariantId === v.id && <span className="absolute -top-1 -right-1"><CheckCircle size={10} className="text-green-500 fill-black" /></span>}
                                        </span>
                                        <span className={cn("flex-1 min-w-0 text-xs font-medium truncate", project.activeVariantId === v.id ? "text-white" : "text-white/70")}>
                                            {getVariantDisplayName(v)}
                                        </span>
                                    </button>
                                )}
                                <IconButton
                                    id={`variant-menu-${v.id}`}
                                    label={`Actions for ${getVariantDisplayName(v)}`}
                                    aria-expanded={menuOpenId === v.id}
                                    onClick={(e) => { e.stopPropagation(); setMenuOpenId(menuOpenId === v.id ? null : v.id); }}
                                    className={cn(ICON, menuOpenId === v.id ? "opacity-100" : "hover-only opacity-0 group-hover:opacity-100 group-focus-within:opacity-100")}
                                >
                                    <MoreHorizontal size={14} />
                                </IconButton>

                                {menuOpenId === v.id && (
                                    <div className="absolute right-0 top-8 w-48 bg-[#18181b] border border-white/10 rounded-lg shadow-xl z-50 py-1 overflow-hidden">
                                         <button onClick={(e) => { e.stopPropagation(); openForkModal(v.id); }} className="w-full text-left px-3 py-2 text-xs text-white/70 hover:bg-white/5 hover:text-white flex items-center gap-2"><GitBranch size={12} /> Fork Variant</button>
                                         <button onClick={(e) => { e.stopPropagation(); handleFullBuild(v.id); }} className="w-full text-left px-3 py-2 text-xs text-indigo-400 hover:bg-white/5 hover:text-indigo-300 flex items-center gap-2"><Zap size={12} /> Full Build</button>
                                         <button onClick={(e) => { e.stopPropagation(); downloadVariantAsZip(v); showSuccess("Downloading Zip..."); }} className="w-full text-left px-3 py-2 text-xs text-white/70 hover:bg-white/5 hover:text-white flex items-center gap-2"><Download size={12} /> Download Code</button>
                                        <div className="h-px bg-white/5 my-1" />
                                        <button onClick={(e) => { e.stopPropagation(); openSaveStyle(v.id); }} className="w-full text-left px-3 py-2 text-xs text-white/70 hover:bg-white/5 hover:text-white flex items-center gap-2"><Bookmark size={12} /> Save Style</button>
                                        <button onClick={(e) => { e.stopPropagation(); closeMenu(); setApplyingStyleTo(v.id); }} className="w-full text-left px-3 py-2 text-xs text-white/70 hover:bg-white/5 hover:text-white flex items-center gap-2"><Palette size={12} /> Apply Style...</button>
                                        <button onClick={(e) => { e.stopPropagation(); closeMenu(); startMoreLikeThis(project.id, v.id); }} className="w-full text-left px-3 py-2 text-xs text-white/70 hover:bg-white/5 hover:text-white flex items-center gap-2"><Shapes size={12} /> More Like This</button>
                                        <div className="h-px bg-white/5 my-1" />
                                        <button onClick={(e) => startRename(e, v)} className="w-full text-left px-3 py-2 text-xs text-white/70 hover:bg-white/5 flex items-center gap-2"><Edit2 size={12} /> Rename</button>
                                        <button onClick={(e) => handleDelete(e, v)} className="w-full text-left px-3 py-2 text-xs text-red-400 hover:bg-red-500/10 flex items-center gap-2"><Trash2 size={12} /> Delete</button>
                                    </div>
                                )}
                            </div>
                        ))}
                        
                        {/* Dotted Random Variation Button */}
                        <button
                            onClick={handleRandomVariation}
                            className="mt-2 mx-1 border border-dashed border-white/10 rounded-lg p-3 hover:border-indigo-500/30 hover:bg-indigo-500/5 transition-all group flex items-center justify-center gap-2"
                        >
                            <Dices size={14} className="text-white/60 group-hover:text-indigo-400 transition-colors" />
                            <span className="text-xs text-white/60 group-hover:text-indigo-300 transition-colors">Radical Variation</span>
                        </button>
                    </div>
                )}

                {tab === 'style' && variant && <StyleAdjust key={variant.id} projectId={project.id} variant={variant} />}

                {tab === 'history' && variant && <HistoryList projectId={project.id} variant={variant} />}

                {tab === 'files' && variant && (
                    <div className="px-4 pt-2">
                         <div className="flex items-center justify-between mb-4">
                            <span className="text-xs font-medium text-white/60">Project Files</span>
                            <IconButton label="New file" onClick={openCreateFile} className={ICON}><Plus size={14} /></IconButton>
                        </div>
                        {isCreatingFile && (
                            <div className="mb-2 flex items-center gap-2">
                                <File size={12} className="text-white/60" />
                                <input autoFocus type="text" value={newFileName} onChange={(e) => setNewFileName(e.target.value)} onBlur={handleCreateFile} aria-label="New file name" onKeyDown={(e) => { if (e.key === 'Enter') handleCreateFile(); if (e.key === 'Escape') { e.preventDefault(); handleCancelCreateFile(); } }} className="bg-black/50 border border-indigo-500/50 rounded px-1 py-0.5 text-xs text-white outline-none w-full" placeholder="filename.css" />
                            </div>
                        )}
                        <div className="space-y-1">
                            {variant.currentFiles.map(file => {
                                const icon = file.name.endsWith('.css') ? <FileType size={12} className="text-blue-400 shrink-0" /> : <FileCode size={12} className="text-orange-400 shrink-0" />;
                                return (
                                    <div key={file.name} className={cn("group flex items-center gap-1 pr-2 rounded transition-colors", variant.activeFileName === file.name ? "bg-indigo-500/10 text-white" : "hover:bg-white/5 text-white/70 hover:text-white")}>
                                        {editingFile === file.name ? (
                                            <div className="flex items-center gap-2 flex-1 py-1.5 pl-2">
                                                {icon}
                                                <input autoFocus aria-label="File name" type="text" value={editFileName} onChange={(e) => setEditFileName(e.target.value)} onBlur={submitFileRename} onKeyDown={(e) => { if (e.key === 'Enter') submitFileRename(); else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fileFieldOpen.current = false; setEditingFile(null); } }} className="bg-black/50 border border-indigo-500/50 rounded px-1 py-0 text-xs text-white outline-none w-full" />
                                            </div>
                                        ) : (
                                            <button onClick={() => handleFileClick(file.name)} aria-pressed={variant.activeFileName === file.name} className="flex items-center gap-2 flex-1 min-w-0 py-1.5 pl-2 text-left rounded">
                                                {icon}
                                                <span className="text-xs truncate">{file.name}</span>
                                            </button>
                                        )}
                                        <div className="hover-only flex items-center gap-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                                            <IconButton label={`Rename ${file.name}`} onClick={(e) => startFileRename(e, file.name)} className={ICON}><Edit2 size={10} /></IconButton>
                                            <IconButton label={`Delete ${file.name}`} onClick={(e) => handleDeleteFile(e, file.name)} className={cn(ICON, "hover:text-red-400")}><Trash2 size={10} /></IconButton>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}
            </div>

            {/* Modals */}
            {savingStyleOf && (
                <SaveStyleDialog
                    key={savingStyleOf}
                    load={signal => readStyle(project.id, savingStyleOf, signal)}
                    origin={{ projectId: project.id, variantId: savingStyleOf }}
                    onClose={() => setSavingStyleOf(null)}
                />
            )}
            {applyingStyleTo && (
                <StylePicker
                    title="Apply a style"
                    tabs={['mine', 'project']}
                    projectId={project.id}
                    onPick={({ styleSpec, styleSource }) => {
                        if (styleSpec && styleSource) {
                            startDerivedVariant(project.id, applyingStyleTo, { kind: 'apply-style', spec: styleSpec, source: styleSource });
                        }
                    }}
                    onClose={() => setApplyingStyleTo(null)}
                />
            )}
            {forkModalOpen && (
                <Dialog title="Fork & Modify" onClose={() => setForkModalOpen(false)} dirty={!!forkName || !!forkInstructions}>
                    <div className="space-y-4">
                        <label className="block">
                            <span className="text-[10px] uppercase text-white/60 font-bold mb-1 block">Variant Name</span>
                            <input data-autofocus type="text" value={forkName} onChange={(e) => setForkName(e.target.value)} className="w-full bg-black/20 border border-white/10 rounded px-3 py-2 text-xs text-white outline-none focus:border-indigo-500/50" placeholder="Variant Name" />
                        </label>
                        <label className="block">
                            <span className="text-[10px] uppercase text-white/60 font-bold mb-1 block">Modification Instructions</span>
                            <textarea value={forkInstructions} onChange={(e) => setForkInstructions(e.target.value)} className="w-full bg-black/20 border border-white/10 rounded px-3 py-2 text-xs text-white outline-none focus:border-indigo-500/50 min-h-[80px]" placeholder="e.g. Change color scheme to blue, add a footer..." />
                        </label>
                    </div>
                    <div className="mt-6 flex justify-end">
                        <button onClick={handleForkVariant} className="bg-white text-black px-4 py-2 rounded text-xs font-bold hover:bg-gray-200">Fork Design</button>
                    </div>
                </Dialog>
            )}
        </div>
    );
};