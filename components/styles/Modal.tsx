/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../utils';

/** A dialog that closes with Escape and gives the focus back. */
export const Modal = ({ title, onClose, wide, children }: {
    title: string;
    onClose: () => void;
    wide?: boolean;
    children: React.ReactNode;
}) => {
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const before = document.activeElement as HTMLElement | null;
        if (!ref.current?.contains(document.activeElement)) ref.current?.focus();
        return () => before?.focus();
    }, []);

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
            // A dialog opened from a card or a menu must not click it as well
            onClick={e => e.stopPropagation()}
        >
            <div
                ref={ref}
                role="dialog"
                aria-modal="true"
                aria-label={title}
                tabIndex={-1}
                onKeyDown={e => {
                    e.stopPropagation();
                    if (e.key === 'Escape') onClose();
                }}
                className={cn(
                    "bg-[#18181b] border border-white/10 rounded-2xl w-full max-h-full flex flex-col shadow-2xl outline-none text-white",
                    wide ? "max-w-4xl" : "max-w-md"
                )}
            >
                <div className="flex items-center justify-between px-6 py-4 border-b border-white/5 shrink-0">
                    <h3 className="text-base font-bold">{title}</h3>
                    <button onClick={onClose} aria-label="Close" className="text-white/40 hover:text-white">
                        <X size={18} />
                    </button>
                </div>
                <div className="p-6 overflow-y-auto">{children}</div>
            </div>
        </div>
    );
};
