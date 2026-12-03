import { getLang, tr } from "./i18n";

/** "3 min ago", "2 h ago", or a date once it is older than a day. */
export function ago(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  const my = getLang() === "my";
  if (mins < 2) return tr("just now");
  if (mins < 60) return my ? `${mins} မိနစ်က` : `${mins} min ago`;
  if (mins < 60 * 24) return my ? `${Math.round(mins / 60)} နာရီက` : `${Math.round(mins / 60)} h ago`;
  return new Date(iso).toLocaleDateString(my ? "my" : [], { day: "numeric", month: "short", year: "numeric" });
}
