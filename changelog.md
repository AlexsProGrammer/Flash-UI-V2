
# Changelog

All notable changes to the FlashUI project will be documented in this file.

## [0.0.19] - 2026-12-30
### Fixed
- **Rename** in the variant menu of the editor did nothing. It now shows a field for the name.

### Added
- `pnpm check` (type check, lint, unit tests and build) and `pnpm test:e2e` (browser tests with faked replies from Google, so no key is needed).
- A GitHub Actions workflow that runs both on every pull request.
- The text of the Apache License 2.0, which covers the parts taken from the original Flash UI.

### Changed
- TypeScript runs in strict mode, and ESLint checks the TypeScript and React Hooks rules.
- The README describes the current app. The duplicate entries for 0.0.1 to 0.0.3 in this file are merged.

### Removed
- Unused code: the side drawer, the old icons, the styles of the original Flash UI, the OpenRouter and local providers, the framework option and `metadata.json` for AI Studio. Projects that still have these settings open and import as before.

## [0.0.18] - 2026-12-30
### Security
- `GEMINI_API_KEY` is no longer copied into the JavaScript. The Vite server (`pnpm dev`, `pnpm preview`) or nginx (Docker) adds it to requests under `/api/gemini/`. A key entered in Settings still goes straight to Google.
- The proxy accepts only `GET` and `POST` below `/v1beta/models` from the app itself. Other websites and generated previews are refused.
- nginx sends the security headers with CSS and JavaScript files too.
**If you shared an image or a build made with an earlier version and a key, create a new key and delete the old one.**

### Changed
- Docker reads the key when the container starts, not when the image is built. After changing it, run `docker compose up -d`; no rebuild is needed.
- Settings shows whether the server key or your own key is in use.
- `index.html` is sent with `Cache-Control: no-cache`, so updates show up at once.
- A build on a plain static host has no server key. Enter a key in Settings there.

## [0.0.17] - 2026-12-30
### Added
- A phone layout. Below 768 px the editor sidebar is a drawer over the preview, closed at first, the inspector sits below the page, and the split view stacks code and preview. Below 640 px **Generate** has its own row, settings use one column and only the project tabs scroll.
- Screen readers are told when a generation finishes or fails.
- A focus outline on everything that can be reached with the keyboard. The sidebar width can be changed with the arrow keys.

### Changed
- All dialogs close with `Escape`, the close button or a click outside, keep the focus inside and give it back afterwards. Typed text is only given up after **Discard**. Notifications, with their **Undo**, work while a dialog is open.
- Buttons with only an icon have names, and labels are connected to their fields.
- Project tabs, design rows, cards, design names and **Radical Variation** are buttons, so they work with the keyboard.
- Faint text is brighter, and notification colours are darker.
- On phones and touch screens, buttons and fields are at least 40 x 40 px. Without hover, rename, delete and settings icons are always shown.
- The toolbar and the sidebar edge can be dragged by touch.
- On a phone, the preview toolbar has no device switcher, and the links to GitHub and X are hidden.

## [0.0.16] - 2026-12-30
### Changed
- The dotted background is a still pattern. An idle start screen no longer uses the processor (main thread: 52% before, 0% now, measured without a graphics card).
- In the code view the preview is not updated while you type. It updates when you switch back. In the split view it updates 400 ms after the last key press.
- Dashboard cards load their page only when they are near the visible area. CSS animations in a card run only while you hover it, after the first 2 seconds.
- Changing one design no longer re-renders the other cards.
- The editor, the Gemini SDK, the file checks and JSZip are loaded when first needed. The first JavaScript file went from 1,241 KB to 461 KB.
- Tailwind, Monaco, the Inter and Roboto Mono fonts and the background noise are part of the app, so the start screen makes no requests to other servers. Style cards still load their sample fonts from Google Fonts.

### Fixed
- The fade and slide animations of dialogs and screens now play.
- The scrollbar is hidden in the tab bars, and the streamed code fades out at the top, as intended.
- `pnpm typecheck` no longer checks the built files in `dist`.

## [0.0.15] - 2026-12-30
### Added
- A style library. **Save style** (in the editor and the variant menu) keeps the look of a design. You can check and edit its name, concept and signature detail first. Saved styles are stored with your projects.
- A style picker for style cards and "Create New Design": **Let the AI decide**, **Discover**, **My styles**, **From this project** and **Own words**. A style from your library or project needs no art director.
- **Apply Style...** rebuilds a design's content in another style, as a fork.
- **More Like This** makes three forks with the same colours and fonts in three other layouts.
- **My styles**: search, rename, duplicate, delete with Undo, JSON import and export, **Mix two** and **From image**.
- A **Style** tab in the editor with sliders for hue, contrast, density, corner radius and type size, and a font pair selector. They use no AI, and each change is one step in History. A warning appears when text contrast is below 4.5:1.
- **Make adjustable** asks the AI to move a design's fixed values into variables.
- Cards with forks show as a stack with a count, which opens the family. Cards and the editor show where a design comes from.

### Changed
- New designs also define `--text-size`, and size their other text in `rem`.
- A design made in a saved or borrowed style takes its colours from the style, not from the theme and brand colours of the brief.

## [0.0.14] - 2026-12-30
### Added
- **Select** mode (`V`): click an element in the preview to edit it. Links and buttons on the page don't react while it is on. `Escape` selects the parent, and the path to the element is shown.
- A panel to change text, text colour, background, font size, weight, padding, margin, corner radius, image address and alt text, and to duplicate or delete an element. The design's own colour variables are offered first.
- Styles apply to **Only this one** or to **All similar**, which adds a rule for the element's class to `styles.css`.
- Double-click text to edit it directly on the page.
- **Change this element...** asks the AI for that part only, with Calmer, Bolder, More space and **Three versions** to choose from. The design stays usable while it runs.
- Every change is one step in History.

### Changed
- The preview keeps its scroll position when it reloads.
- `Ctrl/Cmd+Z` also works right after using a slider or colour field.

## [0.0.13] - 2026-12-30
### Added
- Undo and redo buttons in the editor, with `Ctrl/Cmd+Z` and `Ctrl/Cmd+Shift+Z`. The code editor and text fields keep their own undo.
- A **History** tab with the name and time of every step, and **Restore**. Restoring adds a new step, so nothing is lost.
- **Hold to compare** shows the previous version.
- A **Split** view with code and preview side by side. The chosen view is remembered.
- You can scroll while drawing, and marks stay with the content they were drawn on.

### Changed
- Annotations are sent as a description of each mark and the elements under it, instead of a screenshot. A text note can be sent without any other text.
- Drawings and text are kept until the change succeeds.
- Changes made by hand become a step 2 seconds after the last one, and are saved as a step before an undo or an AI change.
- `Ctrl/Cmd+S` saves a step and no longer opens the browser's save dialog.
- The light/dark switch is only shown for pages with a `.dark` style.

### Fixed
- **Annotate & Edit** sends the change. It used to hang without a message.
- A new file gets a valid editor language from its extension, and a name that already exists is rejected.
- The code editor no longer mixes up the undo history of same-named files from different designs.

### Removed
- The "Generate Dark Mode" button, which did nothing.

## [0.0.12] - 2026-12-30
### Added
- The reply is streamed, so you see the code while it is written. The page appears as soon as its HTML and styles are complete.
- **Continue** for a reply that broke off: the finished files are kept, and only the rest is asked for. It still works after a reload.

### Changed
- The AI returns plain files instead of files packed into JSON. Replies in the old format are still read.
- Edits return only the files they change. The others stay as they are.
- Progress shows the current step (planning, the file being written, finishing) and the elapsed time, in place of "Constructing Neural UI..." and other made-up messages.

### Fixed
- The error message on a dashboard card with a working design was hidden below its preview.

## [0.0.11] - 2026-12-30
### Added
- An art director step: before any code is written, one request plans all variants together, so they differ in layout, type, colour and mood. A plan with repeated layouts or headline fonts is asked for once more.
- **Ambition** setting: Safe, Bold (default) or Wild.
- While a design is built, its card shows the idea behind it and its colours.
- Styles from seven new groups (editorial, utilitarian, playful, data-dense, quiet, print, wayfinding), each with a short description.
- Ten fixed test prompts in `docs/test-prompts.md` for comparing prompt changes.

### Changed
- New projects, new cards and "Create New Design" leave the style to the AI. The dice still pick one, never a repeat and from different groups where possible.
- The design prompt no longer asks every page for fades, glows and gradients, and tells the model to avoid common AI-page habits.
- Feedback, forks and Full Build also send the design's direction.
- Radical Variation rebuilds the page from an outline of its content in a different direction, without sending the old code to the designer.
- A generation now takes one extra request for the whole batch, and Radical Variation takes two extra.

## [0.0.10] - 2026-12-30
### Added
- An **Auto** theme, now the default, which leaves light or dark to the AI.
- Up to 4 brand colors, shown in the order you picked them. The first is the main color.
- "Create New Design" shows your project prompt, and you can change it for that design.

### Changed
- Every design request now carries your full brief: prompt, product type, theme, brand colors, project and variant instructions, and the number of reference images.
- Feedback, forks and Full Build also send the brief and the design's style, and ask the AI to change only what you asked for.
- "Create New Design" starts with a random style the project doesn't use yet.
- A custom application type has to be described before you can generate.

### Fixed
- Forks and Full Builds keep the style label of the original.
- Variant instructions are still there when you reopen the dialog.

## [0.0.9] - 2026-12-30
### Added
- Projects, designs and their history are saved automatically in your browser and are back after a reload. Your API key is not part of the saved data.
- **Undo** after closing a project or deleting a design or file.
- A design that was still being generated during a reload shows "Interrupted", with **Retry**.
- A warning when the app is open in a second tab, and a message when saving fails.
- If the app crashes, a screen with **Reload** and **Export my projects**. The backup file can be imported again.

### Changed
- Designs and files are deleted without a confirmation dialog.
- The code editor shows whether your changes are saving, saved or not saved.
- Each design keeps its last 50 history steps.
- Imported projects are checked first, limited to 50 MB, and always added as new projects. A rejected file says what is wrong.
- ZIP exports number their folders, such as `01-swiss-grid`.

### Fixed
- Deleting an original design no longer hides its forks.
- Designs with the same name no longer overwrite each other in a ZIP export.
- File names can no longer point outside the ZIP folder.
- A bad import file or broken saved colors no longer blank the app.

## [0.0.8] - 2026-12-30
### Added
- Failed designs now say why (rejected key, rate limit, overload, unavailable model, cut-off reply, declined request, incomplete reply or no connection), with buttons to **Retry**, **Remove**, **Open settings**, **Change model** or **Try a simpler version**.
- A **Cancel** button on generating cards and in the editor. Deleting a design or closing a project cancels its request too.
- Rate limits and overload are retried up to twice, and an incomplete reply once.

### Changed
- At most 3 designs are generated at once. The rest wait their turn.
- A batch of failures shows one message, and Settings only opens by itself for a rejected key.

### Fixed
- A reply without any files, or without `index.html`, no longer counts as a success or replaces a working design.
- A failed change keeps the last working design visible.
- Editing a file while a request is running no longer marks the design as finished.
- Imported projects no longer contain designs stuck on "Generating".

## [0.0.7] - 2026-12-30
### Added
- A **Test key** button in Settings that reports whether the key is valid, rejected or Google is unreachable.
- A model checklist in Settings, filled from your key, with a field for adding a model ID by hand. It replaces the JSON editor.
- A "Use env key" button, and a note showing which key is active.

### Changed
- Models are now Gemini 3.8 Flash (default) and Gemini 3.5 Flash-Lite, which also writes project titles. Retired 2.5 models in saved settings and imported projects are replaced automatically.
- A key saved in Settings now wins over `GEMINI_API_KEY`.
- Uploaded images are scaled down to 1,600 px and sent as JPEG, or PNG if they have transparency. Up to 5 can be attached.
- "Create New Design" now describes the project with your prompt instead of its title, and includes your brand colors.
- All AI work now runs through `lib/ai/jobs.ts`.

### Fixed
- Keys that don't start with `AIza` are accepted.
- Forks, Radical Variation, Full Build and feedback use the variant's model instead of the default one.
- Images are no longer all labelled as PNG.
- A fork without instructions no longer needs an API key.
- A failed title request no longer renames the project to "Untitled Project".

## [0.0.6] - 2026-12-30
### Security
- Generated pages now run in a fully isolated sandbox. They can no longer read your Gemini API key or reach the rest of the app.

### Added
- A "Script error" note in the editor when the previewed page throws an error.

### Changed
- Previews in the editor start in light mode, so they match the dashboard.
- Pages in a preview can no longer open dialogs (`alert`, `confirm`) or pop-ups. Clicking a link to another page shows a message instead.
- Annotate & Edit sends your text only. Drawings are not sent to the AI for now.

### Fixed
- `$` sequences in generated code no longer corrupt the preview.
- Stylesheets and scripts are loaded under the names the page links, not only `styles.css` and `script.js`.
- Dark mode no longer removes the page's own classes.
- Links no longer load Flash UI inside its own preview.
- Sending feedback from the editor no longer hangs.

### Removed
- The preview's "Go Back" button and the `html2canvas` dependency.

## [0.0.5] - 2026-12-30
### Security
- The dev server and the Docker Compose port now listen on `127.0.0.1` only, so other devices on the network can no longer reach them.
- Updated Vite to 6.4.6 and refreshed dependencies, removing the critical finding and all but one high finding from `pnpm audit`. The remaining one is DOMPurify, pulled in by Monaco Editor.

### Added
- `pnpm typecheck` script.

### Changed
- Updated `@google/genai` to 3.12.0, `@monaco-editor/react` to 4.7.0, `lucide-react` to 0.577.0, `sonner` to 2.x and React to 19.3.
- pnpm is now the only supported package manager (pinned to 10.34.10); `package-lock.json` was removed.

### Fixed
- Type errors caused by missing React type definitions.
- Wrong dev server port in the README (3000, not 5173).

## [0.0.4] - 2026-02-28
### Added
- Image reference upload support for new projects and designs.
- Ability to attach multiple images to prompts.
- UI for managing attached images (preview and remove).

## [0.0.3] - 2026-02-28
### Added
- AI-generated project titles based on user prompts.
- Project tab renaming functionality with inline editing.
- Truncated tab titles with tooltips for full names.
- Pen icon on hover for easier renaming access.
- **AI Service Layer**: Full integration with Google Gemini API for real code generation.
- **Global Settings**: Modal to manage API Keys (Gemini, OpenRouter) and custom models.
- **Variant Forking**: Ability to fork an existing design with specific modification instructions.
- **Full Build**: Context menu action to expand a prototype into a production-ready architecture.
- **History System**: Save checkpoints and history tracking for variants.
- **Editor Save**: Manual save button in code editor that creates history snapshots.

### Changed
- **Generation Logic**: Replaced mock timeout generation with real AI service calls.
- **Dashboard Creation**: "Create New Design" now uses the AI service.

## [0.0.2] - 2026-02-28
### Added
- Centralized model configuration in `config/models.ts`.
- Dynamic model selection dropdown in `InputDeck`.
- `DEFAULT_MODEL` constant to ensure consistency across the app.
- **Variant Families**: Editor sidebar now isolates variants per root design, preventing clutter.
- **Advanced Configuration**: Per-style-card configuration modal in Input Deck.
- **Color Picker**: Added brand color selection to project settings.
- **Custom App Types**: Added input for custom application types.
- **Dashboard Renaming**: Click-to-edit project titles in the dashboard.
- **Editor Actions**: Added "Create Full Page" and "Fork Variant" to context menus.

### Changed
- Replaced hardcoded "gemini-2.5-flash" strings with `DEFAULT_MODEL`.
- Updated `store.ts` and `service.ts` to use the new configuration.
- **Dashboard Layout**: Switched from horizontal scroll to a responsive vertical grid.
- **Desktop Preview**: Removed device chrome/padding for desktop mode to maximize screen real estate.
- **Model Selector**: Moved to a more accessible location in the Input Deck.
- **Card Visuals**: Removed white borders and improved preview scaling in Artifact Cards.

## [0.0.1] - 2026-02-28
### Added
- Import project functionality in `InputDeck`.
- "Download Code" button for individual variants.
- `jszip` and `file-saver` dependencies.
- **Dashboard Separation**: Clear distinction between "New Project/Input" mode and "Project Overview/Grid" mode.
- **Enhanced Settings**: Added rich configuration options for new projects (App Type, Framework, Theme).
- **Style Stack Improvements**: Added "Randomize Style" button and expanded style options.
- **Artifact Card Visuals**: Restored the "streaming code" visual effect for cards in generation state.
- **Editor Sidebar Menu**: Context menu for Variants to Rename and Delete them.
- **Project Tabs**: Persistent project tabs across the application.
- **Changelog**: Initialized changelog file.

### Changed
- Moved import functionality from Dashboard header to InputDeck.
- Refactored `Dashboard.tsx` to remove unused import logic.
- **Navigation Flow**: Generating variants now correctly redirects to the Dashboard Grid view instead of staying on Input.
- **Back Navigation**: "Back to Dashboard" from Editor now preserves the Grid view if variants exist.
- **Data Model**: Updated `Project` and `Variant` types to support `GenerationSettings`.
- **UI Polish**: Improved spacing and transitions in the Dashboard and Input Deck.

### Fixed
- Fixed issue where generating would not switch view mode.
- Fixed issue where going back to dashboard reset to input mode even with existing designs.
- Fixed type errors regarding `Artifact` vs `Variant` in legacy components.
