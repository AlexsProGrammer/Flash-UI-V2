/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Messages between the app and the sandboxed preview. The preview has no access
 * to the app, so postMessage is the only channel.
 */

import { RefObject, useEffect, useRef } from 'react';
import { Point, Rect } from '../../types';
import { generateId } from '../../utils';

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

  // App-like pages scroll a panel instead of the document
  let panel = null;
  const offset = () => {
    const el = panel?.isConnected ? panel : null;
    return { x: scrollX + (el?.scrollLeft || 0), y: scrollY + (el?.scrollTop || 0) };
  };
  const isLarge = (el) => el.clientWidth > innerWidth / 2 && el.clientHeight > innerHeight / 2;
  // The document first, and a panel for what is left
  const scrollToOffset = ({ x, y }) => {
    window.scrollTo({ left: x, top: y, behavior: 'instant' });
    const left = x - scrollX, top = y - scrollY;
    if (left < 1 && top < 1) return;
    panel = panel?.isConnected ? panel : [...document.body.querySelectorAll('*')].find(el =>
      isLarge(el) && el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY));
    panel?.scrollTo({ left, top, behavior: 'instant' });
  };
  const reportScroll = () => send({ type: 'scroll', ...offset() });
  document.addEventListener('scroll', (e) => {
    const el = e.target;
    if (el !== document && isLarge(el)) panel = el;
    reportScroll();
  }, { capture: true, passive: true });
  window.addEventListener('load', reportScroll);
  reportScroll();

  const scrollAt = ({ x, y, dx, dy }) => {
    let el = document.elementFromPoint(x, y);
    for (; el && el !== document.documentElement; el = el.parentElement) {
      const style = getComputedStyle(el);
      const down = /auto|scroll/.test(style.overflowY) && (dy < 0 ? el.scrollTop > 0 : dy > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 1);
      const across = /auto|scroll/.test(style.overflowX) && (dx < 0 ? el.scrollLeft > 0 : dx > 0 && el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
      if (down || across) break;
    }
    (el && el !== document.documentElement ? el : window).scrollBy({ left: dx, top: dy, behavior: 'instant' });
  };

  // Up to 5 elements that a marked rectangle stands for
  const CONTROLS = 'a,button,input,select,textarea,img,svg,video,canvas,label';
  const describeArea = (area) => {
    const scroll = offset();
    const center = { x: area.x + area.w / 2, y: area.y + area.h / 2 };
    const found = [];
    for (const el of document.body.querySelectorAll('*')) {
      if (el.ownerSVGElement || el.matches('script,style,template,br')) continue;
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height || getComputedStyle(el).visibility === 'hidden') continue;
      const left = box.left + scroll.x, top = box.top + scroll.y;
      const overlap = Math.max(0, Math.min(left + box.width, area.x + area.w) - Math.max(left, area.x))
        * Math.max(0, Math.min(top + box.height, area.y + area.h) - Math.max(top, area.y));
      found.push({
        el, left, top, width: box.width, height: box.height,
        size: box.width * box.height,
        inside: overlap / (box.width * box.height),
        distance: Math.hypot(
          Math.max(left - center.x, 0, center.x - left - box.width),
          Math.max(top - center.y, 0, center.y - top - box.height)),
        meaningful: el.matches(CONTROLS) || [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())
      });
    }
    // The outermost elements that lie mostly within the rectangle
    const inside = found.filter(f => f.inside >= 0.6);
    const set = new Set(inside.map(f => f.el));
    let picked = inside.filter(f => !set.has(f.el.parentElement)).sort((a, b) => b.size - a.size);
    // Otherwise the closest text or control, or whatever surrounds the spot
    if (!picked.length) {
      const near = found.filter(f => f.meaningful && f.distance <= 150)
        .sort((a, b) => a.distance - b.distance || a.size - b.size);
      const around = found.filter(f => f.distance === 0).sort((a, b) => a.size - b.size);
      picked = (near.length ? near : around).slice(0, 1);
    }
    return picked.slice(0, 5).map(({ el, left, top, width, height }) => ({
      tag: el.localName,
      classes: (el.getAttribute('class') || '').trim().slice(0, 120),
      text: (el.innerText || el.getAttribute('alt') || el.getAttribute('aria-label') || el.getAttribute('placeholder') || '')
        .replace(/\\s+/g, ' ').trim().slice(0, 120),
      x: left, y: top, w: width, h: height
    }));
  };

  window.addEventListener('message', (e) => {
    const msg = e.data;
    if (e.source !== parent || msg?.source !== 'fui-app') return;
    if (msg.type === 'scrollBy') scrollAt(msg);
    else if (msg.type === 'scrollTo') scrollToOffset(msg);
    else if (msg.type === 'describeArea') send({ type: 'area', id: msg.id, elements: describeArea(msg.rect) });
  });

  // While the preview has focus, the app doesn't see these keys
  window.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const key = e.key.toLowerCase();
    const typing = e.target.closest?.('input,textarea,select,[contenteditable]');
    const action = key === 's' ? 'save' : key === 'z' && !typing ? (e.shiftKey ? 'redo' : 'undo') : null;
    if (!action) return;
    e.preventDefault();
    send({ type: 'shortcut', action });
  });
})();
`;

export type ShortcutAction = 'undo' | 'redo' | 'save';

export interface PageElement extends Rect {
    tag: string;
    classes: string;
    text: string;
}

export type PreviewMessage =
    | { type: 'link'; href: string }
    | { type: 'error'; message: string }
    | ({ type: 'scroll' } & Point)
    | { type: 'shortcut'; action: ShortcutAction }
    | { type: 'area'; id: string; elements: PageElement[] };

const MAX_TEXT = 500;
const MAX_ELEMENTS = 5;

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

const parseElement = (data: unknown): PageElement[] => {
    if (typeof data !== 'object' || data === null) return [];
    const { tag, classes, text, x, y, w, h } = data as Record<string, unknown>;
    if (typeof tag !== 'string' || typeof classes !== 'string' || typeof text !== 'string') return [];
    if (!isNumber(x) || !isNumber(y) || !isNumber(w) || !isNumber(h)) return [];
    return [{ tag: tag.slice(0, 40), classes: classes.slice(0, 120), text: text.slice(0, 120), x, y, w, h }];
};

/** The sender is generated code, so check every field and copy only what is expected. */
const parseMessage = (data: unknown): PreviewMessage | null => {
    if (typeof data !== 'object' || data === null) return null;
    const { source, type, href, message, x, y, action, id, elements } = data as Record<string, unknown>;
    if (source !== 'fui-preview') return null;
    if (type === 'link' && typeof href === 'string') return { type, href: href.slice(0, MAX_TEXT) };
    if (type === 'error' && typeof message === 'string') return { type, message: message.slice(0, MAX_TEXT) };
    if (type === 'scroll' && isNumber(x) && isNumber(y)) return { type, x, y };
    if (type === 'shortcut' && (action === 'undo' || action === 'redo' || action === 'save')) return { type, action };
    if (type === 'area' && typeof id === 'string' && Array.isArray(elements)) {
        return { type, id, elements: elements.slice(0, MAX_ELEMENTS).flatMap(parseElement) };
    }
    return null;
};

type AppMessage =
    | ({ type: 'scrollBy'; dx: number; dy: number } & Point)
    | ({ type: 'scrollTo' } & Point)
    | { type: 'describeArea'; id: string; rect: Rect };

export function sendToPreview(frame: HTMLIFrameElement | null, message: AppMessage) {
    // The sandboxed page has no origin that could be named
    frame?.contentWindow?.postMessage({ source: 'fui-app', ...message }, '*');
}

/** What is at this place of the page. Empty if the preview doesn't answer in time. */
export function describeArea(frame: HTMLIFrameElement, rect: Rect, timeout = 1000): Promise<PageElement[]> {
    return new Promise(resolve => {
        const id = generateId();
        const done = (elements: PageElement[]) => {
            clearTimeout(timer);
            window.removeEventListener('message', onMessage);
            resolve(elements);
        };
        const onMessage = (event: MessageEvent) => {
            if (event.source !== frame.contentWindow) return;
            const message = parseMessage(event.data);
            if (message?.type === 'area' && message.id === id) done(message.elements);
        };
        const timer = setTimeout(() => done([]), timeout);
        window.addEventListener('message', onMessage);
        sendToPreview(frame, { type: 'describeArea', id, rect });
    });
}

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
