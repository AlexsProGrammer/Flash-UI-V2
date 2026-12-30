/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Messages between the app and the sandboxed preview. The preview has no access
 * to the app, so postMessage is the only channel.
 */

import { RefObject, useEffect, useRef } from 'react';

/** Runs inside the preview, before the page's own scripts. */
export const BRIDGE_SCRIPT = `
(() => {
  const memoryStorage = () => {
    const m = new Map();
    return {
      getItem: (k) => (m.has(String(k)) ? m.get(String(k)) : null),
      setItem: (k, v) => { m.set(String(k), String(v)); },
      removeItem: (k) => { m.delete(String(k)); },
      clear: () => m.clear(),
      key: (i) => [...m.keys()][i] ?? null,
      get length() { return m.size; },
    };
  };
  for (const name of ['localStorage', 'sessionStorage']) {
    try { window[name].length; }
    catch { Object.defineProperty(window, name, { value: memoryStorage(), configurable: true }); }
  }
  const send = (msg) => parent.postMessage({ source: 'fui-preview', ...msg }, '*');
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href]');
    if (!a) return;
    const href = a.getAttribute('href');
    e.preventDefault();
    if (href.startsWith('#') && href.length > 1) document.getElementById(href.slice(1))?.scrollIntoView();
    else if (href !== '#') send({ type: 'link', href });
  });
  document.addEventListener('submit', (e) => e.preventDefault());
  window.addEventListener('error', (e) => send({ type: 'error', message: String(e.message) }));
})();
`;

export type PreviewMessage =
    | { type: 'link'; href: string }
    | { type: 'error'; message: string };

const MAX_TEXT = 500;

/** The sender is generated code, so check every field and copy only what is expected. */
const parseMessage = (data: unknown): PreviewMessage | null => {
    if (typeof data !== 'object' || data === null) return null;
    const { source, type, href, message } = data as Record<string, unknown>;
    if (source !== 'fui-preview') return null;
    if (type === 'link' && typeof href === 'string') return { type, href: href.slice(0, MAX_TEXT) };
    if (type === 'error' && typeof message === 'string') return { type, message: message.slice(0, MAX_TEXT) };
    return null;
};

/** Calls `handler` for messages sent by the page inside `iframeRef`, and no other. */
export function usePreviewMessages(
    iframeRef: RefObject<HTMLIFrameElement | null>,
    handler: (message: PreviewMessage) => void
) {
    const handlerRef = useRef(handler);
    handlerRef.current = handler;

    useEffect(() => {
        const onMessage = (event: MessageEvent) => {
            const frame = iframeRef.current;
            if (!frame || event.source !== frame.contentWindow) return;
            const message = parseMessage(event.data);
            if (message) handlerRef.current(message);
        };
        window.addEventListener('message', onMessage);
        return () => window.removeEventListener('message', onMessage);
    }, [iframeRef]);
}
