import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Noto_Sans_Myanmar } from "next/font/google";
import "./globals.css";
import DialogHost from "@/components/DialogHost";
import LangProvider from "@/components/LangProvider";
import PwaSetup from "@/components/PwaSetup";

const jetbrains = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  display: "swap",
});

// JetBrains Mono has no Myanmar letters, so Myanmar text uses Noto Sans Myanmar (the page falls through to it by itself)
const myanmar = Noto_Sans_Myanmar({
  variable: "--font-myanmar",
  subsets: ["myanmar"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Lodal",
  description: "Plan every subject, every day. One calm page that works on your phone and computer.",
  applicationName: "Lodal",
  appleWebApp: { capable: true, title: "Lodal", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f8f7" },
    { media: "(prefers-color-scheme: dark)", color: "#131716" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="my" className={`${jetbrains.variable} ${myanmar.variable}`} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem("lodal.theme");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}`,
          }}
        />
      </head>
      <body>
        <LangProvider>
          {children}
          <DialogHost />
        </LangProvider>
        <PwaSetup />
      </body>
    </html>
  );
}
