/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { Annotation, Point, Rect } from '../../types';
import { generateId } from '../../utils';

export type AnnotationTool = 'cursor' | 'pen' | 'rect' | 'text';

interface AnnotatorProps {
    tool: AnnotationTool;
    color: string;
    shapes: Annotation[];
    /** How far the page is scrolled. Shapes are stored relative to the page. */
    scroll: Point;
    onAdd: (shape: Annotation) => void;
    /** Wheel movement over the drawing layer, in the pixels of the page */
    onScroll: (at: Point, dx: number, dy: number) => void;
}

const between = (a: Point, b: Point): Rect => ({
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x),
    h: Math.abs(b.y - a.y)
});

const pathData = (points: Point[]) => points.map((p, i) => `${i ? 'L' : 'M'} ${p.x} ${p.y}`).join(' ');

const STROKE = { strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export const Annotator = ({ tool, color, shapes, scroll, onAdd, onScroll }: AnnotatorProps) => {
    const [path, setPath] = useState<Point[]>([]);
    const [corners, setCorners] = useState<[Point, Point] | null>(null);
    const [note, setNote] = useState<{ at: Point; content: string } | null>(null);
    // Enter, a click elsewhere and losing focus can all end a note. Only the first one counts.
    const noteRef = useRef(note);
    noteRef.current = note;

    const active = tool !== 'cursor';

    /** The position in the view of the page. The preview may be shown scaled down. */
    const toView = (e: React.MouseEvent<HTMLDivElement>): Point => {
        const layer = e.currentTarget;
        const box = layer.getBoundingClientRect();
        const scale = box.width / layer.offsetWidth || 1;
        return { x: (e.clientX - box.left) / scale, y: (e.clientY - box.top) / scale };
    };
    const toPage = (e: React.MouseEvent<HTMLDivElement>): Point => {
        const { x, y } = toView(e);
        return { x: x + scroll.x, y: y + scroll.y };
    };

    const commitNote = () => {
        const current = noteRef.current;
        noteRef.current = null;
        setNote(null);
        if (current?.content.trim()) {
            onAdd({ id: generateId(), type: 'text', color, at: current.at, content: current.content.trim() });
        }
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        // Clicks on the note box are not drawing
        if ((e.target as HTMLElement).closest('[data-note]')) return;
        if (!active || e.button !== 0) return;
        // Keeps the focus from jumping away from a note that was just opened
        e.preventDefault();

        if (tool === 'text') {
            if (noteRef.current) commitNote();
            else setNote({ at: toPage(e), content: '' });
            return;
        }

        e.currentTarget.setPointerCapture(e.pointerId);
        const point = toPage(e);
        if (tool === 'pen') setPath([point]);
        else setCorners([point, point]);
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
        if (path.length > 0) setPath([...path, toPage(e)]);
        else if (corners) setCorners([corners[0], toPage(e)]);
    };

    const handlePointerUp = () => {
        if (path.length > 1) onAdd({ id: generateId(), type: 'path', color, points: path });
        if (corners) {
            const rect = between(...corners);
            // A plain click is not a rectangle
            if (rect.w > 3 || rect.h > 3) onAdd({ id: generateId(), type: 'rect', color, rect });
        }
        setPath([]);
        setCorners(null);
    };

    const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
        if (e.ctrlKey) return;
        const layer = e.currentTarget;
        const scale = layer.getBoundingClientRect().width / layer.offsetWidth || 1;
        // Some mice report lines instead of pixels
        const unit = e.deltaMode === 1 ? 16 : 1;
        onScroll(toView(e), e.deltaX * unit / scale, e.deltaY * unit / scale);
    };

    const drawn: Annotation[] = [
        ...shapes,
        ...(path.length > 0 ? [{ id: 'path', type: 'path' as const, color, points: path }] : []),
        ...(corners ? [{ id: 'rect', type: 'rect' as const, color, rect: between(...corners) }] : [])
    ];

    return (
        <div
            data-testid="annotator"
            className={`absolute inset-0 z-50 overflow-hidden ${active ? 'cursor-crosshair touch-none' : 'pointer-events-none'}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
        >
            <svg className="w-full h-full pointer-events-none">
                <g transform={`translate(${-scroll.x} ${-scroll.y})`}>
                    {drawn.map(shape => {
                        if (shape.type === 'path') {
                            return <path key={shape.id} d={pathData(shape.points)} stroke={shape.color} fill="none" {...STROKE} />;
                        }
                        if (shape.type === 'rect') {
                            const { x, y, w, h } = shape.rect;
                            return <rect key={shape.id} x={x} y={y} width={w} height={h} stroke={shape.color} fill="transparent" {...STROKE} />;
                        }
                        return null;
                    })}
                </g>
            </svg>

            {shapes.map(shape => shape.type === 'text' && (
                <div
                    key={shape.id}
                    className="absolute -translate-y-1/2 whitespace-nowrap font-sans font-bold text-base [text-shadow:0_1px_2px_rgba(0,0,0,0.8)]"
                    style={{ left: shape.at.x - scroll.x, top: shape.at.y - scroll.y, color: shape.color }}
                >
                    {shape.content}
                </div>
            ))}

            {note && (
                <div
                    data-note
                    className="absolute -translate-y-1/2 z-[100] pointer-events-auto"
                    style={{ left: note.at.x - scroll.x, top: note.at.y - scroll.y }}
                    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) commitNote(); }}
                >
                    <div className="flex items-center gap-1 bg-[#18181b] border border-white/20 p-1 rounded-lg shadow-xl">
                        <input
                            autoFocus
                            type="text"
                            aria-label="Note"
                            value={note.content}
                            onChange={e => setNote({ ...note, content: e.target.value })}
                            onKeyDown={e => {
                                if (e.key === 'Enter') commitNote();
                                if (e.key === 'Escape') { noteRef.current = null; setNote(null); }
                            }}
                            className="bg-transparent border-none outline-none text-sm min-w-[120px] px-2"
                            style={{ color }}
                            placeholder="Type comment..."
                        />
                        <button onClick={commitNote} aria-label="Add note" className="p-1 hover:bg-white/10 rounded text-green-400">
                            <Check size={14} />
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};
