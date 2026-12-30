/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * The styles that the dice buttons choose from.
*/

export type StyleGroup =
    | 'material' | 'atmosphere' | 'classic' | 'craft' | 'editorial' | 'utilitarian'
    | 'playful' | 'data-dense' | 'quiet' | 'print' | 'wayfinding';

export interface Style {
    name: string;
    group: StyleGroup;
    description: string;
}

const group = (name: StyleGroup, styles: [string, string][]): Style[] =>
    styles.map(([style, description]) => ({ name: style, group: name, description }));

export const RANDOM_STYLES: Style[] = [
    ...group('material', [
        ['Grainy Risograph Layering', 'Flat spot inks that overprint slightly off register, with visible grain.'],
        ['Kinetic Wireframe Suspension', 'Thin lines and open structures that look balanced in mid-air.'],
        ['Spectral Prismatic Diffusion', 'Light split into soft bands of colour along edges and behind content.'],
        ['Asymmetrical Rectilinear Blockwork', 'Uneven rectangles locked together, with weight pushed off centre.'],
        ['Volumetric Spectral Fluid', 'Deep, soft bodies of colour that seem to have volume and flow.'],
        ['Suspended Kinetic Mobile', 'Separate elements hung from fine lines, balancing each other.'],
        ['Tactile Paper-Cut Collage', 'Cut and torn paper shapes, layered with small hard shadows.'],
        ['Molten Chrome Reflection', 'Liquid metal surfaces with sharp highlights and dark reflections.'],
        ['Eroded Concrete Brutalism', 'Pitted grey mass, heavy blocks and worn stencilled lettering.'],
        ['Bioluminescent Deep Ocean', 'Near-black water with small, living points of cold light.'],
        ['Woven Textile Grid', 'Interlaced horizontal and vertical bands, like cloth on a loom.'],
        ['Frosted Crystal Refraction', 'Translucent panes that bend and soften what lies behind them.'],
        ['Oxidized Copper Patina', 'Green-blue oxide over warm metal, aged unevenly.'],
        ['Ink-Wash Sumi Diffusion', 'Diluted black ink bleeding into paper, with large empty areas.'],
        ['Holographic Foil Shimmer', 'Foil that changes hue with the angle, used on a few key surfaces.'],
        ['Charcoal Sketch Linework', 'Smudged, hand-drawn strokes and construction lines left visible.'],
        ['Liquid Mercury Morphing', 'Rounded silver forms that merge and separate.'],
        ['Sandblasted Glass Etching', 'Matte frosted marks on clear glass, precise and pale.'],
        ['Neon Plasma Discharge', 'Electric arcs of saturated light against a dark ground.'],
        ['Hand-Pressed Letterpress', 'Deep impressions on thick paper, one or two inks, careful type.'],
    ]),
    ...group('atmosphere', [
        ['Floating Zero-Gravity Layout', 'Elements drift at different depths without a visible floor.'],
        ['Tectonic Plate Shifting', 'Large slabs that meet at slightly offset seams.'],
        ['Aurora Borealis Gradient', 'Slow curtains of green and violet light over a night sky.'],
        ['Smoke & Vapor Dissolve', 'Edges that fade into haze, quiet and weightless.'],
        ['Crystalline Fracture Grid', 'A grid broken into angular shards along hard lines.'],
        ['Origami Fold Reveal', 'Flat planes with creases that open to show more.'],
        ['Magnetic Field Lines', 'Curving parallel lines that bend around the important content.'],
        ['Thermal Infrared Heat Map', 'A heat scale from deep blue to white that shows what matters.'],
        ['Glitch Artifact Corruption', 'Sliced, shifted and doubled fragments, as from a damaged signal.'],
        ['Cyberpunk Neon Circuitry', 'Circuit traces and lit signs on a dark, crowded ground.'],
    ]),
    ...group('classic', [
        ['Swiss Razor Grid Precision', 'A strict grid, one grotesque typeface and generous margins.'],
        ['Bauhaus Primary Geometry', 'Circles, squares and triangles in primary colours, built on function.'],
        ['Art Deco Gilded Framework', 'Symmetry, stepped frames and thin gold rules.'],
        ['Memphis Postmodern Clash', 'Loud patterns, odd shapes and colours that argue.'],
        ['De Stijl Primary Planes', 'Black rules dividing white, red, yellow and blue rectangles.'],
        ['Retro CRT Scanline Glow', 'A curved screen with scanlines and soft phosphor bloom.'],
        ['Brutalist Raw Slab', 'Unstyled directness: huge type, hard borders, no ornament.'],
        ['Minimalist Void Tension', 'Almost nothing on the page, placed with great care.'],
        ['Vaporwave Pastel Haze', 'Washed pink and teal, horizon grids and dated software chrome.'],
        ['Terminal Phosphor Green', 'A monospace command line, one colour on black.'],
    ]),
    ...group('craft', [
        ['Embossed Metal Tooling', 'Stamped and engraved metal plates with raised lettering.'],
        ['Ceramic Glaze Drip', 'Glossy glaze pooling and dripping over matte clay.'],
        ['Woodblock Print Grain', 'Carved shapes and flat colour with the wood grain showing through.'],
        ['Stained Glass Mosaic', 'Jewel-coloured pieces held by dark lead lines.'],
        ['Silk Screen Overprint', 'Bold flat layers that mix into a third colour where they cross.'],
        ['Darkroom Silver Gelatin', 'Rich black and white photography, contact sheets and grease pencil.'],
        ['Weathered Nautical Chart', 'Soundings, bearings and fine coastlines on aged paper.'],
        ['Chalkboard Dust Sketch', 'Chalk diagrams and handwriting on slate.'],
        ['Iridescent Soap Film', 'Thin, shifting colour on rounded, transparent surfaces.'],
        ['Velvet Shadow Depth', 'Deep soft fabric colours and low theatrical light.'],
    ]),
    ...group('editorial', [
        ['Broadsheet Front Page', 'Columns, rules and a headline hierarchy that leads the reading order.'],
        ['Feature Magazine Spread', 'A huge opening image or word, pull quotes and a narrow text column.'],
        ['Annotated Field Journal', 'A main text with notes, sketches and references in the margins.'],
        ['Exhibition Catalogue', 'Numbered works, quiet captions and a lot of white wall.'],
    ]),
    ...group('utilitarian', [
        ['Workshop Parts Catalogue', 'Part numbers, exploded diagrams and plain tables.'],
        ['Laboratory Instrument Panel', 'Labelled controls grouped by task, with readouts that can be trusted.'],
        ['Government Service Form', 'Plain language, one question at a time and very clear errors.'],
        ['Shipping Label Stencil', 'Stencil capitals, barcodes and boxed fields on kraft brown.'],
    ]),
    ...group('playful', [
        ['Toy Block Assembly', 'Chunky coloured pieces that snap together and can be pushed.'],
        ['Sticker Sheet Scrapbook', 'Die-cut stickers with white edges, placed at angles.'],
        ['Board Game Tabletop', 'A path, tiles and tokens that show progress as a game.'],
        ['Puppet Theatre Stage', 'Flat scenery, curtains and characters that enter from the sides.'],
    ]),
    ...group('data-dense', [
        ['Trading Floor Ticker', 'Packed rows, tabular figures and colour used only for change.'],
        ['Mission Control Telemetry', 'Many small live charts around one primary status.'],
        ['Scientific Atlas Plates', 'Small multiples with fine labels and a shared key.'],
        ['Ledger Book Columns', 'Ruled columns, running totals and figures aligned on the decimal.'],
    ]),
    ...group('quiet', [
        ['Reading Room Calm', 'Warm paper, a comfortable serif and nothing that moves.'],
        ['Gallery Wall Silence', 'One object at a time, small labels and wide margins.'],
        ['Morning Linen Softness', 'Pale natural tones, gentle contrast between areas and soft rules.'],
        ['Stone Garden Order', 'A few weighted elements in open space, balanced without symmetry.'],
    ]),
    ...group('print', [
        ['Photocopied Zine', 'Black toner on coloured paper, pasted-up type and crooked crops.'],
        ['Gig Poster Overprint', 'One giant headline, two inks and dates stacked underneath.'],
        ['Seed Packet Lithograph', 'A central illustration, framed lettering and growing instructions.'],
        ['Pocket Timetable', 'Tiny exact tables, folded panels and line colours.'],
    ]),
    ...group('wayfinding', [
        ['Transit Map Signage', 'Coloured lines, stations and arrows that lead the user through.'],
        ['Airport Departure Board', 'Split-flap rows, gate codes and status at a glance.'],
        ['Trail Marker Waypoints', 'Distances, blazes and elevation along one route.'],
        ['Hospital Floor Guide', 'Large zone colours, numbered areas and unambiguous arrows.'],
    ]),
];

/** The name, followed by its description if it is one of the listed styles. */
export function describeStyle(name: string): string {
    const style = RANDOM_STYLES.find(s => s.name === name.trim());
    return style ? `${style.name}: ${style.description}` : name.trim();
}
