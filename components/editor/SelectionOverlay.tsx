/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React from 'react';
import { SelectedElement } from '../../lib/preview/bridge';
import { Rect } from '../../types';
import { cn } from '../../utils';
import { Boxes } from './useSelectMode';

const Outline = ({ rect, label, dashed }: { rect: Rect; label?: string; dashed?: boolean }) => (
    <div
        data-testid={dashed ? 'hover-outline' : 'selected-outline'}
        className={cn("absolute border-2 border-indigo-500", dashed && "border-dashed border-indigo-400/80")}
        style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
    >
        {label && (
            // Inside the box if there is no room above it
            <span className={cn("absolute left-[-2px] px-1.5 py-0.5 bg-indigo-500 text-white text-[10px] font-mono leading-none whitespace-nowrap", rect.y > 18 ? "bottom-full" : "top-0")}>
                {label}
            </span>
        )}
    </div>
);

/** The outlines of Select mode, drawn over the preview and in its pixels. */
export const SelectionOverlay = ({ boxes, selected }: { boxes: Boxes; selected: SelectedElement | null }) => (
    <div className="absolute inset-0 z-[55] overflow-hidden pointer-events-none">
        {boxes.hover && boxes.hover.id !== selected?.id && <Outline rect={boxes.hover} label={boxes.hover.tag} dashed />}
        {selected && boxes.selected && <Outline rect={boxes.selected} label={selected.tag} />}
    </div>
);
