import { useEffect, useState } from "react";
import { RELEASES, REPO } from "./site";

interface Asset { name: string; browser_download_url: string; size: number }
export interface Release { tag_name: string; html_url: string; published_at: string; draft: boolean; prerelease: boolean; assets: Asset[] }

let request: Promise<Release | null> | undefined;
const latest = () => (request ??= fetch(`https://api.github.com/repos/${REPO}/releases?per_page=10`, { headers: { Accept: "application/vnd.github+json" } })
  .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<Release[]>; })
  .then((l) => l.find((r) => !r.draft && !r.prerelease) ?? null));

export type State = { status: "loading" | "none" | "error" } | { status: "ready"; release: Release };

/** Najnowsze opublikowane wydanie. Jedno zapytanie na całą stronę. */
export function useRelease(): State {
  const [s, set] = useState<State>({ status: "loading" });
  useEffect(() => {
    let live = true;
    latest().then((release) => live && set(release ? { status: "ready", release } : { status: "none" }), () => live && set({ status: "error" }));
    return () => { live = false; };
  }, []);
  return s;
}

/** Pliki, które buduje .github/workflows/release.yml. */
export const BUILDS = [
  { id: "exe", os: "Windows", name: "Instalator NSIS", ext: ".exe", match: /-setup\.exe$/i, note: "Windows 10 i 11, 64-bit" },
  { id: "dmg", os: "macOS", name: "Obraz dysku", ext: ".dmg", match: /\.dmg$/i, note: "Apple Silicon i Intel w jednym pliku" },
  { id: "appimage", os: "Linux", name: "AppImage", ext: ".AppImage", match: /\.AppImage$/i, note: "Bez instalacji, x86-64" },
  { id: "deb", os: "Linux", name: "Pakiet deb", ext: ".deb", match: /\.deb$/i, note: "Debian, Ubuntu i pochodne" },
  { id: "rpm", os: "Linux", name: "Pakiet rpm", ext: ".rpm", match: /\.rpm$/i, note: "Fedora, openSUSE i pochodne" },
] as const;
export type Build = (typeof BUILDS)[number];

export function assetOf(s: State, b: Build) {
  return s.status === "ready" ? s.release.assets.find((a) => b.match.test(a.name)) : undefined;
}
/** Wydanie jest, ale nie zawiera pliku dla tego systemu. */
export const missing = (s: State, b: Build) => s.status === "ready" && !assetOf(s, b);
/** Bezpośredni plik, gdy wydanie istnieje. W innym razie sekcja z informacją o stanie wydań. */
export const hrefOf = (s: State, b: Build) => assetOf(s, b)?.browser_download_url ?? (s.status === "error" ? RELEASES : "#pobieranie");
export const mb = (n: number) => (n / 1048576).toLocaleString("pl-PL", { maximumFractionDigits: 1 }) + " MB";
