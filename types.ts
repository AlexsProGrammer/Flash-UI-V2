/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import type { AiErrorKind } from './lib/ai/errors';

export type AiProvider = 'gemini' | 'openrouter' | 'local';
export type DeviceType = 'desktop' | 'tablet' | 'mobile';
/** 'system' is only found in old projects and means the same as 'auto' */
export type ThemeMode = 'auto' | 'light' | 'dark' | 'system';
export type AppType = 'landing_page' | 'dashboard' | 'mobile_app' | 'ecommerce' | 'blog' | 'custom';
export type Framework = 'vanilla' | 'react' | 'vue';

/** How far the art director may go from a familiar design */
export type Boldness = 'safe' | 'bold' | 'wild';

export type LayoutType =
  | 'editorial' | 'split' | 'poster' | 'index-list' | 'dense-tool'
  | 'horizontal' | 'single-column' | 'canvas' | 'document' | 'modular';

/** One design direction, as planned by the art director. */
export interface StyleSpec {
  name: string;
  /** One sentence tied to the subject */
  concept: string;
  layout: LayoutType;
  /** What is large, what is small, where the eye goes */
  composition: string;
  type: { display: string; body: string; scale: number; notes: string };
  colors: { bg: string; surface: string; text: string; accent: string; extra: string[] };
  shape: { radius: string; border: string; shadow: string };
  density: 'airy' | 'normal' | 'dense';
  /** One signature interaction, or "none" */
  motion: string;
  /** The one detail people will remember */
  signature: string;
  /** Clichés to avoid in this direction */
  avoid: string[];
}

/** A style in the library, to use for other pages. */
export interface SavedStyle {
  id: string;
  spec: StyleSpec;
  createdAt: number;
  origin?: { projectId: string; variantId: string };
}

/** What a style card or a new design is made in. All empty leaves it to the AI. */
export interface StyleChoice {
  styleDirective: string;
  /** A finished style, which needs no art director */
  styleSpec?: StyleSpec;
  /** Where `styleSpec` comes from */
  styleSource?: string;
}

export interface FileAsset {
  name: string;
  content: string;
  language: 'html' | 'css' | 'javascript' | 'json' | 'markdown';
  type?: 'file' | 'folder'; // Added to support folder logic
  isOpen?: boolean; // Track if file is open in editor tabs
}

export interface GenerationSettings {
    model: string;
    temperature: number;
    provider: AiProvider;
    appType: AppType;
    customAppType?: string; // For "Custom" selection
    framework: Framework;
    theme: ThemeMode;
    boldness?: Boldness; // Missing means 'bold'
    colors?: string[]; // Preferred color palette
    customInstructions?: string;
}

export interface ArtifactCardConfig extends StyleChoice { // e.g. "Brutalist"
    id: string;
    name?: string; // Optional variant name
    isGenerated: boolean;
    // Overrides for specific cards
    settings?: Partial<GenerationSettings>;
}

// A single step in the history of a variant
export interface HistoryStep {
  id: string;
  timestamp: number;
  files: FileAsset[];
  description: string;
  thumbnail?: string;
}

/** The last AI request of a variant, saved so that Retry still works after a reload. */
export type PendingRequest = {
  /** Finished files of a reply that was cut off, for Continue */
  done?: FileAsset[];
} & (
  | { kind: 'generate'; images?: string[] }
  /** Radical Variation: a new design from the content of the parent */
  | { kind: 'redesign'; styleDirective: string }
  | {
      kind: 'modify';
      description: string;
      instruction: string;
      /** Whose files are changed */
      source: 'current' | 'parent';
      /** Only in data saved before 0.0.11, where it marks a Radical Variation */
      styleDirective?: string;
      images?: string[];
    });

export type EditorMode = 'preview' | 'code' | 'split';

export interface Point { x: number; y: number }
export interface Rect extends Point { w: number; h: number }

/** A mark drawn on the preview. Positions are relative to the page, not the view. */
export type Annotation = { id: string; color: string } & (
  | { type: 'path'; points: Point[] }
  | { type: 'rect'; rect: Rect }
  | { type: 'text'; at: Point; content: string }
);

export interface Draft {
  shapes: Annotation[];
  text: string;
}

/** A running request that changes one element. */
export interface ElementRequest {
  elementId: string;
  instruction: string;
}

/** Versions of an element that the user chooses from. */
export interface Suggestions {
  elementId: string;
  instruction: string;
  /** The files that the versions were made from */
  base: FileAsset[];
  /** All files, once per version */
  options: FileAsset[][];
  /** The version that the preview shows */
  shown: number;
}

/** What a running request has written so far. Never saved. */
export interface StreamState {
  step: string;
  startedAt: number;
  /** The end of the reply */
  code: string;
  /** The page, once it can be shown */
  preview?: FileAsset[];
}

// A specific version/design (Unified "Design" and "Variant")
export interface Variant {
  id: string;
  parentId?: string; // If branched from another
  rootId?: string; // The ID of the original design this variant belongs to
  name: string; // e.g. "Kinetic Silhouette Balance"
  styleDirective?: string; // e.g. "Minimalist"
  /** The direction this design was built from. Missing if the art director failed. */
  styleSpec?: StyleSpec;
  /** Set when the style was taken from the library or another design. It then decides the colours. */
  styleSource?: string;
  /** The prompt this design was made from. Older designs use the project's. */
  prompt?: string;
  thumbnail?: string;
  currentFiles: FileAsset[];
  activeFileName?: string; // Currently focused file in editor
  history: HistoryStep[];
  historyIndex: number; // Current position in history stack
  settings: GenerationSettings;
  status: 'idle' | 'generating' | 'error' | 'streaming';
  /** Why the last request failed. Cleared when a new one starts. */
  error?: { kind: AiErrorKind; message: string };
  pendingRequest?: PendingRequest;
  isMain: boolean;
}

// A Project Container (Tab)
export interface Project {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  activeVariantId: string | null;
  variants: Record<string, Variant>;
  prompt: string;
  cardConfigs: ArtifactCardConfig[]; // Configuration for the initial generation
  globalSettings: GenerationSettings;
}

export interface GlobalSettings {
    defaultProvider: AiProvider;
    apiKeys: {
        gemini?: string;
        openrouter?: string;
    };
    theme: ThemeMode;
    models: Record<string, string>; // { "model-id": "Display Name" }
}

export interface AppState {
  projects: Record<string, Project>;
  activeProjectId: string | null;
  viewMode: 'dashboard' | 'editor';
  editorMode: EditorMode;
  settings: GlobalSettings;
  isSettingsOpen: boolean;
}