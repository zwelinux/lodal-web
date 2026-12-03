import Link from "next/link";
import { tr } from "@/lib/i18n";

/** The parts of My planner: the day's tasks, notes, and drawing boards. */
export default function PlannerTabs({ on }: { on: "tasks" | "notes" | "boards" }) {
  return (
    <nav className="plannerTabs" aria-label={tr("My planner")}>
      <Link href="/app" aria-current={on === "tasks" ? "page" : undefined}>
        {tr("Tasks")}
      </Link>
      <Link href="/app/notes" aria-current={on === "notes" ? "page" : undefined}>
        {tr("Notes")}
      </Link>
      <Link href="/app/boards" aria-current={on === "boards" ? "page" : undefined}>
        {tr("Boards")}
      </Link>
    </nav>
  );
}
