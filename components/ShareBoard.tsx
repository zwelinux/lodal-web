"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import Icon from "./Icon";
import { tr } from "@/lib/i18n";

/** A link that lets anyone look at the board. They cannot change it, and it can be switched off. */
export default function ShareBoard({ boardId, url, onChange, onClose }: { boardId: number; url: string; onChange: (url: string) => void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [onClose]);

  async function set(on: boolean) {
    setBusy(true);
    setError("");
    try {
      onChange((await api.setBoardPublic(boardId, on)).public_url ?? "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    }
    setBusy(false);
  }
  function copy() {
    navigator.clipboard?.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  }

  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog wide" role="dialog" aria-modal="true" aria-labelledby="shareBoardTitle" onClick={(e) => e.stopPropagation()}>
        <div className="dialogHead">
          <h2 id="shareBoardTitle">{tr("Share this board")}</h2>
          <button className="iconBtn" aria-label={tr("Close")} title={tr("Close")} onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        {url ? (
          <>
            <p className="fine">{tr("Anyone with this link can look at this board, even without an account. They cannot change it.")}</p>
            <div className="shareRow">
              <input readOnly value={url} aria-label={tr("View-only link")} onFocus={(e) => e.currentTarget.select()} />
              <button className="btn ico" onClick={copy} aria-label={copied ? tr("Copied") : tr("Copy link")} title={copied ? tr("Copied") : tr("Copy link")}>
                <Icon name={copied ? "check" : "copy"} />
              </button>
            </div>
            <button className="btn" disabled={busy} onClick={() => set(false)}>
              {tr("Stop sharing")}
            </button>
          </>
        ) : (
          <>
            <p className="fine">{tr("Make a view-only link. You can turn it off at any time.")}</p>
            <button className="btn primary" disabled={busy} onClick={() => set(true)}>
              {tr("Create view-only link")}
            </button>
          </>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
