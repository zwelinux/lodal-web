"use client";
import { useCallback, useState } from "react";
import type { NoteFolder } from "@/lib/api";
import { useDismiss } from "@/lib/useDismiss";
import { tr } from "@/lib/i18n";

/** Which folder a note is in, as a small tag under its title. Tap it to move the note, or to make a folder for it. */
export default function FolderPicker({ folders, current, onMove, onCreate }: { folders: NoteFolder[]; current: number | null; onMove: (folder: number | null) => void; onCreate: (name: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  useDismiss(open, useCallback(() => setOpen(false), []));
  const here = folders.find((f) => f.id === current);

  const pick = (folder: number | null) => {
    setOpen(false);
    if (folder !== current) onMove(folder);
  };
  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    await onCreate(name.trim());
    setBusy(false);
    setName("");
    setOpen(false);
  }

  return (
    <div className="menuWrap folderWrap">
      <button className={`folderTag ${here ? "in" : ""}`} aria-expanded={open} aria-haspopup="true" onClick={() => setOpen((o) => !o)}>
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
        </svg>
        {here ? here.name : tr("Add to folder")}
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="menu folderMenu">
          <div className="folderList">
            <button onClick={() => pick(null)} aria-pressed={current === null}>
              {tr("No folder")}
            </button>
            {folders.map((f) => (
              <button key={f.id} onClick={() => pick(f.id)} aria-pressed={current === f.id}>
                {f.name}
              </button>
            ))}
          </div>
          <form onSubmit={create}>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={tr("New folder…")} aria-label={tr("New folder name")} maxLength={60} />
            <button type="submit" disabled={!name.trim() || busy}>
              {tr("Add")}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
