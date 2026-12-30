/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * The version history of a variant. These functions change the variant they get,
 * so call them inside `produce` or on a copy.
 */

import { FileAsset, HistoryStep, Variant } from '../types';
import { generateId } from '../utils';
import { capHistory } from './projectDefaults';

export const MANUAL_EDIT = 'Manual edit';
export const MANUAL_SAVE = 'Manual Save';

const copyFiles = (files: FileAsset[]): FileAsset[] => files.map(file => ({ ...file }));

/** Open tabs don't count as a change. */
export function sameFiles(a: FileAsset[], b: FileAsset[]): boolean {
    return a.length === b.length && a.every(file =>
        b.some(other => other.name === file.name && other.content === file.content));
}

const currentStep = (variant: Variant): HistoryStep | undefined => variant.history[variant.historyIndex];

/** Whether the files were changed by hand since the last step. */
export function hasUnsavedChanges(variant: Variant): boolean {
    const step = currentStep(variant);
    return !!step && !sameFiles(step.files, variant.currentFiles);
}

/** Adds a step at the end, keeping every earlier one. */
export function appendStep(variant: Variant, description: string) {
    variant.history.push({
        id: generateId(),
        timestamp: Date.now(),
        files: copyFiles(variant.currentFiles),
        description
    });
    variant.historyIndex = variant.history.length - 1;
    capHistory(variant);
}

/** Adds a step after the current one. Steps that were undone are dropped. */
export function pushStep(variant: Variant, description: string) {
    variant.history.splice(variant.historyIndex + 1);
    appendStep(variant, description);
}

/** A design without history, such as an imported one, needs a step to undo to. */
export function ensureBaseline(variant: Variant) {
    if (variant.history.length === 0 && variant.currentFiles.length > 0) appendStep(variant, 'Original');
}

/** The step that Undo goes back to. */
export function previousStep(variant: Variant): HistoryStep | undefined {
    return hasUnsavedChanges(variant) ? currentStep(variant) : variant.history[variant.historyIndex - 1];
}

export const canRedo = (variant: Variant): boolean =>
    variant.historyIndex < variant.history.length - 1 && !hasUnsavedChanges(variant);

/** Puts the files of a step in place. The open tabs stay as they are. */
export function applyStep(variant: Variant, step: HistoryStep) {
    const open = new Map(variant.currentFiles.map(file => [file.name, file.isOpen]));
    variant.currentFiles = step.files.map(file => ({
        ...file,
        isOpen: open.has(file.name) ? open.get(file.name) : file.isOpen
    }));
}
