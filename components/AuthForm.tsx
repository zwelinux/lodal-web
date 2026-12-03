"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, token } from "@/lib/api";
import LogoMark from "./LogoMark";
import { tr } from "@/lib/i18n";
import LanguageSwitch from "./LanguageSwitch";

const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "";
const SCRIPT = "https://accounts.google.com/gsi/client";
// Signing in, Google Drive (the person's own files) and Google Calendar: asked for together, in one box
const SCOPES = "openid email profile https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/calendar.app.created";

type CodeClient = { requestCode: () => void };
declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initCodeClient: (o: {
            client_id: string;
            scope: string;
            ux_mode: "popup";
            callback: (r: { code?: string; error?: string }) => void;
            error_callback?: () => void;
          }) => CodeClient;
        };
      };
    };
  }
}

/** The one way in: Continue with Google. There are no passwords, and signing up and logging in are the same step. */
export default function AuthForm() {

  const router = useRouter();
  const params = useSearchParams();
  const rawNext = params.get("next") ?? "";
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/app"; // only go to pages inside Lodal
  const hint = params.get("email") ?? "";
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (token.get()) router.replace(next);
  }, [router, next]);

  // Google's script, loaded once. The sign-in box opens from the button below, so a pop-up blocker lets it through.
  useEffect(() => {
    if (!CLIENT_ID) return;
    let gone = false;
    const ready = () => !gone && setLoaded(true);
    if (window.google?.accounts?.oauth2) ready();
    else {
      const have = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT}"]`);
      const el = have ?? Object.assign(document.createElement("script"), { src: SCRIPT, async: true });
      el.addEventListener("load", ready);
      el.addEventListener("error", () => !gone && setError("Could not load Google. Check your connection or turn off your ad blocker."));
      if (!have) document.head.appendChild(el);
    }
    return () => {
      gone = true;
    };
  }, []);

  function signIn() {
    const oauth2 = window.google?.accounts?.oauth2;
    if (!oauth2 || busy) return;
    setError("");
    oauth2
      .initCodeClient({
        client_id: CLIENT_ID,
        scope: SCOPES,
        ux_mode: "popup",
        callback: async (r) => {
          if (!r.code) return r.error === "access_denied" ? undefined : setError("Google sign-in did not work. Please try again.");
          setBusy(true);
          try {
            const res = await api.googleCode(r.code, Intl.DateTimeFormat().resolvedOptions().timeZone);
            token.set(res.token);
            router.replace(next);
          } catch (e) {
            setError(e instanceof Error ? e.message : "Something went wrong.");
          }
          setBusy(false); // the page is kept: it must be usable if they come back after signing out
        },
        error_callback: () => undefined, // the box was closed: nothing to say
      })
      .requestCode();
  }

  return (
    <main className="authPage">
      <div className="authCard">
        <div className="authTop">
          <Link href="/" className="logo">
            <LogoMark />
            {tr("Lodal")}
          </Link>
          <LanguageSwitch />
        </div>
        <h1>{tr("Welcome")}</h1>
        {hint && (
          <p className="fine">
            {tr("Use the Google account for")} <b>{hint}</b>.
          </p>
        )}
        {CLIENT_ID ? (
          <div className="googleSlot" aria-busy={busy}>
            <button type="button" className="btn big googleBtn" onClick={signIn} disabled={!loaded || busy}>
              <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.7 7l7.3 5.7c4.3-4 6.8-9.9 6.8-17.2z" />
                <path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z" />
                <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.3-5.7c-2 1.4-4.7 2.2-8.6 2.2-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
              </svg>
              {busy ? tr("One moment…") : tr("Continue with Google")}
            </button>
            <p className="fine center">{tr("Google Drive and Calendar are connected at the same time.")}</p>
          </div>
        ) : (
          <p className="error" role="alert">
            {tr("Google sign-in is not set up yet.")}
          </p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <p className="fine center">
          {tr("By continuing you agree to the")} <Link href="/terms">{tr("Terms")}</Link> {tr("and the")} <Link href="/privacy">{tr("Privacy Policy")}</Link>{tr(".")}
        </p>
      </div>
    </main>
  );
}
