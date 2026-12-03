/** Installing Lodal on a phone's Home Screen. Chrome and Edge on Android offer a prompt we can trigger; iPhone has to be done by hand. */
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let waiting: InstallEvent | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

/** Call once when the page starts: remember the browser's offer to install, because it only comes once. */
export function watchInstall() {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    waiting = e as InstallEvent;
    tell();
  });
  window.addEventListener("appinstalled", () => {
    waiting = null;
    tell();
  });
}

export const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
export const canPrompt = () => waiting !== null;

export async function promptInstall(): Promise<boolean> {
  if (!waiting) return false;
  const offer = waiting;
  waiting = null;
  tell();
  await offer.prompt();
  return (await offer.userChoice).outcome === "accepted";
}

/** Already opened from the Home Screen, so there is nothing to install. */
export function isInstalled(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** An iPhone or iPad (including iPads that say they are Macs). */
export function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}
