"use client";
import { addDays, today } from "@/lib/dates";
import DatePicker from "./DatePicker";
import Icon from "./Icon";
import { tr } from "@/lib/i18n";

export default function DateNav({ day, setDay, step, label, showToday }: { day: string; setDay: (d: string) => void; step: number; label: string; showToday: boolean }) {
  return (
    <div className="dateNav">
      <button className="iconBtn" aria-label={tr("Previous")} title={tr("Previous")} onClick={() => setDay(addDays(day, -step))}><Icon name="left" size={22} /></button>
      <DatePicker value={day} onChange={setDay} label={label} />
      <button className="iconBtn" aria-label={tr("Next")} title={tr("Next")} onClick={() => setDay(addDays(day, step))}><Icon name="right" size={22} /></button>
      {showToday && (
        <button className="btn ico todayBtn" onClick={() => setDay(today())} aria-label={tr("Back to today")} title={tr("Back to today")}><Icon name="today" /></button>
      )}
    </div>
  );
}
