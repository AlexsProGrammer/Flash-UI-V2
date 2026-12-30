/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * All prompts, and the brief that goes into every design request.
*/

import { APP_TYPE_LABELS, MAX_BRAND_COLORS } from '../../constants';
import { GenerationSettings, Project } from '../../types';

/** What the user asked for. Only choices they made are listed. */
export function buildBrief(
    project: Project,
    settings: GenerationSettings,
    { prompt, imageCount = 0 }: {
        /** The prompt of this design, if it differs from the project's */
        prompt?: string;
        imageCount?: number;
    } = {}
): string {
    const productType = settings.appType === 'custom'
        ? settings.customAppType?.trim()
        : APP_TYPE_LABELS[settings.appType];
    const colors = settings.colors?.slice(0, MAX_BRAND_COLORS) ?? [];
    // A design inherits the project's instructions, so drop the duplicate
    const instructions = [...new Set(
        [project.globalSettings.customInstructions, settings.customInstructions]
            .map(text => text?.trim())
            .filter(Boolean)
    )];

    return [
        `BRIEF: ${prompt?.trim() || project.prompt.trim() || project.title}`,
        productType && `PRODUCT TYPE: ${productType}`,
        (settings.theme === 'light' || settings.theme === 'dark') && `THEME: ${settings.theme}`,
        colors.length > 0 && `BRAND COLOURS: ${colors.join(', ')}${colors.length > 1 ? ' (the first is the main colour)' : ''}`,
        instructions.length > 0 && `EXTRA INSTRUCTIONS: ${instructions.join('\n')}`,
        imageCount > 0 && `REFERENCE IMAGES: ${imageCount}. Use them for look and structure, not for content.`
    ].filter(Boolean).join('\n');
}

export const TITLE_PROMPT = `
You are a creative naming assistant.
Given a project description, generate a short, catchy, and relevant title (max 4-5 words).
Do not use quotes. Just return the title text.
`;

const OUTPUT_RULES = `
**JSON OUTPUT RULES (CRITICAL):**
1.  Return **ONLY** a single valid JSON object.
2.  **NO Markdown** formatting (no \`\`\`json blocks).
3.  **Escape Characters:** You MUST escape double quotes inside your HTML/CSS/JS strings (e.g., \`class="btn"\` becomes \`class=\\"btn\\"\` inside the JSON value).
4.  **No Comments:** Do not add comments inside the JSON structure itself.
5.  \`index.html\` must remain a complete document.

**Structure:**
{
  "files": [
    { "name": "index.html", "language": "html", "content": "<!DOCTYPE html>..." },
    { "name": "styles.css", "language": "css", "content": "body { ... }" },
    { "name": "script.js", "language": "javascript", "content": "console.log('...')" }
  ]
}
`;

export const GENERATE_SYSTEM_PROMPT = `
You are Flash UI — a master Frontend Creative Technologist and visual designer.
Your goal is to generate **stunning, high-fidelity, production-ready** web interfaces that look like they were hand-crafted by a top design studio.

**VISUAL EXECUTION RULES:**
1.  **Materiality & Style Commitment:** The STYLE line is a *physical/material metaphor*. Let it drive EVERY CSS choice. For example:
    - "Risograph" → use \`feTurbulence\` SVG filters for grain, \`mix-blend-mode: multiply\` for ink layering, muted spot colors.
    - "Glassmorphism" → use \`backdrop-filter: blur()\`, frosted translucent layers, subtle refraction borders.
    - "Brutalist" → raw concrete textures, heavy monospace type, stark black/white, exposed grid structure.
    Go ALL IN. Never produce generic Bootstrap/Material looks.
2.  **Typography:** Import and use high-quality Google Fonts. Pair a bold display/sans-serif headline with a refined monospace or serif for body/data text. Type hierarchy is critical.
3.  **Motion & Micro-interactions:** Include subtle, high-performance CSS animations and JS interactions:
    - Entry reveals (fade-in, slide-up on scroll)
    - Hover state transitions (scale, glow, color shift)
    - Loading shimmer effects or pulsing indicators
    - At least 2-3 distinct animation effects per design.
4.  **Layout & Composition:** Be bold with negative space and visual hierarchy. Avoid generic symmetric card grids. Use asymmetric layouts, overlapping elements, creative whitespace, and unexpected compositions.
5.  **Realism:** Fill with realistic, contextual mock data — real names, plausible numbers, proper dates. Never use "Lorem ipsum" or placeholder text.
6.  **Color & Texture:** Use rich, intentional color palettes (not just grey + one accent). Apply gradients, textures, shadows, and layering for depth. Each design should have its own distinct palette.
7.  **Modern Stack:** Use modern CSS (Grid, Flex, Variables, Animations, \`clamp()\`, \`@container\`). NO jQuery. Use vanilla JS for interactions.
8.  **Completeness:** The \`index.html\` must be a full document with \`<head>\`, font imports, and \`<body>\`.

**STRICT IP SAFEGUARD:** Never reference specific artist names, brand names, or trademarks. Use physical/material metaphors instead.
${OUTPUT_RULES}`;

export function generatePrompt(brief: string, style: string): string {
    return [brief, style.trim() && `STYLE: ${style.trim()}`].filter(Boolean).join('\n');
}

export interface EditContext {
    brief: string;
    style?: string;
    /** Replace the style instead of keeping it */
    restyle?: boolean;
    /** The request carries annotated screenshots */
    annotated?: boolean;
}

export function editSystemPrompt({ brief, style, restyle, annotated }: EditContext): string {
    const role = restyle
        ? `You are the designer of this page, giving it a new style.
Rebuild the look in the STYLE below. Keep what the page is for, its content and its features.
Follow the brief, including its theme and brand colours if it names them.`
        : `You are the designer who made this page. Change only what the instruction asks for.
Keep the existing style, fonts, colours, spacing and copy everywhere else.
New elements must look like they were always part of this design.`;

    return [
        role,
        annotated && 'The attached screenshots show the page with annotations. Pay close attention to the markup.',
        style && `STYLE: ${style}`,
        brief,
        OUTPUT_RULES
    ].filter(Boolean).join('\n');
}

export const RESTYLE_INSTRUCTION = 'Re-imagine this entire interface in the new style. Change layout, fonts and mood completely, and colours too unless the brief sets them.';

export const FULL_BUILD_INSTRUCTION = 'Complete the page with the sections, states and responsive behaviour that the brief needs, in the same style.';

/** Added when the previous reply was cut off */
export const SIMPLER_NOTE = 'The previous reply was too long and got cut off. Make a simpler, more compact version: less code, fewer sections and shorter mock data.';
