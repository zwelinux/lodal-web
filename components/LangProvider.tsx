"use client";
import { createContext, Fragment, useCallback, useContext, useEffect, useState } from "react";
import { DEFAULT_LANG, LANG_KEY, setCurrentLang, type Lang } from "@/lib/i18n";

const Ctx = createContext<{ lang: Lang; choose: (l: Lang) => void }>({ lang: DEFAULT_LANG, choose: () => {} });
export const useLang = () => useContext(Ctx);

/**
 * Holds the chosen language. The page starts in Myanmar; if the person chose English before, it switches as soon as the page runs.
 * Changing the language draws the screen again from the top, so every word is looked up in the new language.
 */
export default function LangProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLang] = useState<Lang>(DEFAULT_LANG);
  setCurrentLang(lang); // before the children draw themselves

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(LANG_KEY);
    } catch {}
    const t = setTimeout(() => (saved === "en" || saved === "my") && setLang(saved), 0);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const choose = useCallback((l: Lang) => {
    try {
      localStorage.setItem(LANG_KEY, l);
    } catch {}
    setLang(l);
  }, []);

  return (
    <Ctx.Provider value={{ lang, choose }}>
      <Fragment key={lang}>{children}</Fragment>
    </Ctx.Provider>
  );
}
