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
