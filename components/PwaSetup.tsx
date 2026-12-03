"use client";
import { useEffect } from "react";
import { watchInstall } from "@/lib/pwa";

/** Starts the service worker (the offline page) and listens for the browser's offer to install. Shows nothing. */
export default function PwaSetup() {
  useEffect(() => {
    watchInstall();
    // the phone app shows pages inside the app and has no service workers; a development server must not cache anything
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}
