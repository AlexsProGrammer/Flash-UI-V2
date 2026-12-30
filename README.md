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

### Key Features

- **Multi-Variant Generation** — Generate 3-5 design variants simultaneously, each with a distinct creative direction
- **50+ Style Metaphors** — Rich physical/material metaphor styles like "Grainy Risograph Layering", "Molten Chrome Reflection", "Bioluminescent Deep Ocean", and more
- **Style Library** — Save the look of any design, apply or mix styles, and adjust colours, spacing and type with sliders
- **Sandboxed Previews** — Generated pages run isolated from the app and cannot read your API key
- **Live Code Editor** — Built-in Monaco editor for real-time HTML/CSS/JS editing
- **AI-Powered Modifications** — Iterate on designs with natural language instructions
- **Click to Edit** — Select an element in the preview and change its text and styles, or ask the AI to change only that part
- **Visual Annotations** — Draw on the preview or add notes, and the AI is told which elements you marked
- **Project Management** — Multiple projects with tabbed navigation
- **Automatic Saving** — Projects are stored in your browser, and deleting can be undone
- **Version History** — Undo/redo, restore any earlier step and compare with the previous version
- **Split View** — Code and preview side by side
- **Export Options** — Download as ZIP, export project as JSON, or copy code
- **Image References** — Upload screenshots to guide generation
- **Full Build Mode** — Expand designs into production-ready, responsive pages

### Design Philosophy

Flash UI V2 uses a **metaphor-driven design system** inspired by the original Flash UI. Instead of generic style labels, each variant is guided by physical/material metaphors (e.g. "Spectral Prismatic Diffusion", "Eroded Concrete Brutalism") that push the AI to commit fully to a distinct aesthetic — producing designs with intentional typography, textures, animations, and compositions rather than generic Bootstrap-style layouts.

---

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (v22+)
- [pnpm](https://pnpm.io/)
- A [Gemini API Key](https://aistudio.google.com/apikey)

### Installation

```bash
# Clone the repository
git clone https://github.com/AlexsdeG/Flash-UI-V2.git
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
| [Tailwind Merge](https://github.com/dcastil/tailwind-merge) | Styling Utilities |
| [Lucide React](https://lucide.dev) | Icons |
| [Sonner](https://sonner.emilkowal.dev) | Toast Notifications |
| [JSZip](https://stuk.github.io/jszip/) | ZIP Export |

---

## Credits

This project is built on top of the original **Flash UI** created by **[@ammaar](https://x.com/ammaar)** (Ammaar Aslam) at **[Google AI Studio](https://ai.studio)**.

- **Original Flash UI** — [View on AI Studio](https://ai.studio/apps/d2b4dbb1-c478-431a-914a-d4930b88c571)
- **Original Author** — [@ammaar](https://x.com/ammaar)

V2 extends the original with project management, a full code editor, version history, enhanced AI prompts with metaphor-driven design, and an expanded creative style system.

---

## License

This project is licensed under the [GNU General Public License v3.0](LICENSE).
