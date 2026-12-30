export const AI_MODELS = [
    { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash' },
    { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash-Lite (fast)' },
];

export const DEFAULT_MODEL = AI_MODELS[0].id;
export const TITLE_MODEL = 'gemini-3.5-flash-lite';

export const RETIRED_MODELS: Record<string, string> = {
    'gemini-2.5-flash': 'gemini-3.5-flash-lite',
    'gemini-2.5-pro': 'gemini-3.8-flash',
};

export const migrateModelId = (id: string): string => RETIRED_MODELS[id] ?? id;

/** Replaces retired IDs in a saved { id: name } model list. */
export const migrateModels = (models: Record<string, string>): Record<string, string> => {
    const result: Record<string, string> = {};
    Object.entries(models).forEach(([id, name]) => {
        const newId = migrateModelId(id);
        if (newId === id) result[id] = name;
        else result[newId] ??= AI_MODELS.find(m => m.id === newId)?.name ?? newId;
    });
    return result;
};
