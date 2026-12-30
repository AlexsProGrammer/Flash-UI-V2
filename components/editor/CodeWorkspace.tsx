/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import { useEffect } from 'react';
import Editor from "@monaco-editor/react";
import '../../lib/monaco';
import { useProjectStore } from '../../store';
import { useShallow } from 'zustand/react/shallow';
import { 
    FileCode, FileType, Check, Copy, X, FolderOpen, Save, Loader2, AlertTriangle
} from 'lucide-react';
import { cn } from '../../utils';
import { useStorageStatus } from '../../lib/storage';
import { showSuccess } from '../../utils/toastNotifications';
import { languageOf } from '../../lib/ai/fileStream';
import { HistoryControls } from './HistoryControls';
import { IconButton } from '../ui/IconButton';
import { runShortcut } from './useEditorShortcuts';

export const CodeWorkspace = () => {
    const { updateFile, toggleFileOpen, setActiveFile, editorMode } = useProjectStore(
        useShallow(s => ({
            updateFile: s.updateFile,
            toggleFileOpen: s.toggleFileOpen,
            setActiveFile: s.setActiveFile,
            editorMode: s.editorMode,
        }))
    );
    const saveState = useStorageStatus(s => s.save);
    
    const project = useProjectStore(s => s.activeProjectId ? s.projects[s.activeProjectId] : null);
    const variant = project?.activeVariantId ? project.variants[project.activeVariantId] : null;

    // Determine visible files (open tabs)
    const openFiles = variant?.currentFiles.filter(f => f.isOpen) || [];
    
    // Sync active file from store
    const activeFileName = variant?.activeFileName;
    const currentFile = variant?.currentFiles.find(f => f.name === activeFileName);

    // If active file is closed or deleted, try to pick another open one
    const fallback = currentFile ? undefined : openFiles[0]?.name;
    const projectId = project?.id;
    const variantId = variant?.id;
    useEffect(() => {
        if (fallback && projectId && variantId) setActiveFile(projectId, variantId, fallback);
    }, [fallback, projectId, variantId, setActiveFile]);
    
    const handleEditorChange = (value: string | undefined) => {
        if (value !== undefined && project && variant && currentFile) {
            updateFile(project.id, variant.id, currentFile.name, value);
        }
    };

    const handleCopy = () => {
        if (currentFile) {
            navigator.clipboard.writeText(currentFile.content);
            showSuccess("Code copied to clipboard");
        }
    };

    const handleCloseTab = (fileName: string) => {
        if (project && variant) {
            toggleFileOpen(project.id, variant.id, fileName, false);
        }
    };

    const handleTabClick = (fileName: string) => {
        if (project && variant) {
            setActiveFile(project.id, variant.id, fileName);
        }
    };

    if (!variant) return <div className="h-full bg-[#09090b] flex items-center justify-center text-white/60">No Active Variant</div>;

    // Empty State
    if (openFiles.length === 0) {
        return (
            <div className="h-full bg-[#09090b] flex flex-col items-center justify-center text-white/60">
                <FolderOpen size={48} className="mb-4 opacity-50" />
                <p>No files open</p>
                <p className="text-xs mt-2 text-white/60">Click on a file in the sidebar to open it</p>
            </div>
        );
    }

    return (
        <div className="flex flex-col h-full bg-[#09090b]">
            {/* Tabs */}
            <div className="flex items-center h-12 border-b border-white/10 bg-[#09090b] px-2 shrink-0">
            <div className="flex-1 min-w-0 flex items-center overflow-x-auto no-scrollbar">
                {openFiles.map(file => (
                    <div
                        key={file.name}
                        className={cn(
                            "group flex shrink-0 items-center gap-1 pr-1 text-xs font-medium rounded-md transition-all border border-transparent min-w-[100px]",
                            activeFileName === file.name ? "bg-white/10 text-white border-white/10" : "text-white/60 hover:text-white hover:bg-white/5"
                        )}
                    >
                        <button onClick={() => handleTabClick(file.name)} aria-pressed={activeFileName === file.name} className="flex-1 flex items-center gap-2 pl-3 py-1.5 text-left">
                            {file.name.endsWith('.css') ? <FileType size={12} className="text-blue-400" /> : <FileCode size={12} className="text-orange-400" />}
                            <span className="truncate flex-1">{file.name}</span>
                        </button>
                        <IconButton
                            label={`Close ${file.name}`}
                            onClick={() => handleCloseTab(file.name)}
                            className="hover-only flex items-center justify-center opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-white/20 rounded p-0.5"
                        >
                            <X size={10} />
                        </IconButton>
                    </div>
                ))}
            </div>
            {/* Otherwise the preview toolbar has these */}
            {editorMode === 'code' && <HistoryControls projectId={project!.id} variant={variant} />}
            </div>

            {/* Editor Container */}
            <div className="flex-1 relative">
                {currentFile ? (
                    <Editor
                        height="100%"
                        theme="vs-dark"
                        path={`${variant.id}/${currentFile.name}`} // One model per file of each design
                        language={languageOf(currentFile.name)}
                        value={currentFile.content}
                        onChange={handleEditorChange}
                        options={{
                            minimap: { enabled: false },
                            fontSize: 12,
                            fontFamily: "'Roboto Mono', monospace",
                            padding: { top: 16 },
                            scrollBeyondLastLine: false,
                            automaticLayout: true,
                            tabSize: 2,
                        }}
                    />
                ) : (
                    <div className="flex items-center justify-center h-full text-white/60 text-sm">
                        Select a file
                    </div>
                )}
            </div>

            {/* Footer Status */}
            <div className="min-h-8 flex-wrap border-t border-white/10 flex items-center justify-between gap-x-3 px-3 text-[10px] text-white/60">
                <div className="flex items-center gap-2">
                    {saveState === 'saved' && <><Check size={12} className="text-green-500" /><span>Saved locally</span></>}
                    {saveState === 'saving' && <><Loader2 size={12} className="animate-spin" /><span>Saving...</span></>}
                    {saveState === 'failed' && <><AlertTriangle size={12} className="text-red-400" /><span className="text-red-400">Not saved</span></>}
                </div>
                <div className="flex items-center gap-3">
                    <button onClick={() => runShortcut('save')} title="Ctrl+S" className="hover:text-white flex items-center gap-1">
                        <Save size={10} /> Save Step
                    </button>
                    <button onClick={handleCopy} className="hover:text-white flex items-center gap-1">
                        <Copy size={10} /> Copy Code
                    </button>
                </div>
            </div>
        </div>
    );
};