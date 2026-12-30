<div align="center">

# ⚡ Flash UI V2

**Put Gemini's creativity and coding abilities to the test.**
Rapidly generate stunning UI designs, explore radical style variations, and export production-ready code.

<img width="1200" height="475" alt="Flash UI V2 Banner" src="Screenshot_FlashUIV2.png" />

[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](LICENSE)
[![Built with React](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=white)](https://react.dev)
[![Powered by Gemini](https://img.shields.io/badge/Powered%20by-Gemini-4285F4?logo=google&logoColor=white)](https://ai.google.dev)

</div>

---

## What is Flash UI V2?

Flash UI V2 is an AI-powered UI generation tool that transforms text prompts into fully coded, visually stunning web interfaces. Describe what you want, pick a creative style direction, and get multiple high-fidelity design variants — each with its own unique aesthetic — generated in seconds.

This project is an enhanced evolution of the original **Flash UI** by **[@ammaar](https://x.com/ammaar)** from **[Google AI Studio](https://ai.studio)**.

### Features

**Designs**
- One design per style card, 1 to 5 per project, plus more from the dashboard at any time
- An art director step plans all designs together, so they differ in layout, type and colour
- **Safe**, **Bold** or **Wild** ambition, theme, up to 4 brand colours and up to 5 reference images
- Code is shown while it is written. Failed requests say why and can be retried, continued or cancelled
- Forks, **Radical Variation**, **More Like This** and **Full Build**

**Editor**
- Click an element to change its text and styles, or ask the AI to change only that part
- Draw on the preview or add notes, and the AI is told which elements you marked
- Monaco code editor, split view and preview at desktop, tablet and phone width
- Undo, redo, a history of every step and comparison with the previous version
- Sliders for hue, contrast, density, corner radius and type size, without AI

**Styles and projects**
- Style library: save, apply and mix styles, read one from an image, import and export
- Projects are saved in your browser, and deleting can be undone
- Download designs as ZIP, export and import projects as JSON, or copy code
- Generated pages run in a sandbox and cannot read your API key
- Works on phones and with the keyboard

### Models

**Gemini 3.8 Flash** (default) and **Gemini 3.5 Flash-Lite** (fast). Settings can load other models that your key may use.

---

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (22.12+)
- [pnpm](https://pnpm.io/)
- A [Gemini API Key](https://aistudio.google.com/apikey)

### Installation

```bash
# Clone the repository
git clone https://github.com/AlexsProGrammer/Flash-UI-V2.git
cd Flash-UI-V2

# Install dependencies
pnpm install

# Set your Gemini API key
# Add GEMINI_API_KEY=your_key_here to .env.local, or enter a key in the app's settings
```

### Running Locally

```bash
pnpm dev
```

The app will be available at `http://localhost:3000`.

### Checks and Tests

```bash
# Once: the browser that the tests run in
pnpm exec playwright install chromium

pnpm check      # type check, lint, unit tests and build
pnpm test:e2e   # browser tests
```

No API key is needed. The tests answer all requests to Google themselves. `docs/test-prompts.md` has fixed prompts for comparing prompt changes by hand.

### Building for Production

```bash
pnpm build
pnpm preview
```

### Run with Docker Compose

```bash
# 1) Add your Gemini key to .env in the project root
echo "GEMINI_API_KEY=your_key_here" > .env

# 2) Build and start the app
docker compose up --build -d
```

The app will be available at `http://localhost:7654`, from this computer only.

To stop it:

```bash
docker compose down
```

Notes:
- This setup runs Nginx as a non-root user on internal port `3000` and maps it to host port `7654`.
- The Compose service uses `read_only`, `tmpfs`, `cap_drop`, and `no-new-privileges` for tighter runtime security.
- `GEMINI_API_KEY` is read when the container starts. After changing it, run `docker compose up -d` again. No rebuild is needed.

### Where the API key goes

- **`GEMINI_API_KEY`** stays on the server. The app sends its requests to `/api/gemini/`, and the Vite server or nginx adds the key and forwards them to Google.
- **A key entered in Settings** is stored in your browser and goes straight to Google. It wins over the server key.
- A build served by another static host has no proxy, so it needs a key from Settings.

> **Before putting the app online:** everyone who can reach it can use the server key. Add a login and a request limit first. Neither is included.

If you ever shared an image or a build made with version 0.0.17 or older and a key, create a new key and delete the old one.

---

## Tech Stack

| Technology | Purpose |
|---|---|
| [React 19](https://react.dev) | UI Framework |
| [TypeScript](https://typescriptlang.org) | Type Safety |
| [Vite](https://vitejs.dev) | Build Tool |
| [Tailwind CSS](https://tailwindcss.com) | Styling |
| [Zustand](https://zustand-demo.pmnd.rs/) + [Immer](https://immerjs.github.io/immer/) | State Management |
| [Monaco Editor](https://microsoft.github.io/monaco-editor/) | Code Editor |
| [Google Gemini API](https://ai.google.dev) | AI Generation |
| [Lucide React](https://lucide.dev) | Icons |
| [Sonner](https://sonner.emilkowal.dev) | Toast Notifications |
| [JSZip](https://stuk.github.io/jszip/) | ZIP Export |
| [Vitest](https://vitest.dev) + [Playwright](https://playwright.dev) | Tests |

---

## Credits

This project is built on top of the original **Flash UI** created by **[@ammaar](https://x.com/ammaar)** (Ammaar Aslam) at **[Google AI Studio](https://ai.studio)**.

- **Original Flash UI** — [View on AI Studio](https://ai.studio/apps/d2b4dbb1-c478-431a-914a-d4930b88c571)
- **Original Author** — [@ammaar](https://x.com/ammaar)

V2 extends the original with project management, a full editor, version history, a style library and an expanded creative style system.

---

## License

This project is licensed under the [GNU General Public License v3.0](LICENSE).

Parts of it come from the original Flash UI, which is licensed under the [Apache License 2.0](LICENSE-APACHE-2.0): `index.tsx`, `index.css`, `types.ts`, `utils.ts`, `constants.ts`, `vite.config.ts`, `components/ArtifactCard.tsx` and `components/DottedGlowBackground.tsx` began there and have been changed since. The `SPDX-License-Identifier: Apache-2.0` line at the top of source files marks them as available under Apache 2.0.
