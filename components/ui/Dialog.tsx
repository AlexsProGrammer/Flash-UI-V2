/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { raiseOverlay } from '../../lib/overlayHost';
import { cn } from '../../utils';
import { IconButton } from './IconButton';

const WIDTHS = { sm: 'max-w-md', md: 'max-w-2xl', lg: 'max-w-4xl' };

interface DialogProps {
    title: React.ReactNode;
    onClose: () => void;
    size?: keyof typeof WIDTHS;
    /** True while there is typed text that closing would lose. It is asked about first. */
    dirty?: boolean;
    /** Called when the typed text is given up, for text that outlives the dialog */
    onDiscard?: () => void;
    role?: 'alertdialog';
    children: React.ReactNode;
}

/**
 * A modal dialog. The browser keeps the focus inside. It closes with Escape, the
 * close button or a click outside, and gives the focus back to what opened it.
 * The element with `data-autofocus` is focused when it opens.
 */
export const Dialog = ({ title, onClose, size = 'sm', dirty, onDiscard, role, children }: DialogProps) => {
    const ref = useRef<HTMLDialogElement>(null);
    const keepRef = useRef<HTMLButtonElement>(null);
    const pressedOutside = useRef(false);
    const titleId = useId();
    const [asking, setAsking] = useState(false);

    useLayoutEffect(() => {
        const dialog = ref.current!;
        const before = document.activeElement as HTMLElement | null;
        dialog.showModal();
        const release = raiseOverlay(dialog);
        dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
        return () => {
            release();
            dialog.close();
            before?.focus();
        };
    }, []);

    useEffect(() => {
        if (asking) keepRef.current?.focus();
    }, [asking]);

    const requestClose = () => {
        if (dirty && !asking) setAsking(true);
        else if (asking) setAsking(false);
        else onClose();
    };

    return (
        <dialog
            ref={ref}
            role={role}
            aria-labelledby={titleId}
            className="visible fixed inset-0 m-0 flex h-[100dvh] max-h-none w-full max-w-none items-center justify-center border-0 bg-black/80 p-4 text-white backdrop-blur-sm backdrop:bg-transparent"
            // A dialog opened from a card or a menu must not click it as well
            onClick={e => {
                e.stopPropagation();
                if (pressedOutside.current && e.target === e.currentTarget) requestClose();
            }}
            onPointerDown={e => { pressedOutside.current = e.target === e.currentTarget; }}
            onKeyDown={e => {
                e.stopPropagation();
                if (e.key !== 'Escape' || e.defaultPrevented) return;
                e.preventDefault();
                requestClose();
            }}
            // Other ways of closing, such as the back gesture on a phone
            onCancel={e => {
                if (e.target !== e.currentTarget) return;
                e.preventDefault();
                requestClose();
            }}
            onClose={e => {
                if (e.target === e.currentTarget && !e.currentTarget.open) onClose();
            }}
        >
            <div className={cn(
                "bg-[#18181b] border border-white/10 rounded-2xl w-full max-h-full flex flex-col shadow-2xl animate-in zoom-in-95 duration-200",
                WIDTHS[size]
            )}>
                <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-white/5 shrink-0">
                    <h2 id={titleId} className="text-base font-bold flex items-center gap-2 min-w-0">{title}</h2>
                    <IconButton label="Close" onClick={requestClose} className="p-1 rounded text-white/60 hover:text-white flex items-center justify-center shrink-0">
                        <X size={18} />
                    </IconButton>
                </div>
                <div className="p-4 sm:p-6 overflow-y-auto min-h-0">{children}</div>
                {asking && (
                    <div role="alert" className="flex flex-wrap items-center justify-end gap-2 px-4 sm:px-6 py-3 border-t border-amber-500/30 shrink-0">
                        <span className="mr-auto text-sm text-amber-200">Discard what you typed?</span>
                        <button ref={keepRef} type="button" onClick={() => setAsking(false)} className="px-3 py-1.5 rounded-lg text-sm border border-white/15 hover:bg-white/10">Keep editing</button>
                        <button type="button" onClick={() => { onDiscard?.(); onClose(); }} className="px-3 py-1.5 rounded-lg text-sm bg-red-700 hover:bg-red-600">Discard</button>
                    </div>
                )}
            </div>
        </dialog>
    );
};
