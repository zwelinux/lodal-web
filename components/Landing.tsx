"use client";
import Link from "next/link";
import { tr } from "@/lib/i18n";
import InstallApp from "./InstallApp";
import LanguageSwitch from "./LanguageSwitch";
import LogoMark from "./LogoMark";
import RedirectIfLoggedIn from "./RedirectIfLoggedIn";

export default function Landing() {
  return (
    <main className="landing">
      <RedirectIfLoggedIn />
      <header className="landTop">
        <span className="logo">
          <LogoMark />
          Lodal
        </span>
        <LanguageSwitch />
      </header>
      <section className="hero">
        <h1>
          <span lang="en">Manage Your Tasks Simply</span>
          <span lang="my" className="heroMy">
            ရိုးရှင်းစွာ စီမံပါ သင့်တစ်နေ့တာ
          </span>
        </h1>
        <div className="heroActions">
          <Link href="/login" className="btn primary big">
            {tr("Continue with Google")}
          </Link>
          <InstallApp variant="button" className="btn big" />
        </div>
      </section>
      <footer className="landFoot">
        <Link href="/privacy">{tr("Privacy policy")}</Link>
        <Link href="/terms">{tr("Terms of use")}</Link>
      </footer>
    </main>
  );
}
