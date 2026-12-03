"use client";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { api, ApiError, boardImageUrl, token, type BoardDetail } from "@/lib/api";
import Icon, { type IconName } from "./Icon";
import LogoMark from "./LogoMark";
import ShareBoard from "./ShareBoard";
import { align, anchor, around, copies, curve, matchSize, nearestAnchor, OPPOSITE, SIDES, SIZES, sizeMarks, strokePath, uid, type BoardData, type BoardNode, type Line, type NodeKind, type Point, type Side } from "@/lib/boards";
import { tr } from "@/lib/i18n";

type View = { x: number; y: number; z: number };
type Upload = { key: string; x: number; y: number; w: number; h: number; preview: string; done: number };
type Link_ = { from: string; side: Side; at: Point; target: { node: string; side: Side } | null };
type Gesture =
  | { mode: "pan"; start: Point; view: View; moved: boolean }
  | { mode: "pinch"; dist: number; world: Point; z: number }
  | { mode: "move"; clicked: string; start: Point; ids: Set<string>; from: BoardData; before: BoardData; moved: boolean; wasOnly: boolean; copy: boolean; snap: string }
  | { mode: "marquee"; start: Point; keep: string[] }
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
const CLIP = "lodal-board:"; // what copied shapes look like on the clipboard

/** A little tap you can feel when something snaps: in the phone app through the app, elsewhere the browser's own. */
function buzz() {
  const app = (window as unknown as { ReactNativeWebView?: { postMessage: (m: string) => void } }).ReactNativeWebView;
  if (app) app.postMessage("haptic");
  else navigator.vibrate?.(8);
}

/**
 * The drawing space: shapes, arrows that stick to the nearest point, and a pen. Saves by itself.
 * With `publicToken` it only shows a shared board: it can be moved and zoomed, never changed.
 */
export default function BoardCanvas({ publicToken }: { publicToken?: string }) {
  const readOnly = !!publicToken;
  const id = Number(useParams<{ id: string }>().id) || 0;
  const [shareUrl, setShareUrl] = useState("");
  const [sharing, setSharing] = useState(false);
  const query = useSearchParams();
  const embedded = query.get("embed") === "1"; // inside the phone app, which has its own back button
  const pictures = !readOnly && (!embedded || query.get("pics") === "1"); // older phone apps cannot open the camera safely, so no picture button there
  const [uploads, setUploads] = useState<Upload[]>([]); // pictures on their way to Google Drive
  const file = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [title, setTitle] = useState("");
  const [doc, setDoc] = useState<BoardData>(EMPTY);
  const [view, setView] = useState<View>({ x: 0, y: 0, z: 1 });
  const [tool, setTool] = useState<"select" | "pen">("select");
  const [selected, setSelected] = useState<string[]>([]); // ids of the chosen shapes, pen lines and arrows
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [link, setLink] = useState<Link_ | null>(null);
  const [guides, setGuides] = useState<Line[]>([]);
  const [status, setStatus] = useState<"saved" | "saving" | "offline">("saved");
  const [past, setPast] = useState<BoardData[]>([]);
  const [future, setFuture] = useState<BoardData[]>([]);

  const box = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const pointers = useRef(new Map<number, Point>());
  const hold = useRef<ReturnType<typeof setTimeout>>(undefined); // touch: press and wait on empty space to select an area
  const space = useRef(false); // holding the space bar drags the board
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
    if (!publicToken && !token.get()) {
      router.replace(`/login?next=/app/boards/${id}`);
      return;
    }
    const get: Promise<BoardDetail> = publicToken ? api.publicBoard(publicToken).then((b) => ({ ...b, id: 0, items: b.data.nodes.length, version: 0 })) : api.board(id);
    get
      .then((b) => {
        open(b);
        setShareUrl(b.public_url ?? "");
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
        } else setError(e instanceof ApiError && e.status === 404 ? (publicToken ? "This link is not shared any more." : "This board does not exist, or it is not yours.") : e instanceof Error ? e.message : "Could not open the board.");
      });
  }, [id, publicToken, router, open, look]);

  const save = useRef<(leaving?: boolean) => void>(() => {});
  useEffect(() => {
    save.current = async (leaving = false) => {
      clearTimeout(timer.current);
      const sending = docRef.current;
      if (readOnly || saving.current || sending === saved.current || gesture.current) return;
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
  }, [id, open, readOnly]);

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
    setSelected([]);
    setEditing(null);
  }
  function redo() {
    const next = future[0];
    if (!next) return;
    setFuture(future.slice(1));
    setPast([...past, docRef.current]);
    put(next);
    setSelected([]);
  }

  function remove() {
    if (!selected.length) return;
    const d = docRef.current;
    const gone = new Set(selected);
    change({
      nodes: d.nodes.filter((n) => !gone.has(n.id)),
      edges: d.edges.filter((e) => !gone.has(e.id) && !gone.has(e.from) && !gone.has(e.to)),
      strokes: d.strokes.filter((s) => !gone.has(s.id)),
    });
    setSelected([]);
    setEditing(null);
  }

  /** Put copies on the board and choose them. */
  function addCopies(more: BoardData) {
    if (!more.nodes.length && !more.strokes.length) return;
    const d = docRef.current;
    change({ nodes: [...d.nodes, ...more.nodes], edges: [...d.edges, ...more.edges], strokes: [...d.strokes, ...more.strokes] });
    setSelected([...more.nodes.map((n) => n.id), ...more.strokes.map((x) => x.id)]);
    setEditing(null);
    setTool("select");
  }
  const duplicate = () => addCopies(copies(docRef.current, new Set(selected), 24, 24));

  /** The middle of what is on screen, in board numbers. */
  function middle(): Point {
    const rect = box.current!.getBoundingClientRect();
    const v = viewRef.current;
    return { x: (rect.width / 2 - v.x) / v.z, y: (rect.height / 2 - v.y) / v.z };
  }

  function add(kind: NodeKind) {
    const m = middle();
    const { w, h } = SIZES[kind];
    const x = m.x - w / 2;
    let y = m.y - h / 2;
    while (docRef.current.nodes.some((n) => Math.abs(n.x - x) < 20 && Math.abs(n.y - y) < 20)) y += h + 40; // never exactly on top of another
    const node: BoardNode = { id: uid(), kind, x: Math.round(x), y: Math.round(y), w, h, text: "", ...(kind === "sticky" ? { color: "yellow" } : {}) };
    change({ ...docRef.current, nodes: [...docRef.current.nodes, node] });
    setTool("select");
    setSelected([node.id]);
    setEditing(kind === "text" ? node.id : null); // text is ready to type at once
  }

  async function addPicture(f: File, offset = 0) {
    if (!loaded || !pictures) return;
    setError("");
    const preview = URL.createObjectURL(f);
    const size = await new Promise<{ w: number; h: number }>((ok) => {
      const img = new Image();
      img.onload = () => ok({ w: img.naturalWidth, h: img.naturalHeight });
      img.onerror = () => ok({ w: 240, h: 180 });
      img.src = preview;
    });
    const k = Math.min(1, 300 / Math.max(size.w, size.h));
    const w = Math.max(60, Math.round(size.w * k));
    const h = Math.max(36, Math.round(size.h * k));
    const m = middle();
    const waiting: Upload = { key: uid(), preview, w, h, x: Math.round(m.x - w / 2 + offset), y: Math.round(m.y - h / 2 + offset), done: 0 };
    setUploads((l) => [...l, waiting]);
    try {
      const up = await api.uploadBoardImage(id, f, (done) => setUploads((l) => l.map((u) => (u.key === waiting.key ? { ...u, done } : u))));
      await new Promise((ok) => {
        const img = new Image(); // fetch it before swapping, so the picture does not blink
        img.onload = img.onerror = ok;
        img.src = boardImageUrl(up.token);
      });
      const node: BoardNode = { id: uid(), kind: "image", src: up.token, w, h, text: "", x: waiting.x, y: waiting.y };
      change({ ...docRef.current, nodes: [...docRef.current.nodes, node] });
      setTool("select");
      setSelected([node.id]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add the picture.");
    }
    setUploads((l) => l.filter((u) => u.key !== waiting.key));
    URL.revokeObjectURL(preview);
  }
  const addPictures = (files: Iterable<File>) => [...files].filter((x) => x.type.startsWith("image/")).slice(0, 10).forEach((f, i) => addPicture(f, i * 24));

  // copy, paste (shapes or a picture) and keyboard shortcuts. The listeners are set once and call the newest functions.
  const keys = useRef<{ key: (e: KeyboardEvent) => void; copy: (e: ClipboardEvent) => void; paste: (e: ClipboardEvent) => void }>(null);
  useEffect(() => {
    const typing = (t: EventTarget | null) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement;
    keys.current = readOnly ? null : {
      key: (e) => {
        if (typing(e.target)) {
          if (e.key === "Escape") (e.target as HTMLElement).blur();
          return;
        }
        const cmd = e.metaKey || e.ctrlKey;
        const k = e.key.toLowerCase();
        if (e.key === " ") {
          space.current = true;
          e.preventDefault();
        } else if (e.key === "Delete" || e.key === "Backspace") remove();
        else if (e.key === "Escape") setSelected([]);
        else if (cmd && k === "a") {
          e.preventDefault();
          setSelected([...docRef.current.nodes.map((n) => n.id), ...docRef.current.strokes.map((x) => x.id)]);
        } else if (cmd && k === "d") {
          e.preventDefault();
          duplicate();
        } else if (cmd && k === "z") {
          e.preventDefault();
          if (e.shiftKey) redo();
          else undo();
        } else if (e.key.startsWith("Arrow") && selected.length) {
          e.preventDefault();
          const step = e.shiftKey ? 10 : 1;
          const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
          const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
          const on = new Set(selected);
          const d = docRef.current;
          change({ ...d, nodes: d.nodes.map((n) => (on.has(n.id) ? { ...n, x: n.x + dx, y: n.y + dy } : n)), strokes: d.strokes.map((x) => (on.has(x.id) ? { ...x, pts: x.pts.map((v, i) => v + (i % 2 ? dy : dx)) } : x)) });
        }
      },
      copy: (e) => {
        if (typing(e.target) || !selected.length) return;
        const on = new Set(selected);
        const d = docRef.current;
        const part: BoardData = { nodes: d.nodes.filter((n) => on.has(n.id)), strokes: d.strokes.filter((x) => on.has(x.id)), edges: d.edges.filter((x) => on.has(x.from) && on.has(x.to)) };
        e.clipboardData?.setData("text/plain", CLIP + JSON.stringify({ board: id, ...part }));
        e.preventDefault();
      },
      paste: (e) => {
        if (typing(e.target)) return;
        const files = [...(e.clipboardData?.files ?? [])].filter((x) => x.type.startsWith("image/"));
        const text = e.clipboardData?.getData("text/plain") ?? "";
        if (files.length) {
          e.preventDefault();
          addPictures(files);
        } else if (text.startsWith(CLIP)) {
          e.preventDefault();
          try {
            const part = JSON.parse(text.slice(CLIP.length)) as BoardData & { board: number };
            // a picture belongs to its own board, so it is not carried to another one
            const nodes = part.nodes.filter((n) => part.board === id || n.kind !== "image");
            const clean = { nodes, edges: part.edges, strokes: part.strokes };
            addCopies(copies(clean, new Set([...clean.nodes, ...clean.strokes].map((x) => x.id)), 32, 32));
          } catch {}
        }
      },
    };
  });
  useEffect(() => {
    const key = (e: KeyboardEvent) => keys.current?.key(e);
    const release = (e: KeyboardEvent) => e.key === " " && (space.current = false);
    const copy = (e: ClipboardEvent) => keys.current?.copy(e);
    const paste = (e: ClipboardEvent) => keys.current?.paste(e);
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", release);
    window.addEventListener("copy", copy);
    window.addEventListener("paste", paste);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", release);
      window.removeEventListener("copy", copy);
      window.removeEventListener("paste", paste);
    };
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
    clearTimeout(hold.current);

    if (pointers.current.size === 2) {
      // a second finger: whatever the first one was doing is called off, and the two zoom
      const g = gesture.current;
      if (g && "before" in g) put(g.before);
      const [a, b] = [...pointers.current.values()];
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      gesture.current = { mode: "pinch", dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, world: world(mid), z: viewRef.current.z };
      setLink(null);
      setGuides([]);
      setMarquee(null);
      return;
    }

    const w = world(p);
    if (readOnly || e.button === 1 || space.current) {
      e.preventDefault();
      gesture.current = { mode: "pan", start: p, view: viewRef.current, moved: false };
      return;
    }
    if (tool === "pen") {
      const stroke = { id: uid(), pts: [Math.round(w.x), Math.round(w.y)] };
      gesture.current = { mode: "pen", id: stroke.id, before: docRef.current };
      put({ ...docRef.current, strokes: [...docRef.current.strokes, stroke] });
      setSelected([]);
      return;
    }
    const hit = target.closest<HTMLElement>("[data-hit]");
    const what = hit?.dataset.hit;
    const node = docRef.current.nodes.find((n) => n.id === (hit?.dataset.node ?? ""));
    if (node && what === "dot") {
      const side = hit!.dataset.side as Side;
      gesture.current = { mode: "connect", from: node.id, side, start: p, snap: "" };
      setLink({ from: node.id, side, at: w, target: null });
      return;
    }
    if (node && what === "resize") {
      gesture.current = { mode: "resize", id: node.id, start: w, node, before: docRef.current };
      return;
    }
    const picked = what === "node" ? node?.id : what === "stroke" || what === "edge" ? hit!.dataset.id : undefined;
    if (picked) {
      setEditing(null);
      if (e.shiftKey || e.metaKey || e.ctrlKey) {
        setSelected((l) => (l.includes(picked) ? l.filter((x) => x !== picked) : [...l, picked]));
        return;
      }
      const inside = selected.includes(picked);
      const ids = new Set(inside ? selected : [picked]);
      if (!inside) setSelected([picked]);
      if (what !== "edge") gesture.current = { mode: "move", clicked: picked, start: p, ids, from: docRef.current, before: docRef.current, moved: false, wasOnly: inside && selected.length === 1, copy: e.altKey, snap: "" };
      return;
    }
    setEditing(null);
    if (e.pointerType === "mouse") {
      // drag a box around shapes to choose them (the wheel, trackpad or space bar moves the board)
      const keep = e.shiftKey ? selected : [];
      setSelected(keep);
      gesture.current = { mode: "marquee", start: w, keep };
      return;
    }
    gesture.current = { mode: "pan", start: p, view: viewRef.current, moved: false };
    hold.current = setTimeout(() => {
      const g = gesture.current;
      if (g?.mode !== "pan" || g.moved) return;
      buzz();
      setSelected([]);
      gesture.current = { mode: "marquee", start: w, keep: [] };
      setMarquee({ x: w.x, y: w.y, w: 0, h: 0 });
    }, 400);
  }

  function move(e: ReactPointerEvent) {
    if (!pointers.current.has(e.pointerId)) return;
    const p = screen(e);
    pointers.current.set(e.pointerId, p);
    const g = gesture.current;
    if (!g) return;
    const w = world(p);
    const z = viewRef.current.z;
    if (g.mode === "pan") {
      if (!g.moved && Math.hypot(p.x - g.start.x, p.y - g.start.y) < 6) return;
      g.moved = true;
      clearTimeout(hold.current);
      setSelected([]);
      look({ ...g.view, x: g.view.x + p.x - g.start.x, y: g.view.y + p.y - g.start.y });
    } else if (g.mode === "pinch") {
      const [a, b] = [...pointers.current.values()];
      if (!b) return;
      const nz = clampZ((g.z * Math.hypot(a.x - b.x, a.y - b.y)) / g.dist);
      look({ z: nz, x: (a.x + b.x) / 2 - g.world.x * nz, y: (a.y + b.y) / 2 - g.world.y * nz });
    } else if (g.mode === "marquee") {
      const area = { x: Math.min(g.start.x, w.x), y: Math.min(g.start.y, w.y), w: Math.abs(w.x - g.start.x), h: Math.abs(w.y - g.start.y) };
      setMarquee(area);
      const touches = (x: number, y: number, bw: number, bh: number) => x <= area.x + area.w && x + bw >= area.x && y <= area.y + area.h && y + bh >= area.y;
      const d = docRef.current;
      const found = [...d.nodes.filter((n) => touches(n.x, n.y, n.w, n.h)).map((n) => n.id), ...d.strokes.filter((x) => x.pts.some((v, i) => i % 2 === 0 && touches(v, x.pts[i + 1], 0, 0))).map((x) => x.id)];
      setSelected([...new Set([...g.keep, ...found])]);
    } else if (g.mode === "move") {
      if (!g.moved) {
        if (Math.hypot(p.x - g.start.x, p.y - g.start.y) < 5) return;
        g.moved = true;
        if (g.copy) {
          // Option (Alt) + drag leaves the originals and drags copies
          const more = copies(g.from, g.ids, 0, 0);
          g.from = { nodes: [...g.from.nodes, ...more.nodes], edges: [...g.from.edges, ...more.edges], strokes: [...g.from.strokes, ...more.strokes] };
          g.ids = new Set([...more.nodes.map((n) => n.id), ...more.strokes.map((x) => x.id)]);
          setSelected([...g.ids]);
        }
      }
      let dx = w.x - (g.start.x - viewRef.current.x) / z;
      let dy = w.y - (g.start.y - viewRef.current.y) / z;
      const moving = g.from.nodes.filter((n) => g.ids.has(n.id));
      const others = g.from.nodes.filter((n) => !g.ids.has(n.id));
      let lines: Line[] = [];
      if (moving.length) {
        const frame = around(moving);
        const at = align({ ...frame, x: frame.x + dx, y: frame.y + dy }, others, 6 / z);
        dx = at.x - frame.x;
        dy = at.y - frame.y;
        lines = at.lines;
        if (moving.length === 1 && lines.length) lines = [...lines, ...sizeMarks({ ...moving[0], x: at.x, y: at.y }, others, 10 / z)];
      }
      const snap = JSON.stringify(lines.map((l) => (l.x1 === l.x2 ? `x${l.x1}` : `y${l.y1}`)));
      if (lines.length && snap !== g.snap) buzz();
      g.snap = snap;
      setGuides(lines);
      put({
        ...g.from,
        nodes: g.from.nodes.map((n) => (g.ids.has(n.id) ? { ...n, x: Math.round(n.x + dx), y: Math.round(n.y + dy) } : n)),
        strokes: g.from.strokes.map((x) => (g.ids.has(x.id) ? { ...x, pts: x.pts.map((v, i) => Math.round(v + (i % 2 ? dy : dx))) } : x)),
      });
    } else if (g.mode === "resize") {
      const others = g.before.nodes.filter((n) => n.id !== g.id);
      const raw = { x: g.node.x, y: g.node.y, w: Math.max(60, g.node.w + w.x - g.start.x), h: Math.max(36, g.node.h + w.y - g.start.y) };
      const fit = matchSize(raw, others, 6 / z);
      const nw = Math.round(fit.w);
      const nh = Math.round(g.node.kind === "image" ? (nw * g.node.h) / g.node.w : fit.h); // a picture keeps its shape
      const now = { ...g.node, w: nw, h: nh };
      const lines = [...align(now, others, 0.5).lines, ...sizeMarks(now, others, 10 / z)];
      setGuides(lines);
      put(setNode(g.id, { w: nw, h: nh }));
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
    clearTimeout(hold.current);
    if (!pointers.current.delete(e.pointerId)) return;
    const g = gesture.current;
    if (!g) return;
    if (g.mode === "pinch") {
      if (pointers.current.size === 0) gesture.current = null;
      return;
    }
    gesture.current = null;
    setGuides([]);
    setMarquee(null);
    const cancelled = e.type === "pointercancel";
    if (g.mode === "pan") {
      if (!g.moved && !cancelled) setSelected([]);
    } else if (g.mode === "move" && !g.moved) {
      if (cancelled) return;
      setSelected([g.clicked]);
      const n = docRef.current.nodes.find((x) => x.id === g.clicked);
      // text starts typing on the first tap; a shape on the second
      if (n && n.kind !== "image" && (n.kind === "text" || g.wasOnly)) setEditing(n.id);
    } else if (g.mode === "move" || g.mode === "resize" || g.mode === "pen") {
      remember(g.before);
      put({ ...docRef.current }); // a fresh copy, so the finished change is saved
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
        setSelected([node.id]);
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

  async function rename() {
    try {
      await api.saveBoard(id, { title });
    } catch {
      setStatus("offline");
    }
  }

  const byId = new Map(doc.nodes.map((n) => [n.id, n]));
  const on = new Set(selected);
  const chosen = doc.nodes.filter((n) => on.has(n.id));
  const picked = selected.length === 1 ? chosen[0] : undefined;
  const colourable = chosen.filter((n) => n.kind !== "text" && n.kind !== "image");
  const linkFrom = link ? byId.get(link.from) : undefined;
  const linkTo = link?.target ? byId.get(link.target.node) : undefined;

  return (
    <div className="boardPage">
      <header className="boardHead">
        {readOnly && (
          <>
            <Link href="/" className="logo" aria-label={tr("Lodal")}>
              <LogoMark />
            </Link>
            <b className="boardName">{title || "Untitled board"}</b>
            <span className="reportTag">{tr("Read-only")}</span>
          </>
        )}
        {!readOnly && !embedded && (
          <Link href="/app/boards" className="iconBtn boardBack" aria-label={tr("All boards")} title={tr("All boards")}>
            <Icon name="back" size={20} />
          </Link>
        )}
        {!readOnly && (
          <>
        <input value={title} onChange={(e) => setTitle(e.target.value)} onBlur={rename} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} placeholder={tr("Untitled board")} aria-label={tr("Board name")} maxLength={200} disabled={!loaded} />
        <span className={`boardStatus ${status}`} role="status">
          {status === "saved" ? tr("Saved") : status === "saving" ? tr("Saving…") : tr("Offline, will retry")}
        </span>
        <button className="iconBtn" onClick={undo} disabled={!past.length} aria-label={tr("Undo")} title={tr("Undo")}><Icon name="undo" size={20} /></button>
        <button className="iconBtn" onClick={redo} disabled={!future.length} aria-label={tr("Redo")} title={tr("Redo")}><Icon name="redo" size={20} /></button>
        <button className="iconBtn" onClick={() => setSharing(true)} disabled={!loaded} aria-label={shareUrl ? "Sharing: view-only link is on" : tr("Share")} title={shareUrl ? "Shared (view only)" : tr("Share")} aria-pressed={!!shareUrl}><Icon name="share" size={20} /></button>
          </>
        )}
      </header>
      {error && (
        <p className="boardError" role="alert">
          {error}
        </p>
      )}
      <div
        ref={box}
        className={`boardCanvas ${readOnly ? "viewing" : ""} ${tool === "pen" ? "drawing" : ""} ${link ? "linking" : ""}`}
        style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${24 * view.z}px ${24 * view.z}px` }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onDoubleClick={(e) => {
          if (readOnly) return;
          const n = (e.target as Element).closest<HTMLElement>("[data-hit='node']")?.dataset.node;
          if (n && docRef.current.nodes.find((x) => x.id === n)?.kind !== "image") setEditing(n);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          addPictures(e.dataTransfer.files);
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
                <g key={e.id} className={on.has(e.id) ? "on" : ""}>
                  <path d={d} className="boardEdge" markerEnd="url(#arrow)" />
                  <path d={d} className="boardHit" data-hit="edge" data-id={e.id} />
                </g>
              );
            })}
            {doc.strokes.map((s) => (
              <g key={s.id} className={on.has(s.id) ? "on" : ""}>
                <path d={strokePath(s.pts)} className="boardStroke" />
                <path d={strokePath(s.pts)} className="boardHit" data-hit="stroke" data-id={s.id} />
              </g>
            ))}
            {link && linkFrom && (
              <path d={curve(anchor(linkFrom, link.side), link.side, linkTo && link.target ? anchor(linkTo, link.target.side) : link.at, link.target?.side ?? OPPOSITE[link.side])} className="boardEdge making" markerEnd="url(#arrow)" />
            )}
            {guides.map((l, i) => (
              <line key={i} {...l} className="boardGuide" />
            ))}
            {marquee && <rect x={marquee.x} y={marquee.y} width={marquee.w} height={marquee.h} className="boardMarquee" />}
          </svg>
          {doc.nodes.map((n) => (
            <div
              key={n.id}
              className={`bNode ${n.kind} ${n.color ?? ""} ${on.has(n.id) ? (selected.length > 1 ? "multi" : "on") : ""} ${editing === n.id ? "editing" : ""} ${link?.target?.node === n.id ? "target" : ""}`}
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
                <img src={boardImageUrl(n.src ?? "")} alt={tr("Picture on the board")} draggable={false} />
              ) : editing === n.id ? (
                <textarea
                  autoFocus
                  value={n.text}
                  maxLength={2000}
                  aria-label={tr("Text in the shape")}
                  placeholder={n.kind === "text" ? tr("Type…") : ""}
                  onFocus={(e) => {
                    remember(docRef.current);
                    e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length);
                  }}
                  onChange={(e) => {
                    // a text grows with what is written in it
                    const grow = n.kind === "text" ? { h: Math.max(SIZES.text.h, e.target.scrollHeight + 16) } : {};
                    put(setNode(n.id, { text: e.target.value, ...grow }));
                  }}
                  onBlur={(e) => {
                    setEditing((cur) => (cur === n.id ? null : cur));
                    if (n.kind === "text" && !e.target.value.trim()) {
                      put({ ...docRef.current, nodes: docRef.current.nodes.filter((x) => x.id !== n.id) });
                      setSelected((l) => l.filter((x) => x !== n.id));
                    }
                  }}
                />
              ) : (
                <span>{n.text || (n.kind === "text" ? tr("Text") : "")}</span>
              )}
              {n.kind === "text" && tool === "select" && !readOnly && on.has(n.id) && (
                // a text has no frame to take hold of, and while typing a drag only selects letters
                <i className="bGrip" data-hit="node" data-node={n.id} title={tr("Drag to move")} aria-hidden="true">
                  <Icon name="move" size={16} />
                </i>
              )}
              {tool === "select" && !readOnly && (
                <>
                  {SIDES.map((s) => (
                    <i key={s} className={`bDot ${s} ${link?.target?.node === n.id && link.target.side === s ? "snap" : ""}`} data-hit="dot" data-node={n.id} data-side={s} />
                  ))}
                  <i className="bResize" data-hit="resize" data-node={n.id} />
                </>
              )}
            </div>
          ))}
          {uploads.map((u) => (
            <div key={u.key} className="bUpload" style={{ left: u.x, top: u.y, width: u.w, height: u.h }} role="status" aria-label={tr("Uploading a picture")}>
              {/* eslint-disable-next-line @next/next/no-img-element -- a preview of the file being sent */}
              <img src={u.preview} alt="" />
              <i className="spinner" />
              <span>{u.done < 1 ? `${Math.round(u.done * 100)}%` : tr("Saving to Drive…")}</span>
              <b style={{ width: `${Math.round(u.done * 100)}%` }} />
            </div>
          ))}
        </div>
        {loaded && !readOnly && !uploads.length && !doc.nodes.length && !doc.strokes.length && <p className="boardHint">{tr("Add a shape below. Then drag from one of its dots to draw an arrow.")}</p>}
      </div>

      <div className="boardZoom">
        <button onClick={() => zoomBy(1.25)} aria-label={tr("Zoom in")} title={tr("Zoom in")}><Icon name="plus" /></button>
        <button onClick={() => zoomBy(0.8)} aria-label={tr("Zoom out")} title={tr("Zoom out")}><Icon name="minus" /></button>
      </div>
      {selected.length > 0 && (
        <div className="boardPick">
          {selected.length > 1 && <span className="boardCount">{selected.length}</span>}
          {colourable.length > 0 &&
            COLORS.map((c) => {
              const ids = new Set(colourable.map((n) => n.id));
              return (
                <button
                  key={c || "plain"}
                  className={`canvasSwatch ${c}`}
                  aria-label={`Colour: ${c || "plain"}`}
                  aria-pressed={colourable.every((n) => (n.color ?? "") === c)}
                  onClick={() => change({ ...docRef.current, nodes: docRef.current.nodes.map((n) => (ids.has(n.id) ? { ...n, color: c } : n)) })}
                />
              );
            })}
          {picked && picked.kind !== "image" && (
            <button className="btn ico" onClick={() => setEditing(picked.id)} aria-label={tr("Write in the shape")} title={tr("Write in the shape")}><Icon name="edit" /></button>
          )}
          <button className="btn ico" onClick={duplicate} aria-label={tr("Duplicate")} title={tr("Duplicate (⌘D, or Option + drag)")}><Icon name="copy" /></button>
          <button className="btn ico dangerLink" onClick={remove} aria-label={tr("Delete")} title={tr("Delete")}><Icon name="trash" /></button>
        </div>
      )}
      {!readOnly && <nav className="canvasTools" aria-label={tr("Drawing tools")}>
        <button aria-pressed={tool === "select"} onClick={() => setTool("select")} aria-label={tr("Select and move")} title={tr("Select and move")}><Icon name="pointer" size={22} /></button>
        {SHAPES.map((s) => (
          <button key={s.kind} onClick={() => add(s.kind)} disabled={!loaded} title={tr("Add: {name}", { name: tr(s.label) })} aria-label={tr("Add: {name}", { name: tr(s.label) })}><Icon name={s.icon} size={22} /></button>
        ))}
        {pictures && (
          <button onClick={() => file.current?.click()} disabled={!loaded} title={tr("Add a picture (kept in your Google Drive)")} aria-label={tr("Add a picture")}><Icon name={uploads.length ? "clock" : "image"} size={22} /></button>
        )}
        <input
          ref={file}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          hidden
          multiple
          onChange={(e) => {
            addPictures(e.target.files ?? []);
            e.target.value = "";
          }}
        />
        <button
          aria-pressed={tool === "pen"}
          onClick={() => {
            setTool("pen");
            setSelected([]);
            setEditing(null);
          }}
          aria-label={tr("Draw freehand")} title={tr("Draw freehand")}
        ><Icon name="pen" size={22} /></button>
      </nav>}
      {sharing && <ShareBoard boardId={id} url={shareUrl} onChange={setShareUrl} onClose={() => setSharing(false)} />}
    </div>
  );
}
