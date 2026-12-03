import type { MetadataRoute } from "next";

/** What a phone needs to install Lodal like an app: its name, icons, and where it opens. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/app",
    name: "Lodal",
    short_name: "Lodal",
    description: "Plan every subject, every day. Tasks, projects, notes and boards in one calm place.",
    start_url: "/app",
    scope: "/",
    display: "standalone",
    background_color: "#f7f8f7",
    theme_color: "#f7f8f7",
    categories: ["productivity", "business"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "My planner", url: "/app", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Notes", url: "/app/notes", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Boards", url: "/app/boards", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
