/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import { RefObject, useEffect, useRef, useState } from 'react';
import { useProjectStore } from '../../store';
import { PreviewMessage, SelectedElement, HoverBox, sendToPreview } from '../../lib/preview/bridge';
import { setText } from '../../lib/editor/sourceEdits';
import { Rect } from '../../types';
import { applyToVariant } from './applyToVariant';

export interface Boxes {
    selected: Rect | null;
    hover: HoverBox | null;
}

const NO_BOXES: Boxes = { selected: null, hover: null };

/** Fields keep V and Escape to themselves */
const TYPING = 'input:not([type="range"]):not([type="color"]), textarea, select, [contenteditable="true"], .monaco-editor';

/** The state of Select mode. The preview keeps none, so it is sent again after each reload. */
export function useSelectMode(
    iframeRef: RefObject<HTMLIFrameElement | null>,
    projectId: string | undefined,
    variantId: string | undefined
) {
    const [on, setOn] = useState(false);
    const [selected, setSelected] = useState<SelectedElement | null>(null);
    const [boxes, setBoxes] = useState<Boxes>(NO_BOXES);
    /** What should be selected, also after a reload */
    const target = useRef<{ id: string; tag: string } | null>(null);

    const clear = () => {
        target.current = null;
        setSelected(null);
        setBoxes(NO_BOXES);
    };

    useEffect(clear, [variantId]);
    useEffect(() => {
        sendToPreview(iframeRef.current, { type: 'selectMode', on });
        if (!on) clear();
    }, [on, iframeRef]);

    const select = (id: string | null) => sendToPreview(iframeRef.current, { type: 'select', id });

    /** Call when the preview has loaded */
    const restore = () => {
        if (!on) return;
        sendToPreview(iframeRef.current, { type: 'selectMode', on: true });
        if (target.current) sendToPreview(iframeRef.current, { type: 'select', ...target.current });
    };

    const escape = () => select(selected?.path[selected.path.length - 2]?.id ?? null);

    const press = (key: 'v' | 'escape') => {
        if (key === 'v') setOn(value => !value);
        else if (on && selected) escape();
    };

    const handleMessage = (message: PreviewMessage) => {
        // Messages of a page that was told to stop, or made up by the page itself
        if (message.type === 'key') {
            if (document.activeElement === iframeRef.current) press(message.key);
            return;
        }
        if (!on) return;
        if (message.type === 'boxes') setBoxes({ selected: message.selected, hover: message.hover });
        else if (message.type === 'selected') {
            const element = message.element;
            target.current = element && { id: element.id, tag: element.tag };
            setSelected(element);
        }
        // Only what the user typed into the preview
        else if (message.type === 'textEdited' && projectId && variantId && document.hasFocus()) {
            applyToVariant(projectId, variantId, files => setText(files, message.id, message.text), 'Edit text');
        }
    };

    const pressRef = useRef(press);
    pressRef.current = press;
    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
            const key = e.key.toLowerCase();
            if (key !== 'v' && key !== 'escape') return;
            if ((e.target as Element).closest?.(TYPING)) return;
            const { isSettingsOpen, editorMode } = useProjectStore.getState();
            if (isSettingsOpen || editorMode === 'code') return;
            pressRef.current(key);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, []);

    return {
        on,
        setOn,
        selected,
        boxes,
        select,
        /** Selects this element once the preview shows the next version of the files */
        selectAfterReload: (id: string, tag: string) => { target.current = { id, tag }; },
        restore,
        handleMessage
    };
}
