/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useState, useRef } from 'react';
import { useProjectStore } from '../store';
import { useShallow } from 'zustand/react/shallow';
import { Key, Check, Zap, Plus } from 'lucide-react';
import { showError, showSuccess } from '../utils/toastNotifications';
import { convertModelsArrayToObject, isValidModelId } from '../utils/validateModels';
import { PROXY_KEY, getStoredGeminiKey, hasServerKey } from '../utils/validateApiKey';
import { AI_MODELS, migrateModelId } from '../config/models';
import { Dialog } from './ui/Dialog';
import { testKey, KeyTestResult } from '../lib/ai/jobs';

export const GlobalSettingsModal = () => {
    const isSettingsOpen = useProjectStore(state => state.isSettingsOpen);
    // Mounted only while open, so the form always starts from the saved values
    return isSettingsOpen ? <SettingsDialog /> : null;
};

const SettingsDialog = () => {
    const { settings, setApiKey, updateModels, toggleSettingsModal } = useProjectStore(
        useShallow(s => ({
            settings: s.settings,
            setApiKey: s.setApiKey,
            updateModels: s.updateModels,
            toggleSettingsModal: s.toggleSettingsModal,
        }))
    );
    const serverKey = hasServerKey();
    const storedKey = getStoredGeminiKey();
    const [geminiKey, setGeminiKey] = useState(storedKey);
    const [keyError, setKeyError] = useState<string | null>(null);
    const [testResult, setTestResult] = useState<KeyTestResult | 'testing' | null>(null);
    const [selected, setSelected] = useState<Record<string, string>>(settings.models);
    const [newModelId, setNewModelId] = useState('');
    const [modelsError, setModelsError] = useState<string | null>(null);
    const [activeTab, setActiveTab] = useState<'api' | 'models'>('api');
    const testRun = useRef(0);

    const available = typeof testResult === 'object' && testResult?.status === 'valid'
        ? convertModelsArrayToObject(testResult.models)
        : {};
    const modelList = Object.entries({
        ...convertModelsArrayToObject(AI_MODELS),
        ...available,
        ...settings.models,
        ...selected
    });

    const dirty = geminiKey !== storedKey || !!newModelId.trim()
        || Object.keys(selected).sort().join() !== Object.keys(settings.models).sort().join();

    const handleKeyChange = (value: string) => {
        testRun.current++; // A running test belongs to the old key
        setGeminiKey(value);
        setKeyError(null);
        setTestResult(null);
    };

    const handleTestKey = async () => {
        const key = geminiKey.trim() || (serverKey ? PROXY_KEY : '');
        if (!key) {
            setKeyError('API Key is required');
            return;
        }
        const run = ++testRun.current;
        setTestResult('testing');
        const result = await testKey(key);
        if (run === testRun.current) setTestResult(result);
    };

    const handleUseServerKey = () => {
        setApiKey('gemini', '');
        handleKeyChange('');
        showSuccess('Using the server key');
    };

    const toggleModel = (id: string, name: string) => {
        setModelsError(null);
        setSelected(prev => {
            const next = { ...prev };
            if (id in next) delete next[id];
            else next[id] = name;
            return next;
        });
    };

    const addModel = () => {
        const id = newModelId.trim();
        if (!isValidModelId(id)) {
            setModelsError('Use lowercase letters, numbers, hyphens, underscores and dots.');
            return;
        }
        if (migrateModelId(id) !== id) {
            setModelsError(`${id} is retired. Use ${migrateModelId(id)} instead.`);
            return;
        }
        setSelected(prev => ({ ...prev, [id]: available[id] ?? id }));
        setNewModelId('');
        setModelsError(null);
    };

    const handleSave = () => {
        if (!geminiKey.trim() && !serverKey) {
            setKeyError('API Key is required');
            setActiveTab('api');
            return;
        }
        const models = Object.fromEntries(modelList.filter(([id]) => id in selected));
        if (Object.keys(models).length === 0) {
            showError('✕ Select at least one model');
            setActiveTab('models');
            return;
        }

        setApiKey('gemini', geminiKey);
        updateModels(models);
        showSuccess("Settings saved successfully!");
        toggleSettingsModal(false);
    };

    const testButton = (
        <button
            type="button"
            onClick={handleTestKey}
            disabled={testResult === 'testing'}
            className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded transition-colors disabled:opacity-50"
        >
            {testResult === 'testing' ? 'Testing…' : 'Test key'}
        </button>
    );

    const testMessage = typeof testResult === 'object' && testResult && (
        <p role="status" className={`text-xs ${testResult.status === 'valid' ? 'text-green-400' : testResult.status === 'rejected' ? 'text-red-400' : 'text-amber-300'}`}>
            {testResult.status === 'valid'
                ? `✓ Key is valid. ${testResult.models.length} models available.`
                : `${testResult.message} You can still save.`}
        </p>
    );

    return (
        <Dialog title={<><Key size={18} /> Global Settings</>} size="md" dirty={dirty} onClose={() => toggleSettingsModal(false)}>
                {/* Tabs */}
                <div className="flex flex-wrap gap-x-4 mb-6 border-b border-white/5">
                    <button
                        onClick={() => setActiveTab('api')}
                        aria-pressed={activeTab === 'api'}
                        className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                            activeTab === 'api'
                                ? 'border-indigo-500 text-white'
                                : 'border-transparent text-white/60 hover:text-white'
                        }`}
                    >
                        API Configuration
                    </button>
                    <button
                        onClick={() => setActiveTab('models')}
                        aria-pressed={activeTab === 'models'}
                        className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${
                            activeTab === 'models'
                                ? 'border-indigo-500 text-white'
                                : 'border-transparent text-white/60 hover:text-white'
                        }`}
                    >
                        <Zap size={14} />
                        AI Models
                    </button>
                </div>

                {/* Tab Content */}
                <div className="space-y-6">
                    {activeTab === 'api' && (
                        <>
                            <div>
                                <label htmlFor="gemini-key" className="text-[10px] uppercase text-white/60 font-bold tracking-wider mb-2 block">Google Gemini API Key</label>
                                <input 
                                    id="gemini-key"
                                    type="password" 
                                    value={geminiKey}
                                    onChange={(e) => handleKeyChange(e.target.value)}
                                    className={`w-full bg-black/20 border rounded px-3 py-2 text-sm text-white outline-none focus:border-indigo-500/50 transition-colors ${
                                        keyError ? 'border-red-500/50 focus:border-red-500/50' : 'border-white/10'
                                    }`}
                                    placeholder={serverKey ? 'Leave empty to use the server key' : 'Paste your API key'}
                                />
                                {keyError ? (
                                    <p className="text-[10px] text-red-400 mt-2">⚠️ {keyError}</p>
                                ) : (
                                    <p className="text-[10px] text-white/60 mt-2">
                                        {storedKey ? 'Using your own key' : serverKey ? 'Using the server key' : 'No key yet'}. Keys saved here stay in your browser.
                                    </p>
                                )}
                                <div className="flex flex-wrap items-center gap-3 mt-3">
                                    {testButton}
                                    {serverKey && storedKey && (
                                        <button type="button" onClick={handleUseServerKey} className="text-xs text-white/60 hover:text-white underline">
                                            Use server key
                                        </button>
                                    )}
                                    {testMessage}
                                </div>
                            </div>

                            <div className="bg-indigo-500/10 border border-indigo-500/20 rounded-lg p-4 space-y-3">
                                <p className="text-xs font-semibold text-indigo-300 uppercase tracking-wider">Get Your API Key:</p>
                                <ol className="text-xs text-indigo-200/80 space-y-2 list-decimal list-inside">
                                    <li>Visit <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer" className="text-indigo-300 hover:text-indigo-100 underline">Google AI Studio</a></li>
                                    <li>Click "Create API Key" and select "Gemini API"</li>
                                    <li>Copy the generated key</li>
                                    <li>Paste it above and save</li>
                                </ol>
                            </div>

                            <div className="bg-green-500/5 border border-green-500/20 rounded-lg p-3">
                                <p className="text-xs text-green-200/80">
                                    💡 <strong>Note:</strong> Your API key is stored <strong>only in your browser's local storage</strong> — never sent to our servers.
                                </p>
                            </div>
                        </>
                    )}

                    {activeTab === 'models' && (
                        <>
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <p className="text-xs text-white/60">Checked models appear in the model menu. Test the key to load all models.</p>
                                {testButton}
                            </div>
                            {testMessage}

                            <div className="max-h-64 overflow-y-auto border border-white/10 rounded bg-black/20 divide-y divide-white/5">
                                {modelList.map(([id, name]) => (
                                    <label key={id} className="tap flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-white/5">
                                        <input type="checkbox" checked={id in selected} onChange={() => toggleModel(id, name)} />
                                        <span className="text-sm text-white truncate">{name}</span>
                                        <span className="text-[10px] font-mono text-white/60 ml-auto truncate">{id}</span>
                                    </label>
                                ))}
                            </div>

                            <div>
                                <label htmlFor="new-model-id" className="text-[10px] uppercase text-white/60 font-bold tracking-wider mb-2 block">Add a model ID by hand</label>
                                <div className="flex gap-2">
                                    <input
                                        id="new-model-id"
                                        type="text"
                                        value={newModelId}
                                        onChange={(e) => { setNewModelId(e.target.value); setModelsError(null); }}
                                        onKeyDown={(e) => e.key === 'Enter' && addModel()}
                                        className="flex-1 bg-black/20 border border-white/10 rounded px-3 py-2 text-xs font-mono text-white outline-none focus:border-indigo-500/50"
                                        placeholder={AI_MODELS[0].id}
                                    />
                                    <button type="button" onClick={addModel} className="text-xs bg-white/10 hover:bg-white/20 text-white px-3 rounded flex items-center gap-1">
                                        <Plus size={12} /> Add
                                    </button>
                                </div>
                                {modelsError && <p className="text-[10px] text-red-400 mt-2">⚠️ {modelsError}</p>}
                            </div>
                        </>
                    )}
                </div>

                <div className="mt-8 flex justify-end gap-3 bg-[#18181b] pt-4 border-t border-white/5">
                    <button 
                        onClick={() => toggleSettingsModal(false)}
                        className="text-white/60 hover:text-white px-4 py-2 text-sm"
                    >
                        Cancel
                    </button>
                    <button 
                        onClick={handleSave}
                        className="bg-white text-black px-6 py-2 rounded-lg text-sm font-medium hover:bg-gray-200 flex items-center gap-2 transition-colors"
                    >
                        <Check size={14} /> Save Settings
                    </button>
                </div>
        </Dialog>
    );
};
