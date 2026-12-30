/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

// Lowercase letters, numbers, hyphens, underscores and dots, e.g. "gemini-3.8-flash"
export const isValidModelId = (id: string): boolean => /^[a-z0-9\-_.]+$/.test(id);

/**
 * Convert array of model objects to models object format
 */
export const convertModelsArrayToObject = (
    models: Array<{ id: string; name: string }>
): Record<string, string> => {
    const result: Record<string, string> = {};
    models.forEach(model => {
        result[model.id] = model.name;
    });
    return result;
};

/**
 * Convert models object to array format (for compatibility)
 */
export const convertModelsObjectToArray = (
    models: Record<string, string>
): Array<{ id: string; name: string }> => {
    return Object.entries(models).map(([id, name]) => ({
        id,
        name
    }));
};
