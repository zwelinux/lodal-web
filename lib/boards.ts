/** The shapes on a board, and the geometry that makes arrows stick to them. */
export type Side = "t" | "r" | "b" | "l";
export type NodeKind = "box" | "round" | "diamond" | "circle" | "sticky" | "text" | "image";
export type BoardNode = { id: string; kind: NodeKind; x: number; y: number; w: number; h: number; text: string; color?: string; src?: string };
export type BoardEdge = { id: string; from: string; fromSide: Side; to: string; toSide: Side };
export type BoardStroke = { id: string; pts: number[] };
export type BoardData = { nodes: BoardNode[]; edges: BoardEdge[]; strokes: BoardStroke[] };
export type Point = { x: number; y: number };

export const SIDES: Side[] = ["t", "r", "b", "l"];
export const OPPOSITE: Record<Side, Side> = { t: "b", r: "l", b: "t", l: "r" };
const NORMAL: Record<Side, Point> = { t: { x: 0, y: -1 }, r: { x: 1, y: 0 }, b: { x: 0, y: 1 }, l: { x: -1, y: 0 } };

export const SIZES: Record<NodeKind, { w: number; h: number }> = {
  box: { w: 160, h: 80 },
  round: { w: 160, h: 64 },
  diamond: { w: 150, h: 110 },
  circle: { w: 110, h: 110 },
  sticky: { w: 150, h: 150 },
  text: { w: 160, h: 44 },
  image: { w: 240, h: 180 },
};

export const uid = () => Math.random().toString(36).slice(2, 10);

export function anchor(n: BoardNode, side: Side): Point {
  if (side === "t") return { x: n.x + n.w / 2, y: n.y };
  if (side === "b") return { x: n.x + n.w / 2, y: n.y + n.h };
  if (side === "l") return { x: n.x, y: n.y + n.h / 2 };
  return { x: n.x + n.w, y: n.y + n.h / 2 };
}

/**
 * The connection point an arrow should jump to: the closest one within `reach`,
 * or, when the pointer is over a shape, that shape's closest point. `except` is the shape the arrow starts from.
 */
export function nearestAnchor(nodes: BoardNode[], p: Point, reach: number, except: string): { node: string; side: Side } | null {
  let best: { node: string; side: Side; d: number } | null = null;
  let over: { node: string; side: Side; d: number } | null = null;
  for (const n of nodes) {
    if (n.id === except) continue;
    const inside = p.x >= n.x && p.x <= n.x + n.w && p.y >= n.y && p.y <= n.y + n.h;
    for (const side of SIDES) {
      const a = anchor(n, side);
      const d = Math.hypot(a.x - p.x, a.y - p.y);
      if (d <= reach && (!best || d < best.d)) best = { node: n.id, side, d };
      // later shapes are drawn on top, so they win when shapes overlap
      if (inside && (!over || over.node !== n.id || d < over.d)) over = { node: n.id, side, d };
    }
  }
  const hit = over ?? best;
  return hit ? { node: hit.node, side: hit.side } : null;
}

/** A smooth curve that leaves and arrives square to the sides it touches. */
export function curve(a: Point, as: Side, b: Point, bs: Side): string {
  const k = Math.max(30, Math.min(120, Math.hypot(b.x - a.x, b.y - a.y) / 2));
  return `M ${a.x} ${a.y} C ${a.x + NORMAL[as].x * k} ${a.y + NORMAL[as].y * k}, ${b.x + NORMAL[bs].x * k} ${b.y + NORMAL[bs].y * k}, ${b.x} ${b.y}`;
}

export function strokePath(pts: number[]): string {
  let d = "";
  for (let i = 0; i + 1 < pts.length; i += 2) d += `${i ? "L" : "M"} ${pts[i]} ${pts[i + 1]} `;
  return pts.length === 2 ? `${d}l 0.1 0` : d;
}

// ---------- the blue lines: lining shapes up and matching their sizes ----------

export type Box = { x: number; y: number; w: number; h: number };
export type Line = { x1: number; y1: number; x2: number; y2: number };

export const around = (boxes: Box[]): Box => {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
};

const xs = (b: Box) => [b.x, b.x + b.w / 2, b.x + b.w];
const ys = (b: Box) => [b.y, b.y + b.h / 2, b.y + b.h];

/** The smallest nudge that puts one of `mine` exactly on one of `theirs`, if any is within `reach`. */
function nudge(mine: number[], theirs: number[], reach: number): number | null {
  let best: number | null = null;
  for (const m of mine) for (const t of theirs) if (Math.abs(t - m) <= reach && (best === null || Math.abs(t - m) < Math.abs(best))) best = t - m;
  return best;
}

/** Where a moving box should jump to (edges and middles line up with other shapes), and the lines that show why. */
export function align(box: Box, others: Box[], reach: number): { x: number; y: number; lines: Line[] } {
  const dx = nudge(xs(box), others.flatMap(xs), reach);
  const dy = nudge(ys(box), others.flatMap(ys), reach);
  const at = { ...box, x: box.x + (dx ?? 0), y: box.y + (dy ?? 0) };
  const lines: Line[] = [];
  for (const v of dx === null ? [] : xs(at)) {
    const same = others.filter((o) => xs(o).some((t) => Math.abs(t - v) < 0.5));
    if (same.length) lines.push({ x1: v, x2: v, y1: Math.min(at.y, ...same.map((o) => o.y)), y2: Math.max(at.y + at.h, ...same.map((o) => o.y + o.h)) });
  }
  for (const v of dy === null ? [] : ys(at)) {
    const same = others.filter((o) => ys(o).some((t) => Math.abs(t - v) < 0.5));
    if (same.length) lines.push({ y1: v, y2: v, x1: Math.min(at.x, ...same.map((o) => o.x)), x2: Math.max(at.x + at.w, ...same.map((o) => o.x + o.w)) });
  }
  return { x: at.x, y: at.y, lines };
}

/** While resizing: take another shape's width or height when close to it, else line the edge up with one. */
export function matchSize(box: Box, others: Box[], reach: number): { w: number; h: number } {
  const pick = (size: number, sizes: number[], start: number, edges: number[]) => {
    const same = sizes.find((s) => Math.abs(s - size) <= reach);
    if (same !== undefined) return same;
    const d = nudge([start + size], edges, reach);
    return d === null ? size : size + d;
  };
  return { w: pick(box.w, others.map((o) => o.w), box.x, others.flatMap(xs)), h: pick(box.h, others.map((o) => o.h), box.y, others.flatMap(ys)) };
}

/** Measuring marks over every shape that is as wide (or as tall) as this one, so equal sizes can be seen. */
export function sizeMarks(box: Box, others: Box[], gap: number): Line[] {
  const out: Line[] = [];
  const wide = others.filter((o) => Math.abs(o.w - box.w) < 0.5);
  const tall = others.filter((o) => Math.abs(o.h - box.h) < 0.5);
  const tick = gap / 2;
  for (const b of wide.length ? [box, ...wide] : []) {
    const y = b.y - gap;
    out.push({ x1: b.x, x2: b.x + b.w, y1: y, y2: y }, { x1: b.x, x2: b.x, y1: y - tick, y2: y + tick }, { x1: b.x + b.w, x2: b.x + b.w, y1: y - tick, y2: y + tick });
  }
  for (const b of tall.length ? [box, ...tall] : []) {
    const x = b.x - gap;
    out.push({ y1: b.y, y2: b.y + b.h, x1: x, x2: x }, { y1: b.y, y2: b.y, x1: x - tick, x2: x + tick }, { y1: b.y + b.h, y2: b.y + b.h, x1: x - tick, x2: x + tick });
  }
  return out;
}

/** Copies of the chosen shapes and pen lines (and the arrows between them), moved by `dx`, `dy`. */
export function copies(from: BoardData, ids: Set<string>, dx: number, dy: number): BoardData {
  const names = new Map<string, string>();
  const nodes = from.nodes.filter((n) => ids.has(n.id)).map((n) => {
    names.set(n.id, uid());
    return { ...n, id: names.get(n.id)!, x: n.x + dx, y: n.y + dy };
  });
  const strokes = from.strokes.filter((s) => ids.has(s.id)).map((s) => ({ id: uid(), pts: s.pts.map((v, i) => v + (i % 2 ? dy : dx)) }));
  const edges = from.edges.filter((e) => names.has(e.from) && names.has(e.to)).map((e) => ({ ...e, id: uid(), from: names.get(e.from)!, to: names.get(e.to)! }));
  return { nodes, edges, strokes };
}
