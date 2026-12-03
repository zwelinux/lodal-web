"use client";
import Link from "next/link";
import { CONTRIBUTE_URL } from "@/lib/legal";
import { tr } from "@/lib/i18n";
import InstallApp from "./InstallApp";
import LanguageSwitch from "./LanguageSwitch";
import LogoMark from "./LogoMark";
import RedirectIfLoggedIn from "./RedirectIfLoggedIn";

const days = ["Mon 24", "Tue 25", "Wed 26"];
const rows: [string, string[]][] = [
  ["Client Jobs", ["Send invoice", "Meeting 10:00", "Review draft"]],
  ["Content", ["Write ideas", "Edit video", "Post reel"]],
  ["Family", ["Call mum", "Buy a present", "Dinner out"]],
];

export default function Landing() {
  return (
    <main className="landing">
      <RedirectIfLoggedIn />
      <header className="landTop">
        <span className="logo">
          <LogoMark />
          Lodal
        </span>
        <span className="landTopRight">
          <LanguageSwitch />
          <Link href="/login" className="btn">
            {tr("Sign in")}
          </Link>
        </span>
      </header>
      <section className="hero">
        <h1>
          <span lang="en">Manage Your Tasks Simply</span>
          <span lang="my" className="heroMy">
            လွယ်ကူရိုးရှင်းစွာ စီမံလိုက်ပါ သင့်တစ်နေ့တာ
          </span>
        </h1>
        <div className="heroActions">
          <Link href="/login" className="btn primary big">
            {tr("Continue with Google")}
          </Link>
          <span className="fine">{tr("Free with small ads. Remove them for $1 a month.")}</span>
        </div>
      </section>
      <section className="preview" aria-hidden="true">
        <div className="pGrid">
          <div />
          {days.map((d) => (
            <div key={d} className="pHead">
              {d}
            </div>
          ))}
          {rows.map(([name, cells]) => (
            <div key={name} style={{ display: "contents" }}>
              <div className="pSubj">{name}</div>
              {cells.map((c) => (
                <div key={c} className="pCell">
                  {c}
                </div>
              ))}
            </div>
          ))}
        </div>
      </section>
      <footer className="landFoot">
        <InstallApp inMenu={false} className="linkBtn" />
        <Link href="/privacy">{tr("Privacy policy")}</Link>
        <Link href="/terms">{tr("Terms of use")}</Link>
        <a href={CONTRIBUTE_URL} target="_blank" rel="noreferrer">
          {tr("Contribute to grow Lodal together ♥")}
        </a>
      </footer>
    </main>
  );
}
