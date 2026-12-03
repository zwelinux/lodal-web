"use client";
import { useLang } from "./LangProvider";
import type { Lang } from "@/lib/i18n";

/** MY / ENG, at the top of the page. */
export default function LanguageSwitch() {
  const { lang, choose } = useLang();
  return (
    <select className="langSwitch" value={lang} onChange={(e) => choose(e.target.value as Lang)} aria-label="Language" title="Language / ဘာသာစကား">
      <option value="my">MY</option>
      <option value="en">ENG</option>
    </select>
  );
}
