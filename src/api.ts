import { invoke as tauriInvoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export type Loader = "vanilla" | "fabric" | "quilt" | "forge" | "neoforge";
export type Provider = "modrinth" | "curseforge";
export type Kind = "mod" | "resourcepack" | "shader" | "datapack" | "modpack";

export interface Instance {
  id: string; name: string; mc: string; loader: Loader; loader_version: string;
  memory_mb: number | null; jvm_args: string | null; java_path: string | null; icon: string | null;
  created: number; last_played: number | null; play_seconds: number; backup_on_launch: boolean; source: string | null;
}
export interface Settings {
  theme: "system" | "light" | "dark"; memory_mb: number; jvm_args: string; ms_client_id: string; curseforge_key: string;
  social_url: string; share_position: boolean; share_server: boolean; hide_on_launch: boolean; install_hud: boolean; skin_name: string;
}
export interface Account { uuid: string; name: string; active: boolean }
export interface Manifest { latest: Record<string, string>; versions: { id: string; type: string; releaseTime: string }[] }
export interface Item {
  path: string; name: string; kind: Kind; enabled: boolean; size: number;
  source: { provider: Provider; project: string; version: string; title: string; icon: string | null; number: string } | null;
}
export interface Hit { provider: Provider; id: string; title: string; description: string; author: string; icon: string | null; downloads: number; url: string; banner: string | null }
export interface Project { title: string; description: string; body: string; icon: string | null; downloads: number; updated: string; license: string; gallery: [string, string][]; links: [string, string][] }
export interface Release { id: string; name: string; number: string; date: string; channel: string; size: number }
export interface Shot { name: string; size: number; modified: number }
export interface Update { path: string; title: string; from: string; to: string; version: string }
export interface World { folder: string; size: number; modified: number }
export interface Backup { file: string; world: string; size: number; created: number }
export interface Diagnosis { problems: { title: string; detail: string; fix: string }[]; mods: string[]; file: string | null; excerpt: string }
export interface Found { launcher: string; name: string; mc: string; loader: Loader; loader_version: string | null; game_dir: string }
export interface Installed { instance: Instance; manual: string[] }
export interface Friend { uuid: string; name: string; state: "friend" | "sent" | "received"; online: boolean; detail: string; hat: string; join?: { address: string; mc: string } | null }
export interface BisectView {
  auto: boolean; phase: "idle" | "running" | "ask" | "done"; step: number; left: number; total: number; testing: string[];
  result: "found" | "not_mods" | "not_reproduced" | "unstable" | null; culprits: { path: string; name: string; also: string[] }[];
  problem: { title: string; detail: string; fix: string } | null; error: string | null;
}
export interface AppUpdate { version: string; notes: string }
export type CoreEvent =
  | { type: "progress"; task: string; stage: string; done: number; total: number }
  | { type: "log"; instance: string; level: string; line: string }
  | { type: "started"; instance: string }
  | { type: "exited"; instance: string; code: number | null; crash: Diagnosis | null }
  | { type: "bisect"; instance: string; state: BisectView }
  | { type: "social"; payload: { t: string; [k: string]: unknown } };

export const native = isTauri();

export async function call<T = void>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
  if (native) return tauriInvoke<T>(cmd, args);
  // Podgląd interfejsu w przeglądarce działa na danych przykładowych, tylko w trybie deweloperskim.
  if (import.meta.env.DEV) return (await import("./dev-mock")).mock(cmd, args) as T;
  throw "Uruchom aplikację Lisek Launcher";
}
export async function onCore(f: (e: CoreEvent) => void): Promise<() => void> {
  if (native) return listen<CoreEvent>("core", (e) => f(e.payload));
  if (import.meta.env.DEV) return (await import("./dev-mock")).subscribe(f);
  return () => {};
}

export const loaderName: Record<Loader, string> = { vanilla: "Vanilla", fabric: "Fabric", quilt: "Quilt", forge: "Forge", neoforge: "NeoForge" };
export const kindName: Record<Kind, string> = { mod: "Mody", resourcepack: "Resource packi", shader: "Shadery", datapack: "Data packi", modpack: "Modpacki" };

export const size = (b: number) => (b > 1e9 ? (b / 1e9).toFixed(1) + " GB" : b > 1e6 ? (b / 1e6).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1e3)) + " kB");
export const when = (s: number) => new Date(s * 1000).toLocaleString("pl-PL", { dateStyle: "medium", timeStyle: "short" });
export const count = (n: number) => new Intl.NumberFormat("pl-PL", { notation: "compact" }).format(n);
export const played = (s: number) => (s < 60 ? "jeszcze niegrany" : s < 3600 ? `${Math.round(s / 60)} min gry` : `${Math.round(s / 3600)} godz. gry`);
