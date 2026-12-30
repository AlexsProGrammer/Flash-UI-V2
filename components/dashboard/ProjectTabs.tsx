/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useState, useEffect, useRef } from 'react';
import { useProjectStore } from '../../store';
import { useShallow } from 'zustand/react/shallow';
import { PlusIcon, XIcon, LayoutIcon, Settings, Edit2, Github, Twitter } from 'lucide-react';
import { cn } from '../../utils';
import { Project } from '../../types';
import { showUndo } from '../../utils/toastNotifications';
import { IconButton } from '../ui/IconButton';

export const ProjectTabs = () => {
    const { projects, activeProjectId, createProject, setActiveProject, closeProject, toggleSettingsModal, renameProject } = useProjectStore(
        useShallow(s => ({
            projects: s.projects,
            activeProjectId: s.activeProjectId,
            createProject: s.createProject,
            setActiveProject: s.setActiveProject,
            closeProject: s.closeProject,
            toggleSettingsModal: s.toggleSettingsModal,
            renameProject: s.renameProject,
        }))
    );
    
    const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
    const [editTitle, setEditTitle] = useState("");
    const inputRef = useRef<HTMLInputElement>(null);

    const projectList = (Object.values(projects) as Project[]).sort((a, b) => a.createdAt - b.createdAt);

    useEffect(() => {
        if (editingProjectId && inputRef.current) {
            inputRef.current.focus();
            inputRef.current.select();
        }
    }, [editingProjectId]);

    const startEditing = (e: React.MouseEvent, project: Project) => {
        e.stopPropagation();
        setEditingProjectId(project.id);
        setEditTitle(project.title);
    };

    const saveTitle = () => {
        if (editingProjectId) {
            renameProject(editingProjectId, editTitle.trim() || "Untitled Project");
            setEditingProjectId(null);
        }
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter') {
            saveTitle();
        } else if (e.key === 'Escape') {
            setEditingProjectId(null);
        }
    };

    return (
        <header className="relative z-50 flex items-center gap-2 px-2 sm:px-4 h-12 shrink-0 bg-[#09090b]/90 border-b border-white/5 backdrop-blur-md">
            <div className="flex items-center gap-1 sm:mr-4 text-white/60 shrink-0">
                <LayoutIcon size={18} />
                <span className="font-bold text-sm tracking-tight">FlashUI</span>
                <span className="text-xs bg-white/10 px-1.5 py-0.5 rounded max-sm:hidden">v2</span>
            </div>

            <nav aria-label="Projects" className="flex-1 min-w-0 flex items-center">
                {/* Only the tabs scroll */}
                <div className="min-w-0 flex items-center gap-2 overflow-x-auto no-scrollbar">
                    {projectList.map(project => (
                        <div
                            key={project.id}
                            className={cn(
                                "group relative flex shrink-0 items-center gap-1 pr-1 rounded-md text-sm transition-all border border-transparent min-w-[120px] max-w-[220px]",
                                activeProjectId === project.id
                                    ? "bg-white/10 text-white border-white/10 shadow-sm"
                                    : "text-white/60 hover:bg-white/5 hover:text-white"
                            )}
                        >
                            {editingProjectId === project.id ? (
                                <input
                                    ref={inputRef}
                                    type="text"
                                    aria-label="Project name"
                                    value={editTitle}
                                    onChange={(e) => setEditTitle(e.target.value)}
                                    onBlur={saveTitle}
                                    onKeyDown={handleKeyDown}
                                    className="bg-transparent border-none outline-none text-white w-full min-w-[80px] px-3 py-1.5"
                                />
                            ) : (
                                <>
                                    <button
                                        onClick={() => setActiveProject(project.id)}
                                        aria-pressed={activeProjectId === project.id}
                                        title={project.title} // Native tooltip for full name
                                        className="flex-1 min-w-0 truncate text-left pl-3 py-1.5"
                                    >
                                        {project.title || 'Untitled'}
                                    </button>
                                    <div className="hover-only flex items-center opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                                        <IconButton
                                            label={`Rename project ${project.title || 'Untitled'}`}
                                            title="Rename Project"
                                            className="flex items-center justify-center hover:bg-white/20 p-1 rounded text-white/60 hover:text-white transition-colors"
                                            onClick={(e) => startEditing(e, project)}
                                        >
                                            <Edit2 size={12} />
                                        </IconButton>
                                        <IconButton
                                            label={`Close project ${project.title || 'Untitled'}`}
                                            title="Close Project"
                                            className="flex items-center justify-center hover:bg-white/20 p-1 rounded text-white/60 hover:text-white transition-colors"
                                            onClick={() => {
                                                const undo = closeProject(project.id);
                                                if (undo) showUndo(`Closed "${project.title || 'Untitled'}"`, undo);
                                            }}
                                        >
                                            <XIcon size={12} />
                                        </IconButton>
                                    </div>
                                </>
                            )}

                            {/* Active Indicator */}
                            {activeProjectId === project.id && (
                                <div className="absolute bottom-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-white/50 to-transparent" />
                            )}
                        </div>
                    ))}
                </div>

                <IconButton
                    label="New Project"
                    onClick={() => createProject()}
                    className="shrink-0 flex items-center justify-center w-8 h-8 rounded-full text-white/60 hover:bg-white/10 hover:text-white transition-all ml-1"
                >
                    <PlusIcon size={16} />
                </IconButton>
            </nav>

            <div className="flex items-center gap-1 shrink-0">
                <a
                    href="https://github.com/AlexsProGrammer/Flash-UI-V2"
                    target="_blank"
                    rel="noreferrer"
                    className="max-sm:hidden flex items-center justify-center text-white/60 hover:text-white p-2 hover:bg-white/10 rounded-full transition-colors"
                    title="GitHub Repository"
                    aria-label="GitHub Repository"
                >
                    <Github size={18} />
                </a>
                <a
                    href="https://x.com/ammaar"
                    target="_blank"
                    rel="noreferrer"
                    className="max-sm:hidden flex items-center justify-center text-white/60 hover:text-white p-2 hover:bg-white/10 rounded-full transition-colors"
                    title="Original Flash UI by @ammaar"
                    aria-label="Original Flash UI by @ammaar"
                >
                    <Twitter size={18} />
                </a>
                <IconButton
                    label="Global Settings"
                    onClick={() => toggleSettingsModal(true)}
                    className="flex items-center justify-center text-white/60 hover:text-white p-2 hover:bg-white/10 rounded-full transition-colors"
                >
                    <Settings size={18} />
                </IconButton>
            </div>
        </header>
    );
};
