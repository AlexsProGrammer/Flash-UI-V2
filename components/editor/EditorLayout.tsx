/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useState, useRef, useEffect } from 'react';
import { Sidebar } from './Sidebar';
import { PreviewStage } from './PreviewStage';
import { CodeWorkspace } from './CodeWorkspace';
import { Menu, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import { cn } from '../../utils';
import { useProjectStore } from '../../store';
import { variantName } from '../../lib/ai/styles';
import { IconButton } from '../ui/IconButton';
import { useMediaQuery } from '../ui/useMediaQuery';
import { useEditorShortcuts } from './useEditorShortcuts';

const MIN_WIDTH = 200;
const MAX_WIDTH = 600;
const clampWidth = (width: number) => Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, width));

export const EditorLayout = () => {
    const [leftOpen, setLeftOpen] = useState(true);
    const [leftWidth, setLeftWidth] = useState(() => clampWidth(parseInt(localStorage.getItem('flashui_left_width') ?? '') || 260));
    const editorMode = useProjectStore(s => s.editorMode);
    const title = useProjectStore(s => {
        const project = s.activeProjectId ? s.projects[s.activeProjectId] : null;
        const variant = project?.activeVariantId ? project.variants[project.activeVariantId] : null;
        return variant ? variantName(variant) : 'Editor';
    });

    // On a small screen the sidebar lies over the preview, and is closed at first
    const narrow = useMediaQuery('(max-width: 767px)');
    const [drawerOpen, setDrawerOpen] = useState(false);
    const openRef = useRef<HTMLButtonElement>(null);
    const closeRef = useRef<HTMLButtonElement>(null);
    const drawer = narrow && drawerOpen;
    const sidebarShown = narrow ? drawerOpen : leftOpen;

    const isResizingLeft = useRef(false);
    useEditorShortcuts();

    useEffect(() => {
        if (!narrow) setDrawerOpen(false);
    }, [narrow]);

    // The focus follows the drawer in and out
    const wasOpen = useRef(false);
    useEffect(() => {
        if (drawer) closeRef.current?.focus();
        else if (wasOpen.current) openRef.current?.focus();
        wasOpen.current = drawer;
    }, [drawer]);

    const resizeTo = (width: number) => {
        const next = clampWidth(width);
        setLeftWidth(next);
        localStorage.setItem('flashui_left_width', String(next));
    };

    const endResize = (e: React.PointerEvent) => {
        if (!isResizingLeft.current) return;
        isResizingLeft.current = false;
        resizeTo(e.clientX);
    };

    return (
        <div className="flex w-full h-full bg-[#09090b] text-white overflow-hidden relative">

            {drawer && <div aria-hidden className="absolute inset-0 z-[65] bg-black/60" onClick={() => setDrawerOpen(false)} />}

            {/* Left Sidebar */}
            <aside
                aria-label="Designs and files"
                inert={!sidebarShown}
                onKeyDown={e => {
                    if (drawer && e.key === 'Escape' && !e.defaultPrevented) {
                        e.preventDefault();
                        e.stopPropagation();
                        setDrawerOpen(false);
                    }
                }}
                style={narrow ? undefined : { width: leftOpen ? leftWidth : 0 }}
                className={cn(
                    "flex flex-col overflow-hidden border-r border-white/10 duration-300 ease-in-out",
                    narrow
                        ? "absolute inset-y-0 left-0 z-[70] w-[min(320px,85vw)] bg-[#09090b] shadow-2xl"
                        : "relative flex-shrink-0 transition-[width,visibility]",
                    // Visibility only waits while closing, so that the focus can move in at once
                    narrow && (drawerOpen ? "transition-transform" : "-translate-x-full transition-[transform,visibility]"),
                    !sidebarShown && "invisible"
                )}
            >
                {narrow && (
                    <div className="flex justify-end px-3 pt-2 shrink-0">
                        <IconButton ref={closeRef} label="Close sidebar" onClick={() => setDrawerOpen(false)} className="flex items-center justify-center p-2 rounded text-white/60 hover:text-white hover:bg-white/10">
                            <X size={18} />
                        </IconButton>
                    </div>
                )}
                <div style={narrow ? undefined : { width: leftWidth }} className="flex-1 min-h-0">
                    <Sidebar onNavigate={() => setDrawerOpen(false)} />
                </div>
            </aside>

            {/* Left Resizer & Toggle */}
            {!narrow && (
                <div className="relative w-0 z-20 flex items-center justify-center">
                    <div
                        role="separator"
                        aria-label="Sidebar width"
                        aria-orientation="vertical"
                        aria-valuenow={leftWidth}
                        aria-valuemin={MIN_WIDTH}
                        aria-valuemax={MAX_WIDTH}
                        tabIndex={leftOpen ? 0 : -1}
                        className="absolute w-1 h-full hover:bg-indigo-500/50 cursor-col-resize z-10 transition-colors touch-none"
                        onPointerDown={e => {
                            isResizingLeft.current = true;
                            e.currentTarget.setPointerCapture(e.pointerId);
                        }}
                        onPointerMove={e => { if (isResizingLeft.current) setLeftWidth(clampWidth(e.clientX)); }}
                        onPointerUp={endResize}
                        onPointerCancel={() => { isResizingLeft.current = false; }}
                        onKeyDown={e => {
                            if (e.key === 'ArrowLeft') resizeTo(leftWidth - 20);
                            else if (e.key === 'ArrowRight') resizeTo(leftWidth + 20);
                        }}
                    />
                    <IconButton
                        label={leftOpen ? 'Hide sidebar' : 'Show sidebar'}
                        aria-expanded={leftOpen}
                        onClick={() => setLeftOpen(!leftOpen)}
                        className="absolute left-[-12px] top-14 z-30 flex items-center justify-center p-1 bg-[#18181b] border border-white/10 rounded-full text-white/60 hover:text-white shadow-lg"
                    >
                        {leftOpen ? <PanelLeftClose size={12} /> : <PanelLeftOpen size={12} />}
                    </IconButton>
                </div>
            )}

            {/* Main Content Area */}
            <main inert={drawer} className="flex-1 min-w-0 h-full flex flex-col relative z-0">
                {narrow ? (
                    <div className="flex items-center gap-2 px-2 py-1 border-b border-white/5 shrink-0">
                        <IconButton ref={openRef} label="Open sidebar" aria-expanded={drawerOpen} onClick={() => setDrawerOpen(true)} className="flex items-center justify-center p-2 rounded text-white/60 hover:text-white hover:bg-white/10">
                            <Menu size={18} />
                        </IconButton>
                        <h1 className="text-sm font-semibold truncate">{title}</h1>
                    </div>
                ) : <h1 className="sr-only">{title}</h1>}

                <div className="flex-1 relative overflow-hidden">
                    {/* Preview Stage. Always mounted, so the page keeps its state */}
                    <div className={cn(
                        "absolute",
                        editorMode === 'split' ? "inset-x-0 top-0 h-1/2 border-b md:inset-y-0 md:right-auto md:h-full md:w-1/2 md:border-b-0 md:border-r border-white/10" : "inset-0",
                        editorMode === 'code' ? "z-0 invisible" : "z-10 visible"
                    )}>
                        <PreviewStage />
                    </div>

                    {/* Code Workspace */}
                    {editorMode !== 'preview' && (
                        <div className={cn("absolute bg-[#09090b]", editorMode === 'split' ? "inset-x-0 bottom-0 h-1/2 md:inset-y-0 md:left-auto md:h-full md:w-1/2" : "inset-0 z-10")}>
                            <CodeWorkspace />
                        </div>
                    )}
                </div>
            </main>
        </div>
    );
};
