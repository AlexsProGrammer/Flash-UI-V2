/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { produce } from 'immer';
import { AppState, Project, Variant, GlobalSettings, ArtifactCardConfig, GenerationSettings, FileAsset, StyleSpec, StreamState, Draft, EditorMode, ElementRequest, Suggestions, SavedStyle, StyleChoice } from './types';
import { generateId } from './utils';
import { languageOf } from './lib/ai/fileStream';
import { AI_MODELS, DEFAULT_MODEL, migrateModels } from './config/models';
import {
    DEFAULT_GEN_SETTINGS, capHistory, createDefaultCards, promoteOldestFork, settleVariant
} from './lib/projectDefaults';
import {
    MANUAL_EDIT, MANUAL_SAVE, appendStep, applyStep, canRedo, ensureBaseline, hasUnsavedChanges, pushStep
} from './lib/history';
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
    /** The style library, by style ID. Saved with the projects. */
    styles: Record<string, SavedStyle>;
    addStyles: (styles: SavedStyle[]) => void;
    renameStyle: (id: string, name: string) => void;
    duplicateStyle: (id: string) => void;
    deleteStyle: (id: string) => Restore | undefined;

    /** CSS variables that a slider shows before they are written, by variant ID. Never saved. */
    variablePreviews: Record<string, Record<string, string>>;
    setVariablePreview: (variantId: string, values: Record<string, string> | undefined) => void;

    /** Running requests by variant ID. Kept apart from the projects, which are saved. */
    streams: Record<string, StreamState>;
    setStream: (variantId: string, stream: StreamState | undefined) => void;
    /** Running requests that change one element, by variant ID. Never saved. */
    elementRequests: Record<string, ElementRequest>;
    setElementRequest: (variantId: string, request: ElementRequest | undefined) => void;
    /** Versions of an element to choose from, by variant ID. Never saved. */
    suggestions: Record<string, Suggestions>;
    setSuggestions: (variantId: string, suggestions: Suggestions | undefined) => void;
    /** Drawings and text of annotations that were not applied yet, by variant ID. Never saved. */
    drafts: Record<string, Draft>;
    updateDraft: (variantId: string, update: (draft: Draft) => Partial<Draft>) => void;
    clearDraft: (variantId: string) => void;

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
    /** Records changes made by hand as a step. Does nothing without any. */
    commitManualChanges: (projectId: string, variantId: string) => void;
    /** Ctrl+S */
    saveByHand: (projectId: string, variantId: string) => void;
    restoreStep: (projectId: string, variantId: string, stepId: string) => void;
    /** Changes files as one step that Undo takes back */
    applyEdit: (projectId: string, variantId: string, files: FileAsset[], description: string) => void;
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
    /** Once the server has said whether it has a key */
    refreshGeminiKey: () => void;
    updateModels: (models: Record<string, string>) => void;
    toggleSettingsModal: (isOpen: boolean) => void;

    importProject: (project: Project) => void;

    setViewMode: (mode: 'dashboard' | 'editor') => void;
    setEditorMode: (mode: EditorMode) => void;
}

const EDITOR_MODE_KEY = 'flashui_editor_mode';

function loadEditorMode(): EditorMode {
    const saved = localStorage.getItem(EDITOR_MODE_KEY);
    return saved === 'code' || saved === 'split' ? saved : 'preview';
}

/** A step is made this long after the last change by hand, not on every key press */
const EDIT_PAUSE = 2000;
const editTimers = new Map<string, ReturnType<typeof setTimeout>>();

function commitAfterPause(projectId: string, variantId: string) {
    clearTimeout(editTimers.get(variantId));
    editTimers.set(variantId, setTimeout(() => {
        editTimers.delete(variantId);
        useProjectStore.getState().commitManualChanges(projectId, variantId);
    }, EDIT_PAUSE));
}

/** Changes one variant, if it still exists. */
const inVariant = (projectId: string, variantId: string, change: (variant: Variant) => void) =>
    produce((state: AppState) => {
        const variant = state.projects[projectId]?.variants[variantId];
        if (variant) change(variant);
    });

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
    editorMode: loadEditorMode(),
    settings: INITIAL_SETTINGS,
    isSettingsOpen: false,
    streams: {},
    drafts: {},
    elementRequests: {},
    suggestions: {},
    styles: {},
    variablePreviews: {},

    addStyles: (styles) => {
        set({ styles: { ...get().styles, ...Object.fromEntries(styles.map(style => [style.id, style])) } });
    },

    renameStyle: (id, name) => {
        const style = get().styles[id];
        if (style) set({ styles: { ...get().styles, [id]: { ...style, spec: { ...style.spec, name } } } });
    },

    duplicateStyle: (id) => {
        const style = get().styles[id];
        if (!style) return;
        const copy = { ...structuredClone(style), id: generateId(), createdAt: Date.now() };
        copy.spec.name = `${style.spec.name} copy`;
        get().addStyles([copy]);
    },

    deleteStyle: (id) => {
        const deleted = get().styles[id];
        if (!deleted) return undefined;
        const styles = { ...get().styles };
        delete styles[id];
        set({ styles });
        return () => get().addStyles([deleted]);
    },

    setVariablePreview: (variantId, values) => {
        const variablePreviews = { ...get().variablePreviews };
        if (values) variablePreviews[variantId] = values;
        else delete variablePreviews[variantId];
        set({ variablePreviews });
    },

    setElementRequest: (variantId, request) => {
        const elementRequests = { ...get().elementRequests };
        if (request) elementRequests[variantId] = request;
        else delete elementRequests[variantId];
        set({ elementRequests });
    },

    setSuggestions: (variantId, value) => {
        const suggestions = { ...get().suggestions };
        if (value) suggestions[variantId] = value;
        else delete suggestions[variantId];
        set({ suggestions });
    },

    updateDraft: (variantId, update) => {
        const draft = get().drafts[variantId] ?? { shapes: [], text: '' };
        set({ drafts: { ...get().drafts, [variantId]: { ...draft, ...update(draft) } } });
    },

    clearDraft: (variantId) => {
        const drafts = { ...get().drafts };
        delete drafts[variantId];
        set({ drafts });
    },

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
                ensureBaseline(variant);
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
        commitAfterPause(projectId, variantId);
    },

    addFile: (projectId, variantId, fileName, language) => {
        set(produce((state: AppState) => {
            const variant = state.projects[projectId]?.variants[variantId];
            if (variant && !variant.currentFiles.find(f => f.name === fileName)) {
                ensureBaseline(variant);
                variant.currentFiles.push({
                    name: fileName,
                    content: '',
                    language: language,
                    isOpen: true,
                    type: 'file'
                });
            }
        }));
        commitAfterPause(projectId, variantId);
    },

    deleteFile: (projectId, variantId, fileName) => {
        const before = get().projects[projectId]?.variants[variantId];
        const index = before?.currentFiles.findIndex(f => f.name === fileName) ?? -1;
        if (!before || index < 0) return undefined;

        set(produce((state: AppState) => {
            const variant = state.projects[projectId].variants[variantId];
            ensureBaseline(variant);
            variant.currentFiles.splice(index, 1);
            if (variant.activeFileName === fileName) {
                const nextFile = variant.currentFiles.find(f => f.isOpen);
                variant.activeFileName = nextFile ? nextFile.name : undefined;
            }
        }));
        commitAfterPause(projectId, variantId);

        return () => {
            set(produce((state: AppState) => {
                const variant = state.projects[projectId]?.variants[variantId];
                // A new file with the same name is not overwritten
                if (!variant || variant.currentFiles.some(f => f.name === fileName)) return;
                variant.currentFiles.splice(index, 0, { ...before.currentFiles[index] });
                if (before.activeFileName === fileName) variant.activeFileName = fileName;
            }));
            commitAfterPause(projectId, variantId);
        };
    },

    renameFile: (projectId, variantId, oldName, newName) => {
         set(produce((state: AppState) => {
            const variant = state.projects[projectId]?.variants[variantId];
            if (variant && !variant.currentFiles.some(f => f.name === newName)) {
                ensureBaseline(variant);
                const file = variant.currentFiles.find(f => f.name === oldName);
                if (file) {
                    file.name = newName;
                    file.language = languageOf(newName);
                }
                if (variant.activeFileName === oldName) {
                    variant.activeFileName = newName;
                }
            }
        }));
        commitAfterPause(projectId, variantId);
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
        set(inVariant(projectId, variantId, variant => pushStep(variant, description)));
    },

    commitManualChanges: (projectId, variantId) => {
        set(inVariant(projectId, variantId, variant => {
            if (hasUnsavedChanges(variant)) pushStep(variant, MANUAL_EDIT);
        }));
    },

    saveByHand: (projectId, variantId) => {
        set(inVariant(projectId, variantId, variant => {
            const step = variant.history[variant.historyIndex];
            // The step that the pause just made only needs the name
            if (step?.description === MANUAL_EDIT && !hasUnsavedChanges(variant)) step.description = MANUAL_SAVE;
            else appendStep(variant, MANUAL_SAVE);
        }));
    },

    restoreStep: (projectId, variantId, stepId) => {
        set(inVariant(projectId, variantId, variant => {
            const step = variant.history.find(s => s.id === stepId);
            if (!step) return;
            if (hasUnsavedChanges(variant)) appendStep(variant, MANUAL_EDIT);
            applyStep(variant, step);
            appendStep(variant, `Restored: ${step.description.replace(/^(Restored: )+/, '')}`);
        }));
    },

    applyEdit: (projectId, variantId, files, description) => {
        // Earlier typing in the code editor stays a step of its own
        get().commitManualChanges(projectId, variantId);
        set(inVariant(projectId, variantId, variant => {
            ensureBaseline(variant);
            variant.currentFiles = files;
            pushStep(variant, description);
            if (variant.status === 'error') {
                variant.status = 'idle';
                delete variant.error;
            }
        }));
    },

    undo: (projectId, variantId) => {
        // Otherwise the changes made by hand would be gone for good
        get().commitManualChanges(projectId, variantId);
        set(inVariant(projectId, variantId, variant => {
            if (variant.historyIndex > 0) applyStep(variant, variant.history[--variant.historyIndex]);
        }));
    },

    redo: (projectId, variantId) => {
        set(inVariant(projectId, variantId, variant => {
            // Unsaved changes would be overwritten
            if (canRedo(variant)) applyStep(variant, variant.history[++variant.historyIndex]);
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

    refreshGeminiKey: () => {
        set(produce((state: AppState) => {
            state.settings.apiKeys.gemini = getGeminiApiKey();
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
        localStorage.setItem(EDITOR_MODE_KEY, mode);
        set(produce((state: AppState) => {
            state.editorMode = mode;
        }));
    }
}), {
    name: STORAGE_NAME,
    version: 1,
    storage: projectStorage,
    // Settings hold the API key and are never part of the saved data
    partialize: ({ projects, activeProjectId, styles }): SavedState => ({ projects, activeProjectId, styles }),
    // Version 1 is the first one saved. Later changes to the shape are converted here.
    migrate: saved => saved as SavedState,
    merge: (saved, current) => {
        if (!saved) return current;
        const { projects, activeProjectId, styles = {} } = saved as SavedState;
        Object.values(projects).forEach(project => Object.values(project.variants).forEach(variant => {
            settleVariant(variant, 'interrupted');
            capHistory(variant);
        }));
        return {
            ...current,
            projects,
            styles,
            activeProjectId: activeProjectId && projects[activeProjectId]
                ? activeProjectId
                : Object.keys(projects).pop() ?? null
        };
    },
    onRehydrateStorage: () => (_state, error) => finishLoading(error)
}));
