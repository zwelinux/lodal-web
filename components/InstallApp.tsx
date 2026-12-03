"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { canPrompt, isInstalled, isIos, promptInstall, subscribe } from "@/lib/pwa";
import Icon from "./Icon";
import { tr } from "@/lib/i18n";

/** An "Install app" item for a menu. Hidden when Lodal is already installed or the browser cannot install it. */
export default function InstallApp({ className, onDone, inMenu = true }: { className?: string; onDone?: () => void; inMenu?: boolean }) {
  const offer = useSyncExternalStore(subscribe, canPrompt, () => false);
  const [ready, setReady] = useState(false);
  const [help, setHelp] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setReady(true), 0); // the browser's answers are only known once the page runs
    return () => clearTimeout(t);
  }, []);

  if (!ready || isInstalled() || !(offer || isIos())) return null;
  return (
    <>
      <button
        role={inMenu ? "menuitem" : undefined}
        className={className}
        onClick={async () => {
          if (offer) await promptInstall();
          else setHelp(true);
          onDone?.();
        }}
      >
        {tr("Install app")}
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
            <ol>
              <li>{tr("Open this page in")} <b>{tr("Safari")}</b>.</li>
              <li>
                {tr("Tap the")} <b>{tr("Share")}</b> {tr("button")} <Icon name="share" size={16} /> {tr("at the bottom of the screen.")}
              </li>
              <li>
                {tr("Choose")} <b>{tr("Add to Home Screen")}</b>{tr(", then")} <b>{tr("Add")}</b>.
              </li>
            </ol>
            <p className="fine">{tr("Lodal then opens full screen from its own icon, like any other app.")}</p>
          </div>
        </div>
      )}
    </>
  );
}
