"use client";
import { ask } from "./DialogHost";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, chatSocketUrl, token, type ChatMessage } from "@/lib/api";
import { ChatContent, ChatTools, SaveToNote } from "./ChatExtras";
import ReportDialog from "./ReportDialog";
import Icon from "./Icon";
import { tr } from "@/lib/i18n";

function clock(iso: string): string {
  const d = new Date(iso);
  const t = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? t : `${d.toLocaleDateString([], { day: "numeric", month: "short" })}, ${t}`;
}

/** A round chat button at the bottom right. It opens a small panel above it, so you can keep planning while you chat. */
export default function ProjectChat({ projectId, me, isOwner, initialUnread }: { projectId: number; me: number | null; isOwner: boolean; initialUnread: number }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<ChatMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [unread, setUnread] = useState(initialUnread);
  const [live, setLive] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [report, setReport] = useState<ChatMessage | null>(null);
  const [saving, setSaving] = useState<ChatMessage | null>(null);
  const [flash, setFlash] = useState("");
  const [blockedIds, setBlockedIds] = useState<number[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const lastId = useRef(0);
  const stick = useRef(true); // keep the view at the newest message unless the reader scrolled up
  const openRef = useRef(false);
  const liveRef = useRef(false);

  useEffect(() => {
    api.blocks().then((b) => setBlockedIds(b.map((x) => x.user))).catch(() => {});
  }, []);

  const merge = useCallback((fresh: ChatMessage[]) => {
    if (!fresh.length) return;
    setItems((cur) => {
      const have = new Set(cur.map((m) => m.id));
      const add = fresh.filter((m) => !have.has(m.id));
      return add.length ? [...cur, ...add].sort((a, b) => a.id - b.id) : cur;
    });
    lastId.current = Math.max(lastId.current, ...fresh.map((m) => m.id));
  }, []);

  const arrived = useCallback(
    (fresh: ChatMessage[]) => {
      merge(fresh);
      if (!openRef.current) setUnread((u) => u + fresh.filter((m) => m.user !== me).length);
    },
    [merge, me],
  );

  // first load, and a slow safety check (fast only while the live connection is down)
  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    async function tick(first: boolean) {
      try {
        const r = first ? await api.messages(projectId) : await api.messages(projectId, { after: lastId.current });
        if (stop) return;
        if (first) {
          setHasMore(r.has_more);
          merge(r.items);
        } else if (r.items.length) {
          arrived(r.items);
        }
      } catch {
        /* offline: try again next time */
      }
      if (!stop) timer = setTimeout(() => tick(false), liveRef.current ? 60000 : openRef.current ? 4000 : 20000);
    }
    tick(true);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [projectId, merge, arrived]);

  // the live connection: new messages appear the moment they are sent
  useEffect(() => {
    let stop = false;
    let ws: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout>;
    let wait = 1000;
    function connect() {
      const t = token.get();
      if (stop || !t) return;
      try {
        ws = new WebSocket(chatSocketUrl(projectId));
      } catch {
        return;
      }
      ws.onopen = () => ws?.send(JSON.stringify({ type: "auth", token: t }));
      ws.onmessage = (e) => {
        let d: { type: string; id?: number } & Partial<ChatMessage>;
        try {
          d = JSON.parse(e.data);
        } catch {
          return;
        }
        if (d.type === "ready") {
          wait = 1000;
          liveRef.current = true;
          setLive(true);
          api.messages(projectId, { after: lastId.current }).then((r) => r.items.length && arrived(r.items)).catch(() => {}); // catch up on anything missed
        } else if (d.type === "message" && d.id) {
          arrived([d as ChatMessage]);
        } else if (d.type === "deleted" && d.id) {
          setItems((cur) => cur.filter((m) => m.id !== d.id));
        }
      };
      ws.onclose = () => {
        liveRef.current = false;
        setLive(false);
        if (!stop) {
          retry = setTimeout(connect, wait);
          wait = Math.min(wait * 2, 30000);
        }
      };
      ws.onerror = () => ws?.close();
    }
    connect();
    return () => {
      stop = true;
      clearTimeout(retry);
      ws?.close();
    };
  }, [projectId, arrived]);

  useEffect(() => {
    openRef.current = open;
    if (!open) return;
    api.readMessages(projectId).then(() => setUnread(0)).catch(() => {});
  }, [open, projectId, items.length]);

  useEffect(() => {
    const el = listRef.current;
    if (open && el && stick.current) el.scrollTop = el.scrollHeight;
  }, [open, items]);

  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [open]);

  async function send() {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setError("");
    try {
      const m = await api.sendMessage(projectId, text);
      setDraft("");
      stick.current = true;
      merge([m]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send.");
    }
    setSending(false);
  }

  async function sendFile(f: File) {
    if (sending) return;
    setSending(true);
    setError("");
    try {
      const m = await api.sendMessageFile(projectId, f, draft.trim());
      setDraft("");
      stick.current = true;
      merge([m]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send.");
    }
    setSending(false);
  }

  async function startMeet() {
    if (sending) return;
    setSending(true);
    setError("");
    try {
      const m = await api.projectMeet(projectId);
      stick.current = true;
      merge([m]);
      window.open(m.meet, "_blank", "noopener");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start the call.");
    }
    setSending(false);
  }

  async function older() {
    if (!items.length) return;
    const r = await api.messages(projectId, { before: items[0].id }).catch(() => null);
    if (!r) return;
    stick.current = false;
    setHasMore(r.has_more);
    setItems((cur) => [...r.items, ...cur]);
  }

  async function remove(m: ChatMessage) {
    if (!(await ask("Delete this message for everyone?"))) return;
    try {
      await api.deleteMessage(m.id);
      setItems((cur) => cur.filter((x) => x.id !== m.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete.");
    }
  }

  return (
    <>
      <aside className={`chatPanel ${open ? "open" : ""}`} aria-hidden={!open} aria-label={tr("Project chat")}>
        <header className="chatHead">
          <h2>
            {tr("Chat")} <span className={`liveDot ${live ? "on" : ""}`} title={live ? tr("Live") : tr("Reconnecting…")} />
          </h2>
          <button className="x show" aria-label={tr("Close chat")} onClick={() => setOpen(false)}><Icon name="x" /></button>
</header>
        <div
          className="chatList"
          ref={listRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
        >
          {hasMore && (
            <button className="linkBtn chatMore" onClick={older}>
              {tr("Show earlier messages")}
            </button>
          )}
          {items.length === 0 && <p className="chatEmpty">{tr("No messages yet. Say hello to your team.")}</p>}
          {items.filter((m) => m.user === null || !blockedIds.includes(m.user)).map((m, i, shown) => {
            const prev = shown[i - 1];
            const mine = me !== null ? m.user === me : m.mine;
            const first = !prev || prev.user !== m.user || new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() > 5 * 60000;
            return (
              <div key={m.id} className={`chatMsg ${mine ? "mine" : ""} ${first ? "first" : ""}`}>
                {first && (
                  <div className="chatMeta">
                    <b>{mine ? tr("You") : m.name}</b> <span>{clock(m.created_at)}</span>
                  </div>
                )}
                <div className="chatBubble">
                  <ChatContent text={m.text} file={m.file} meet={m.meet} />
                  {m.text && (
                    <button className="chatDel chatSaveBtn" aria-label={tr("Save to a note")} title={tr("Save to a note")} onClick={() => setSaving(m)}><Icon name="notePlus" size={15} /></button>
                  )}
                  {(mine || isOwner) && (
                    <button className="chatDel" aria-label={tr("Delete message")} title={tr("Delete")} onClick={() => remove(m)}><Icon name="trash" size={15} /></button>
                  )}
                  {!mine && (
                    <button className="chatDel chatFlag" aria-label={tr("Report message")} title={tr("Report")} onClick={() => setReport(m)}><Icon name="flag" size={15} /></button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {flash && <p className="chatNote">{flash}</p>}
        {error && (
          <p className="error chatErr" role="alert">
            {error}
          </p>
        )}
        <form
          className="chatForm"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <ChatTools onFile={sendFile} onMeet={startMeet} busy={sending} />
          <textarea
            value={draft}
            rows={1}
            maxLength={2000}
            placeholder={tr("Write a message")}
            aria-label={tr("Message")}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
          />
          <button className="btn primary ico" disabled={!draft.trim() || sending} aria-label={tr("Send")} title={tr("Send")}><Icon name="send" /></button>
        </form>
      </aside>

      {saving && (
        <SaveToNote
          text={saving.text}
          who={`${saving.name}, ${clock(saving.created_at)}`}
          onClose={() => setSaving(null)}
          onDone={(msg) => (setSaving(null), setFlash(msg), setTimeout(() => setFlash(""), 3000))}
        />
      )}
      {report && <ReportDialog kind="message" target={report.id} who={report.name} blockUserId={report.user ?? undefined} onClose={() => setReport(null)} onBlocked={() => report.user && setBlockedIds((b) => [...b, report.user as number])} />}

      <button className="chatFab" aria-label={unread ? `Chat, ${unread} new` : tr("Chat")} aria-expanded={open} title={tr("Chat")} onClick={() => setOpen((v) => !v)}>
        {open ? (
          <svg viewBox="0 0 20 20" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M5 8l5 5 5-5" />
          </svg>
        ) : (
          <svg viewBox="0 0 20 20" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3.500 5.500a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H9l-3.500 3v-3h0a2 2 0 0 1-2-2z" />
          </svg>
        )}
        {!open && unread > 0 && <span className="toolBadge">{unread > 9 ? "9+" : unread}</span>}
      </button>
    </>
  );
}
