/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useProjectStore } from '../../store';
import { useShallow } from 'zustand/react/shallow';
import { ProjectTabs } from './ProjectTabs';
import { InputDeck } from './InputDeck';
import DottedGlowBackground from '../DottedGlowBackground';
import { PlusIcon, Grid, Plus, Edit2, Dices, Download, Upload, FileJson, Palette } from 'lucide-react';
import ArtifactCard from '../ArtifactCard';
import { StyleChoice, Variant } from '../../types';
import { originLabel, variantName } from '../../lib/ai/styles';
import { Dialog } from '../ui/Dialog';
import { IconButton } from '../ui/IconButton';
import { RemoveBadge } from '../ui/RemoveBadge';
import { StylePicker, choiceLabel } from '../styles/StylePicker';
import { showSuccess } from '../../utils/toastNotifications';
import { requireApiKey, startNewVariant } from '../../lib/ai/jobs';
import { useAttachedImages } from '../useAttachedImages';
import { pickRandomStyles } from '../../lib/projectDefaults';
import { BoldnessPicker } from './BoldnessPicker';
import { downloadProjectAsZip, exportProjectAsJson } from '../../lib/export';

export const Dashboard = () => {
    const { createProject, setViewMode, setActiveVariant, renameProject, updateProjectSettings } = useProjectStore(
        useShallow(s => ({
            createProject: s.createProject,
            setViewMode: s.setViewMode,
            setActiveVariant: s.setActiveVariant,
            renameProject: s.renameProject,
            updateProjectSettings: s.updateProjectSettings,
        }))
    );
    const activeProject = useProjectStore(s => s.activeProjectId ? s.projects[s.activeProjectId] : null);
    const activeProjectId = activeProject?.id;

    const [isRenaming, setIsRenaming] = useState(false);
    const [showNewDesignModal, setShowNewDesignModal] = useState(false);
    
    // New Design Modal State
    const [newDesignStyle, setNewDesignStyle] = useState<StyleChoice>({ styleDirective: '' });
    // Which style dialog is open: the choice for the new design, or the library
    const [styleDialog, setStyleDialog] = useState<'pick' | 'library' | null>(null);
    const [familyId, setFamilyId] = useState<string | null>(null);
    // Null while the project prompt is used unchanged
    const [newDesignPrompt, setNewDesignPrompt] = useState<string | null>(null);
    const [newDesignName, setNewDesignName] = useState("");
    const [newDesignInstructions, setNewDesignInstructions] = useState("");
    const {
        images: attachedImages, addFromInput: handleImageChange,
        remove: removeAttachedImage, clear: clearAttachedImages
    } = useAttachedImages();
    const imageInputRef = useRef<HTMLInputElement>(null);

    const hasVariants = activeProject && Object.keys(activeProject.variants).length > 0;

    // A changed prompt belongs to the project it was typed for
    useEffect(() => {
        setNewDesignPrompt(null);
        setFamilyId(null);
    }, [activeProjectId]);

    const clearNewDesign = () => {
        setNewDesignPrompt(null);
        setNewDesignName("");
        setNewDesignInstructions("");
        clearAttachedImages();
    };

    const usedStyles = () => Object.values(activeProject?.variants ?? {}).map(v => (v as Variant).styleDirective);

    const openNewDesignModal = () => {
        // Empty leaves the style to the AI
        setNewDesignStyle({ styleDirective: '' });
        setShowNewDesignModal(true);
    };

    const handleImageUploadClick = () => {
        imageInputRef.current?.click();
    };

    // Stable, so that a change to one variant leaves the other cards alone
    const openVariant = useCallback((variantId: string) => {
        if (activeProjectId) {
            setActiveVariant(activeProjectId, variantId);
            setViewMode('editor');
        }
    }, [activeProjectId, setActiveVariant, setViewMode]);

    const handleExportProject = () => {
        if (activeProject) {
            exportProjectAsJson(activeProject);
            showSuccess("Project exported");
        }
    };

    const handleDownloadAll = () => {
        if (activeProject) {
            downloadProjectAsZip(activeProject);
            showSuccess("Project downloaded as Zip");
        }
    };

    const handleRenameSubmit = (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const input = e.currentTarget.elements.namedItem('projectTitle') as HTMLInputElement;
        if (input && activeProject) {
            renameProject(activeProject.id, input.value);
        }
        setIsRenaming(false);
    };

    const handleCreateDesign = async () => {
        // Keep the form open if there is no key
        if (!activeProject || !requireApiKey()) return;
        setShowNewDesignModal(false);

        const succeeded = await startNewVariant(activeProject.id, {
            ...newDesignStyle,
            name: newDesignName,
            instructions: newDesignInstructions,
            prompt: newDesignPrompt ?? undefined,
            images: attachedImages
        });

        if (succeeded) clearNewDesign();
    };

    const randomizeNewDesignTitle = () => {
        setNewDesignStyle({ styleDirective: pickRandomStyles(1, [...usedStyles(), newDesignStyle.styleDirective])[0] });
    };

    const variants = Object.values(activeProject?.variants ?? {}) as Variant[];
    const familyOf = (rootId: string) => variants.filter(v => v.id === rootId || v.rootId === rootId);
    const family = familyId ? familyOf(familyId) : [];

    return (
        <div className="relative w-full h-full flex flex-col bg-[#09090b] text-white overflow-hidden">
            <DottedGlowBackground />
            
            <ProjectTabs />

            <main className="relative z-10 flex-1 flex flex-col pt-4 sm:pt-6 overflow-hidden">
                {activeProject ? (
                    hasVariants ? (
                        <div data-scroll-root className="flex-1 flex flex-col px-4 sm:px-8 overflow-y-auto pb-12">
                            <div className="flex flex-wrap items-center justify-between gap-3 mb-6 shrink-0">
                                <div className="group flex items-center gap-3 min-w-0 max-w-full">
                                    {isRenaming ? (
                                        <form onSubmit={handleRenameSubmit} onBlur={handleRenameSubmit}>
                                            <input 
                                                name="projectTitle"
                                                autoFocus
                                                type="text" 
                                                aria-label="Project name"
                                                onKeyDown={e => { if (e.key === 'Escape') { e.currentTarget.value = activeProject.title; setIsRenaming(false); } }}
                                                defaultValue={activeProject.title}
                                                className="text-2xl font-bold bg-transparent border-b border-white/20 outline-none text-white min-w-[200px] max-w-full"
                                            />
                                        </form>
                                    ) : (
                                        <h1 className="text-2xl font-bold text-white min-w-0">
                                            <button
                                                onClick={() => setIsRenaming(true)}
                                                title="Rename project"
                                                className="max-w-full flex items-center gap-3 text-left hover:text-white/90"
                                            >
                                                <span className="truncate">{activeProject.title}</span>
                                                <Edit2 size={16} aria-hidden className="shrink-0 opacity-0 group-hover:opacity-50 group-focus-within:opacity-50 hover-only transition-opacity" />
                                            </button>
                                        </h1>
                                    )}
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <IconButton
                                        label="Export Project JSON"
                                        onClick={handleExportProject}
                                        className="text-xs bg-white/5 hover:bg-white/10 px-3 py-1.5 rounded transition-colors flex items-center gap-2 justify-center text-white/70"
                                    >
                                        <FileJson size={14} />
                                    </IconButton>
                                    <IconButton
                                        label="Download All Variants (Zip)"
                                        onClick={handleDownloadAll}
                                        className="text-xs bg-white/5 hover:bg-white/10 px-3 py-1.5 rounded transition-colors flex items-center gap-2 justify-center text-white/70"
                                    >
                                        <Download size={14} />
                                    </IconButton>
                                    <button
                                        onClick={() => setStyleDialog('library')}
                                        className="text-xs bg-white/5 hover:bg-white/10 px-3 py-1.5 rounded transition-colors flex items-center gap-2 text-white/70"
                                    >
                                        <Palette size={14} /> Styles
                                    </button>
                                    <div className="w-px h-4 bg-white/10 mx-1 max-sm:hidden"></div>
                                    <button 
                                        onClick={() => createProject()} 
                                        className="text-xs bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded transition-colors"
                                    >
                                        New Project
                                    </button>
                                </div>
                            </div>
                            
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                                {variants
                                    .filter(v => v.isMain)
                                    .map(variant => (
                                    <ArtifactCard 
                                        key={variant.id}
                                        projectId={activeProject.id}
                                        variant={variant}
                                        origin={originLabel(variant, activeProject.variants)}
                                        forkCount={familyOf(variant.id).length - 1}
                                        onShowFamily={setFamilyId}
                                        onOpen={openVariant}
                                    />
                                ))}

                                <button 
                                    onClick={openNewDesignModal}
                                    className="h-[320px] rounded-xl border border-dashed border-white/10 hover:border-white/30 bg-white/5 hover:bg-white/10 flex flex-col items-center justify-center gap-4 transition-all group"
                                >
                                    <div className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center group-hover:scale-110 transition-transform">
                                        <Plus size={24} className="text-white/60 group-hover:text-white" />
                                    </div>
                                    <span className="text-sm text-white/60 font-medium group-hover:text-white/70">Create New Design</span>
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="flex-1 overflow-y-auto">
                            <InputDeck />
                        </div>
                    )
                ) : (
                    <div className="flex flex-col items-center justify-center h-[60dvh] gap-6 animate-in fade-in zoom-in duration-500">
                        <div className="w-16 h-16 bg-white/5 rounded-2xl flex items-center justify-center border border-white/10 shadow-2xl">
                            <Grid size={32} className="text-white/60" />
                        </div>
                        <h1 className="text-4xl font-bold tracking-tight text-white/90">Flash UI <span className="text-white/60 font-light">v2</span></h1>
                        <button 
                            onClick={() => createProject()}
                            className="flex items-center gap-2 bg-white text-black px-6 py-3 rounded-full font-medium hover:scale-105 transition-transform"
                        >
                            <PlusIcon size={18} />
                            Start New Project
                        </button>
                    </div>
                )}
            </main>

            {family.length > 0 && activeProject && (
                <Dialog title={`${variantName(family.find(v => v.id === familyId) ?? family[0])} and its forks`} onClose={() => setFamilyId(null)} size="lg">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {family.map(variant => (
                            <ArtifactCard
                                key={variant.id}
                                projectId={activeProject.id}
                                variant={variant}
                                origin={originLabel(variant, activeProject.variants)}
                                onOpen={openVariant}
                            />
                        ))}
                    </div>
                </Dialog>
            )}

            {/* Create Design Modal */}
            {showNewDesignModal && (
                <Dialog
                    title="Create New Design"
                    onClose={() => setShowNewDesignModal(false)}
                    dirty={newDesignPrompt !== null || !!newDesignName || !!newDesignInstructions}
                    onDiscard={clearNewDesign}
                >
                        <div className="space-y-4">
                            <div>
                                <label htmlFor="new-design-prompt" className="text-[10px] uppercase text-white/60 font-bold tracking-wider mb-2 block">Prompt</label>
                                <textarea
                                    id="new-design-prompt"
                                    data-autofocus
                                    value={newDesignPrompt ?? activeProject?.prompt ?? ''}
                                    onChange={(e) => setNewDesignPrompt(e.target.value)}
                                    className="w-full bg-black/20 border border-white/10 rounded px-3 py-2 text-xs text-white outline-none focus:border-indigo-500/50 min-h-[60px]"
                                    placeholder="What should this design be?"
                                ></textarea>
                            </div>
                            <div>
                                <span className="text-[10px] uppercase text-white/60 font-bold tracking-wider mb-2 block">Style</span>
                                <div className="flex gap-2">
                                    <button
                                        onClick={() => setStyleDialog('pick')}
                                        aria-label={`Style: ${choiceLabel(newDesignStyle) || 'Let the AI decide'}. Change`}
                                        className="flex-1 min-w-0 flex items-center gap-2 bg-black/20 border border-white/10 rounded px-3 py-2 text-sm text-left hover:border-white/30"
                                    >
                                        <Palette size={14} className="text-white/60 shrink-0" />
                                        <span className="truncate">{choiceLabel(newDesignStyle) || 'Let the AI decide'}</span>
                                    </button>
                                    <IconButton
                                        label="Random Style"
                                        onClick={randomizeNewDesignTitle}
                                        className="flex items-center justify-center p-2 bg-white/5 border border-white/10 rounded hover:bg-white/10 hover:text-indigo-400 transition-colors"
                                    >
                                        <Dices size={18} />
                                    </IconButton>
                                </div>
                            </div>
                            {activeProject && (
                                <BoldnessPicker
                                    value={activeProject.globalSettings.boldness}
                                    onChange={boldness => updateProjectSettings(activeProject.id, { boldness })}
                                />
                            )}
                             <div>
                                <label htmlFor="new-design-name" className="text-[10px] uppercase text-white/60 font-bold tracking-wider mb-2 block">Variant Name (Optional)</label>
                                <input 
                                    id="new-design-name"
                                    type="text" 
                                    value={newDesignName}
                                    onChange={(e) => setNewDesignName(e.target.value)}
                                    className="w-full bg-black/20 border border-white/10 rounded px-3 py-2 text-sm text-white outline-none focus:border-indigo-500/50"
                                    placeholder="My Cool Variant"
                                />
                            </div>
                            <div>
                                <label htmlFor="new-design-instructions" className="text-[10px] uppercase text-white/60 font-bold tracking-wider mb-2 block">Extra Instructions</label>
                                <textarea 
                                    id="new-design-instructions"
                                    value={newDesignInstructions}
                                    onChange={(e) => setNewDesignInstructions(e.target.value)}
                                    className="w-full bg-black/20 border border-white/10 rounded px-3 py-2 text-xs text-white outline-none focus:border-indigo-500/50 min-h-[80px]"
                                    placeholder="Additional requirements for this design..."
                                ></textarea>
                            </div>

                            <div>
                                <span className="text-[10px] uppercase text-white/60 font-bold tracking-wider mb-2 block">Reference Images</span>
                                <div className="flex flex-wrap gap-4 pt-2 mb-2">
                                    {attachedImages.map((img, idx) => (
                                        <div key={idx} className="relative group">
                                            <img src={img} alt="Reference" className="h-12 w-12 object-cover rounded border border-white/10" />
                                            <RemoveBadge label={`Remove reference image ${idx + 1}`} onClick={() => removeAttachedImage(idx)} />
                                        </div>
                                    ))}
                                    <IconButton
                                        label="Add Image"
                                        onClick={handleImageUploadClick}
                                        className="h-12 w-12 rounded border border-dashed border-white/20 flex items-center justify-center text-white/60 hover:text-white hover:border-white/40 transition-colors"
                                    >
                                        <Upload size={14} />
                                    </IconButton>
                                </div>
                                <input 
                                    type="file" 
                                    ref={imageInputRef} 
                                    className="hidden" 
                                    accept="image/*" 
                                    multiple
                                    onChange={handleImageChange} 
                                />
                            </div>
                        </div>

                        <div className="mt-8 flex justify-end">
                            <button 
                                onClick={handleCreateDesign}
                                className="bg-white text-black px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-200"
                            >
                                Generate Design
                            </button>
                        </div>
                </Dialog>
            )}

            {styleDialog === 'pick' && (
                <StylePicker
                    title="Choose a style"
                    projectId={activeProject?.id}
                    value={newDesignStyle}
                    onPick={setNewDesignStyle}
                    onClose={() => setStyleDialog(null)}
                />
            )}
            {styleDialog === 'library' && <StylePicker title="My styles" tabs={['mine']} onClose={() => setStyleDialog(null)} />}
        </div>
    );
};