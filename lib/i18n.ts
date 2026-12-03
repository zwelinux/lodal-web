/**
 * Two languages: Myanmar ("my", the default for now) and English ("en").
 * Every word on a screen goes through tr("English text"). Myanmar comes from the list in lib/my.ts;
 * anything not on that list simply stays in English, so a missing translation never breaks a screen.
 */
import { MY } from "./my";

export type Lang = "my" | "en";
export const DEFAULT_LANG: Lang = "my";
export const LANG_KEY = "lodal.lang";

let current: Lang = DEFAULT_LANG;
export const getLang = () => current;
export const setCurrentLang = (l: Lang) => {
  current = l;
};

/** The words for this screen in the chosen language. {n}-style gaps are filled from `vars`. */
export function tr(en: string, vars?: Record<string, string | number>): string {
  let out = current === "my" ? (MY[en] ?? en) : en;
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.split(`{${k}}`).join(String(v));
  return out;
}
