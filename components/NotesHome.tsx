"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, ApiError, token, type NoteListItem, type NotesList } from "@/lib/api";
import { ask, askText } from "./DialogHost";
import { ago } from "@/lib/ago";
import PlannerTabs from "./PlannerTabs";
import SimpleBar from "./SimpleBar";
import Icon from "./Icon";
import { tr } from "@/lib/i18n";

const NOTE_MIME = "application/x-lodal-note";

/** All your notes, and the ones other people shared with you. */
export default function NotesHome() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [data, setData] = useState<NotesList | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [folder, setFolder] = useState<number | "none" | null>(null); // null = all notes

  useEffect(() => {
    if (!token.get()) {
      router.replace("/login?next=/app/notes");
      return;
    }
    let gone = false;
    const t = setTimeout(
      () =>
        api
          .notes(q.trim())
          .then((d) => !gone && (setData(d), setError("")))
          .catch((e) => {
            if (e instanceof ApiError && e.status === 401) {
              token.clear();
              router.replace("/login?next=/app/notes");
            } else if (!gone) setError(e instanceof Error ? e.message : "Could not load your notes.");
          }),
      q ? 250 : 0, // wait a moment while typing in the search box
    );
    return () => {
      gone = true;
      clearTimeout(t);
    };
  }, [q, router]);

  async function create() {
    setBusy(true);
    try {
      const n = await api.createNote(typeof folder === "number" ? folder : null);
      router.push(`/app/notes/${n.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not make a note.");
    }
    setBusy(false); // this page is kept when you leave it, so the button must be ready when you come back
  }

  const reload = () => api.notes(q.trim()).then((d) => setData(d)).catch(() => {});
  const folders = data?.folders ?? [];
  const current = typeof folder === "number" ? folders.find((f) => f.id === folder) : undefined;
  const mine = data ? data.mine.filter((n) => (folder === null ? true : folder === "none" ? n.folder === null : n.folder === folder)) : [];

  // drag a note onto a folder to put it there
  const [over, setOver] = useState<number | "none" | null>(null);
  const drop = (target: number | null) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes(NOTE_MIME)) return;
      e.preventDefault();
      setOver(target ?? "none");
    },
    onDragLeave: () => setOver(null),
    onDrop: async (e: React.DragEvent) => {
      e.preventDefault();
      setOver(null);
      const id = Number(e.dataTransfer.getData(NOTE_MIME));
      if (!id) return;
      try {
        await api.moveNote(id, target);
        await reload();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not move the note.");
      }
    },
  });

  async function addFolder() {
    const name = await askText("New folder", { hint: "For example Clients" });
    if (!name) return;
    try {
      const f = await api.createFolder(name);
      await reload();
      setFolder(f.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not make the folder.");
    }
  }
  async function renameFolder() {
    if (!current) return;
    const name = await askText("Rename folder", { value: current.name });
    if (!name || name === current.name) return;
    try {
      await api.renameFolder(current.id, name);
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not rename the folder.");
    }
  }
  async function removeFolder() {
    if (!current || !(await ask(`Delete the folder "${current.name}"?\n\nYour notes are not deleted. They move to "No folder".`))) return;
    try {
      await api.deleteFolder(current.id);
      setFolder(null);
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete the folder.");
    }
  }

  const empty = data && data.mine.length === 0 && data.shared.length === 0;
  return (
    <div className="app narrow">
      <SimpleBar />
      <PlannerTabs on="notes" />
      <main className="projWrap">
        <h1 className="pageTitle">{tr("Notes")}</h1>

        <div className="notesBar">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search your notes")} aria-label={tr("Search notes")} maxLength={100} />
          <button className="btn primary ico" onClick={create} disabled={busy} aria-label={tr("New note")} title={tr("New note")}><Icon name="notePlus" size={20} /></button>
        </div>

        {data && (folders.length > 0 || data.mine.length > 0) && (
          <div className="folderBar" role="tablist" aria-label={tr("Folders")}>
            <button className="folderChip add" onClick={addFolder} aria-label={tr("New folder")} title={tr("New folder")}>
              <Icon name="folderPlus" size={20} /></button>
            <button role="tab" aria-selected={folder === null} className={`folderChip ${folder === null ? "on" : ""}`} onClick={() => setFolder(null)}>
              {tr("All")}
            </button>
            {folders.length > 0 && (
              <button role="tab" aria-selected={folder === "none"} className={`folderChip ${folder === "none" ? "on" : ""} ${over === "none" ? "over" : ""}`} onClick={() => setFolder("none")} {...drop(null)}>
                {tr("No folder")}
              </button>
            )}
            {folders.map((f) => (
              <button key={f.id} role="tab" aria-selected={folder === f.id} className={`folderChip ${folder === f.id ? "on" : ""} ${over === f.id ? "over" : ""}`} onClick={() => setFolder(f.id)} {...drop(f.id)}>
                {f.name} <small>{f.count}</small>
              </button>
            ))}
          </div>
        )}
        {current && (
          <div className="folderTools">
            <button className="btn ico small" onClick={renameFolder} aria-label={tr("Rename folder")} title={tr("Rename folder")}><Icon name="edit" size={16} /></button>
            <button className="btn ico small dangerLink" onClick={removeFolder} aria-label={tr("Delete folder")} title={tr("Delete folder")}><Icon name="trash" size={16} /></button>
          </div>
        )}

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {!data && !error && <p className="empty">{tr("Loading…")}</p>}
        {empty && (
          <div className="emptyBox">
            <b>{q ? tr("Nothing found") : tr("No notes yet")}</b>
            <p>{q ? tr("Try other words.") : tr("Make a note for anything you want to remember, like a guide, a checklist or a plan. Share it with a link when a client needs to read it.")}</p>
          </div>
        )}

        {data && folder !== null && mine.length === 0 && !q && <p className="empty">{tr("Nothing in this folder yet. Open a note and choose this folder, or press New note.")}</p>}
        {data && mine.length > 0 && <NoteGroup title={data.shared.length && folder === null ? tr("Your notes") : ""} items={mine} />}
        {data && folder === null && data.shared.length > 0 && <NoteGroup title={tr("Shared with you")} items={data.shared} />}
      </main>
    </div>
  );
}

function NoteGroup({ title, items }: { title: string; items: NoteListItem[] }) {
  return (
    <section className="noteGroup">
      {title && <h2 className="noteGroupTitle">{title}</h2>}
      <div className="noteGrid">
        {items.map((n) => (
          <Link key={n.id} href={`/app/notes/${n.id}`} className="noteCard" draggable={n.mine} onDragStart={(e) => n.mine && e.dataTransfer.setData(NOTE_MIME, String(n.id))}>
            <b>{n.title || "Untitled"}</b>
            <span className="noteSnip">{n.snippet || "Empty note"}</span>
            <small>
              {ago(n.updated_at)}
              {n.mine && n.shared && " · Shared"}
              {!n.mine && ` · ${n.owner} · ${n.can_edit ? tr("Can edit") : tr("Can view")}`}
            </small>
          </Link>
        ))}
      </div>
    </section>
  );
}
