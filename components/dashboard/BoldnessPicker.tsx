/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React from 'react';
import { BOLDNESS_LABELS } from '../../constants';
import { Boldness } from '../../types';
import { cn } from '../../utils';

const HINTS: Record<Boldness, string> = {
    safe: 'A familiar structure, carefully made',
    bold: 'One unusual decision in layout or type',
    wild: 'An unexpected format that still works'
};

export const BoldnessPicker = ({ value = 'bold', onChange }: {
    value?: Boldness;
    onChange: (value: Boldness) => void;
}) => (
    <div>
        <span className="text-[10px] uppercase text-white/60 font-bold tracking-wider mb-2 block">Ambition</span>
        <div className="inline-flex flex-wrap bg-white/5 p-1 rounded-lg" role="group" aria-label="Ambition">
            {(Object.keys(BOLDNESS_LABELS) as Boldness[]).map(option => (
                <button
                    key={option}
                    type="button"
                    onClick={() => onChange(option)}
                    aria-pressed={value === option}
                    className={cn(
                        "px-4 py-1.5 rounded text-xs transition-all",
                        value === option ? "bg-white/10 text-white shadow-sm" : "text-white/60 hover:text-white"
                    )}
                >
                    {BOLDNESS_LABELS[option]}
                </button>
            ))}
        </div>
        <p className="text-[10px] text-white/60 mt-1">{HINTS[value]}</p>
    </div>
);
