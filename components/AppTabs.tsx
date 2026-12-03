"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { tr } from "@/lib/i18n";

const svg = { viewBox: "0 0 24 24", width: 24, height: 24, fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

const ICONS = {
  planner: (
    <svg {...svg}>
      <rect x="4" y="5" width="16" height="15" rx="3" />
      <path d="M4 10h16M8 3v4M16 3v4" />
    </svg>
  ),
  projects: (
    <svg {...svg}>
      <rect x="4" y="4" width="7" height="7" rx="2" />
      <rect x="13" y="4" width="7" height="7" rx="2" />
      <rect x="4" y="13" width="7" height="7" rx="2" />
      <rect x="13" y="13" width="7" height="7" rx="2" />
    </svg>
  ),
  pulse: (
    <svg {...svg}>
      <path d="M3 12h4l2.5-6 4 12 2.5-6H21" />
    </svg>
  ),
};

/** The three main places (notes live inside My planner). Plain links with an underline on a computer; a thumb-friendly bar along the bottom on a phone. */
export default function AppTabs() {
  const path = usePathname();
  const inProjects = path.startsWith("/app/projects");
  const inPulse = path.startsWith("/app/pulse");
  const elsewhere = path.startsWith("/app/connect") || path.startsWith("/app/drive") || path.startsWith("/app/calendar"); // a settings-style page: none of the three
  const tabs = [
    { href: "/app", label: tr("My planner"), icon: ICONS.planner, on: !inProjects && !inPulse && !elsewhere },
    { href: "/app/projects", label: tr("Projects"), icon: ICONS.projects, on: inProjects },
    { href: "/app/pulse", label: tr("Pulse"), icon: ICONS.pulse, on: inPulse },
  ];
  return (
    <nav className="appTabs" aria-label={tr("Main")}>
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} aria-current={t.on ? "page" : undefined}>
          {t.icon}
          <span>{t.label}</span>
        </Link>
      ))}
    </nav>
  );
}
