/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * All prompts, and the brief that goes into every design request.
*/

import { APP_TYPE_LABELS, MAX_BRAND_COLORS } from '../../constants';
import { describeStyle } from '../../data/styles';
import { Annotation, Boldness, GenerationSettings, Project, Rect, StyleSpec } from '../../types';
import type { PageElement } from '../preview/bridge';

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
OUTPUT
Return only files in this format, with no other text and no code fences:
<<<FILE index.html>>>
...
<<<END>>>
<<<FILE styles.css>>>
...
<<<END>>>
Order: styles.css, index.html, script.js.
index.html is a complete document.
For edits, return only the files you changed, each one complete.
`;

const DESIGNER_PROMPT = `
You are a senior designer who writes production HTML, CSS and JavaScript.
Build exactly the direction in STYLE SPEC. The spec wins over your habits.
Without a STYLE SPEC, first decide on one clear direction that fits the brief and the STYLE line, then build that.

DESIGN
- Turn the spec into CSS custom properties first, then use only those values.
  Always define and use these names on :root: --bg, --surface, --text, --accent, --radius, --space, --text-size, --font-display, --font-body.
  --text-size is the font size of html, and every other font size is in rem.
- Let the content decide the structure. Do not default to hero + three cards + CTA.
- Put your boldness into the signature element. Keep everything around it calm.
- Use motion only where the spec asks for it, and respect prefers-reduced-motion.
- Write specific copy for this product. No slogans that would fit any company.
- Load the fonts from Google Fonts. Use vanilla CSS and JavaScript, no jQuery.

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
- Never reference specific artist names, brand names or trademarks.
`;

export const GENERATE_SYSTEM_PROMPT = `${DESIGNER_PROMPT}${OUTPUT_RULES}`;

export function formatSpec(spec: StyleSpec): string {
    return `STYLE SPEC:\n${JSON.stringify(spec, null, 2)}`;
}

const BORROWED_STYLE = `The STYLE SPEC may come from a page about something else. Use only its visual system:
take no topic, copy, imagery or brand from it.`;

export function generatePrompt(
    brief: string,
    { style, spec, outline, borrowed }: {
        /** The spec was made for another page */
        borrowed?: boolean;
        /** The style the user asked for */
        style?: string;
        spec?: StyleSpec;
        /** Content of the design that is being rebuilt */
        outline?: string;
    }
): string {
    return [
        brief,
        style?.trim() && `STYLE: ${describeStyle(style)}`,
        spec && formatSpec(spec),
        borrowed && BORROWED_STYLE,
        outline && (borrowed
            ? `Design a new page for CONTENT using STYLE SPEC.
Keep all facts, copy and functions from CONTENT.
Take every visual decision from STYLE SPEC, including the layout type.
CONTENT:\n${outline}`
            : `CONTENT OUTLINE (keep this content and these functions, not any earlier look):\n${outline}`)
    ].filter(Boolean).join('\n');
}

// --- Art director ---

const BOLDNESS_NOTES: Record<Boldness, string> = {
    safe: 'Use a familiar structure that users know, and make it carefully. The character comes from type, colour and detail.',
    bold: 'Give each direction one unusual decision in layout or type. Keep the rest conventional enough to use at once.',
    wild: 'Choose an unexpected format for each direction, such as the page as an object, a map, a ticket or a machine. It must still be possible to use it.'
};

/** What the art director is asked to plan for one design */
export interface DirectionRequest {
    /** Empty leaves the style to the art director */
    style?: string;
    /** Only the choices that apply to this design, not to all of them */
    notes?: string;
}

export interface PlanContext {
    brief: string;
    boldness: Boldness;
    directions: DirectionRequest[];
    /** Looks that the project already has */
    used: string[];
    /** Problems of a previous answer */
    conflicts?: string[];
}

export function artDirectorPrompt({ brief, boldness, directions, used, conflicts }: PlanContext): string {
    const count = directions.length;
    const requests = directions.map((direction, i) => {
        const style = direction.style?.trim() ? describeStyle(direction.style) : 'free choice';
        return `${i + 1}. ${style}${direction.notes ? ` (${direction.notes})` : ''}`;
    });

    return [
        `You are the art director of a design studio. Plan ${count} design direction${count === 1 ? '' : 's'} for the
brief below. Do not write code.`,
        brief,
        `REQUESTED STYLES, in the order of the directions:\n${requests.join('\n')}`,
        used.length > 0 && `ALREADY USED, do something else:\n${used.map(look => `- ${look}`).join('\n')}`,
        `AMBITION: ${BOLDNESS_NOTES[boldness]}`,
        `First work out who uses this, in what situation, and what they must do first.
Take ideas from the subject's own world: its tools, documents, places, signage
and materials. Avoid the first idea every designer would have.`,
        count > 1 && `The directions must be clearly different from each other:
- No two share a layout type, a type classification or a dominant hue.
- At least one is light, and at least one is quiet and restrained,
  unless the theme setting rules it out.
- At least one uses no gradients, no glow and no rounded cards.`,
        `Only use fonts that are available on Google Fonts. Keep to the theme and brand colours of the brief.
Give colours as hex values and keep every sentence short. Return exactly ${count} direction${count === 1 ? '' : 's'}.`,
        conflicts?.length && `Your previous answer had these problems, so change them:\n${conflicts.map(c => `- ${c}`).join('\n')}`
    ].filter(Boolean).join('\n\n');
}

export const OUTLINE_PROMPT = `
You are preparing a redesign. You get the code of a page.
In "outline", list its purpose, then every section in order with its copy and data, then every function and interaction.
Do not describe how anything looks.
In "look", describe the current design in one sentence: layout, fonts and main colours.
`;

export interface EditContext {
    brief: string;
    style?: string;
    spec?: StyleSpec;
}

export function editSystemPrompt({ brief, style, spec }: EditContext): string {
    return [
        `You are the designer who made this page. Change only what the instruction asks for.
Keep the existing style, fonts, colours, spacing and copy everywhere else.
New elements must look like they were always part of this design.`,
        style && `STYLE: ${style}`,
        spec && `${formatSpec(spec)}\nWhere the code differs from the spec, the code is right.`,
        brief,
        OUTPUT_RULES
    ].filter(Boolean).join('\n');
}

// --- One element ---

export const THREE_VERSIONS = 'Make three clearly different versions.';

export function elementPrompt(
    { instruction, style, spec, context, versions }: {
        instruction: string;
        style?: string;
        spec?: StyleSpec;
        context: { html: string; css: string; variables: string };
        versions: number;
    }
): string {
    const reply = versions === 1
        ? 'Return JSON: { "html": "...", "css": "..." }'
        : `Return JSON: { "versions": [{ "html": "...", "css": "..." }] } with exactly ${versions} clearly different versions.`;

    return [
        `Change one element of an existing page. Keep the page's style.
INSTRUCTION: ${instruction}`,
        spec ? formatSpec(spec) : style && `STYLE: ${style}`,
        context.variables && `VARIABLES:\n${context.variables}`,
        `ELEMENT:\n${context.html}`,
        context.css && `CSS FOR IT:\n${context.css}`,
        `${reply}
"html" replaces the element and has exactly one root element.
"css" is added at the end of styles.css and only affects this element. It may be empty.
Use selectors at least as specific as those in CSS FOR IT.
Keep every id and data-* attribute, and the classes that scripts may use.
Reuse the variables. Do not change anything outside the element.`
    ].filter(Boolean).join('\n');
}

// --- Annotations ---

const COLOR_NAMES: Record<string, string> = {
    '#ef4444': 'Red', '#22c55e': 'Green', '#3b82f6': 'Blue', '#ffffff': 'White'
};

function formatElement({ tag, classes, text }: PageElement): string {
    return `<${tag}${classes ? ` class="${classes}"` : ''}>${text ? ` "${text}"` : ''}`;
}

/** The instruction for a change that was marked on the preview. */
export function annotationPrompt(
    view: { width: number; height: number },
    marks: { shape: Annotation; area: Rect; elements: PageElement[] }[],
    instruction: string
): string {
    const lines = marks.map(({ shape, area, elements }, i) => {
        const color = COLOR_NAMES[shape.color] ?? shape.color;
        const position = `at x ${Math.round(area.x)}, y ${Math.round(area.y)}`;
        const found = elements.map(formatElement).join(', ');
        if (shape.type === 'text') {
            return `${i + 1}. Note "${shape.content}" ${found ? `next to ${found} ` : ''}(${position})`;
        }
        const name = `${color} ${shape.type === 'rect' ? 'rectangle' : 'drawing'}`;
        const size = `${Math.round(area.w)} x ${Math.round(area.h)} px`;
        return `${i + 1}. ${name} ${found ? `around ${found} ` : ''}(${position}, ${size})`;
    });

    return [
        `The user marked these places on a ${view.width} x ${view.height} px view:`,
        ...lines,
        `Instruction: ${instruction || 'Do what the notes say.'}`
    ].join('\n');
}

export const FULL_BUILD_INSTRUCTION = 'Complete the page with the sections, states and responsive behaviour that the brief needs, in the same style.';

/** Added when the previous reply was cut off */
export const SIMPLER_NOTE = 'The previous reply was too long and got cut off. Make a simpler, more compact version: less code, fewer sections and shorter mock data.';


/** Added when a new design is continued after a reply that was cut off */
export function continueDesignNote(files: string): string {
    return `The previous reply was cut off. These files are already finished:\n\n${files}\n
Do not return them again. Return only the missing files, each complete, made to work with the finished ones.`;
}

/** The same for an edit. The finished files are already part of the current code. */
export function continueEditNote(names: string[]): string {
    return `The previous reply was cut off. ${names.join(', ')} already ${names.length === 1 ? 'includes' : 'include'} this change.
Return only the other files that still need it.`;
}

// --- Style library ---

export const EXTRACT_STYLE_PROMPT = `
Extract the reusable visual system from this design as a StyleSpec.
Describe the system, not this page: ignore the topic, the copy and the brand.
Use real values from the CSS for colours, fonts, radius and spacing.
In "signature", name the one detail that must survive in a new design.
`;

export const IMAGE_STYLE_PROMPT = `
Extract the visual system of this screenshot as a StyleSpec.
Ask only how it looks: colours, type, layout, shape, density and motion.
Never mention or copy its logos, brand names, text, people or subject.
Give colours as hex values. For fonts, name the closest ones on Google Fonts.
In "signature", name the one visual detail that must survive in a new design.
`;

export function mixPrompt(spec: StyleSpec): string {
    return `These parts of two visual styles were combined into one:
${formatSpec(spec)}

Give the result a new "name" of at most four words, a "concept" sentence and a "signature",
the one detail that must survive in a new design. Describe the visual system only, not a topic.
Do not change anything else.`;
}

export const MAKE_ADJUSTABLE_INSTRUCTION = `Move the fixed values of this design into CSS variables on :root, without changing how anything looks.
Use these names: --bg, --surface, --text, --accent for the main colours, --radius for corners,
--space as the base unit of spacing (other spacing as calc() of it), --text-size as the font size of html
(other font sizes in rem), and --font-display and --font-body for the fonts.
Every variable must be used with var().`;
