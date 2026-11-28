"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, ApiError, token, type BoardItem } from "@/lib/api";
import { ago } from "@/lib/ago";
import { ask } from "./DialogHost";
import PlannerTabs from "./PlannerTabs";
import SimpleBar from "./SimpleBar";
import Icon from "./Icon";

/** All your drawing boards. */
export default function BoardsHome() {
  const router = useRouter();
  const [list, setList] = useState<BoardItem[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token.get()) {
      router.replace("/login?next=/app/boards");
      return;
    }
    api
      .boards()
      .then(setList)
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) {
          token.clear();
          router.replace("/login?next=/app/boards");
        } else setError(e instanceof Error ? e.message : "Could not load your boards.");
      });
  }, [router]);

  async function create() {
    setBusy(true);
    try {
      router.push(`/app/boards/${(await api.createBoard()).id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not make a board.");
      setBusy(false);
    }
  }
  async function remove(b: BoardItem) {
    if (!(await ask(`Delete "${b.title || "Untitled"}"?\n\nThe whole drawing is erased. This cannot be undone.`))) return;
    try {
      await api.deleteBoard(b.id);
      setList((l) => l?.filter((x) => x.id !== b.id) ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete the board.");
    }
  }

  return (
    <div className="app narrow">
      <SimpleBar />
      <PlannerTabs on="boards" />
      <main className="projWrap">
        <h1 className="pageTitle">Boards</h1>
        <p className="pageSub">Draw charts and ideas. Drag from a dot and the arrow sticks to the nearest shape.</p>
        <div>
          <button className="btn primary ico" onClick={create} disabled={busy} aria-label="New board" title="New board"><Icon name="boardPlus" size={20} /></button>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {!list && !error && <p className="empty">Loading…</p>}
        {list?.length === 0 && (
          <div className="emptyBox">
            <b>No boards yet</b>
            <p>Make one for a flow chart, a plan, or a quick sketch.</p>
          </div>
        )}
        <div className="noteGrid">
          {list?.map((b) => (
            <div key={b.id} className="boardCardWrap">
              <Link href={`/app/boards/${b.id}`} className="noteCard">
                <b>{b.title || "Untitled"}</b>
                <span className="noteSnip">{b.items ? `${b.items} ${b.items === 1 ? "shape" : "shapes"}` : "Empty board"}</span>
                <small>
                  {ago(b.updated_at)}
                  {b.in_drive && " · In Google Drive"}
                </small>
              </Link>
              <button className="boardDelete" onClick={() => remove(b)} aria-label={`Delete ${b.title || "Untitled"}`} title="Delete"><Icon name="trash" size={16} /></button>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
