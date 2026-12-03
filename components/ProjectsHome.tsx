"use client";
import { ask } from "./DialogHost";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, ApiError, token, type ProjectSummary } from "@/lib/api";
import HiddenList from "./HiddenList";
import SimpleBar from "./SimpleBar";
import Icon from "./Icon";
import { tr } from "@/lib/i18n";

export default function ProjectsHome() {
  const router = useRouter();
  const params = useSearchParams();
  const note = params.get("note");
  const [list, setList] = useState<ProjectSummary[] | null>(null);
  const [hidden, setHidden] = useState<ProjectSummary[]>([]);
  const [showNote, setShowNote] = useState(true);
  const [msg, setMsg] = useState("");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token.get()) {
      router.replace("/login?next=/app/projects");
      return;
    }
    api.projects(true).then(setHidden).catch(() => {});
    api
      .projects()
      .then(setList)
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) {
          token.clear();
          router.replace("/login?next=/app/projects");
        } else setError(e.message);
      });
  }, [router]);

  async function removeProject(p: ProjectSummary) {
    if (!(await ask(`Delete "${p.name}"?\n\nIf it has no tickets it is deleted. If it has tickets, it is only hidden for everyone and nothing is lost. You can bring it back from "Hidden projects".`))) return;
    try {
      const r = await api.deleteProject(p.id);
      setList((l) => (l ? l.filter((x) => x.id !== p.id) : l));
      if (r.result === "hidden") setHidden((h) => [...h, { ...p, archived: true }]);
      setMsg(r.result === "hidden" ? `Hidden "${p.name}". Everything in it is kept. Bring it back from "Hidden projects" below.` : `Deleted "${p.name}".`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete the project.");
    }
  }

  async function create() {
    setBusy(true);
    try {
      const p = await api.createProject("Untitled project"); // rename it with the pencil beside its name
      router.push(`/app/projects/${p.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the project.");
    }
    setBusy(false); // this page is kept when you leave it, so the button must be ready when you come back
  }
  const shown = list?.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <div className="app narrow">
      <SimpleBar />
      <main className="projWrap">
        <h1 className="pageTitle">{tr("Projects")}</h1>

        <div className="newProject">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search your projects")} aria-label={tr("Search projects")} maxLength={120} />
          <button className="btn primary ico" onClick={create} disabled={busy} aria-label={tr("New project")} title={tr("New project")}><Icon name="plus" size={20} /></button>
        </div>
        {msg && (
          <div className="notice" role="status">
            {msg}
            <button className="iconBtn" aria-label={tr("Dismiss")} title={tr("Dismiss")} onClick={() => setMsg("")}><Icon name="x" /></button>
          </div>
        )}
        {note && showNote && !msg && (
          <div className="notice" role="status">
            {note === "hidden" ? tr("Hidden. Everything in it is kept. Bring it back from “Hidden projects” below.") : tr("Deleted.")}
            <button className="iconBtn" aria-label={tr("Dismiss")} title={tr("Dismiss")} onClick={() => setShowNote(false)}><Icon name="x" /></button>
          </div>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        {list === null && !error && <p className="empty">{tr("Loading…")}</p>}
        {list && list.length === 0 && (
          <div className="emptyBox">
            <b>{tr("No projects yet")}</b>
            <p>{tr("Make one for something you do with friends, then invite them by email. Tickets you give to someone show up in their own planner.")}</p>
          </div>
        )}
        {!!list?.length && shown?.length === 0 && <p className="empty">{tr("No project with that name.")}</p>}
        <div className="projGrid">
          {shown?.map((p) => (
            <div key={p.id} className="projCardWrap">
            <Link href={`/app/projects/${p.id}`} className="projCard">
              <b>{p.name}</b>
              <span>
                {p.member_count} {p.member_count === 1 ? "person" : "people"} · {p.open_total} {tr("open")}
              </span>
              {p.open_assigned_to_me > 0 && <em>{p.open_assigned_to_me} {tr("assigned to you")}</em>}
              {p.is_owner && <small>{tr("You own this")}</small>}
            </Link>
            {p.is_owner && (
              <button className="x cardDelete" aria-label={`Delete ${p.name}`} title={tr("Delete")} onClick={() => removeProject(p)}><Icon name="x" /></button>
            )}
            </div>
          ))}
        </div>
        <HiddenList
          label="Hidden projects"
          items={hidden.filter((h) => h.is_owner)}
          canRestore
          onRestore={async (pid) => {
            try {
              await api.restoreProject(pid);
              setShowNote(false);
              setHidden((l) => l.filter((x) => x.id !== pid));
              setList(await api.projects());
            } catch (e) {
              setError(e instanceof Error ? e.message : tr("Could not show it again."));
            }
          }}
        />
      </main>
    </div>
  );
}
