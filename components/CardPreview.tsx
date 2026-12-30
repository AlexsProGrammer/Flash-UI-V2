/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useEffect, useRef, useState } from 'react';
import { sendToPreview } from '../lib/preview/bridge';

/** How close to the visible area a page is loaded, and how far away it is removed again */
const LOAD_MARGIN = '200px';
const KEEP_MARGIN = '1200px';
/** Lets animations that play on load finish before they are paused */
const SETTLE_TIME = 2000;

/** True from when the element comes near the visible area until it is far from it. */
function useNearViewport(ref: React.RefObject<HTMLElement | null>) {
    const [near, setNear] = useState(false);
    useEffect(() => {
        const element = ref.current;
        if (!element) return;
        // A margin only reaches past a scrolling parent if that parent is the root
        const root = element.closest('[data-scroll-root]');
        const observe = (rootMargin: string, value: boolean) => {
            const observer = new IntersectionObserver(entries => {
                if (entries[entries.length - 1].isIntersecting === value) setNear(value);
            }, { root, rootMargin });
            observer.observe(element);
            return observer;
        };
        const observers = [observe(LOAD_MARGIN, true), observe(KEEP_MARGIN, false)];
        return () => observers.forEach(observer => observer.disconnect());
    }, [ref]);
    return near;
}

/** The small live page of a dashboard card. */
export const CardPreview = ({ srcDoc, title, animate }: { srcDoc: string; title: string; animate: boolean }) => {
    const boxRef = useRef<HTMLDivElement>(null);
    const frameRef = useRef<HTMLIFrameElement>(null);
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
    const near = useNearViewport(boxRef);
    // The document that has been showing long enough to be paused
    const [settled, setSettled] = useState<string | null>(null);

    useEffect(() => {
        if (!near) setSettled(null);
        return () => clearTimeout(timer.current);
    }, [near, srcDoc]);

    const paused = !animate && settled === srcDoc;
    useEffect(() => {
        sendToPreview(frameRef.current, { type: 'pause', on: paused });
    }, [paused]);

    const handleLoad = () => {
        clearTimeout(timer.current);
        setSettled(null);
        timer.current = setTimeout(() => setSettled(srcDoc), SETTLE_TIME);
    };

    // The page in a card is a picture of the design. It can't be reached with the keyboard.
    return (
        <div ref={boxRef} inert className="w-full h-full">
            {near && (
                <iframe
                    ref={frameRef}
                    srcDoc={srcDoc}
                    onLoad={handleLoad}
                    title={title}
                    sandbox="allow-scripts allow-forms"
                    className="w-[200%] h-[200%] border-none scale-50 origin-top-left pointer-events-none"
                    scrolling="no"
                />
            )}
        </div>
    );
};
