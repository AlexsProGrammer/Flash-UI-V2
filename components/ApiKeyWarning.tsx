/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useEffect, useState } from 'react';
import { AlertCircle, Settings, Key } from 'lucide-react';
import { getGeminiApiKey } from '../utils/validateApiKey';
import { useProjectStore } from '../store';
import { Dialog } from './ui/Dialog';

export const ApiKeyWarning = () => {
    const [showWarning, setShowWarning] = useState(false);
    const toggleSettingsModal = useProjectStore(s => s.toggleSettingsModal);

    useEffect(() => {
        if (!getGeminiApiKey()) {
            setShowWarning(true);
        }
    }, []);

    if (!showWarning) return null;

    return (
        <Dialog
            role="alertdialog"
            title={<><AlertCircle size={20} className="text-red-400 shrink-0" /> Gemini API Key Required</>}
            onClose={() => setShowWarning(false)}
        >
                <div className="space-y-4 mb-6">
                    <p className="text-sm text-white/80 leading-relaxed">
                        Flash UI requires a Google Gemini API key to generate UI designs. Without it, the generation features won't work.
                    </p>

                    <div className="bg-red-500/5 border border-red-500/20 rounded-lg p-4 space-y-2">
                        <p className="text-xs font-semibold text-red-300 uppercase tracking-wider flex items-center gap-2">
                            <Key size={14} />
                            How to set up your API key:
                        </p>
                        <ol className="text-xs text-white/70 space-y-1 ml-6 list-decimal">
                            <li>Get your free Gemini API key from <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer" className="text-indigo-400 hover:text-indigo-300">Google AI Studio</a></li>
                            <li>Copy your API key</li>
                            <li>Go to Settings and paste it in the Gemini API Key field</li>
                            <li>Your key is stored locally in your browser only</li>
                        </ol>
                    </div>

                    <div className="bg-blue-500/5 border border-blue-500/20 rounded-lg p-3">
                        <p className="text-xs text-blue-200">
                            💡 <strong>Tip:</strong> You can also set the <code className="bg-black/20 px-1.5 py-0.5 rounded text-xs">GEMINI_API_KEY</code> environment variable on the server that runs the app. It stays there.
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap justify-end gap-3">
                    <button
                        onClick={() => setShowWarning(false)}
                        className="text-white/60 hover:text-white px-4 py-2 text-sm"
                    >
                        Dismiss
                    </button>
                    <button
                        data-autofocus
                        onClick={() => {
                            toggleSettingsModal(true);
                            setShowWarning(false);
                        }}
                        className="bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition-colors"
                    >
                        <Settings size={14} />
                        Open Settings
                    </button>
                </div>
        </Dialog>
    );
};
