"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { canPrompt, isInstalled, isIos, promptInstall, subscribe } from "@/lib/pwa";
import Icon from "./Icon";
import { tr } from "@/lib/i18n";

const APP_STORE = "https://apps.apple.com/app/id6837676067";

/**
 * Getting Lodal onto the phone with one tap.
 *  - Android and computers (Chrome, Edge): the browser's own install box opens at once, and Lodal lands on the Home Screen.
 *  - iPhone and iPad: Apple does not let a website install itself, so the button opens the real Lodal app in the App Store.
 *  - Any other browser: a short note on where its "Install" or "Add to Home screen" is.
 *  - "menu": an "Install app" item in a menu; hidden when it cannot be done or is already done.
 *  - "button": the big "Download the app" button on the first page. Always there until Lodal is installed:
 *    one tap installs it on Android, and on an iPhone it shows the three steps.
 */
export default function InstallApp({ className, onDone, variant = "menu" }: { className?: string; onDone?: () => void; variant?: "menu" | "button" }) {
  const offer = useSyncExternalStore(subscribe, canPrompt, () => false);
  const [ready, setReady] = useState(false);
  const [help, setHelp] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setReady(true), 0); // the browser's answers are only known once the page runs
    return () => clearTimeout(t);
  }, []);

  if (!ready || isInstalled()) return null;
  if (variant === "menu" && !(offer || isIos())) return null;
  const ios = isIos();
  return (
    <>
      <button
        type="button"
        role={variant === "menu" ? "menuitem" : undefined}
        className={className}
        onClick={async () => {
          if (offer) await promptInstall();
          else if (ios) window.location.href = APP_STORE;
          else setHelp(true);
          onDone?.();
        }}
      >
        {variant === "button" && <Icon name="down" size={20} />}
        {variant === "button" ? tr("Download the app") : tr("Install app")}
      </button>
      {help && (
        <div className="overlay" onClick={() => setHelp(false)}>
          <div className="dialog installHelp" role="dialog" aria-modal="true" aria-label={tr("Install Lodal")} onClick={(e) => e.stopPropagation()}>
            <div className="dialogHead">
              <h2>{tr("Install Lodal")}</h2>
              <button className="iconBtn" aria-label={tr("Close")} title={tr("Close")} onClick={() => setHelp(false)}>
                <Icon name="x" />
              </button>
            </div>
            <p>{tr("Open your browser menu and choose Install app, or Add to Home screen.")}</p>
            <p className="fine">{tr("Lodal then opens full screen from its own icon, like any other app.")}</p>
          </div>
        </div>
      )}
    </>
  );
}
