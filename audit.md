# Flash UI V2 audit

Date: 2026-12-30 · Audited commit: `bf13d7e` · No application code was changed.

## 1. Summary

The core idea and the general layout work. Three things hold the tool back most:

1. **The API key is not safe.** Any generated or imported page can read it from the preview, and builds made with an env key contain it in plain text.
2. **Main features are broken or missing.** "Annotate & Edit" never reaches the AI, a page reload deletes all projects, and failed generations show as blank white cards.
3. **The prompts push every variant toward the same look.** Each request asks for dark mode, scroll reveals and glow effects, and no variant knows what the others are doing.

### Fix these first

| # | Problem | ID | Size |
|---|---|---|---|
| 1 | Dev server is open to the network on a Vite version with a critical remote code execution bug | S1 | S |
| 2 | Generated pages can read the API key | S2 | M |
| 3 | New Google API keys are rejected by the `AIza` check | A1 | S |
| 4 | Both configured Gemini models are retired | A2 | S |
| 5 | Annotate & Edit hangs and never sends | E1 | M |
| 6 | Reload deletes all work | U1 | M |
| 7 | `$` in generated code corrupts the page | E2 | S |
| 8 | Failed generations show a blank card and blame the API key | U2 | S |
| 9 | Dark mode is forced on every style | P1 | S |
| 10 | "Create New Design" ignores the original prompt | P2 | S |

Size: S = a few lines or one file, M = several files, L = new subsystem.

### How this was tested

- The app ran from a separate copy: Vite dev server and production build, in Chrome 159 (headless).
- Gemini was **mocked**, because no API key was configured. Requests, errors and UI behaviour were tested for real.
- **Not tested:** the visual quality of real Gemini output, the Docker image, Firefox and Safari. The prompt findings in section 5 come from the prompts the app really sent, not from comparing generated designs.

Each finding is marked **[tested]** (reproduced in the running app) or **[code]** (found by reading the source).

---

## 2. Security

### S1 · Critical · Dev server exposed on a vulnerable Vite version [code]

[vite.config.ts](vite.config.ts) sets `host: '0.0.0.0'`, so `pnpm dev` is reachable from your whole network. The lockfile installs Vite 6.4.1. Advisory [GHSA-p4f5-76q4-ffq7](https://github.com/advisories/GHSA-p4f5-76q4-ffq7) (critical, remote code execution) affects Vite 4.0.0 up to 6.4.5 when the dev server is exposed in this way.

**Fix:** set `host: '127.0.0.1'` and update to Vite 6.4.6 or later (`pnpm update vite`). Do both.

### S2 · Critical · Generated pages can steal the API key [tested]

The previews use `sandbox="allow-scripts ... allow-same-origin"` ([ArtifactCard.tsx:84](components/ArtifactCard.tsx#L84), [PreviewStage.tsx:348](components/editor/PreviewStage.tsx#L348)). With `srcdoc`, that combination turns the sandbox off. In the test, a script inside a generated page did the following:

- read `flashui_gemini_key` from the app's `localStorage`
- sent it out in a network request
- changed the title of the app itself

It ran as soon as the dashboard card appeared, without any click. An imported project JSON from someone else can do the same.

**Fix:**

1. Remove `allow-same-origin` and `allow-modals` from both iframes.
2. Talk to the preview through `postMessage`, and check `event.source` on every message.
3. Generated pages that use `localStorage` will then throw an error, so inject a small in-memory replacement.

The screenshot code and the preview "Go Back" button rely on same-origin access, so they have to move to the bridge described in section 6.

### S3 · High · The API key ends up in the public bundle [tested]

`define` in [vite.config.ts](vite.config.ts) copies `GEMINI_API_KEY` into the JavaScript. A build with a dummy key contained it twice in `dist/assets/index-*.js`. For Docker this means:

- Anyone who can open port 7654 can read the key. `"7654:3000"` publishes on all network interfaces.
- The key is also passed as a build `ARG`, which stays visible in the image history.

**Fix:** move Gemini calls behind a small local proxy that reads the key at runtime. Until then, publish the port as `"127.0.0.1:7654:3000"`, and never push an image that was built with a key. Google's [key documentation](https://aistudio.google.com/docs/api-key) also says not to expose keys client-side in production.

### S4 · Medium · Outdated dependencies [tested]

`pnpm audit` reports 53 advisories, 1 of them critical (Vite). Many concern build tools or DOMPurify. Update Vite first, then `@google/genai` (0.7.0 installed, 3.12.0 current) and `@monaco-editor/react` (4.7.0 supports React 19).

### S5 · Medium · Remote scripts and no content security policy [tested]

- Tailwind is loaded from `cdn.tailwindcss.com` and Monaco from `cdn.jsdelivr.net`. Both run with full access to the key.
- [PreviewStage.tsx:308](components/editor/PreviewStage.tsx#L308) loads a background image from `grainy-gradients.vercel.app`.

**Fix:** bundle Tailwind, Monaco and the noise image, then add a CSP. `srcdoc` iframes inherit the parent's CSP, so a strict policy needs previews served from a separate origin.

### S6 · Low · nginx drops security headers on assets [code]

The asset `location` in [default.conf](docker/nginx/default.conf) has its own `add_header`. nginx then stops inheriting the server-level headers, so JS and CSS are sent without `nosniff`. Repeat the headers inside that block.

---

## 3. Bugs and UX

### Data loss

| ID | Severity | Finding | Fix |
|---|---|---|---|
| U1 | Critical | **Reload deletes all projects.** The store only lives in memory, while the editor footer says "Saved locally". [tested] | Zustand `persist` with IndexedDB. `localStorage` is too small for history and images. |
| U3 | High | **Closing a tab deletes the project at once**, without confirmation or undo. [tested] | Undo toast, or separate "close" from "delete". |
| U4 | High | **ZIP export loses variants.** Three variants with the same style name produced one folder. [tested] | Add a number or short ID to the folder name in [export.ts](lib/export.ts). |
| U5 | High | **Deleting a root variant hides its forks.** They stay in memory but can't be reached from the dashboard. [tested] | Promote the oldest fork to root, or delete the family after a warning. |
| U6 | Medium | Importing a project with an existing ID overwrites the open one. [code] | Always assign a new ID on import. |

### Errors and crashes

| ID | Severity | Finding | Fix |
|---|---|---|---|
| U2 | High | **Failed generations show a blank white card.** The error text is stored in `streamedCode`, which is only displayed while generating. [tested] | Error card with the reason, "Retry" and "Edit prompt". |
| U7 | High | **Every failure says "Check API Key".** Rate limit (429), overload (503), an invalid key (400) and cut-off JSON all gave the same message. [tested] | Use the status code and `finishReason`. Retry 429 and 503 with backoff. |
| U8 | High | **A reply without files counts as success.** It gives a blank card and no message. [tested] | Treat an empty `files` list or a missing `index.html` as an error. |
| U9 | High | **A bad import or a corrupt colour setting blanks the whole app.** There is no error boundary. [tested] | Validate imports with a schema, wrap `JSON.parse`, add an error boundary. |

### Controls that don't do what they say

| ID | Severity | Finding |
|---|---|---|
| U10 | High | **Undo/redo has no button or shortcut.** The store functions exist, and the README advertises the feature. [code] |
| U11 | Medium | **The custom app type is ignored.** Typing "Beekeeping logbook" sends only `Application Type: custom`. [tested] |
| U12 | Medium | **"Generate Dark Mode" only shows "coming in V3".** Remove it or build it. [tested] |
| U13 | Medium | **Variant instructions look lost.** Reopening the dialog shows an empty field because the textarea has no `value`. [tested] |
| U14 | Medium | **"Constructing Neural UI..." is not real progress.** Nothing is streamed; `onStream` is never used. [code] |
| U15 | Medium | **A key saved in Settings is ignored after reload** if an env key exists. [code] |
| U16 | Low | The Brand Colors picker allows only one colour. [code] |
| U17 | Low | There is no way to cancel a running generation. [code] |

### Mobile and accessibility

- **U18 · High · Generation is unusable on a phone.** At 390 px width the Generate button starts at x = 404, completely off-screen. In the editor the sidebar takes 260 of the 390 px. [tested] Let the toolbar wrap, and turn the sidebar into a drawer.
- **U19 · Medium · Accessibility.** The axe scan found icon buttons without names (7 in the editor, 3 on the input screen), an unlabelled model selector and up to 13 low-contrast texts per screen. There are no `aria-` attributes in the components. [tested]
- **U20 · Medium · Dialogs ignore Escape** (tested on the variant dialog) and don't trap focus. The native `<dialog>` element solves both. [tested]
- **U21 · Low · Rename and delete icons only appear on hover**, so touch users can't find them. [code]

---

## 4. Performance

| ID | Severity | Finding | Fix |
|---|---|---|---|
| F1 | High | **The dotted background uses about half a CPU core while idle.** It measured 51–55 % across five runs and dropped to 0.5 % with the loop stopped. It redraws around 2,600 dots per frame, some with `shadowBlur`. The test used software rendering, so a real GPU will do better. [tested] | Use a static CSS pattern, or cap it at 15 fps, drop `shadowBlur`, pause when hidden and respect `prefers-reduced-motion`. |
| F2 | High | **Each keystroke reloads the hidden preview.** 21 keystrokes caused 21 rebuilds of the page. [tested] | Debounce by 400 ms and skip it while the code view covers the preview. `debounce` already exists in [utils.ts](utils.ts). |
| F3 | Medium | **Every component re-renders on every store change.** All ten `useProjectStore()` calls subscribe to the whole store. [code] | Use selectors with `useShallow`. |
| F4 | Medium | **`React.memo` on the cards has no effect**, because `onClick` is a new function on each render. [code] | Pass `variantId` and a stable callback. |
| F5 | Medium | **Every card runs a full live page.** [code] | Show a thumbnail and start the live page on hover. `Variant.thumbnail` exists but is unused. |
| F6 | Medium | **Tailwind compiles in the browser**, and the app has no layout if the CDN is unavailable. [tested] | Install Tailwind as a build dependency. |
| F7 | Low | The JS bundle is one 815 KB file (224 KB gzipped). [tested] | Load the editor, JSZip and html2canvas on demand. |

---

## 5. AI integration and design quality

### 5.1 Technical problems

- **A1 · Critical · New Google keys are rejected.** Google's docs say that all new AI Studio keys have been "auth keys" since May 28, 2026. Developers [report](https://discuss.ai.google.dev/t/gemini-api-key-start-from-aq/171575) that these start with `AQ.`. The app requires `AIza` in several places, and Save stays disabled for an `AQ.` key [tested]. Remove the prefix check and validate with a small test request. Some users also report errors with these keys in the SDK, so update `@google/genai` and test with a real key.
- **A2 · High · Both models are retired.** Google's [deprecations page](https://aistudio.google.com/docs/deprecations) lists December 1, 2026 as the shutdown date for both. Requests are now rerouted:

  | Selected in the app | What Google runs |
  |---|---|
  | Gemini 2.5 Flash | `gemini-3.5-flash-lite` |
  | Gemini 2.5 Pro | `gemini-3.8-flash` |

  So "Pro" currently gives you a Flash model. Change [models.ts](config/models.ts) to `gemini-3.8-flash` as the default, and ideally load the list from the API.
- **A3 · High · The selected model is ignored for edits.** Forks, Radical Variation, Full Build and feedback always use the default model ([service.ts:217](lib/ai/service.ts#L217)). [tested]
- **A4 · High · The output format is fragile.** The model has to escape whole HTML, CSS and JS files inside JSON. One mistake or a cut-off reply loses everything, and streaming isn't possible. Section 5.4 has a better format.
- **A5 · Medium · Only three file names work.** The preview reads `index.html`, `styles.css` and `script.js`. A page with `style.css` was shown without styles. [tested] Resolve the files that `index.html` links to.
- **A6 · Medium · Every image is labelled `image/png`**, including JPEG and WebP uploads. There is no size limit. [code] Read the type from the data URL and scale images down to about 1,600 px.

### 5.2 Why the designs look alike

- **P1 · Dark mode is always requested.** The default theme is `dark`, so even "Hand-Pressed Letterpress" is sent with `Theme: dark mode` [tested]. Add an **Auto** option that lets the style decide, and make it the default.
- **P2 · "Create New Design" loses the brief.** It sends the AI-generated project title instead of the original prompt, and drops the brand colours. The default style is literally "New Style". [tested]
- **P3 · The system prompt prescribes the clichés.** Every design is told to use fade-in and slide-up reveals, hover scale and glow, shimmer effects, gradients and at least 2–3 animations. These are the typical signs of AI design.
- **P4 · A style is only three words.** "Molten Chrome Reflection" describes a surface. It says nothing about layout, type or density, so the model falls back to its usual page: hero, three cards, call to action.
- **P5 · Variants don't know about each other.** They are generated in parallel, so nothing stops them from choosing the same font and layout. The random picker can also choose the same style twice.
- **P6 · Edits lose the design rules.** `modifyCode` uses a short "expert Frontend Engineer" prompt without design guidance or the original style.
- **P7 · Radical Variation stays close to the original**, because the model receives the full old code. Send only the content and page purpose.
- **P8 · The style list covers one dimension.** All 50 entries are materials or art movements. Editorial, utilitarian, playful, data-dense and quiet designs are missing.

### 5.3 Better approach: plan first, then build

**Step 1: art director.** One call plans all variants together, so they are forced to differ:

```text
You are the art director of a design studio. Plan {N} design directions for the
brief below. Do not write code.

BRIEF: {prompt}
PRODUCT TYPE: {appType}
THEME: {auto | light | dark}   BRAND COLOURS: {colours or "none"}
REQUESTED STYLES: {styles or "free choice"}

First work out who uses this, in what situation, and what they must do first.
Take ideas from the subject's own world: its tools, documents, places, signage
and materials. Avoid the first idea every designer would have.

The directions must be clearly different from each other:
- No two share a layout type, a type classification or a dominant hue.
- At least one is light, and at least one is quiet and restrained,
  unless the theme setting rules it out.
- At least one uses no gradients, no glow and no rounded cards.

Return JSON that matches the schema.
```

Ask for it with `responseSchema`, so the JSON is valid:

```ts
interface StyleSpec {
  name: string;
  concept: string;            // one sentence tied to the subject
  layout: 'editorial' | 'split' | 'poster' | 'index-list' | 'dense-tool'
        | 'horizontal' | 'single-column' | 'canvas' | 'document' | 'modular';
  composition: string;        // what is large, what is small, where the eye goes
  type: { display: string; body: string; scale: number; notes: string };
  colors: { bg: string; surface: string; text: string; accent: string; extra: string[] };
  shape: { radius: string; border: string; shadow: string };
  density: 'airy' | 'normal' | 'dense';
  motion: string;             // one signature interaction, or "none"
  signature: string;          // the one detail people will remember
  avoid: string[];            // clichés to avoid in this direction
}
```

**Step 2: designer.** One call per variant, using this system prompt:

```text
You are a senior designer who writes production HTML, CSS and JavaScript.
Build exactly the direction in STYLE SPEC. The spec wins over your habits.

DESIGN
- Turn the spec into CSS custom properties first, then use only those values.
- Let the content decide the structure. Do not default to hero + three cards + CTA.
- Put your boldness into the signature element. Keep everything around it calm.
- Use motion only where the spec asks for it, and respect prefers-reduced-motion.
- Write specific copy for this product. No slogans that would fit any company.

AVOID unless the spec asks for it
- purple-to-blue gradients, glowing blobs, glass cards, gradient headline text
- a small uppercase label above every heading, emoji as icons, pill badges
- identical rounded cards with an icon, a title and two lines of text
- fade-up on every section, invented statistics and testimonials
- Inter, Roboto, Poppins or Space Grotesk as the display font

QUALITY
- Works from 360 px to 1440 px without horizontal scrolling.
- Text contrast of at least 4.5:1, visible focus styles, semantic HTML.
- Every button and link does something visible. Links use "#", never "/".
```

**Step 3 (optional): review.** Send a screenshot of the result with the spec and ask for the three weakest points plus fixes. Offer this as a "Polish" button, because it adds another request.

Further improvements:

- Add a **Safe / Bold / Wild** control that changes the instructions. Temperature alone mostly adds randomness.
- Store styles as full `StyleSpec` objects instead of three words.
- Remember recently used fonts, layouts and colours, and tell the art director to avoid them.
- Keep about ten fixed test prompts and compare the results before and after each prompt change.

### 5.4 Better output format

Plain file blocks need no escaping, can be streamed, and keep finished files if the reply is cut off:

```text
<<<FILE index.html>>>
<!DOCTYPE html>...
<<<END>>>
<<<FILE styles.css>>>
...
<<<END>>>
```

Use `generateContentStream`, show the real code while it arrives, and check `finishReason` at the end. Remove `responseMimeType: "application/json"` for these calls.

---

## 6. Editor: editing elements directly

### Bugs

- **E1 · Critical · Annotate & Edit does not work.** There are two separate bugs [tested]:
  1. `html2canvas` never finishes in the editor view. No request was sent within 25 seconds (30 in the production build), and the user sees no message.
  2. If it did finish, [PreviewStage.tsx:225](components/editor/PreviewStage.tsx#L225) passes a string where `modifyCode` expects a list. That throws `images.forEach is not a function`.
- **E2 · High · `$` in generated code corrupts the page.** `String.replace` treats `$'` and `$&` as commands, so code such as `'$' + price` inserts parts of the HTML into the script [tested]. Fix it in [utils.ts](utils.ts#L73) with a function, and escape closing script tags:

  ```ts
  const safeJs = jsContent.replace(/<\/script/gi, '<\\/script');
  html = html.replace('</head>', () => `<style>${cssContent}</style></head>`);
  html = html.replace('</body>', () => `<script>${safeJs}</script></body>`);
  ```
- **E3 · High · Dark mode removes the page's own classes.** It adds a second `class` attribute to `<html>`, and browsers ignore the original one. This is on by default, so the editor can look different from the dashboard. [tested]
- **E4 · Medium · Links open Flash UI inside the preview.** Clicking `href="/pricing"` loaded the whole app in the frame. [tested] Intercept link clicks inside the preview.
- **E5 · Medium · You can't scroll while a drawing tool is active**, so only the top of a page can be marked. [tested]

### Proposed feature: click to edit

1. **Select:** hovering outlines an element, clicking selects it, and Escape selects its parent.
2. **Change directly, without AI:** text (double-click), colours, font size, spacing, corner radius, image, duplicate, delete.
3. **Ask the AI about this element:** "Make this calmer" sends only that element, its CSS rules and the style spec. This is faster, and the rest of the page can't change.
4. **Choose the scope:** "only this one" or "all similar elements".
5. Every change becomes an undo step.

How to build it: give each element a `data-fui-id` when the preview is created, and inject a small script that reports selections to the app:

```ts
// inside the sandboxed preview
document.addEventListener('click', (e) => {
  if (!selecting) return;
  e.preventDefault(); e.stopPropagation();
  const el = (e.target as Element).closest('[data-fui-id]');
  if (!el) return;
  const { x, y, width, height } = el.getBoundingClientRect();
  parent.postMessage({ type: 'fui:select', id: el.getAttribute('data-fui-id'),
    tag: el.tagName, text: el.textContent?.slice(0, 200),
    rect: { x, y, width, height } }, '*');
}, true);
```

The app changes the source files by ID (parse with `DOMParser`) and removes the IDs on export. Because this uses `postMessage`, it also works after the sandbox fix in S2. With the selected element known, drawing is only needed for layout ideas, and the drawn shapes can be sent as coordinates instead of a screenshot.

**Also useful:** side-by-side code and preview, `Ctrl+S` to save, a visible history list, and before/after comparison. `Ctrl+S` currently has no handler in the app.

---

## 7. Creating styles from existing designs

This is the feature most worth adding. It builds on `StyleSpec` from section 5.3.

| Action | What happens |
|---|---|
| **Save style** | Extracts a `StyleSpec` from any variant and stores it in "My styles". |
| **Apply style** | Uses a saved style for a new prompt or another variant. The content stays, the look changes. |
| **More like this** | Makes three variants with the same type and colours but different layouts. |
| **Mix two styles** | Takes, for example, type and layout from A and colours and texture from B. |
| **Adjust** | Sliders for colour, density, corner radius and type scale. They change CSS variables, so no AI call is needed. |
| **Style from image** | Extracts a spec from an uploaded screenshot. |

Prompt for extracting a style:

```text
Extract the reusable visual system from this design as a StyleSpec.
Describe the system, not this page: ignore the topic, the copy and the brand.
Use real values from the CSS for colours, fonts, radius and spacing.
In "signature", name the one detail that must survive in a new design.
```

Prompt for applying a style (send the content outline, not the old code):

```text
Design a new page for CONTENT using STYLE SPEC.
Keep all facts, copy and functions from CONTENT.
Take every visual decision from STYLE SPEC, including the layout type.
```

Suggested UI: replace the free text field in each Style Stack card with a style picker that has a small preview (colours, font sample, layout sketch) and the tabs "Discover", "My styles" and "From this project". Keep free text as an option. On the dashboard, show forks as a stack on their parent card, because they are currently only visible in the editor.

---

## 8. Code health

- **`npm ci` fails** because Monaco 4.6.0 and `lucide-react` 0.378.0 don't support React 19, although the README offers npm. [tested] Update both and keep only one lockfile.
- **`tsc --noEmit` reports 2 errors**, in both image upload handlers, because the React type packages are missing. [tested] Add `@types/react`, `@types/react-dom` and a `typecheck` script; there are also no tests and no linter.
- **Unused code:** most of [index.css](index.css), `SideDrawer.tsx`, `Icons.tsx`, the `openrouter`, `local` and `framework` options, and the import map in [index.html](index.html), which points to React 18.
- **Missing animations:** the `animate-in` classes need a Tailwind plugin that isn't installed, so they do nothing. [code]
- **Duplicated logic:** key checks, error handling and prompt building are copied between `InputDeck` and `Dashboard`. That is how P2 came about. Use one shared `generateVariant()` function.
- **README:** it says port 5173, but the app is configured for 3000.

---

## 9. Suggested order

**Phase 1 · Make it safe and usable:** S1, S2, A1, A2, E2, U1, U2, U7, U8, U9
**Phase 2 · Better designs:** P1, P2, A3, then the plan-and-build prompts (5.3) and streaming (5.4)
**Phase 3 · Real editing:** the preview bridge, click to edit, undo/redo, a working E1
**Phase 4 · Style library:** save, apply, mix and adjust styles (section 7)
**Phase 5 · Polish:** key proxy (S3), performance (F1–F7), mobile, accessibility, clean-up

Move S3 to phase 1 if you run the Docker version on a network with other people, or plan to put the app online.
