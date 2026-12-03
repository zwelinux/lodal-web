"use client";
import { ask } from "./DialogHost";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { CONTRIBUTE_URL } from "@/lib/legal";
import { api, type CalendarEvent, ApiError, token, type AssignedTicket, type Subject, type User } from "@/lib/api";
import { weekdayLetter, addDays, dayNum, toISO, longDay, monthShort, rangeLabel, today, weekdayShort, weekDays, weekStart } from "@/lib/dates";
import { useDismiss } from "@/lib/useDismiss";
import { useSubjectDnd } from "@/lib/useSubjectDnd";
import { useIsPhone } from "@/lib/useIsPhone";
import { applyTheme, effectiveTheme, getTheme, type ThemeChoice } from "@/lib/theme";
import LogoMark from "./LogoMark";
import NotificationBell from "./NotificationBell";
import AppTabs from "./AppTabs";
import PlannerTabs from "./PlannerTabs";
import DateNav from "./DateNav";
import HiddenList from "./HiddenList";
import ViewToggle from "./ViewToggle";
import { AddSubjectButton, HiddenButton } from "./ToolbarIcons";
import { countTasks, parseTasks, serializeTasks, TASK_MIME, type DragPayload } from "@/lib/tasks";
import AutoTextarea from "./AutoTextarea";
import TaskList from "./TaskList";
import MoveDialog from "./MoveDialog";
import OverdueCard from "./OverdueCard";
import { completeTask, findOverdue, planRollover, type OverdueItem } from "@/lib/overdue";
import Icon from "./Icon";
import InstallApp from "./InstallApp";
import { tr } from "@/lib/i18n";
import LanguageSwitch from "./LanguageSwitch";

const HIDE_DAY_KEY = "lodal.hideForDay";
/** Subjects hidden for one day, kept on this device. Entries older than yesterday are dropped. */
function loadHideDay(): Record<string, number[]> {
  try {
    const raw = JSON.parse(localStorage.getItem(HIDE_DAY_KEY) || "{}") as Record<string, number[]>;
    const keep = addDays(today(), -1);
    return Object.fromEntries(Object.entries(raw).filter(([d]) => d >= keep));
  } catch {
    return {};
  }
}
function swap(ids: number[], a: number, b: number): number[] {
  const next = [...ids];
  [next[a], next[b]] = [next[b], next[a]];
  return next;
}

type Cells = Record<string, string>; // key = `${subjectId}|${date}`
type Sync = "saved" | "saving" | "offline";
const key = (sid: number, d: string) => `${sid}|${d}`;

export default function Planner() {
  return (
    <Suspense>
      <PlannerInner />
    </Suspense>
  );
}

function PlannerInner() {
  const router = useRouter();
  const phone = useIsPhone();

  const [user, setUser] = useState<User | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [hiddenSubjects, setHiddenSubjects] = useState<Subject[]>([]);
  const [hideDay, setHideDay] = useState<Record<string, number[]>>(() => (typeof window === "undefined" ? {} : loadHideDay()));
  const [cells, setCells] = useState<Cells>({});
  const [moving, setMoving] = useState<OverdueItem | null>(null);
  const loadedRange = useRef({ from: "", to: "" });
  const [assigned, setAssigned] = useState<AssignedTicket[]>([]);
  const [gcal, setGcal] = useState<CalendarEvent[]>([]);
  const [day, setDay] = useState(today());
  const [loaded, setLoaded] = useState(false);
  const [sync, setSync] = useState<Sync>("saved");
  const [menu, setMenu] = useState(false);
  useDismiss(menu, useCallback(() => setMenu(false), []));
  const [manage, setManage] = useState(false);
  const [theme, setTheme] = useState<ThemeChoice>(() => (typeof window === "undefined" ? "auto" : getTheme()));
  const [seen, setSeen] = useState<"light" | "dark">(() => (typeof window === "undefined" ? "light" : effectiveTheme()));
  const chooseTheme = (t: ThemeChoice) => {
    applyTheme(t);
    setTheme(t);
    setSeen(effectiveTheme());
  };
  const [view, setView] = useState<"today" | "week">("today");
  const [notice, setNotice] = useState("");

  // Follow the device clock: when midnight passes, "today" moves on by itself.
  const lastToday = useRef(today());
  const [, setTick] = useState(0);
  useEffect(() => {
    const tick = () => {
      const t = today();
      if (t === lastToday.current) return;
      const prev = lastToday.current;
      lastToday.current = t;
      setDay((d) => (d === prev ? t : d));
      setTick((n) => n + 1);
    };
    const id = setInterval(tick, 30000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  const pending = useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; text: string }>());
  const dayRef = useRef(day);
  useEffect(() => {
    dayRef.current = day;
  }, [day]);

  const bail = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && e.status === 401) {
        token.clear();
        router.replace("/login");
        return true;
      }
      return false;
    },
    [router],
  );

  const load = useCallback(async () => {
    const ws = weekStart(dayRef.current);
    const from = [addDays(ws, -7), addDays(today(), -14)].sort()[0]; // also the last 14 days, for the Overdue list
    const to = addDays(ws, 14);
    try {
      const g = await api.grid(from, to);
      loadedRange.current = { from, to };
      setUser(g.user);
      setSubjects(g.subjects);
      setHiddenSubjects(g.hidden_subjects ?? []);
      setAssigned(g.assigned ?? []);
      setGcal(g.calendar ?? []);
      setCells((prev) => {
        const next: Cells = {};
        for (const [k, v] of Object.entries(prev)) {
          const d = k.split("|")[1];
          if (d < from || d > to || pending.current.has(k)) next[k] = v;
        }
        for (const e of g.entries) if (!pending.current.has(key(e.subject, e.date))) next[key(e.subject, e.date)] = e.text;
        return next;
      });
      setLoaded(true);
      if (pending.current.size === 0) setSync("saved");
    } catch (e) {
      if (!bail(e)) setSync("offline");
    }
  }, [bail]);

  // Load on start, when the week changes, every 20 seconds, and when you come back to the tab.
  const week = weekStart(day);
  useEffect(() => {
    if (!token.get()) {
      router.replace("/login");
      return;
    }
    load();
  }, [week, load, router]);
  useEffect(() => {
    const id = setInterval(load, 20000);
    const vis = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("online", load);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("online", load);
    };
  }, [load]);

  const retry = useRef<(sid: number, date: string, text: string) => void>(() => {});
  const flush = useCallback(
    async (sid: number, date: string, text: string) => {
      const k = key(sid, date);
      try {
        await api.saveCell(sid, date, text);
        const p = pending.current.get(k);
        if (p && p.text === text) pending.current.delete(k); // no newer edit came in
        setSync(pending.current.size ? "saving" : "saved");
      } catch (e) {
        if (bail(e)) return;
        setSync("offline");
        const p = pending.current.get(k);
        if (p) pending.current.set(k, { text: p.text, timer: setTimeout(() => retry.current(sid, date, p.text), 5000) }); // try again soon
      }
    },
    [bail],
  );
  useEffect(() => {
    retry.current = flush;
  }, [flush]);

  const setCell = useCallback(
    (sid: number, date: string, text: string) => {
      const k = key(sid, date);
      setCells((c) => ({ ...c, [k]: text }));
      const old = pending.current.get(k);
      if (old) clearTimeout(old.timer);
      pending.current.set(k, { text, timer: setTimeout(() => flush(sid, date, text), 600) });
      setSync("saving");
    },
    [flush],
  );

  // Tick a project ticket that was given to you. Everyone in the project sees it.
  async function toggleTicket(id: number) {
    const t = assigned.find((a) => a.id === id);
    if (!t) return;
    setAssigned((l) => l.map((a) => (a.id === id ? { ...a, done: !a.done } : a)));
    try {
      await api.updateTicket(id, { done: !t.done });
    } catch (e) {
      setAssigned((l) => l.map((a) => (a.id === id ? { ...a, done: t.done } : a)));
      if (!bail(e)) setSync("offline");
    }
  }

  // Move an unfinished task to another day (and subject, if dropped on another row).
  function moveTask(p: DragPayload, toSid: number, toDate: string) {
    if (p.sid === toSid && p.date === toDate) return;
    if (toDate < today()) return;
    const fromTasks = parseTasks(cells[key(p.sid, p.date)] ?? "");
    const idx = fromTasks[p.i] && fromTasks[p.i].text === p.text && !fromTasks[p.i].done ? p.i : fromTasks.findIndex((t) => t.text === p.text && !t.done);
    if (idx < 0) return;
    const [moved] = fromTasks.splice(idx, 1);
    const toTasks = parseTasks(cells[key(toSid, toDate)] ?? "");
    toTasks.push({ text: moved.text, done: false });
    setCell(p.sid, p.date, serializeTasks(fromTasks));
    setCell(toSid, toDate, serializeTasks(toTasks));
  }

  // The arrow beside a task or ticket: move it to the day picked.
  async function moveTo(it: OverdueItem, date: string) {
    setMoving(null);
    if (it.kind === "ticket") {
      setAssigned((l) => l.map((a) => (a.id === it.id ? { ...a, date } : a)));
      api.updateTicket(it.id, { date }).catch(() => load());
    } else {
      let target = cells[key(it.sid, date)] ?? "";
      // a day that is not loaded must be read first, or moving there would overwrite what it says
      if (!pending.current.has(key(it.sid, date)) && (date < loadedRange.current.from || date > loadedRange.current.to)) {
        try {
          const g = await api.grid(date, date);
          target = g.entries.find((e) => e.subject === it.sid)?.text ?? "";
        } catch (e) {
          if (!bail(e)) setSync("offline");
          return;
        }
      }
      const from = parseTasks(cells[key(it.sid, it.date)] ?? "");
      const i = from[it.i] && from[it.i].text === it.text && !from[it.i].done ? it.i : from.findIndex((t) => t.text === it.text && !t.done);
      if (i < 0) return;
      from.splice(i, 1);
      setCell(it.sid, it.date, serializeTasks(from));
      setCell(it.sid, date, serializeTasks([...parseTasks(target), { text: it.text, done: false }]));
    }
    setNotice(`Moved to ${longDay(date)}.`);
  }

  // Don't lose the last few letters if someone closes the tab right after typing.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (pending.current.size) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  async function addSubject(name: string) {
    try {
      const s = await api.addSubject(name);
      setSubjects((l) => [...l, s]);
    } catch (e) {
      if (!bail(e)) setSync("offline");
    }
  }
  async function renameSubject(id: number, name: string) {
    const clean = name.trim();
    const cur = subjects.find((s) => s.id === id);
    if (!clean || !cur || cur.name === clean) return;
    setSubjects((l) => l.map((s) => (s.id === id ? { ...s, name: clean } : s)));
    try {
      await api.renameSubject(id, clean);
    } catch (e) {
      if (!bail(e)) setSync("offline");
    }
  }
  async function removeSubject(s: Subject) {
    if (!(await ask(`Remove "${s.name}"?\n\nIf it is empty it is deleted. If something is written in it, it is only hidden and nothing is lost. You can show it again from "Hidden subjects".`))) return;
    try {
      const r = await api.deleteSubject(s.id);
      setSubjects((l) => l.filter((x) => x.id !== s.id));
      if (r.result === "hidden") {
        setHiddenSubjects((l) => [...l, s]);
        setNotice(`Hidden "${s.name}". Everything in it is kept. Bring it back from "Hidden subjects".`);
      } else setNotice(`Deleted "${s.name}".`);
    } catch (e) {
      if (!bail(e)) setSync("offline");
    }
  }
  async function purgeSubject(s: Subject) {
    if (!(await ask(`Delete "${s.name}" for good?\n\nEverything written in it will be erased, on every day. This is permanent and cannot be undone.`))) return;
    try {
      await api.deleteSubject(s.id, true);
      setHiddenSubjects((l) => l.filter((x) => x.id !== s.id));
      setNotice(`Deleted "${s.name}" for good.`);
    } catch (e) {
      if (!bail(e)) setSync("offline");
    }
  }
  async function restoreSubject(id: number) {
    try {
      const back = await api.restoreSubject(id);
      setHiddenSubjects((l) => l.filter((x) => x.id !== id));
      setSubjects((l) => [...l, back].sort((a, b) => a.position - b.position));
      load(); // bring its notes back too
    } catch (e) {
      if (!bail(e)) setSync("offline");
    }
  }

  // Overdue: unfinished tasks from earlier days. Move them to today, or tick them done. Nothing moves by itself.
  function rollOver(items: OverdueItem[]) {
    const t0 = today();
    const changes = planRollover(cells, items, t0);
    for (const [k, v] of Object.entries(changes)) {
      const [sid, date] = k.split("|");
      setCell(Number(sid), date, v);
    }
    for (const it of items) {
      if (it.kind !== "ticket") continue;
      setAssigned((l) => l.map((a) => (a.id === it.id ? { ...a, date: t0 } : a)));
      api.updateTicket(it.id, { date: t0 }).catch(() => load());
    }
  }
  function finishOverdue(it: OverdueItem) {
    if (it.kind === "ticket") return toggleTicket(it.id);
    const k = key(it.sid, it.date);
    setCell(it.sid, it.date, completeTask(cells[k] ?? "", it.i));
  }

  // Save the order the person dragged the subjects into. Subjects hidden for the day keep their own place.
  function reorderSubjects(visibleOrder: number[]) {
    const full = subjects.map((x) => x.id);
    const visible = new Set(visibleOrder);
    let k = 0;
    const merged = full.map((id) => (visible.has(id) ? visibleOrder[k++] : id));
    const byId = new Map(subjects.map((x) => [x.id, x]));
    setSubjects(merged.map((id) => byId.get(id)!));
    api.reorderSubjects(merged).catch((e) => {
      if (!bail(e)) setSync("offline");
      load();
    });
  }
  const writeHideDay = (next: Record<string, number[]>) => {
    setHideDay(next);
    try {
      localStorage.setItem(HIDE_DAY_KEY, JSON.stringify(next));
    } catch {}
  };
  const hideForDay = (id: number) => writeHideDay({ ...hideDay, [day]: [...(hideDay[day] ?? []), id] });
  const showForDay = (id: number) => writeHideDay({ ...hideDay, [day]: (hideDay[day] ?? []).filter((x) => x !== id) });

  async function logout() {
    try {
      await api.logout();
    } catch {}
    token.clear();
    router.replace("/");
  }
  async function deleteAccount() {
    if (!(await ask("Delete your account and all your data forever? This cannot be undone."))) return;
    try {
      await api.deleteAccount();
      token.clear();
      router.replace("/");
    } catch (e) {
      if (!bail(e)) setNotice("Could not delete the account. Please try again.");
    }
  }

  const days = phone ? weekDays(day) : view === "week" ? Array.from({ length: 7 }, (_, i) => addDays(day, i)) : [day];
  const step = phone || view === "today" ? 1 : 7;
  const dayMode = !phone && view === "today";
  const hiddenIdsToday = new Set(hideDay[day] ?? []);
  const shownSubjects = dayMode ? subjects.filter((x) => !hiddenIdsToday.has(x.id)) : subjects;
  const hiddenToday = dayMode ? subjects.filter((x) => hiddenIdsToday.has(x.id)) : [];
  const dateNav = (
    <DateNav
      day={day}
      setDay={setDay}
      step={step}
      showToday={phone || view === "today" ? day !== today() : days[0] !== today()}
      label={phone ? longDay(day) : view === "today" ? `${weekdayShort(day)}, ${dayNum(day)} ${monthShort(day)}` : rangeLabel(days)}
    />
  );

  if (!loaded) return <div className="loading">{tr("Loading your planner…")}</div>;

  return (
    <div className={`app ${!phone && view === "today" ? "narrow" : ""}`}>
      <header className="bar">
        <span className="logo">
          <LogoMark />
          {tr("Lodal")}
        </span>
        <AppTabs />
        <span className="grow" />
        {sync === "offline" && (
          <span className="sync offline" role="status">
            {tr("Offline, will retry")}
          </span>
        )}
        <LanguageSwitch />
      <NotificationBell />
        <button
          className="iconBtn themeBtn"
          aria-label={seen === "dark" ? tr("Switch to light mode") : tr("Switch to dark mode")}
          title={seen === "dark" ? tr("Light mode") : tr("Dark mode")}
          onClick={() => chooseTheme(seen === "dark" ? "light" : "dark")}
        >
          <Icon name={seen === "dark" ? "sun" : "moon"} size={20} />
        </button>
        <div className="menuWrap">
          <button className="iconBtn" aria-label={tr("Account")} aria-expanded={menu} onClick={() => setMenu((m) => !m)}><Icon name="more" size={20} /></button>
          {menu && (
            <div className="menu" role="menu">
              <div className="menuInfo">
                {user?.email}
                <small>{user?.is_pro ? tr("Pro, no ads") : tr("Free plan")}</small>
              </div>
              <div className="themeRow" role="group" aria-label={tr("Appearance")}>
                {(["light", "dark", "auto"] as const).map((t) => (
                  <button key={t} aria-pressed={theme === t} onClick={() => chooseTheme(t)}>
                    {t === "light" ? tr("Light") : t === "dark" ? tr("Dark") : tr("Auto")}
                  </button>
                ))}
              </div>
              {user?.is_pro ? (
                <button
                  role="menuitem"
                  onClick={async () => {
                    try {
                      window.location.href = (await api.portal()).url;
                    } catch (e) {
                      setNotice(e instanceof Error ? e.message : "");
                    }
                  }}
                >
                  {tr("Manage subscription")}
                </button>
              ) : null}
              <button role="menuitem" onClick={() => router.push("/app/calendar")}>
                {tr("Google Calendar")}
              </button>
              <button role="menuitem" onClick={() => router.push("/app/drive")}>
                {tr("Google Drive")}
              </button>
              <button role="menuitem" onClick={() => router.push("/app/connect")}>
                {tr("Browser extension")}
              </button>
              <InstallApp onDone={() => setMenu(false)} />
<a role="menuitem" className="menuLink" href={CONTRIBUTE_URL} target="_blank" rel="noreferrer">
                {tr("Contribute ♥")}
              </a>
              <button role="menuitem" onClick={logout}>
                {tr("Sign out")}
              </button>
              <button role="menuitem" className="danger" onClick={deleteAccount}>
                {tr("Delete my account")}
              </button>
            </div>
          )}
        </div>
      </header>

      <PlannerTabs on="tasks" />

      {(phone || view === "week") && <div className="dateBar">{dateNav}</div>}

      {notice && (
        <div className="notice" role="status">
          {notice}
          <button className="iconBtn" aria-label={tr("Dismiss")} title={tr("Dismiss")} onClick={() => setNotice("")}><Icon name="x" /></button>
        </div>
      )}

      {!phone && view === "today" && <Hero day={day} subjects={shownSubjects} cells={cells} assigned={assigned} nav={dateNav} />}

      {day === today() && (phone || view === "today") && (
        <OverdueCard
          items={findOverdue(cells, assigned, today())}
          subjectName={(sid) => subjects.find((x) => x.id === sid)?.name ?? "Subject"}
          onMove={(it) => rollOver([it])}
          onDone={finishOverdue}
          onMoveAll={() => rollOver(findOverdue(cells, assigned, today()))}
        />
      )}

      {phone ? (
        <DayView
          onMove={setMoving}
          hiddenSubjects={hiddenSubjects}
          restoreSubject={restoreSubject}
          purgeSubject={purgeSubject}
          reorderSubjects={reorderSubjects}
          assigned={assigned}
          gcal={gcal}
          toggleTicket={toggleTicket}
          day={day}
          setDay={setDay}
          subjects={subjects}
          cells={cells}
          setCell={setCell}
          manage={manage}
          setManage={setManage}
          addSubject={addSubject}
          renameSubject={renameSubject}
          removeSubject={removeSubject}
        />
      ) : (
        <WeekGrid
          hiddenSubjects={hiddenSubjects}
          restoreSubject={restoreSubject}
          purgeSubject={purgeSubject}
          reorderSubjects={reorderSubjects}
          assigned={assigned}
          gcal={gcal}
          toggleTicket={toggleTicket}
          moveTask={moveTask}
          view={view}
          setView={(v) => {
            setView(v);
            if (v === "today") setDay(today());
          }}
          days={days}
          subjects={shownSubjects}
          hideForDay={dayMode ? hideForDay : undefined}
          showForDay={showForDay}
          hiddenToday={hiddenToday}
          dayIsToday={day === today()}
          cells={cells}
          setCell={setCell}
          addSubject={addSubject}
          renameSubject={renameSubject}
          removeSubject={removeSubject}
        />
      )}
      {moving && <MoveDialog item={moving} onPick={moveTo} onClose={() => setMoving(null)} />}
    </div>
  );
}

type SubjectActions = {
  assigned: AssignedTicket[];
  gcal: CalendarEvent[];
  toggleTicket: (id: number) => void;
  subjects: Subject[];
  cells: Cells;
  setCell: (sid: number, date: string, text: string) => void;
  addSubject: (name: string) => void;
  renameSubject: (id: number, name: string) => void;
  removeSubject: (s: Subject) => void;
  hiddenSubjects: Subject[];
  restoreSubject: (id: number) => void;
  purgeSubject: (s: Subject) => void;
  reorderSubjects: (ids: number[]) => void;
};

function AddSubject({ onAdd }: { onAdd: (name: string) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  if (!open)
    return (
      <button className="btn ico addSubject" onClick={() => setOpen(true)} aria-label={tr("Add subject")} title={tr("Add subject")}><Icon name="plus" size={20} /></button>
    );
  return (
    <form
      className="addForm"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onAdd(name.trim());
        setName("");
        setOpen(false);
      }}
    >
      <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={tr("Subject name, e.g. Family")} aria-label={tr("Subject name")} maxLength={120} />
      <button className="btn primary ico" aria-label={tr("Add")} title={tr("Add")}><Icon name="check" /></button>
      <button type="button" className="btn ico" onClick={() => setOpen(false)} aria-label={tr("Cancel")} title={tr("Cancel")}><Icon name="x" /></button>
    </form>
  );
}

function SubjectName({ s, rename }: { s: Subject; rename: (id: number, n: string) => void }) {
  const [v, setV] = useState(s.name);
  return (
    <AutoTextarea
      className="subjName"
      value={v}
      aria-label={tr("Subject name")}
      onChange={(e) => setV(e.target.value.replace(/\n/g, " "))}
      onBlur={() => (v.trim() ? rename(s.id, v) : setV(s.name))}
      onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), e.currentTarget.blur())}
    />
  );
}

const subjColor = (i: number) => `hsl(${(i * 57 + 165) % 360} 52% 56%)`;

function WeekGrid({ days, view, setView, moveTask, assigned, gcal, toggleTicket, hiddenSubjects, restoreSubject, purgeSubject, reorderSubjects, hideForDay, showForDay, hiddenToday, dayIsToday, subjects, cells, setCell, addSubject, renameSubject, removeSubject }: SubjectActions & { hideForDay?: (id: number) => void; showForDay: (id: number) => void; hiddenToday: Subject[]; dayIsToday: boolean; days: string[]; view: "today" | "week"; setView: (v: "today" | "week") => void; moveTask: (p: DragPayload, toSid: number, toDate: string) => void }) {
  const t = today();
  const dnd = useSubjectDnd(subjects.map((x) => x.id), reorderSubjects);
  return (
    <main className={`gridWrap ${view === "today" ? "oneDay" : ""}`}>
      <div className="gridTools">
        <AddSubjectButton onAdd={addSubject} />
        <HiddenButton
          groups={[
            ...(hideForDay ? [{ label: dayIsToday ? tr("Hidden for today") : tr("Hidden for this day"), items: hiddenToday, onRestore: showForDay }] : []),
            { label: tr("Hidden subjects"), items: hiddenSubjects, onRestore: restoreSubject, onDelete: (it) => purgeSubject(it as Subject) },
          ]}
        />
        <ViewToggle expanded={view === "week"} onClick={() => setView(view === "today" ? "week" : "today")} />
      </div>
      <div className="weekGrid" style={{ "--n": days.length } as React.CSSProperties}>
        <div />
        {days.map((d) => (
          <div key={d} className={`gHead ${d === t ? "isToday" : ""} ${view === "week" ? "wk" : ""}`}>
            {view === "week" ? (
              <>
                <b className="wd">{weekdayShort(d)}</b>
                <span className="dn">{dayNum(d)}</span>
              </>
            ) : (
              <>
                <b>{d === t ? tr("Today") : d === addDays(t, 1) ? tr("Tomorrow") : d === addDays(t, -1) ? tr("Yesterday") : weekdayShort(d)}</b>
                <span>
                  {dayNum(d)} {monthShort(d)}
                </span>
              </>
            )}
          </div>
        ))}
        {subjects.map((s, i) => (
          <div key={s.id} {...dnd.row(s.id)} style={{ display: "contents", "--sc": subjColor(i) } as React.CSSProperties}>
            <div className={`gSubj ${dnd.cls(s.id)}`}>
              <button className="subjGrip" aria-label={`Move ${s.name}. Drag it, or press the up or down arrow key.`} title={tr("Drag to reorder")} {...dnd.handle(s.id)}>
                ⋮⋮
              </button>
              <i className="swatch" />
              <SubjectName key={s.name} s={s} rename={renameSubject} />
              {hideForDay && (
                <button className="x hideBtn" aria-label={dayIsToday ? `Hide ${s.name} for today` : `Hide ${s.name} for this day`} title={dayIsToday ? tr("Hide for today") : tr("Hide for this day")} onClick={() => hideForDay(s.id)}>
                  <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 3l14 14M8.4 5.2A8 8 0 0 1 10 5c4 0 6.500 3.200 7.500 5a12 12 0 0 1-2.300 2.900M6.100 6.600A12 12 0 0 0 2.500 10c1 1.800 3.500 5 7.500 5 1.200 0 2.200-.3 3.100-.7M8.300 8.300a2 2 0 0 0 2.800 2.800" />
                  </svg>
                </button>
              )}
              <button className="x" aria-label={`Delete ${s.name}`} title={tr("Delete")} onClick={() => removeSubject(s)}><Icon name="x" size={16} /></button>
            </div>
            {days.map((d) => (
              <Cell key={d} today={d === t} past={d < t} drag={view === "week" ? { sid: s.id, date: d } : undefined} onDropTask={(p) => moveTask(p, s.id, d)} label={`${s.name}, ${weekdayShort(d)} ${dayNum(d)}`} value={cells[key(s.id, d)] ?? ""} onChange={(v) => setCell(s.id, d, v)} />
            ))}
          </div>
        ))}
        {projectRows(assigned, days).map(([pid, pname]) => (
          <div key={`p${pid}`} style={{ display: "contents" }}>
            <div className="gSubj proj">
              <Link href={`/app/projects/${pid}`} className="projLink" title={tr("Open project")}>
                <PeopleIcon />
                {pname}
              </Link>
            </div>
            {days.map((d) => (
              <ProjectCell key={d} isToday={d === t} tickets={assigned.filter((a) => a.project === pid && a.date === d)} toggle={toggleTicket} />
            ))}
          </div>
        ))}
        {days.some((d) => gcal.some((e) => e.date === d)) && (
          <div style={{ display: "contents" }}>
            <div className="gSubj proj">
              <span className="projLink gcalName">
                <CalendarSmall />
                {tr("Google Calendar")}
              </span>
            </div>
            {days.map((d) => (
              <div key={d} className={`gCell projCell ${d === t ? "isToday" : ""}`}>
                <GcalList events={gcal.filter((e) => e.date === d)} />
              </div>
            ))}
          </div>
        )}
      </div>
      {subjects.length === 0 && assigned.length === 0 && hiddenToday.length === 0 && <p className="empty">{tr("Press the + button above to add your first subject, for example “Work” or “Family”.")}</p>}
    </main>
  );
}

/** The device's own clock, ticking every second. */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function projectRows(assigned: AssignedTicket[], days: string[]): [number, string][] {
  const m = new Map<number, string>();
  for (const a of assigned) if (days.includes(a.date)) m.set(a.project, a.project_name);
  return [...m.entries()];
}

function PeopleIcon() {
  return (
    <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true">
      <circle cx="7.5" cy="7" r="3" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <path d="M2 16c.6-2.8 2.6-4.2 5.5-4.2S12.400 13.200 13 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="14" cy="7.800" r="2.300" fill="none" stroke="currentColor" strokeWidth="1.600" />
      <path d="M14.500 11.800c2 .2 3.200 1.500 3.600 3.700" fill="none" stroke="currentColor" strokeWidth="1.600" strokeLinecap="round" />
    </svg>
  );
}

function ProjectTickets({ tickets, toggle, onMove }: { tickets: AssignedTicket[]; toggle: (id: number) => void; onMove?: (a: AssignedTicket) => void }) {
  return (
    <div className="tasks projTasks">
      {tickets.map((a) => (
        <div key={a.id} className={`pTicket ${a.done ? "done" : ""}`}>
          <button
            type="button"
            role="checkbox"
            aria-checked={a.done}
            aria-label={a.done ? tr("Mark as not done") : tr("Mark as done")}
            className="tick"
            onClick={() => toggle(a.id)}
          >
            <span>
              {a.done && (
                <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                  <path d="M3.5 8.5l3 3 6-6.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </span>
          </button>
          <span className="pTitle">{a.title}</span>
          {onMove && !a.done && (
            <button type="button" className="taskMove" onClick={() => onMove(a)} aria-label={`Move "${a.title}" to another day`} title={tr("Move to another day")}>
              <Icon name="right" size={16} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

function CalendarSmall() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="5" width="16" height="15" rx="3" />
      <path d="M4 10h16M8 3v4M16 3v4" />
    </svg>
  );
}

/** Events from the person's Lodal calendar in Google. Read only: they are changed in Google Calendar. */
function GcalList({ events }: { events: CalendarEvent[] }) {
  const [gone, setGone] = useState<string[]>([]);
  async function remove(id: string) {
    setGone((g) => [...g, id]); // gone at once, Google is told in the background
    try {
      await api.deleteCalendarEvent(id);
    } catch {
      setGone((g) => g.filter((x) => x !== id));
    }
  }
  return (
    <div className="tasks projTasks gcalList">
      {events
        .filter((e) => !gone.includes(e.id))
        .map((e) => {
          const body = (
            <>
              {e.time && <b>{e.time}</b>} <span>{e.title}</span>
            </>
          );
          return e.link ? (
            <div key={e.id} className="gcalRow">
              <a className="gcalItem" href={e.link} target="_blank" rel="noreferrer" title={tr("Open the Google Meet call")}>
                {body}
              </a>
              <button type="button" className="gcalX" aria-label={tr("Remove this call")} title={tr("Remove this call")} onClick={() => remove(e.id)}><Icon name="x" size={14} /></button>
            </div>
          ) : (
            <div key={e.id} className="gcalItem">
              {body}
            </div>
          );
        })}
    </div>
  );
}

function ProjectCell({ tickets, isToday, toggle }: { tickets: AssignedTicket[]; isToday: boolean; toggle: (id: number) => void }) {
  return (
    <div className={`gCell projCell ${isToday ? "isToday" : ""}`}>
      <ProjectTickets tickets={tickets} toggle={toggle} />
    </div>
  );
}

function Hero({ day, subjects, cells, assigned, nav }: { day: string; subjects: Subject[]; cells: Cells; assigned: AssignedTicket[]; nav: React.ReactNode }) {
  const now = useNow();
  const isToday = day === toISO(now);
  const h = now.getHours();
  const greet = tr(h < 5 ? "Still up?" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening");
  let total = 0;
  let done = 0;
  for (const s of subjects) {
    const c = countTasks(cells[key(s.id, day)] ?? "");
    total += c.total;
    done += c.done;
  }
  for (const a of assigned) {
    if (a.date !== day) continue;
    total += 1;
    if (a.done) done += 1;
  }
  const clock = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const pct = total ? Math.round((done / total) * 100) : 0;
  const R = 46;
  const C = 2 * Math.PI * R;
  let line = "";
  if (subjects.length === 0) line = tr("Add a subject below to begin.");
  else if (total === 0) line = tr(isToday ? "A clear page. What is the one thing that matters today?" : "Nothing planned yet.");
  else if (done === total) line = tr("Everything is done. Well played.");
  return (
    <section className="hero2">
      <div className="heroText">
        <div className="greetRow">
          <h1>{isToday ? greet : tr("Plan ahead")}</h1>
          {isToday && <time className="heroClock">{clock}</time>}
        </div>
        {line && <p className="heroLine">{line}</p>}
        {nav}
      </div>
      {total > 0 && (
        <div className="ringBox" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label={tr("Tasks done")}>
          <svg viewBox="0 0 110 110" width="84" height="84" aria-hidden="true">
            <circle cx="55" cy="55" r={R} fill="none" stroke="var(--line)" strokeWidth="11" />
            <circle
              className="ringFill"
              cx="55"
              cy="55"
              r={R}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="11"
              strokeLinecap="round"
              strokeDasharray={C}
              strokeDashoffset={C * (1 - done / total)}
              transform="rotate(-90 55 55)"
            />
          </svg>
          <span className="ringNum">{pct}%</span>
          <p className="ringCap">
            {done} {tr("of")} {total} {tr("done")}
          </p>
        </div>
      )}
    </section>
  );
}

function Cell({ value, onChange, label, today: isToday, past, drag, onDropTask }: { value: string; onChange: (v: string) => void; label: string; today: boolean; past: boolean; drag?: { sid: number; date: string }; onDropTask: (p: DragPayload) => void }) {
  const [over, setOver] = useState(false);
  const canDrop = !!drag && !past;
  return (
    <div
      className={`gCell ${isToday ? "isToday" : ""} ${past ? "isPast" : ""} ${over ? "dropOver" : ""}`}
      onDragOver={(e) => {
        if (!canDrop || !e.dataTransfer.types.includes(TASK_MIME)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        if (!over) setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        setOver(false);
        if (!canDrop) return;
        const raw = e.dataTransfer.getData(TASK_MIME);
        if (!raw) return;
        e.preventDefault();
        try {
          onDropTask(JSON.parse(raw) as DragPayload);
        } catch {}
      }}
    >
      <TaskList value={value} onChange={onChange} label={label} readOnly={past} drag={drag} />
    </div>
  );
}

/** Press and hold for just over half a second: calls `fire`. Moving the finger (scrolling) or lifting cancels it. */
function holdToRemove(fire: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => clearTimeout(timer);
  return {
    onPointerDown: () => { stop(); timer = setTimeout(fire, 600); },
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
    onPointerMove: (e: React.PointerEvent) => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 3) stop(); },
  };
}

function DayView({
  day,
  setDay,
  manage,
  setManage,
  subjects,
  cells,
  setCell,
  assigned,
  gcal,
  toggleTicket,
  hiddenSubjects,
  restoreSubject,
  purgeSubject,
  reorderSubjects,
  addSubject,
  renameSubject,
  removeSubject,
  onMove,
}: SubjectActions & { day: string; setDay: (d: string) => void; manage: boolean; setManage: (b: boolean) => void; onMove: (item: OverdueItem) => void }) {
  const t = today();
  const days = weekDays(day);
  return (
    <main className="dayWrap">
      <div className="strip" role="tablist" aria-label={tr("Days of this week")}>
        {days.map((d) => {
          const has = subjects.some((s) => (cells[key(s.id, d)] ?? "").trim());
          return (
            <button key={d} role="tab" aria-selected={d === day} className={`chip ${d === t ? "isToday" : ""}`} onClick={() => setDay(d)}>
              <small>{weekdayLetter(d)}</small>
              <b>{dayNum(d)}</b>
              <i className={has ? "dot" : "dot off"} />
            </button>
          );
        })}
      </div>

      {subjects.map((s) => (
        <section key={s.id} className="card">
          <h3 className="holdName" onContextMenu={(e) => e.preventDefault()} {...holdToRemove(() => removeSubject(s))}>{s.name}</h3>
          <TaskList value={cells[key(s.id, day)] ?? ""} onChange={(v) => setCell(s.id, day, v)} label={`${s.name}, ${longDay(day)}`} readOnly={day < t} onMove={(i, text) => onMove({ kind: "task", sid: s.id, date: day, i, text })} />
        </section>
      ))}
      {projectRows(assigned, [day]).map(([pid, pname]) => (
        <section key={`p${pid}`} className="card projCard2">
          <h3>
            <Link href={`/app/projects/${pid}`} className="projLink">
              <PeopleIcon />
              {pname}
            </Link>
          </h3>
          <ProjectTickets tickets={assigned.filter((a) => a.project === pid && a.date === day)} toggle={toggleTicket} onMove={(a) => onMove({ kind: "ticket", id: a.id, project: a.project_name, date: a.date, text: a.title })} />
        </section>
      ))}
      {gcal.some((e) => e.date === day) && (
        <section className="card projCard2">
          <h3>
            <span className="projLink gcalName">
              <CalendarSmall />
              {tr("Google Calendar")}
            </span>
          </h3>
          <GcalList events={gcal.filter((e) => e.date === day)} />
        </section>
      )}
      {subjects.length === 0 && assigned.length === 0 && <p className="empty">{tr("Add your first subject to begin, for example “Work” or “Family”.")}</p>}

      <button className="fab" onClick={() => setManage(true)} aria-label={tr("Edit subjects")} title={tr("Edit subjects")}><Icon name="plus" size={26} /></button>
      {manage && (
        <div className="overlay sheetOverlay" onClick={() => setManage(false)}>
          <div className="moveSheet manageSheet" role="dialog" aria-modal="true" aria-label={tr("Edit subjects")} onClick={(e) => e.stopPropagation()}>
            <div className="moveHead">
              <h2>{tr("Edit subjects")}</h2>
              <button className="iconBtn" aria-label={tr("Close")} title={tr("Close")} onClick={() => setManage(false)}><Icon name="x" /></button>
            </div>
            <AddSubject onAdd={addSubject} />
            {subjects.map((s, i) => (
              <div key={s.id} className="manageRow">
                <button className="x show" aria-label={`Move ${s.name} up`} disabled={i === 0} onClick={() => reorderSubjects(swap(subjects.map((x) => x.id), i, i - 1))}><Icon name="up" size={16} /></button>
                <button className="x show" aria-label={`Move ${s.name} down`} disabled={i === subjects.length - 1} onClick={() => reorderSubjects(swap(subjects.map((x) => x.id), i, i + 1))}><Icon name="down" size={16} /></button>
                <SubjectName key={s.name} s={s} rename={renameSubject} />
                <button className="x show" aria-label={`Delete ${s.name}`} title={tr("Delete")} onClick={() => removeSubject(s)}><Icon name="trash" size={16} /></button>
              </div>
            ))}
            <HiddenList label="Hidden subjects" items={hiddenSubjects} onRestore={restoreSubject} onDelete={(it) => purgeSubject(it as Subject)} />
            <p className="holdTip">{tr("Tip: press and hold a subject name to remove it.")}</p>
          </div>
        </div>
      )}
    </main>
  );
}
