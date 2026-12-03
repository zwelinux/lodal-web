"use client";
import { tr } from "@/lib/i18n";

const IMAGE = process.env.NEXT_PUBLIC_BANNER_IMAGE; // your own banner picture, e.g. /banner.png or https://...
const LINK = process.env.NEXT_PUBLIC_BANNER_URL; // where a click goes
const ALT = process.env.NEXT_PUBLIC_BANNER_ALT ?? "Advertisement";

/** A simple banner you place yourself. Shown only at the bottom of a project, only for free users. */
export default function AdBanner() {
  if (!IMAGE) return null; // no banner set up: show nothing, not an empty box
  return (
    <aside className="ad" aria-label={tr("Advertisement")}>
      <a href={LINK || undefined} target="_blank" rel="noopener sponsored noreferrer" className="adLink">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={IMAGE} alt={ALT} />
      </a>
      <small className="adTag">{tr("Advertisement")}</small>
    </aside>
  );
}
