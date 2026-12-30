/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * A modal dialog makes the rest of the page inert. Toasts and announcements live
 * in one element, which is moved into the dialog on top so that they keep working.
*/

export const overlayHost = document.createElement('div');
const liveRegion = document.createElement('div');
liveRegion.className = 'sr-only';
liveRegion.setAttribute('aria-live', 'polite');
overlayHost.append(liveRegion);
document.body.append(overlayHost);

const dialogs: HTMLElement[] = [];

const place = () => (dialogs[dialogs.length - 1] ?? document.body).append(overlayHost);

/** Call when a modal dialog opens. Returns what to call when it closes. */
export function raiseOverlay(dialog: HTMLElement): () => void {
    dialogs.push(dialog);
    place();
    return () => {
        dialogs.splice(dialogs.lastIndexOf(dialog), 1);
        place();
    };
}

/** Says something to screen readers once they are idle. */
export function announce(message: string) {
    const line = document.createElement('div');
    line.textContent = message;
    liveRegion.append(line);
    setTimeout(() => line.remove(), 10_000);
}
