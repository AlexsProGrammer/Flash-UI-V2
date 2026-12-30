/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useState } from 'react';
import { mixStyles, requireApiKey } from '../../lib/ai/jobs';
import { MIX_GROUPS, MixChoice } from '../../lib/ai/styles';
import { SavedStyle } from '../../types';
import { cn } from '../../utils';
import { Dialog } from '../ui/Dialog';
import { SaveStyleDialog } from './SaveStyleDialog';
import { StyleCard } from './StyleCard';

const START: MixChoice = { layout: 'a', type: 'b', colors: 'b', shape: 'a', motion: 'a' };

/** Combines two saved styles, group by group. */
export const MixStyles = ({ styles, onClose }: { styles: SavedStyle[]; onClose: () => void }) => {
    const [ids, setIds] = useState({ a: styles[0].id, b: styles[1].id });
    const [choice, setChoice] = useState(START);
    const [mixing, setMixing] = useState(false);

    const specOf = (side: 'a' | 'b') => (styles.find(s => s.id === ids[side]) ?? styles[0]).spec;

    if (mixing) {
        return <SaveStyleDialog load={signal => mixStyles(specOf('a'), specOf('b'), choice, signal)} onClose={onClose} />;
    }

    return (
        <Dialog title="Mix two styles" onClose={onClose}>
            <div className="grid grid-cols-2 gap-3 mb-4">
                {(['a', 'b'] as const).map(side => (
                    <div key={side} className="space-y-2 min-w-0">
                        <select
                            aria-label={`Style ${side.toUpperCase()}`}
                            value={ids[side]}
                            onChange={e => setIds({ ...ids, [side]: e.target.value })}
                            className="w-full bg-black/30 border border-white/10 rounded px-2 py-1.5 text-xs outline-none"
                        >
                            {styles.map(s => <option key={s.id} value={s.id}>{side.toUpperCase()}: {s.spec.name}</option>)}
                        </select>
                        <StyleCard spec={specOf(side)} />
                    </div>
                ))}
            </div>
            <div className="space-y-2">
                {MIX_GROUPS.map(({ key, label }) => (
                    <div key={key} className="flex items-center justify-between text-xs">
                        <span className="text-white/60">{label}</span>
                        <div role="group" aria-label={label} className="flex bg-white/5 p-0.5 rounded">
                            {(['a', 'b'] as const).map(side => (
                                <button
                                    key={side}
                                    aria-pressed={choice[key] === side}
                                    onClick={() => setChoice({ ...choice, [key]: side })}
                                    className={cn("px-4 py-1 rounded uppercase", choice[key] === side ? "bg-white/15 text-white" : "text-white/60 hover:text-white")}
                                >
                                    {side}
                                </button>
                            ))}
                        </div>
                    </div>
                ))}
            </div>
            <div className="mt-6 flex justify-end">
                <button
                    onClick={() => requireApiKey() && setMixing(true)}
                    disabled={ids.a === ids.b}
                    className="bg-white text-black px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-200 disabled:opacity-50"
                >
                    Mix
                </button>
            </div>
        </Dialog>
    );
};
