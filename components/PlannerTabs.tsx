import Link from "next/link";

/** The parts of My planner: the day's tasks, notes, and drawing boards. */
export default function PlannerTabs({ on }: { on: "tasks" | "notes" | "boards" }) {
  return (
    <nav className="plannerTabs" aria-label="My planner">
      <Link href="/app" aria-current={on === "tasks" ? "page" : undefined}>
        Tasks
      </Link>
      <Link href="/app/notes" aria-current={on === "notes" ? "page" : undefined}>
        Notes
      </Link>
      <Link href="/app/boards" aria-current={on === "boards" ? "page" : undefined}>
        Boards
      </Link>
    </nav>
  );
}
