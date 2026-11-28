"use client";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { api, ApiError, boardImageUrl, token, type BoardDetail } from "@/lib/api";
import Icon, { type IconName } from "./Icon";
import { anchor, curve, nearestAnchor, OPPOSITE, SIDES, SIZES, strokePath, uid, type BoardData, type BoardNode, type NodeKind, type Point, type Side } from "@/lib/boards";

type View = { x: number; y: number; z: number };
type Selected = { type: "node" | "edge" | "stroke"; id: string } | null;
type Link_ = { from: string; side: Side; at: Point; target: { node: string; side: Side } | null };
type Gesture =
  | { mode: "pan"; start: Point; view: View }
  | { mode: "pinch"; dist: number; world: Point; z: number }
  | { mode: "move"; id: string; start: Point; node: BoardNode; before: BoardData; moved: boolean; wasSelected: boolean; snap: string }
  | { mode: "resize"; id: string; start: Point; node: BoardNode; before: BoardData }
  | { mode: "connect"; from: string; side: Side; start: Point; snap: string }
  | { mode: "pen"; id: string; before: BoardData };

const EMPTY: BoardData = { nodes: [], edges: [], strokes: [] };
const SHAPES: { kind: NodeKind; label: string; icon: IconName }[] = [
  { kind: "box", label: "Box", icon: "box" },
  { kind: "round", label: "Start or end", icon: "pill" },
  { kind: "diamond", label: "Decision", icon: "diamond" },
  { kind: "circle", label: "Circle", icon: "circle" },
  { kind: "sticky", label: "Sticky note", icon: "sticky" },
  { kind: "text", label: "Text", icon: "text" },
];
const COLORS = ["", "yellow", "green", "blue", "pink"];
const MIN_Z = 0.2;
const MAX_Z = 3;
const clampZ = (z: number) => Math.min(MAX_Z, Math.max(MIN_Z, z));

/** A little tap you can feel when something snaps: in the phone app through the app, elsewhere the browser's own. */
function buzz() {
  const app = (window as unknown as { ReactNativeWebView?: { postMessage: (m: string) => void } }).ReactNativeWebView;
  if (app) app.postMessage("haptic");
  else navigator.vibrate?.(8);
}

/** The drawing space: shapes, arrows that stick to the nearest point, and a pen. Saves by itself. */
export default function BoardCanvas() {
  const id = Number(useParams<{ id: string }>().id);
  const query = useSearchParams();
  const embedded = query.get("embed") === "1"; // inside the phone app, which has its own back button
  const pictures = !embedded || query.get("pics") === "1"; // older phone apps cannot open the camera safely, so no picture button there
  const [adding, setAdding] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [title, setTitle] = useState("");
  const [doc, setDoc] = useState<BoardData>(EMPTY);
  const [view, setView] = useState<View>({ x: 0, y: 0, z: 1 });
  const [tool, setTool] = useState<"select" | "pen">("select");
  const [selected, setSelected] = useState<Selected>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [link, setLink] = useState<Link_ | null>(null);
  const [guides, setGuides] = useState<{ x: number | null; y: number | null }>({ x: null, y: null });
  const [status, setStatus] = useState<"saved" | "saving" | "offline">("saved");
  const [past, setPast] = useState<BoardData[]>([]);
  const [future, setFuture] = useState<BoardData[]>([]);

  const box = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const pointers = useRef(new Map<number, Point>());
  const docRef = useRef(doc);
  const viewRef = useRef(view);
  const saved = useRef<BoardData>(EMPTY);
  const version = useRef(1);
  const saving = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // ---------- loading and saving ----------
  const put = useCallback((next: BoardData) => {
    docRef.current = next;
    setDoc(next);
  }, []);
  const look = useCallback((next: View) => {
    viewRef.current = next;
    setView(next);
  }, []);

  const open = useCallback(
    (b: BoardDetail) => {
      version.current = b.version;
      saved.current = b.data;
      setTitle(b.title);
      put(b.data);
      setPast([]);
      setFuture([]);
    },
    [put],
  );

  useEffect(() => {
    if (!token.get()) {
      router.replace(`/login?next=/app/boards/${id}`);
      return;
    }
    api
      .board(id)
      .then((b) => {
        open(b);
        // start with the whole drawing in the middle of the screen
        const rect = box.current?.getBoundingClientRect();
        const w = rect?.width ?? window.innerWidth;
        const h = rect?.height ?? window.innerHeight;
        const corners = [...b.data.nodes.flatMap((a) => [[a.x, a.y], [a.x + a.w, a.y + a.h]]), ...b.data.strokes.flatMap((s) => s.pts.flatMap((v, i) => (i % 2 ? [] : [[v, s.pts[i + 1]]])))];
        if (corners.length) {
          const xs = corners.map((p) => p[0]);
          const ys = corners.map((p) => p[1]);
          const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
          const z = clampZ(Math.min(1, (w - 60) / Math.max(1, right - left), (h - 160) / Math.max(1, bottom - top)));
          look({ z, x: w / 2 - ((left + right) / 2) * z, y: h / 2 - ((top + bottom) / 2) * z });
        }
        setLoaded(true);
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) {
          token.clear();
          router.replace(`/login?next=/app/boards/${id}`);
        } else setError(e instanceof ApiError && e.status === 404 ? "This board does not exist, or it is not yours." : e instanceof Error ? e.message : "Could not open the board.");
      });
  }, [id, router, open, look]);

  const save = useRef<(leaving?: boolean) => void>(() => {});
  useEffect(() => {
    save.current = async (leaving = false) => {
      clearTimeout(timer.current);
      const sending = docRef.current;
      if (saving.current || sending === saved.current || gesture.current) return;
      saving.current = true;
      setStatus("saving");
      try {
        const body = { data: sending, base_version: version.current };
        const b = await api.saveBoard(id, body, leaving && JSON.stringify(body).length < 60000);
        version.current = b.version;
        saved.current = sending;
        setStatus("saved");
        saving.current = false;
        if (docRef.current !== sending) save.current();
      } catch (e) {
        saving.current = false;
        if (e instanceof ApiError && e.status === 409 && e.data?.board) {
          open(e.data.board as BoardDetail);
          setStatus("saved");
          setError("This board was changed somewhere else, so the newer one is shown.");
        } else {
          setStatus("offline");
          timer.current = setTimeout(() => save.current(), 4000);
        }
      }
    };
  }, [id, open]);

  useEffect(() => {
    if (!loaded || doc === saved.current) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => save.current(), 700);
  }, [doc, loaded]);

  useEffect(() => {
    const leave = () => save.current(true);
    const warn = (e: BeforeUnloadEvent) => {
      if (docRef.current !== saved.current) {
        leave();
        e.preventDefault();
      }
    };
    document.addEventListener("visibilitychange", leave);
    window.addEventListener("beforeunload", warn);
    return () => {
      document.removeEventListener("visibilitychange", leave);
      window.removeEventListener("beforeunload", warn);
      leave();
    };
  }, []);

  // ---------- changes, undo, redo ----------
  const remember = useCallback((before: BoardData) => {
    setPast((p) => [...p.slice(-49), before]);
    setFuture([]);
  }, []);
  const change = useCallback(
    (next: BoardData) => {
      remember(docRef.current);
      put(next);
    },
    [put, remember],
  );
  function undo() {
    const prev = past[past.length - 1];
    if (!prev) return;
    setPast(past.slice(0, -1));
    setFuture([docRef.current, ...future]);
    put(prev);
    setSelected(null);
    setEditing(null);
  }
  function redo() {
    const next = future[0];
    if (!next) return;
    setFuture(future.slice(1));
    setPast([...past, docRef.current]);
    put(next);
    setSelected(null);
  }

  const remove = useCallback(() => {
    if (!selected) return;
    const d = docRef.current;
    const gone = selected.id;
    change({
      nodes: d.nodes.filter((n) => n.id !== gone),
      edges: d.edges.filter((e) => e.id !== gone && e.from !== gone && e.to !== gone),
      strokes: d.strokes.filter((s) => s.id !== gone),
    });
    setSelected(null);
    setEditing(null);
  }, [selected, change]);

  function add(kind: NodeKind) {
    const rect = box.current!.getBoundingClientRect();
    const v = viewRef.current;
    const { w, h } = SIZES[kind];
    const x = (rect.width / 2 - v.x) / v.z - w / 2;
    let y = (rect.height / 2 - v.y) / v.z - h / 2;
    while (docRef.current.nodes.some((n) => Math.abs(n.x - x) < 20 && Math.abs(n.y - y) < 20)) y += h + 40; // never exactly on top of another
    const node: BoardNode = { id: uid(), kind, x: Math.round(x), y: Math.round(y), w, h, text: "", ...(kind === "sticky" ? { color: "yellow" } : {}) };
    change({ ...docRef.current, nodes: [...docRef.current.nodes, node] });
    setTool("select");
    setSelected({ type: "node", id: node.id });
    setEditing(null);
  }

  async function addPicture(f: File | undefined | null) {
    if (!f || !loaded || !pictures) return;
    setAdding(true);
    setError("");
    try {
      const up = await api.uploadBoardImage(id, f);
      const rect = box.current!.getBoundingClientRect();
      const v = viewRef.current;
      const k = Math.min(1, 300 / Math.max(up.width, up.height));
      const w = Math.max(60, Math.round(up.width * k));
      const h = Math.max(36, Math.round(up.height * k));
      const node: BoardNode = { id: uid(), kind: "image", src: up.token, w, h, text: "", x: Math.round((rect.width / 2 - v.x) / v.z - w / 2), y: Math.round((rect.height / 2 - v.y) / v.z - h / 2) };
      change({ ...docRef.current, nodes: [...docRef.current.nodes, node] });
      setTool("select");
      setSelected({ type: "node", id: node.id });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add the picture.");
    }
    setAdding(false);
  }
  // paste a copied picture straight onto the board
  const paste = useRef<(f: File) => void>(() => {});
  useEffect(() => {
    paste.current = addPicture;
  });
  useEffect(() => {
    const on = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/"));
      if (f) {
        e.preventDefault();
        paste.current(f);
      }
    };
    window.addEventListener("paste", on);
    return () => window.removeEventListener("paste", on);
  }, []);

  const setNode = (nodeId: string, patch: Partial<BoardNode>) => ({ ...docRef.current, nodes: docRef.current.nodes.map((n) => (n.id === nodeId ? { ...n, ...patch } : n)) });

  // ---------- pointer: pan, zoom, move, resize, connect, draw ----------
  const screen = (e: { clientX: number; clientY: number }): Point => {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const world = (p: Point): Point => ({ x: (p.x - viewRef.current.x) / viewRef.current.z, y: (p.y - viewRef.current.y) / viewRef.current.z });

  function down(e: ReactPointerEvent) {
    if (!loaded || (e.pointerType === "mouse" && e.button > 1)) return;
    const target = e.target as Element;
    if (target.closest("textarea")) return;
    const p = screen(e);
    pointers.current.set(e.pointerId, p);
    box.current!.setPointerCapture(e.pointerId);
    (document.activeElement as HTMLElement | null)?.blur();
    setError("");

    if (pointers.current.size === 2) {
      // a second finger: whatever the first one was doing is called off, and the two zoom
      const g = gesture.current;
      if (g && "before" in g) put(g.before);
      const [a, b] = [...pointers.current.values()];
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      gesture.current = { mode: "pinch", dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, world: world(mid), z: viewRef.current.z };
      setLink(null);
      setGuides({ x: null, y: null });
      return;
    }

    const w = world(p);
    if (tool === "pen" && e.button === 0) {
      const stroke = { id: uid(), pts: [Math.round(w.x), Math.round(w.y)] };
      gesture.current = { mode: "pen", id: stroke.id, before: docRef.current };
      put({ ...docRef.current, strokes: [...docRef.current.strokes, stroke] });
      setSelected(null);
      return;
    }
    const hit = target.closest<HTMLElement>("[data-hit]");
    const what = hit?.dataset.hit;
    const nodeId = hit?.dataset.node ?? "";
    const node = docRef.current.nodes.find((n) => n.id === nodeId);
    if (e.button === 0 && node && what === "dot") {
      const side = hit!.dataset.side as Side;
      gesture.current = { mode: "connect", from: node.id, side, start: p, snap: "" };
      setLink({ from: node.id, side, at: w, target: null });
      return;
    }
    if (e.button === 0 && node && what === "resize") {
      gesture.current = { mode: "resize", id: node.id, start: w, node, before: docRef.current };
      return;
    }
    if (e.button === 0 && node && what === "node") {
      const wasSelected = selected?.id === node.id;
      gesture.current = { mode: "move", id: node.id, start: p, node, before: docRef.current, moved: false, wasSelected, snap: "" };
      setSelected({ type: "node", id: node.id });
      if (!wasSelected) setEditing(null);
      return;
    }
    setEditing(null);
    if (e.button === 0 && (what === "edge" || what === "stroke")) {
      setSelected({ type: what, id: hit!.dataset.id! });
      return;
    }
    setSelected(null);
    gesture.current = { mode: "pan", start: p, view: viewRef.current };
  }

  function move(e: ReactPointerEvent) {
    if (!pointers.current.has(e.pointerId)) return;
    const p = screen(e);
    pointers.current.set(e.pointerId, p);
    const g = gesture.current;
    if (!g) return;
    const w = world(p);
    const z = viewRef.current.z;
    if (g.mode === "pan") look({ ...g.view, x: g.view.x + p.x - g.start.x, y: g.view.y + p.y - g.start.y });
    else if (g.mode === "pinch") {
      const [a, b] = [...pointers.current.values()];
      if (!b) return;
      const nz = clampZ((g.z * Math.hypot(a.x - b.x, a.y - b.y)) / g.dist);
      look({ z: nz, x: (a.x + b.x) / 2 - g.world.x * nz, y: (a.y + b.y) / 2 - g.world.y * nz });
    } else if (g.mode === "move") {
      if (!g.moved && Math.hypot(p.x - g.start.x, p.y - g.start.y) < 5) return;
      g.moved = true;
      setEditing(null);
      let x = g.node.x + (p.x - g.start.x) / z;
      let y = g.node.y + (p.y - g.start.y) / z;
      // magnetic: the middle lines up with another shape's middle when it comes close
      let gx: number | null = null;
      let gy: number | null = null;
      for (const o of docRef.current.nodes) {
        if (o.id === g.id) continue;
        if (gx === null && Math.abs(o.x + o.w / 2 - (x + g.node.w / 2)) < 8 / z) {
          gx = o.x + o.w / 2;
          x = gx - g.node.w / 2;
        }
        if (gy === null && Math.abs(o.y + o.h / 2 - (y + g.node.h / 2)) < 8 / z) {
          gy = o.y + o.h / 2;
          y = gy - g.node.h / 2;
        }
      }
      const snap = `${gx ?? ""},${gy ?? ""}`;
      if (snap !== g.snap && (gx !== null || gy !== null)) buzz();
      g.snap = snap;
      setGuides({ x: gx, y: gy });
      put(setNode(g.id, { x: Math.round(x), y: Math.round(y) }));
    } else if (g.mode === "resize") {
      const nw = Math.max(60, g.node.w + w.x - g.start.x);
      const nh = g.node.kind === "image" ? (nw * g.node.h) / g.node.w : Math.max(36, g.node.h + w.y - g.start.y); // a picture keeps its shape
      put(setNode(g.id, { w: Math.round(nw), h: Math.round(nh) }));
    } else if (g.mode === "connect") {
      const target = nearestAnchor(docRef.current.nodes, w, 40 / z, g.from);
      const snap = target ? `${target.node}.${target.side}` : "";
      if (snap && snap !== g.snap) buzz();
      g.snap = snap;
      setLink({ from: g.from, side: g.side, at: w, target });
    } else if (g.mode === "pen") {
      put({ ...docRef.current, strokes: docRef.current.strokes.map((s) => (s.id === g.id ? { ...s, pts: [...s.pts, Math.round(w.x), Math.round(w.y)] } : s)) });
    }
  }

  function up(e: ReactPointerEvent) {
    if (!pointers.current.delete(e.pointerId)) return;
    const g = gesture.current;
    if (!g) return;
    if (g.mode === "pinch") {
      if (pointers.current.size === 0) gesture.current = null;
      return;
    }
    gesture.current = null;
    setGuides({ x: null, y: null });
    const cancelled = e.type === "pointercancel";
    if (g.mode === "move" || g.mode === "resize" || g.mode === "pen") {
      if (g.mode === "move" && !g.moved) {
        if (g.wasSelected && !cancelled && g.node.kind !== "image") setEditing(g.id); // a second tap on a shape writes in it
      } else {
        remember(g.before);
        put({ ...docRef.current }); // a fresh copy, so the finished change is saved
      }
    } else if (g.mode === "connect") {
      setLink(null);
      if (cancelled) return;
      const p = screen(e);
      const w = world(p);
      const d = docRef.current;
      const target = nearestAnchor(d.nodes, w, 40 / viewRef.current.z, g.from);
      if (target) {
        if (!d.edges.some((x) => x.from === g.from && x.to === target.node)) change({ ...d, edges: [...d.edges, { id: uid(), from: g.from, fromSide: g.side, to: target.node, toSide: target.side }] });
      } else if (Math.hypot(p.x - g.start.x, p.y - g.start.y) > 40) {
        // let go on empty space: a new box appears there, already connected
        const into = OPPOSITE[g.side];
        const { w: bw, h: bh } = SIZES.box;
        const node: BoardNode = { id: uid(), kind: "box", w: bw, h: bh, text: "", x: Math.round(w.x - (into === "l" ? 0 : into === "r" ? bw : bw / 2)), y: Math.round(w.y - (into === "t" ? 0 : into === "b" ? bh : bh / 2)) };
        change({ ...d, nodes: [...d.nodes, node], edges: [...d.edges, { id: uid(), from: g.from, fromSide: g.side, to: node.id, toSide: into }] });
        setSelected({ type: "node", id: node.id });
      }
    }
  }

  const zoomBy = useCallback(
    (factor: number, at?: Point) => {
      const r = box.current!.getBoundingClientRect();
      const p = at ?? { x: r.width / 2, y: r.height / 2 };
      const v = viewRef.current;
      const z = clampZ(v.z * factor);
      look({ z, x: p.x - ((p.x - v.x) / v.z) * z, y: p.y - ((p.y - v.y) / v.z) * z });
    },
    [look],
  );

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) zoomBy(Math.exp(-e.deltaY / 200), { x: e.clientX - r.left, y: e.clientY - r.top });
      else look({ ...viewRef.current, x: viewRef.current.x - e.deltaX, y: viewRef.current.y - e.deltaY });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [look, zoomBy]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        if (e.key === "Escape") (e.target as HTMLElement).blur();
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") remove();
      if (e.key === "Escape") setSelected(null);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [remove]);

  async function rename() {
    try {
      await api.saveBoard(id, { title });
    } catch {
      setStatus("offline");
    }
  }

  const byId = new Map(doc.nodes.map((n) => [n.id, n]));
  const picked = selected?.type === "node" ? byId.get(selected.id) : undefined;
  const linkFrom = link ? byId.get(link.from) : undefined;
  const linkTo = link?.target ? byId.get(link.target.node) : undefined;

  return (
    <div className="boardPage">
      <header className="boardHead">
        {!embedded && (
          <Link href="/app/boards" className="iconBtn boardBack" aria-label="All boards" title="All boards">
            <Icon name="back" size={20} />
          </Link>
        )}
        <input value={title} onChange={(e) => setTitle(e.target.value)} onBlur={rename} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} placeholder="Untitled board" aria-label="Board name" maxLength={200} disabled={!loaded} />
        <span className={`boardStatus ${status}`} role="status">
          {status === "saved" ? "Saved" : status === "saving" ? "Saving…" : "Offline, will retry"}
        </span>
        <button className="iconBtn" onClick={undo} disabled={!past.length} aria-label="Undo" title="Undo"><Icon name="undo" size={20} /></button>
        <button className="iconBtn" onClick={redo} disabled={!future.length} aria-label="Redo" title="Redo"><Icon name="redo" size={20} /></button>
      </header>
      {error && (
        <p className="boardError" role="alert">
          {error}
        </p>
      )}
      <div
        ref={box}
        className={`boardCanvas ${tool === "pen" ? "drawing" : ""} ${link ? "linking" : ""}`}
        style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${24 * view.z}px ${24 * view.z}px` }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onDoubleClick={(e) => {
          const n = (e.target as Element).closest<HTMLElement>("[data-hit='node']")?.dataset.node;
          if (n && docRef.current.nodes.find((x) => x.id === n)?.kind !== "image") setEditing(n);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          addPicture([...e.dataTransfer.files].find((x) => x.type.startsWith("image/")));
        }}
      >
        <div className="boardWorld" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`, ["--inv" as string]: 1 / view.z }}>
          <svg className="boardLines" width="1" height="1">
            <defs>
              <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0 0 L10 5 L0 10 z" className="boardArrow" />
              </marker>
            </defs>
            {doc.edges.map((e) => {
              const a = byId.get(e.from);
              const b = byId.get(e.to);
              if (!a || !b) return null;
              const d = curve(anchor(a, e.fromSide), e.fromSide, anchor(b, e.toSide), e.toSide);
              return (
                <g key={e.id} className={selected?.id === e.id ? "on" : ""}>
                  <path d={d} className="boardEdge" markerEnd="url(#arrow)" />
                  <path d={d} className="boardHit" data-hit="edge" data-id={e.id} />
                </g>
              );
            })}
            {doc.strokes.map((s) => (
              <g key={s.id} className={selected?.id === s.id ? "on" : ""}>
                <path d={strokePath(s.pts)} className="boardStroke" />
                <path d={strokePath(s.pts)} className="boardHit" data-hit="stroke" data-id={s.id} />
              </g>
            ))}
            {link && linkFrom && (
              <path d={curve(anchor(linkFrom, link.side), link.side, linkTo && link.target ? anchor(linkTo, link.target.side) : link.at, link.target?.side ?? OPPOSITE[link.side])} className="boardEdge making" markerEnd="url(#arrow)" />
            )}
            {guides.x !== null && <line x1={guides.x} x2={guides.x} y1={-100000} y2={100000} className="boardGuide" />}
            {guides.y !== null && <line y1={guides.y} y2={guides.y} x1={-100000} x2={100000} className="boardGuide" />}
          </svg>
          {doc.nodes.map((n) => (
            <div
              key={n.id}
              className={`bNode ${n.kind} ${n.color ?? ""} ${picked?.id === n.id ? "on" : ""} ${link?.target?.node === n.id ? "target" : ""}`}
              style={{ left: n.x, top: n.y, width: n.w, height: n.h }}
              data-hit="node"
              data-node={n.id}
            >
              {n.kind === "diamond" && (
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                  <polygon points="50,1 99,50 50,99 1,50" />
                </svg>
              )}
              {n.kind === "image" ? (
                // eslint-disable-next-line @next/next/no-img-element -- it comes from the person's own Drive through the API
                <img src={boardImageUrl(n.src ?? "")} alt="Picture on the board" draggable={false} />
              ) : editing === n.id ? (
                <textarea
                  autoFocus
                  value={n.text}
                  maxLength={2000}
                  aria-label="Text in the shape"
                  onFocus={(e) => {
                    remember(docRef.current);
                    e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length);
                  }}
                  onChange={(e) => put(setNode(n.id, { text: e.target.value }))}
                  onBlur={() => setEditing((cur) => (cur === n.id ? null : cur))}
                />
              ) : (
                <span>{n.text || (n.kind === "text" ? "Text" : "")}</span>
              )}
              {tool === "select" && (
                <>
                  {SIDES.map((s) => (
                    <i key={s} className={`bDot ${s} ${link?.target?.node === n.id && link.target.side === s ? "snap" : ""}`} data-hit="dot" data-node={n.id} data-side={s} />
                  ))}
                  <i className="bResize" data-hit="resize" data-node={n.id} />
                </>
              )}
            </div>
          ))}
        </div>
        {loaded && !doc.nodes.length && !doc.strokes.length && <p className="boardHint">Add a shape below. Then drag from one of its dots to draw an arrow.</p>}
      </div>

      <div className="boardZoom">
        <button onClick={() => zoomBy(1.25)} aria-label="Zoom in" title="Zoom in"><Icon name="plus" /></button>
        <button onClick={() => zoomBy(0.8)} aria-label="Zoom out" title="Zoom out"><Icon name="minus" /></button>
      </div>
      {selected && (
        <div className="boardPick">
          {picked && picked.kind !== "text" && picked.kind !== "image" && (
            <>
              {COLORS.map((c) => (
                <button key={c || "plain"} className={`swatch ${c}`} aria-label={`Colour: ${c || "plain"}`} aria-pressed={(picked.color ?? "") === c} onClick={() => change(setNode(picked.id, { color: c }))} />
              ))}
            </>
          )}
          {picked && picked.kind !== "image" && (
            <button className="btn ico" onClick={() => setEditing(picked.id)} aria-label="Write in the shape" title="Write in the shape"><Icon name="edit" /></button>
          )}
          <button className="btn ico dangerLink" onClick={remove} aria-label="Delete" title="Delete"><Icon name="trash" /></button>
        </div>
      )}
      <nav className="boardTools" aria-label="Drawing tools">
        <button aria-pressed={tool === "select"} onClick={() => setTool("select")} aria-label="Select and move" title="Select and move"><Icon name="pointer" size={22} /></button>
        {SHAPES.map((s) => (
          <button key={s.kind} onClick={() => add(s.kind)} disabled={!loaded} title={`Add: ${s.label}`} aria-label={`Add: ${s.label}`}><Icon name={s.icon} size={22} /></button>
        ))}
        {pictures && (
          <button onClick={() => file.current?.click()} disabled={!loaded || adding} title="Add a picture (kept in your Google Drive)" aria-label="Add a picture"><Icon name={adding ? "clock" : "image"} size={22} /></button>
        )}
        <input
          ref={file}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          hidden
          onChange={(e) => {
            addPicture(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <button
          aria-pressed={tool === "pen"}
          onClick={() => {
            setTool("pen");
            setSelected(null);
            setEditing(null);
          }}
          aria-label="Draw freehand" title="Draw freehand"
        ><Icon name="pen" size={22} /></button>
      </nav>
    </div>
  );
}
