"use client";
import { ask } from "./DialogHost";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { CONTRIBUTE_URL } from "@/lib/legal";
import { api, token, type User } from "@/lib/api";
import { applyTheme, effectiveTheme, getTheme, type ThemeChoice } from "@/lib/theme";
import { useDismiss } from "@/lib/useDismiss";
import AppTabs from "./AppTabs";
import LogoMark from "./LogoMark";
import NotificationBell from "./NotificationBell";
import Icon from "./Icon";
import InstallApp from "./InstallApp";
import { tr } from "@/lib/i18n";
import LanguageSwitch from "./LanguageSwitch";

/** Top bar for the Projects pages. Same controls as the personal planner: tabs, theme switch and account menu. */
export default function SimpleBar() {
  const router = useRouter();
  const [seen, setSeen] = useState<"light" | "dark">(() => (typeof window === "undefined" ? "light" : effectiveTheme()));
  const [theme, setTheme] = useState<ThemeChoice>(() => (typeof window === "undefined" ? "auto" : getTheme()));
  const [menu, setMenu] = useState(false);
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    if (token.get()) api.me().then(setUser).catch(() => {});
  }, []);

  useDismiss(menu, useCallback(() => setMenu(false), []));
  // the server does not know the theme: show it only once the page runs in the browser, so the icon is never the wrong one
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);
  const dark = mounted && seen === "dark";

  const choose = (t: ThemeChoice) => {
    applyTheme(t);
    setTheme(t);
    setSeen(effectiveTheme());
  };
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
    } catch {}
  }

  return (
    <header className="bar">
      <span className="logo">
        <LogoMark />
        {tr("Lodal")}
      </span>
      <AppTabs />
      <span className="grow" />
      <LanguageSwitch />
      <NotificationBell />
      <button
        className="iconBtn themeBtn"
        aria-label={dark ? tr("Switch to light mode") : tr("Switch to dark mode")}
        title={dark ? tr("Light mode") : tr("Dark mode")}
        onClick={() => choose(dark ? "light" : "dark")}
      >
        <Icon name={dark ? "sun" : "moon"} size={20} />
      </button>
      <div className="menuWrap">
        <button className="iconBtn" aria-label={tr("Account")} aria-expanded={menu} onClick={() => setMenu((m) => !m)}><Icon name="more" size={20} /></button>
        {menu && (
          <div className="menu" role="menu">
            <div className="menuInfo">
              {user?.email}
              <small>{user ? (user.is_pro ? tr("Pro, no ads") : tr("Free plan")) : ""}</small>
            </div>
            <div className="themeRow" role="group" aria-label={tr("Appearance")}>
              {(["light", "dark", "auto"] as const).map((t) => (
                <button key={t} aria-pressed={theme === t} onClick={() => choose(t)}>
                  {t === "light" ? tr("Light") : t === "dark" ? tr("Dark") : tr("Auto")}
                </button>
              ))}
            </div>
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
  );
}
