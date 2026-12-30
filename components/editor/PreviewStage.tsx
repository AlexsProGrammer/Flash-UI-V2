/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useState, useMemo, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import { useProjectStore } from '../../store';
import { 
    Monitor, Smartphone, Tablet, Moon, Sun, Maximize2, X, RefreshCw, History,
    Pencil, MousePointer2, SquareMousePointer, Square, Type, Undo2, Eraser, Send, GripVertical, Plus, AlertTriangle
} from 'lucide-react';
import { cn } from '../../utils';
import { buildPreview } from '../../lib/preview/buildPreview';
import { describeArea, sendToPreview, usePreviewMessages } from '../../lib/preview/bridge';
import { annotationPrompt } from '../../lib/ai/prompts';
import { previousStep, sameFiles } from '../../lib/history';
import { Annotation, FileAsset, Point, Rect } from '../../types';
import { showInfo } from '../../utils/toastNotifications';
import { Annotator, AnnotationTool } from './Annotator';
import { HistoryControls } from './HistoryControls';
import { runShortcut } from './useEditorShortcuts';
import { requireApiKey, startRevision } from '../../lib/ai/jobs';
import { VariantError } from '../VariantError';
import { GenerationProgress } from '../GenerationProgress';
import { Inspector } from './Inspector';
import { SelectionOverlay } from './SelectionOverlay';
import { useSelectMode } from './useSelectMode';
import { IconButton } from '../ui/IconButton';

type DeviceMode = 'desktop' | 'tablet' | 'mobile';

const DEVICES = [
    { id: 'desktop', label: 'Desktop width', Icon: Monitor },
    { id: 'tablet', label: 'Tablet width', Icon: Tablet },
    { id: 'mobile', label: 'Phone width', Icon: Smartphone }
] as const;

const TOOLS = [
    { id: 'cursor', label: 'Pointer', Icon: MousePointer2 },
    { id: 'rect', label: 'Rectangle', Icon: Square },
    { id: 'text', label: 'Text note', Icon: Type },
    { id: 'pen', label: 'Pen', Icon: Pencil }
] as const;

const BRUSHES = [['#ef4444', 'Red'], ['#22c55e', 'Green'], ['#3b82f6', 'Blue'], ['#ffffff', 'White']];

const BAR_BUTTON = "flex items-center justify-center p-2 rounded text-white/60 hover:bg-white/5 hover:text-white transition-all";

const NO_SHAPES: Annotation[] = [];
const TOP: Point = { x: 0, y: 0 };

/** The part of the page that a shape covers. A note is a small spot. */
function areaOf(shape: Annotation): Rect {
    if (shape.type === 'rect') return shape.rect;
    if (shape.type === 'text') return { x: shape.at.x - 4, y: shape.at.y - 4, w: 8, h: 8 };
    const xs = shape.points.map(p => p.x);
    const ys = shape.points.map(p => p.y);
    const x = Math.min(...xs), y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** Whether the page styles a `.dark` class, so that switching it on does something. */
function hasDarkStyle(files: FileAsset[]): boolean {
    return files.some(file => {
        const css = file.name.endsWith('.css') ? file.content
            : file.name.endsWith('.html') ? (file.content.match(/<style[\s\S]*?<\/style>/gi) ?? []).join('')
            : '';
        return /\.dark(?![\w-])/.test(css);
    });
}

export const PreviewStage = () => {
    const project = useProjectStore(s => s.activeProjectId ? s.projects[s.activeProjectId] : null);
    const [device, setDevice] = useState<DeviceMode>('desktop');
    const [rotated, setRotated] = useState(false);
    const [darkMode, setDarkMode] = useState(false);
    const [scriptError, setScriptError] = useState<string | null>(null);
    const [isFullScreen, setIsFullScreen] = useState(false);
    const [refreshKey, setRefreshKey] = useState(0);
    const [scale, setScale] = useState(1);
    
    // Annotation State
    const [isAnnotating, setIsAnnotating] = useState(false);
    const [activeTool, setActiveTool] = useState<AnnotationTool>('cursor');
    const [brushColor, setBrushColor] = useState('#ef4444'); // Default red
    const [scroll, setScroll] = useState<Point>(TOP);
    const [comparing, setComparing] = useState(false);
    const sendingRef = useRef(false);
    const compareRef = useRef<HTMLIFrameElement>(null);

    // Toolbar Dragging State
    const [toolbarPosition, setToolbarPosition] = useState({ x: 0, y: 0 });
    const isDraggingRef = useRef(false);
    const dragStartRef = useRef({ x: 0, y: 0 });

    const containerRef = useRef<HTMLDivElement>(null);
    const iframeRef = useRef<HTMLIFrameElement>(null);

    const variant = project?.activeVariantId ? project.variants[project.activeVariantId] : null;
    
    // Kept in the store, so they are still there after a failed request
    const draft = useProjectStore(state => variant ? state.drafts[variant.id] : undefined);
    const { updateDraft, clearDraft } = useProjectStore.getState();
    const shapes = draft?.shapes ?? NO_SHAPES;
    const chatInput = draft?.text ?? '';
    const variantId = variant?.id;
    const changeDraft = useCallback((change: Parameters<typeof updateDraft>[1]) => {
        if (variantId) updateDraft(variantId, change);
    }, [variantId, updateDraft]);

    // Status Check
    const isGenerating = variant?.status === 'generating' || variant?.status === 'streaming';

    // While a request runs, the page it has written so far is shown
    const streamed = useProjectStore(state => variant ? state.streams[variant.id]?.preview : undefined);
    // A version of an element that is being looked at
    const suggestion = useProjectStore(state => variant ? state.suggestions[variant.id] : undefined);
    const offered = suggestion && variant && sameFiles(suggestion.base, variant.currentFiles)
        ? suggestion.options[suggestion.shown]
        : undefined;
    const files = (isGenerating && streamed) || offered || variant?.currentFiles;

    const canToggleDark = useMemo(() => hasDarkStyle(files ?? []), [files]);
    const dark = darkMode && canToggleDark;

    // Typing would otherwise reload the page on every key press. In the code view
    // the page can't be seen, so it isn't updated at all.
    const editorMode = useProjectStore(state => state.editorMode);
    const shownFiles = useDebounced(files, editorMode === 'split' ? 400 : 0, variantId, editorMode === 'code');

    const srcDoc = useMemo(
        () => buildPreview(shownFiles ?? [], { dark }),
        [shownFiles, dark]
    );

    const previous = variant && !isGenerating ? previousStep(variant) : undefined;
    const compareDoc = useMemo(
        () => comparing && previous ? buildPreview(previous.files, { dark }) : '',
        [comparing, previous?.id, dark]
    );

    // A style slider is shown on the loaded page, before it is written to the files
    const variablePreview = useProjectStore(state => variant ? state.variablePreviews[variant.id] : undefined);
    const previewed = useRef<{ names: string[]; srcDoc: string }>({ names: [], srcDoc: '' });
    useEffect(() => {
        const before = previewed.current;
        previewed.current = { names: Object.keys(variablePreview ?? {}), srcDoc };
        if (variablePreview) sendToPreview(iframeRef.current, { type: 'variables', values: variablePreview });
        // A new document has the written values, and taking back would flash the old ones
        else if (before.srcDoc === srcDoc && before.names.length > 0) {
            sendToPreview(iframeRef.current, { type: 'variables', values: Object.fromEntries(before.names.map(n => [n, ''])) });
        }
    }, [variablePreview, srcDoc]);

    // A cut-off reply can leave files but no page
    const hasPage = !!variant?.currentFiles.some(f => f.name === 'index.html');

    const selection = useSelectMode(iframeRef, project?.id, variantId);
    const selecting = selection.on && !isGenerating && hasPage;
    // Drawing and selecting both need the clicks
    useEffect(() => {
        if (!selection.on) return;
        setIsAnnotating(false);
        setActiveTool('cursor');
    }, [selection.on]);

    // A new version of the page starts at the top. It is scrolled back once it has loaded.
    const scrollRef = useRef(scroll);
    scrollRef.current = scroll;
    const restoreScroll = useRef<Point | null>(null);
    const shownVariant = useRef(variantId);
    useLayoutEffect(() => {
        const sameDesign = shownVariant.current === variantId;
        shownVariant.current = variantId;
        restoreScroll.current = sameDesign ? restoreScroll.current ?? scrollRef.current : null;
        if (!sameDesign) setScroll(TOP);
    }, [srcDoc, refreshKey, variantId]);

    const handleLoad = () => {
        if (restoreScroll.current) sendToPreview(iframeRef.current, { type: 'scrollTo', ...restoreScroll.current });
        restoreScroll.current = null;
        selection.restore();
    };

    // An error belongs to one load of the page. Clear it before the next one can report.
    useLayoutEffect(() => setScriptError(null), [srcDoc, refreshKey, isGenerating]);

    usePreviewMessages(iframeRef, (message) => {
        if (message.type === 'error') setScriptError(message.message);
        else if (message.type === 'link') showInfo('Links don\'t open in the preview', message.href, 'preview-link');
        else if (message.type === 'scroll') {
            if (!restoreScroll.current) setScroll({ x: message.x, y: message.y });
        }
        // Only keys the user pressed in the preview, not messages the page makes up
        else if (message.type === 'shortcut') {
            if (document.activeElement === iframeRef.current) runShortcut(message.action);
        }
        else selection.handleMessage(message);
    });

    const getDimensions = () => {
        if (device === 'mobile') return rotated ? { w: 720, h: 375 } : { w: 375, h: 720 };
        if (device === 'tablet') return rotated ? { w: 1024, h: 768 } : { w: 768, h: 1024 };
        return { w: '100%', h: '100%' };
    };

    const dims = getDimensions();
    const isDesktop = device === 'desktop';

    // Auto-scale logic
    useEffect(() => {
        if (isDesktop) {
            setScale(1);
            return;
        }

        const calculateScale = () => {
            if (!containerRef.current) return;
            const containerWidth = containerRef.current.clientWidth;
            const containerHeight = containerRef.current.clientHeight;
            
            // Add padding to calculation
            const availableW = containerWidth - 64; 
            const availableH = containerHeight - 64;

            const targetW = typeof dims.w === 'number' ? dims.w : availableW;
            const targetH = typeof dims.h === 'number' ? dims.h : availableH;

            const scaleW = availableW / targetW;
            const scaleH = availableH / targetH;

            // Fit containment
            const newScale = Math.min(scaleW, scaleH, 1);
            setScale(newScale);
        };

        const observer = new ResizeObserver(calculateScale);
        if (containerRef.current) observer.observe(containerRef.current);
        calculateScale(); // Initial cal

        return () => observer.disconnect();
    }, [device, rotated, dims, isDesktop]);

    const dragBar = (e: React.PointerEvent<HTMLDivElement>) => {
        if (!isDraggingRef.current) return;
        const dx = e.clientX - dragStartRef.current.x;
        const dy = e.clientY - dragStartRef.current.y;
        dragStartRef.current = { x: e.clientX, y: e.clientY };
        // It stays inside the screen. Y is 0 at the bottom and negative further up.
        const bar = e.currentTarget.parentElement!;
        const limit = Math.max(0, (window.innerWidth - bar.offsetWidth) / 2);
        setToolbarPosition(prev => ({
            x: Math.max(-limit, Math.min(limit, prev.x + dx)),
            y: Math.max(-window.innerHeight + 150, Math.min(0, prev.y + dy))
        }));
    };

    const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
        isDraggingRef.current = true;
        dragStartRef.current = { x: e.clientX, y: e.clientY };
        e.currentTarget.setPointerCapture(e.pointerId);
    };

    const endDrag = () => { isDraggingRef.current = false; };

    const handleReload = () => {
        setRefreshKey(prev => prev + 1);
    };

    const toggleAnnotationMode = () => {
        if (!isAnnotating) selection.setOn(false);
        setIsAnnotating(!isAnnotating);
        if (!isAnnotating) setActiveTool('pen');
        else setActiveTool('cursor');
    };

    const handleSendFeedback = async () => {
        const frame = iframeRef.current;
        if (!project || !variant || !frame || sendingRef.current) return;

        const text = chatInput.trim();
        const notes = shapes.flatMap(s => s.type === 'text' ? [s.content] : []);
        if (!text && notes.length === 0) {
            if (shapes.length > 0) showInfo('Write what should change, or add a text note.', undefined, 'annotate-hint');
            return;
        }
        if (!requireApiKey()) return;

        sendingRef.current = true;
        try {
            const view = { width: frame.clientWidth, height: frame.clientHeight };
            const marks = await Promise.all(shapes.map(async shape => {
                const area = areaOf(shape);
                return { shape, area, elements: await describeArea(frame, area) };
            }));
            const request = startRevision(project.id, variant.id, {
                instruction: marks.length > 0 ? annotationPrompt(view, marks, text) : text,
                description: `Feedback: ${text || notes.join('; ')}`
            });
            sendingRef.current = false;
            // A failed request keeps the drawings and the text, to send them again
            if (await request) setIsAnnotating(false);
        } finally {
            sendingRef.current = false;
        }
    };

    return (
        <div className={cn("flex flex-col bg-[#121214] overflow-hidden relative w-full h-full", isFullScreen && "fixed inset-0 z-50")}>
            {/* Toolbar */}
            <div role="toolbar" aria-label="Preview" className="min-h-12 py-1 gap-1 border-b border-white/5 bg-[#09090b] flex flex-wrap items-center justify-between px-2 md:px-4 shrink-0 z-10">
                {/* A phone already shows the page at its own width */}
                <div className="hidden sm:flex items-center gap-1 bg-white/5 p-1 rounded-lg">
                    {DEVICES.map(({ id, label, Icon }) => (
                        <IconButton key={id} label={label} aria-pressed={device === id} onClick={() => setDevice(id)} className={cn("flex items-center justify-center p-1.5 rounded transition-colors", device === id ? "bg-white/10 text-white" : "text-white/60 hover:text-white")}>
                            <Icon size={16} />
                        </IconButton>
                    ))}
                </div>

                <div className="ml-auto flex flex-wrap items-center justify-end gap-1 md:gap-2">
                    {project && variant && (
                        <>
                            <HistoryControls projectId={project.id} variant={variant} />
                            <button
                                onPointerDown={() => setComparing(true)}
                                onPointerUp={() => setComparing(false)}
                                onPointerLeave={() => setComparing(false)}
                                onPointerCancel={() => setComparing(false)}
                                onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') setComparing(true); }}
                                onKeyUp={() => setComparing(false)}
                                onBlur={() => setComparing(false)}
                                disabled={!previous}
                                className={cn("p-2 rounded text-white/60 hover:bg-white/5 hover:text-white transition-all disabled:opacity-30 disabled:pointer-events-none", comparing && "text-indigo-300 bg-white/10")}
                                title="Hold to compare with the previous version"
                                aria-label="Hold to compare"
                            >
                                <History size={16} />
                            </button>
                            <div className="h-4 w-px bg-white/10 mx-1" />
                        </>
                    )}

                    <button
                        onClick={() => selection.setOn(!selection.on)}
                        aria-pressed={selection.on}
                        aria-label="Select"
                        className={cn("p-2 rounded transition-all flex items-center gap-2 border border-transparent", selection.on ? "bg-indigo-500/20 text-indigo-400 border-indigo-500/50" : "text-white/60 hover:bg-white/5 hover:text-white")}
                        title="Select an element (V)"
                    >
                        <SquareMousePointer size={16} />
                        {selection.on && <span className="text-xs font-medium">Select</span>}
                    </button>

                     <button 
                        onClick={toggleAnnotationMode}
                        className={cn("p-2 rounded transition-all flex items-center gap-2 border border-transparent", isAnnotating ? "bg-indigo-500/20 text-indigo-400 border-indigo-500/50" : "text-white/60 hover:bg-white/5 hover:text-white")}
                        title="Annotate & Edit"
                        aria-label={isAnnotating ? 'Editing: annotations are on' : 'Annotate'}
                        aria-pressed={isAnnotating}
                    >
                        <Pencil size={16} />
                        {isAnnotating && <span className="text-xs font-medium">Editing</span>}
                    </button>

                    <div className="h-4 w-px bg-white/10 mx-1" />

                    <IconButton label="Reload Preview" onClick={handleReload} className={BAR_BUTTON}>
                        <RefreshCw size={16} />
                    </IconButton>

                    <IconButton
                        label={isFullScreen ? "Exit Full Screen" : "Full Screen"}
                        onClick={() => setIsFullScreen(!isFullScreen)}
                        className={cn(BAR_BUTTON, isFullScreen && "text-indigo-400")}
                    >
                        {isFullScreen ? <X size={16} /> : <Maximize2 size={16} />}
                    </IconButton>

                    {canToggleDark && (
                        <>
                            <div className="h-4 w-px bg-white/10 mx-1" />
                            <IconButton
                                label="Dark mode of the page"
                                aria-pressed={darkMode}
                                onClick={() => setDarkMode(!darkMode)}
                                className={cn(BAR_BUTTON, darkMode && "text-indigo-300")}
                            >
                                {darkMode ? <Moon size={16} /> : <Sun size={16} />}
                            </IconButton>
                        </>
                    )}
                </div>
            </div>

            {/* Stage */}
            <div className="flex-1 min-h-0 flex flex-col md:flex-row relative">
            <div 
                ref={containerRef}
                className={cn("flex-1 min-w-0 min-h-0 flex items-center justify-center overflow-hidden bg-[url('/noise.svg')] relative", isDesktop ? "p-0" : "p-8")}
            >
                <div 
                    className={cn("relative transition-all duration-300 ease-out shadow-2xl bg-white origin-center")}
                    style={{
                        width: isDesktop ? '100%' : dims.w,
                        height: isDesktop ? '100%' : dims.h,
                        transform: isDesktop ? 'none' : `scale(${scale})`,
                        borderRadius: isDesktop ? '0' : (device === 'tablet' ? '12px' : '24px'),
                        border: isDesktop ? 'none' : (device === 'tablet' ? '1px solid #333' : '8px solid #1a1a1a'),
                        overflow: 'hidden'
                    }}
                >
                    {variant ? (
                        isGenerating && project ? (
                            <div className="w-full h-full relative">
                                {streamed && (
                                    <iframe
                                        srcDoc={srcDoc}
                                        title="Preview"
                                        className="w-full h-full border-none bg-white"
                                        sandbox="allow-scripts allow-forms"
                                    />
                                )}
                                <GenerationProgress projectId={project.id} variantId={variant.id} />
                            </div>
                        ) : project && variant.error && !hasPage ? (
                            <VariantError projectId={project.id} variant={variant} />
                        ) : (
                            <>
                                {isAnnotating && (
                                    <Annotator
                                        key={variant.id}
                                        tool={activeTool}
                                        color={brushColor}
                                        shapes={shapes}
                                        scroll={scroll}
                                        onAdd={shape => changeDraft(d => ({ shapes: [...d.shapes, shape] }))}
                                        onScroll={(at, dx, dy) => sendToPreview(iframeRef.current, { type: 'scrollBy', ...at, dx, dy })}
                                    />
                                )}
                                <iframe 
                                    ref={iframeRef}
                                    key={refreshKey}
                                    srcDoc={srcDoc}
                                    onLoad={handleLoad}
                                    title="Preview"
                                    className="w-full h-full border-none bg-white"
                                    sandbox="allow-scripts allow-forms"
                                />
                                {selecting && <SelectionOverlay boxes={selection.boxes} selected={selection.selected} />}
                                {/* On top of the page, which stays loaded and scrolled */}
                                {compareDoc && (
                                    <iframe
                                        ref={compareRef}
                                        srcDoc={compareDoc}
                                        onLoad={() => sendToPreview(compareRef.current, { type: 'scrollTo', ...scroll })}
                                        title="Previous version"
                                        className="absolute inset-0 z-[60] w-full h-full border-none bg-white"
                                        sandbox="allow-scripts allow-forms"
                                    />
                                )}
                            </>
                        )
                    ) : (
                        <div className="w-full h-full flex items-center justify-center text-black/60">Waiting...</div>
                    )}
                </div>
            </div>
            {selecting && project && variant && (
                <Inspector
                    projectId={project.id}
                    variant={variant}
                    selected={selection.selected}
                    onSelect={selection.select}
                    onSelectAfterReload={selection.selectAfterReload}
                    onPatch={patch => sendToPreview(iframeRef.current, { type: 'patch', ...patch })}
                />
            )}
            {project && variant?.error && hasPage && (
                <div className="absolute top-2 left-1/2 -translate-x-1/2 z-40 w-max max-w-[90%]">
                    <VariantError projectId={project.id} variant={variant} banner />
                </div>
            )}
            </div>

            {scriptError && !isGenerating && (
                <div role="status" title={scriptError} className="absolute bottom-3 left-3 z-40 flex items-center gap-2 max-w-[60%] bg-[#18181b]/95 border border-amber-500/30 rounded-lg px-3 py-1.5 text-xs text-amber-300 shadow-xl">
                    <AlertTriangle size={14} className="shrink-0" />
                    <span className="truncate">Script error: {scriptError}</span>
                    <button onClick={() => setScriptError(null)} aria-label="Dismiss" className="text-white/60 hover:text-white">
                        <X size={12} />
                    </button>
                </div>
            )}

            {/* Floating Annotation Toolbar */}
            {isAnnotating && !isGenerating && (
                <div
                    className="absolute z-50 inset-x-0 bottom-3 md:bottom-8 px-3 flex flex-col items-center gap-3 pointer-events-none"
                    style={{ transform: `translate(${toolbarPosition.x}px, ${toolbarPosition.y}px)` }}
                >
                    <div role="toolbar" aria-label="Annotation tools" className="pointer-events-auto max-w-full bg-[#18181b]/90 backdrop-blur-md border border-white/10 rounded-3xl px-4 py-2 flex flex-wrap justify-center items-center gap-x-4 gap-y-1 shadow-2xl">
                         <div
                            aria-hidden
                            title="Drag to move"
                            onPointerDown={handleDragStart}
                            onPointerMove={dragBar}
                            onPointerUp={endDrag}
                            onPointerCancel={endDrag}
                            className="tap flex items-center justify-center touch-none cursor-grab active:cursor-grabbing p-1 text-white/60 hover:text-white"
                         >
                            <GripVertical size={14} />
                         </div>

                         {/* Tools */}
                         <div className="flex items-center gap-1">
                             {TOOLS.map(({ id, label, Icon }) => (
                                 <IconButton key={id} label={label} aria-pressed={activeTool === id} onClick={() => setActiveTool(id)} className={cn("flex items-center justify-center p-2 rounded-full transition-all", activeTool === id ? "bg-white text-black" : "text-white/60 hover:text-white")}>
                                     <Icon size={16} />
                                 </IconButton>
                             ))}
                         </div>

                         <div className="h-6 w-px bg-white/10 max-sm:hidden" />

                         {/* Color */}
                         <div className="flex flex-wrap items-center justify-center gap-1">
                             {BRUSHES.map(([c, name]) => (
                                 <IconButton
                                    key={c}
                                    label={`${name} marks`}
                                    aria-pressed={brushColor === c}
                                    onClick={() => setBrushColor(c)}
                                    className="flex items-center justify-center w-5 h-5 rounded-full"
                                 >
                                    <span className={cn("block w-4 h-4 rounded-full border border-white/10 transition-transform", brushColor === c && "scale-125 border-white")} style={{ backgroundColor: c }} />
                                 </IconButton>
                             ))}

                             {/* Custom Color Picker */}
                             <label className="tap relative w-4 h-4 rounded-full border border-dashed border-white/30 flex items-center justify-center cursor-pointer hover:border-white/80 overflow-hidden focus-within:ring-2 focus-within:ring-indigo-400">
                                <input
                                    type="color"
                                    aria-label="Custom mark colour"
                                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer p-0"
                                    onChange={(e) => setBrushColor(e.target.value)}
                                />
                                <Plus size={8} className="text-white/60" />
                             </label>
                             {/* Show currently selected custom color if not in presets */}
                             {!BRUSHES.some(([c]) => c === brushColor) && (
                                <div
                                    className="w-4 h-4 rounded-full border border-white scale-125 ml-1"
                                    style={{ backgroundColor: brushColor }}
                                />
                             )}
                         </div>

                         <div className="h-6 w-px bg-white/10 max-sm:hidden" />

                         {/* History */}
                         <div className="flex items-center gap-1">
                            <IconButton label="Remove the last mark" onClick={() => changeDraft(d => ({ shapes: d.shapes.slice(0, -1) }))} className="flex items-center justify-center p-2 text-white/60 hover:text-white"><Undo2 size={16} /></IconButton>
                            <IconButton label="Clear marks and text" onClick={() => variantId && clearDraft(variantId)} className="flex items-center justify-center p-2 text-white/60 hover:text-red-400"><Eraser size={16} /></IconButton>
                         </div>
                    </div>

                    {/* Prompt Input */}
                    <div className="bg-[#18181b] border border-white/10 rounded-full p-1 pl-4 flex items-center w-full max-w-[400px] pointer-events-auto shadow-2xl">
                        <input 
                            autoFocus
                            type="text" 
                            aria-label="What should change?"
                            value={chatInput}
                            onChange={(e) => changeDraft(() => ({ text: e.target.value }))}
                            onKeyDown={(e) => e.key === 'Enter' && handleSendFeedback()}
                            placeholder="Add to chat (e.g., 'Make the box blue')..."
                            className="bg-transparent border-none outline-none text-sm text-white placeholder:text-white/60 flex-1 min-w-0"
                        />
                        <IconButton
                            label="Send"
                            onClick={handleSendFeedback}
                            className="shrink-0 flex items-center justify-center p-2 bg-indigo-500 rounded-full text-white hover:bg-indigo-600 transition-colors"
                        >
                            <Send size={16} />
                        </IconButton>
                    </div>
                </div>
            )}
             
             {/* Full Screen Close Button Floating */}
             {isFullScreen && (
                <IconButton
                    label="Close full screen"
                    onClick={() => setIsFullScreen(false)}
                    className="fixed top-4 right-4 z-[60] flex items-center justify-center bg-black/50 hover:bg-red-600 text-white p-2 rounded-full backdrop-blur-md transition-all border border-white/10"
                >
                    <X size={20} />
                </IconButton>
             )}
        </div>
    );
};
/** The value, after it has stopped changing for `delay` ms. A new `key` applies at once. */
function useDebounced<T>(value: T, delay: number, key: unknown, paused: boolean): T {
    const [state, setState] = useState({ value, key });
    useEffect(() => {
        if (paused) return;
        const timer = setTimeout(() => setState({ value, key }), delay);
        return () => clearTimeout(timer);
    }, [value, delay, key, paused]);
    if (paused) return state.value;
    return delay && state.key === key ? state.value : value;
}
