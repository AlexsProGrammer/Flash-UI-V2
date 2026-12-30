/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { produce } from 'immer';
import { AppState, Project, Variant, GlobalSettings, ArtifactCardConfig, GenerationSettings, FileAsset, HistoryStep, StyleSpec, StreamState } from './types';
import { generateId } from './utils';
import { AI_MODELS, DEFAULT_MODEL, migrateModels } from './config/models';
import {
    DEFAULT_GEN_SETTINGS, capHistory, createDefaultCards, promoteOldestFork, settleVariant
} from './lib/projectSchema';
import { STORAGE_NAME, SavedState, finishLoading, projectStorage } from './lib/storage';
import { convertModelsArrayToObject } from './utils/validateModels';
import { getGeminiApiKey, storeGeminiKey } from './utils/validateApiKey';

/** Puts a deleted thing back. */
type Restore = () => void;

/** Re-inserts a deleted variant where it was, keeping variants added since. */
function insertInOrder(variants: Record<string, Variant>, order: string[], variant: Variant): Record<string, Variant> {
    const all: Record<string, Variant> = { ...variants, [variant.id]: variant };
    const keys = new Set([...order, ...Object.keys(all)]);
    return Object.fromEntries([...keys].filter(key => all[key]).map(key => [key, all[key]]));
}

interface ProjectStore extends AppState {
    /** Running requests by variant ID. Kept apart from the projects, which are saved. */
    streams: Record<string, StreamState>;
    setStream: (variantId: string, stream: StreamState | undefined) => void;

    // Actions
    createProject: (title?: string) => string;
    closeProject: (id: string) => Restore | undefined;
    setActiveProject: (id: string | null) => void;
    updateProject: (id: string, updates: Partial<Project>) => void;
    renameProject: (id: string, title: string) => void;
    
    // Variant Actions
    addVariant: (projectId: string, variant: Variant) => void;
    deleteVariant: (projectId: string, variantId: string) => Restore | undefined;
    renameVariant: (projectId: string, variantId: string, newName: string) => void;
    setActiveVariant: (projectId: string, variantId: string) => void;
    updateVariantStatus: (projectId: string, variantId: string, status: Variant['status']) => void;
    setVariantError: (projectId: string, variantId: string, error: Variant['error']) => void;
    setVariantModel: (projectId: string, variantId: string, model: string) => void;
    setPendingRequest: (projectId: string, variantId: string, request: Variant['pendingRequest']) => void;
    setStyleSpec: (projectId: string, variantId: string, spec: StyleSpec) => void;
    
    // File Actions
    updateFile: (projectId: string, variantId: string, fileName: string, content: string) => void;
    addFile: (projectId: string, variantId: string, fileName: string, language: FileAsset['language']) => void;
    deleteFile: (projectId: string, variantId: string, fileName: string) => Restore | undefined;
    renameFile: (projectId: string, variantId: string, oldName: string, newName: string) => void;
    toggleFileOpen: (projectId: string, variantId: string, fileName: string, isOpen: boolean) => void;
    setActiveFile: (projectId: string, variantId: string, fileName: string) => void;
    setFiles: (projectId: string, variantId: string, files: FileAsset[]) => void;

    // History Actions
    saveCheckpoint: (projectId: string, variantId: string, description: string) => void;
    undo: (projectId: string, variantId: string) => void;
    redo: (projectId: string, variantId: string) => void;

    // Config Actions
    updateCardConfig: (projectId: string, cardId: string, updates: Partial<ArtifactCardConfig>) => void;
    addCardConfig: (projectId: string) => void;
    removeCardConfig: (projectId: string, cardId: string) => void;
    updateProjectSettings: (projectId: string, settings: Partial<GenerationSettings>) => void;

// Settings Actions
    updateSettings: (updates: Partial<GlobalSettings>) => void;
    setApiKey: (provider: 'gemini' | 'openrouter', key: string) => void;
    updateModels: (models: Record<string, string>) => void;
    toggleSettingsModal: (isOpen: boolean) => void;

    importProject: (project: Project) => void;

    setViewMode: (mode: 'dashboard' | 'editor') => void;
    setEditorMode: (mode: 'preview' | 'code') => void;
}

// Saved lists may still name retired models. Replace them and save the result.
function loadModels(): Record<string, string> {
    try {
        const saved = localStorage.getItem('flashui_models');
        if (saved) {
            const models = migrateModels(JSON.parse(saved));
            localStorage.setItem('flashui_models', JSON.stringify(models));
            if (Object.keys(models).length > 0) return models;
        }
    } catch (e) {
        console.error('Failed to load models from localStorage', e);
    }
    return convertModelsArrayToObject(AI_MODELS);
}

const INITIAL_SETTINGS: GlobalSettings = {
    defaultProvider: 'gemini',
    apiKeys: {
        gemini: getGeminiApiKey(),
        openrouter: localStorage.getItem('flashui_openrouter_key') || ''
    },
    theme: 'dark',
    models: loadModels()
};

export const useProjectStore = create<ProjectStore>()(persist((set, get) => ({
    projects: {},
    activeProjectId: null,
    viewMode: 'dashboard',
    editorMode: 'preview',
    settings: INITIAL_SETTINGS,
    isSettingsOpen: false,
    streams: {},

    setStream: (variantId, stream) => {
        const streams = { ...get().streams };
        if (stream) streams[variantId] = stream;
        else delete streams[variantId];
        set({ streams });
    },

    createProject: (title) => {
        const id = generateId();
        const newProject: Project = {
            id,
            title: title || 'Untitled Project',
            createdAt: Date.now(),
            updatedAt: Date.now(),
            activeVariantId: null,
            variants: {},
            prompt: '',
            cardConfigs: createDefaultCards(),
            globalSettings: {
                ...DEFAULT_GEN_SETTINGS,
                // The default model may have been removed in Settings
                model: get().settings.models[DEFAULT_MODEL] ? DEFAULT_MODEL : Object.keys(get().settings.models)[0]
            }
        };

        set(produce((state: AppState) => {
            state.projects[id] = newProject;
            state.activeProjectId = id;
            state.viewMode = 'dashboard'; 
        }));

        return id;
    },

    closeProject: (id) => {
        const project = get().projects[id];
        if (!project) return undefined;

        set(produce((state: AppState) => {
            delete state.projects[id];
            if (state.activeProjectId === id) {
                const remainingIds = Object.keys(state.projects);
                state.activeProjectId = remainingIds.length > 0 ? remainingIds[remainingIds.length - 1] : null;
            }
        }));

        return () => {
            // Its requests were cancelled when it was closed
            const restored = structuredClone(project);
            Object.values(restored.variants).forEach(v => settleVariant(v, 'cancelled'));
            set(produce((state: AppState) => {
                state.projects[id] = restored;
                state.activeProjectId = id;
                state.viewMode = 'dashboard';
            }));
        };
    },

    renameProject: (id, title) => {
        set(produce((state: AppState) => {
            if (state.projects[id]) {
                state.projects[id].title = title;
            }
        }));
    },

    setActiveProject: (id) => {
        set(produce((state: AppState) => {
            state.activeProjectId = id;
            if (id && Object.keys(state.projects[id].variants).length > 0) {
                state.viewMode = 'dashboard';
            } else {
                state.viewMode = 'dashboard';
            }
        }));
    },

    updateProject: (id, updates) => {
        set(produce((state: AppState) => {
            if (state.projects[id]) {
                Object.assign(state.projects[id], updates);
                state.projects[id].updatedAt = Date.now();
            }
        }));
    },

    addVariant: (projectId, variant) => {
        set(produce((state: AppState) => {
            const project = state.projects[projectId];
            if (project) {
                // Initialize history
                variant.history = [];
                variant.historyIndex = -1;
                
                project.variants[variant.id] = variant;
                if (!project.activeVariantId) {
                    project.activeVariantId = variant.id;
                }
            }
        }));
    },

    setStyleSpec: (projectId, variantId, spec) => {
        set(produce((state: AppState) => {
            const variant = state.projects[projectId]?.variants[variantId];
            if (variant) variant.styleSpec = spec;
        }));
    },

    updateVariantStatus: (projectId, variantId, status) => {
        set(produce((state: AppState) => {
            const variant = state.projects[projectId]?.variants[variantId];
            if (variant) {
                variant.status = status;
                if (status === 'generating') delete variant.error;
            }
        }));
    },

    // Without an error, the variant goes back to idle
    setVariantError: (projectId, variantId, error) => {
        set(produce((state: AppState) => {
            const variant = state.projects[projectId]?.variants[variantId];
            if (variant) {
                variant.status = error ? 'error' : 'idle';
                variant.error = error;
            }
        }));
    },

    setVariantModel: (projectId, variantId, model) => {
        set(produce((state: AppState) => {
            const variant = state.projects[projectId]?.variants[variantId];
            if (variant) variant.settings.model = model;
        }));
    },

    setPendingRequest: (projectId, variantId, request) => {
        set(produce((state: AppState) => {
            const variant = state.projects[projectId]?.variants[variantId];
            if (variant) variant.pendingRequest = request;
        }));
    },

    deleteVariant: (projectId, variantId) => {
        const before = get().projects[projectId];
        const deleted = before?.variants[variantId];
        if (!deleted) return undefined;

        const familyId = deleted.rootId || deleted.id;
        set(produce((state: AppState) => {
            const project = state.projects[projectId];
            delete project.variants[variantId];
            const newRoot = deleted.isMain ? promoteOldestFork(project.variants, variantId) : undefined;

            if (project.activeVariantId === variantId) {
                const remaining = Object.values(project.variants);
                const relative = newRoot ?? remaining.find(v => v.id === familyId || v.rootId === familyId);
                project.activeVariantId = (relative ?? remaining[0])?.id ?? null;
            }
        }));

        return () => {
            set(produce((state: AppState) => {
                const project = state.projects[projectId];
                if (!project) return;

                // Undo the re-rooting of the forks
                Object.values(project.variants).forEach(v => {
                    const old = before.variants[v.id];
                    if (!old || (old.rootId !== variantId && old.parentId !== variantId)) return;
                    v.isMain = old.isMain;
                    v.rootId = old.rootId;
                    v.parentId = old.parentId;
                });

                const restored = settleVariant(structuredClone(deleted), 'cancelled');
                project.variants = insertInOrder(project.variants, Object.keys(before.variants), restored);
                if (before.activeVariantId === variantId) project.activeVariantId = variantId;
            }));
        };
    },

    renameVariant: (projectId, variantId, newName) => {
        set(produce((state: AppState) => {
            const project = state.projects[projectId];
            if (project && project.variants[variantId]) {
                project.variants[variantId].name = newName;
            }
        }));
    },

    setActiveVariant: (projectId, variantId) => {
         set(produce((state: AppState) => {
            const project = state.projects[projectId];
            if (project && project.variants[variantId]) {
                project.activeVariantId = variantId;
            }
        }));
    },

    updateFile: (projectId, variantId, fileName, content) => {
        set(produce((state: AppState) => {
            const variant = state.projects[projectId]?.variants[variantId];
            if (variant) {
                const file = variant.currentFiles.find(f => f.name === fileName);
                if (file) {
                    file.content = content;
                }
                // A manual edit must not end a running request
                if (variant.status === 'error') {
                    variant.status = 'idle';
                    delete variant.error;
                }
            }
        }));
    },

    addFile: (projectId, variantId, fileName, language) => {
        set(produce((state: AppState) => {
            const variant = state.projects[projectId]?.variants[variantId];
            if (variant && !variant.currentFiles.find(f => f.name === fileName)) {
                variant.currentFiles.push({
                    name: fileName,
                    content: '',
                    language: language,
                    isOpen: true,
                    type: 'file'
                });
            }
        }));
    },

    deleteFile: (projectId, variantId, fileName) => {
        const before = get().projects[projectId]?.variants[variantId];
        const index = before?.currentFiles.findIndex(f => f.name === fileName) ?? -1;
        if (!before || index < 0) return undefined;

        set(produce((state: AppState) => {
            const variant = state.projects[projectId].variants[variantId];
            variant.currentFiles.splice(index, 1);
            if (variant.activeFileName === fileName) {
                const nextFile = variant.currentFiles.find(f => f.isOpen);
                variant.activeFileName = nextFile ? nextFile.name : undefined;
            }
        }));

        return () => {
            set(produce((state: AppState) => {
                const variant = state.projects[projectId]?.variants[variantId];
                // A new file with the same name is not overwritten
                if (!variant || variant.currentFiles.some(f => f.name === fileName)) return;
                variant.currentFiles.splice(index, 0, { ...before.currentFiles[index] });
                if (before.activeFileName === fileName) variant.activeFileName = fileName;
            }));
        };
    },

    renameFile: (projectId, variantId, oldName, newName) => {
         set(produce((state: AppState) => {
            const variant = state.projects[projectId]?.variants[variantId];
            if (variant) {
                const file = variant.currentFiles.find(f => f.name === oldName);
                if (file) {
                    file.name = newName;
                }
                if (variant.activeFileName === oldName) {
                    variant.activeFileName = newName;
                }
            }
        }));
    },

    toggleFileOpen: (projectId, variantId, fileName, isOpen) => {
        set(produce((state: AppState) => {
            const variant = state.projects[projectId]?.variants[variantId];
            if (variant) {
                const file = variant.currentFiles.find(f => f.name === fileName);
                if (file) file.isOpen = isOpen;
                if (!isOpen && variant.activeFileName === fileName) {
                    const nextFile = variant.currentFiles.find(f => f.isOpen && f.name !== fileName);
                    variant.activeFileName = nextFile ? nextFile.name : undefined;
                }
            }
        }));
    },
    
    setActiveFile: (projectId, variantId, fileName) => {
        set(produce((state: AppState) => {
            const variant = state.projects[projectId]?.variants[variantId];
            if (variant) {
                variant.activeFileName = fileName;
                const file = variant.currentFiles.find(f => f.name === fileName);
                if (file) file.isOpen = true;
            }
        }));
    },

    setFiles: (projectId, variantId, files) => {
        set(produce((state: AppState) => {
             const variant = state.projects[projectId]?.variants[variantId];
             if (variant) {
                 variant.currentFiles = files;
             }
        }));
    },

    saveCheckpoint: (projectId, variantId, description) => {
        set(produce((state: AppState) => {
            const variant = state.projects[projectId]?.variants[variantId];
            if (variant) {
                // Remove any future history if we are in the middle of the stack
                if (variant.historyIndex < variant.history.length - 1) {
                    variant.history = variant.history.slice(0, variant.historyIndex + 1);
                }

                const snapshot: HistoryStep = {
                    id: generateId(),
                    timestamp: Date.now(),
                    files: JSON.parse(JSON.stringify(variant.currentFiles)),
                    description
                };

                variant.history.push(snapshot);
                variant.historyIndex = variant.history.length - 1;
                capHistory(variant);
            }
        }));
    },

    undo: (projectId, variantId) => {
        set(produce((state: AppState) => {
            const variant = state.projects[projectId]?.variants[variantId];
            if (variant && variant.historyIndex > 0) {
                variant.historyIndex--;
                const prevStep = variant.history[variant.historyIndex];
                variant.currentFiles = JSON.parse(JSON.stringify(prevStep.files));
            }
        }));
    },

    redo: (projectId, variantId) => {
        set(produce((state: AppState) => {
            const variant = state.projects[projectId]?.variants[variantId];
            if (variant && variant.historyIndex < variant.history.length - 1) {
                variant.historyIndex++;
                const nextStep = variant.history[variant.historyIndex];
                variant.currentFiles = JSON.parse(JSON.stringify(nextStep.files));
            }
        }));
    },

    updateCardConfig: (projectId, cardId, updates) => {
        set(produce((state: AppState) => {
            const project = state.projects[projectId];
            if (project) {
                const card = project.cardConfigs.find(c => c.id === cardId);
                if (card) Object.assign(card, updates);
            }
        }));
    },

    addCardConfig: (projectId) => {
        set(produce((state: AppState) => {
            const project = state.projects[projectId];
            if (project && project.cardConfigs.length < 5) {
                project.cardConfigs.push({
                    id: generateId(),
                    styleDirective: '',
                    isGenerated: false
                });
            }
        }));
    },

    removeCardConfig: (projectId, cardId) => {
        set(produce((state: AppState) => {
            const project = state.projects[projectId];
            if (project && project.cardConfigs.length > 1) {
                project.cardConfigs = project.cardConfigs.filter(c => c.id !== cardId);
            }
        }));
    },

    updateProjectSettings: (projectId, settings) => {
        set(produce((state: AppState) => {
             const project = state.projects[projectId];
             if (project) {
                 Object.assign(project.globalSettings, settings);
             }
        }));
    },

    updateSettings: (updates) => {
        set(produce((state: AppState) => {
            Object.assign(state.settings, updates);
        }));
    },

    setApiKey: (provider, key) => {
        // Persist first, so the UI reads the new source when it re-renders
        if (provider === 'gemini') storeGeminiKey(key);
        if (provider === 'openrouter') localStorage.setItem('flashui_openrouter_key', key);
        set(produce((state: AppState) => {
            state.settings.apiKeys[provider] = provider === 'gemini' ? getGeminiApiKey() : key;
        }));
    },

    updateModels: (models) => {
        set(produce((state: AppState) => {
            state.settings.models = models;
        }));
        // Persist
        localStorage.setItem('flashui_models', JSON.stringify(models));
    },

    toggleSettingsModal: (isOpen) => {
        set(produce((state: AppState) => {
            state.isSettingsOpen = isOpen;
        }));
    },

    // The project comes validated, with IDs of its own
    importProject: (project) => {
        set(produce((state: AppState) => {
            state.projects[project.id] = project;
            state.activeProjectId = project.id;
            state.viewMode = 'dashboard';
        }));
    },

    setViewMode: (mode) => {
        set(produce((state: AppState) => {
            state.viewMode = mode;
        }));
    },

    setEditorMode: (mode) => {
        set(produce((state: AppState) => {
            state.editorMode = mode;
        }));
    }
}), {
    name: STORAGE_NAME,
    version: 1,
    storage: projectStorage,
    // Settings hold the API key and are never part of the saved data
    partialize: ({ projects, activeProjectId }): SavedState => ({ projects, activeProjectId }),
    // Version 1 is the first one saved. Later changes to the shape are converted here.
    migrate: saved => saved as SavedState,
    merge: (saved, current) => {
        if (!saved) return current;
        const { projects, activeProjectId } = saved as SavedState;
        Object.values(projects).forEach(project => Object.values(project.variants).forEach(variant => {
            settleVariant(variant, 'interrupted');
            capHistory(variant);
        }));
        return {
            ...current,
            projects,
            activeProjectId: activeProjectId && projects[activeProjectId]
                ? activeProjectId
                : Object.keys(projects).pop() ?? null
        };
    },
    onRehydrateStorage: () => (_state, error) => finishLoading(error)
}));
