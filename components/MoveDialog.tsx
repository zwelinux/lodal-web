"use client";
import { useEffect, useState } from "react";
import { addDays, dayNum, fromISO, longDay, monthShort, toISO, today, weekdayShort } from "@/lib/dates";
import type { OverdueItem } from "@/lib/overdue";
import Icon from "./Icon";
import { tr } from "@/lib/i18n";

const firstOfMonth = (iso: string) => iso.slice(0, 8) + "01";

/** Pick the day a task moves to: three quick choices, or any day on the calendar. One tap moves it. */
export default function MoveDialog({ item, onPick, onClose }: { item: OverdueItem; onPick: (item: OverdueItem, date: string) => void; onClose: () => void }) {
  const t = today();
  const [month, setMonth] = useState(firstOfMonth(item.date > t ? item.date : t));
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [onClose]);

  const quick = [
    { label: tr("Today"), date: t },
    { label: tr("Tomorrow"), date: addDays(t, 1) },
    { label: tr("In a week"), date: addDays(t, 7) },
  ];
  const first = fromISO(month);
  const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const blanks = (first.getDay() + 6) % 7;
  const shift = (n: number) => setMonth(toISO(new Date(first.getFullYear(), first.getMonth() + n, 1)));

  return (
    <div className="overlay sheetOverlay" onClick={onClose}>
      <div className="moveSheet" role="dialog" aria-modal="true" aria-label={tr("Move to another day")} onClick={(e) => e.stopPropagation()}>
        <div className="moveHead">
          <div>
            <h2>{tr("Move to")}</h2>
            <p>{item.text}</p>
          </div>
          <button className="iconBtn" aria-label={tr("Close")} title={tr("Close")} onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        <div className="moveQuick">
          {quick.map((q) => (
            <button key={q.label} disabled={q.date === item.date} onClick={() => onPick(item, q.date)}>
              <b>{q.label}</b>
              <small>
                {weekdayShort(q.date)} {dayNum(q.date)} {monthShort(q.date)}
              </small>
            </button>
          ))}
        </div>
        <div className="moveMonth">
          <button className="iconBtn" onClick={() => shift(-1)} disabled={month <= t} aria-label={tr("Previous month")} title={tr("Previous month")}>
            <Icon name="left" />
          </button>
          <b>{first.toLocaleDateString("en", { month: "long", year: "numeric" })}</b>
          <button className="iconBtn" onClick={() => shift(1)} aria-label={tr("Next month")} title={tr("Next month")}>
            <Icon name="right" />
          </button>
        </div>
        <div className="moveGrid">
          {["M", "T", "W", "T", "F", "S", "S"].map((w, i) => (
            <span key={`w${i}`} aria-hidden="true">
              {w}
            </span>
          ))}
          {Array.from({ length: blanks }, (_, i) => (
            <i key={`b${i}`} />
          ))}
          {Array.from({ length: count }, (_, i) => {
            const d = addDays(month, i);
            return (
              <button key={d} className={`${d === t ? "today" : ""} ${d === item.date ? "from" : ""}`} disabled={d < t || d === item.date} onClick={() => onPick(item, d)} aria-label={longDay(d)}>
                {i + 1}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
