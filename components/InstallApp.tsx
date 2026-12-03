"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { canPrompt, isInstalled, isIos, promptInstall, subscribe } from "@/lib/pwa";
import Icon from "./Icon";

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
        Install app
      </button>
      {help && (
        <div className="overlay" onClick={() => setHelp(false)}>
          <div className="dialog installHelp" role="dialog" aria-modal="true" aria-label="Install Lodal" onClick={(e) => e.stopPropagation()}>
            <div className="dialogHead">
              <h2>Install Lodal</h2>
              <button className="iconBtn" aria-label="Close" title="Close" onClick={() => setHelp(false)}>
                <Icon name="x" />
              </button>
            </div>
            <ol>
              <li>Open this page in <b>Safari</b>.</li>
              <li>
                Tap the <b>Share</b> button <Icon name="share" size={16} /> at the bottom of the screen.
              </li>
              <li>
                Choose <b>Add to Home Screen</b>, then <b>Add</b>.
              </li>
            </ol>
            <p className="fine">Lodal then opens full screen from its own icon, like any other app.</p>
          </div>
        </div>
      )}
    </>
  );
}
