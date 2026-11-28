"use client";
import { useEffect, useState } from "react";
import { addDays, longDay, today } from "@/lib/dates";
import type { OverdueItem } from "@/lib/overdue";
import Icon from "./Icon";

/** Pick the day a task moves to: the next few days, or any date. */
export default function MoveDialog({ item, onPick, onClose }: { item: OverdueItem; onPick: (item: OverdueItem, date: string) => void; onClose: () => void }) {
  const [other, setOther] = useState("");
  const t = today();
  const days = Array.from({ length: 4 }, (_, i) => addDays(t, i)).filter((d) => d !== item.date);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [onClose]);

  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog moveDialog" role="dialog" aria-modal="true" aria-label="Move to another day" onClick={(e) => e.stopPropagation()}>
        <div className="dialogHead">
          <h2>Move to…</h2>
          <button className="iconBtn" aria-label="Close" title="Close" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        <p className="moveWhat">{item.text}</p>
        {days.map((d) => (
          <button key={d} className="btn" onClick={() => onPick(item, d)}>
            {longDay(d)}
          </button>
        ))}
        <form
          className="moveOther"
          onSubmit={(e) => {
            e.preventDefault();
            if (other >= t) onPick(item, other);
          }}
        >
          <input type="date" value={other} min={t} onChange={(e) => setOther(e.target.value)} aria-label="Another date" required />
          <button className="btn primary ico" aria-label="Move to this date" title="Move to this date">
            <Icon name="check" />
          </button>
        </form>
      </div>
    </div>
  );
}
