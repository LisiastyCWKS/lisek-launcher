// Dane przykładowe do podglądu UI w przeglądarce (npm run dev bez Tauri). Nie trafiają do wydania.
import type { CoreEvent, Instance } from "./api";

const subs = new Set<(e: CoreEvent) => void>();
export const subscribe = (f: (e: CoreEvent) => void) => (subs.add(f), () => void subs.delete(f));
const emit = (e: CoreEvent) => subs.forEach((f) => f(e));
const inst = (id: string, name: string, mc: string, loader: Instance["loader"], play = 0): Instance => ({
  id, name, mc, loader, loader_version: loader === "vanilla" ? "" : "0.20.1", memory_mb: null, jvm_args: null, java_path: null, icon: null,
  created: 1.79e9, last_played: play ? 1.7985e9 : null, play_seconds: play, backup_on_launch: false, source: null,
});
let list = [inst("przetrwanie", "Przetrwanie z ekipą", "26.4.1", "fabric", 190000), inst("magia", "Magia i maszyny", "1.21.1", "neoforge", 42000), inst("klasyk", "Klasyk 1.7.10", "1.7.10", "forge", 0), inst("czysty", "Czysta gra", "26.4.1", "vanilla", 4000)];
const src = (title: string, number: string) => ({ provider: "modrinth", project: title, version: "x", title, icon: null, number });
let settings = { theme: "system", memory_mb: 4096, jvm_args: "", ms_client_id: "", curseforge_key: "", social_url: "", share_position: false, hide_on_launch: false, install_hud: true };

export function mock(cmd: string, a: Record<string, any>): unknown {
  switch (cmd) {
    case "get_settings": return settings;
    case "save_settings": settings = a.settings; return;
    case "accounts": return [{ uuid: "1", name: "Przyklad", active: true }];
    case "instances": return [...list];
    case "manifest": return { latest: { release: "26.4.1" }, versions: ["26.4.1", "26.3", "1.21.1", "1.20.1", "1.12.2", "1.7.10"].map((id) => ({ id, type: "release", releaseTime: "" })) };
    case "loader_versions": return [{ version: "0.20.1", stable: true }, { version: "0.20.0", stable: false }];
    case "presets": return [["optimize", "Optymalizacja", "Więcej FPS i krótsze wczytywanie", ["sodium", "lithium"]], ["shaders", "Shadery", "Sodium z Irisem", ["iris"]], ["comfort", "Wygoda", "Lista modów, podgląd jedzenia, przepisy", ["jei"]]];
    case "create_instance": { const i = inst("n" + list.length, a.name, a.mc, a.loader); list = [i, ...list]; return i; }
    case "install_preset": case "running": case "detect_imports": case "scan_import": return [];
    case "content": return [["Sodium", "mod", "0.9.1"], ["Iris Shaders", "mod", "1.11"], ["Lithium", "mod", "0.22"], ["Faithful 32x", "resourcepack", "26.4"], ["Complementary", "shader", "r6"]].map(([t, kind, v], n) => ({ path: `mods/${t}.jar`, name: `${t}.jar`, kind, enabled: n !== 2, size: 1.2e6 * (n + 1), source: src(t, v) }));
    case "updates": return [{ path: "mods/Sodium.jar", title: "Sodium", from: "0.9.1", to: "0.9.2", version: "y" }];
    case "search": return [[["Sodium", "Szybszy silnik renderowania"], ["Lithium", "Optymalizacja logiki gry"], ["Iris Shaders", "Obsługa shaderów zgodna z Sodium"], ["JEI", "Przeglądarka przedmiotów i przepisów"]].map(([title, description]) => ({ provider: "modrinth", id: title, title, description, author: "autor", icon: null, downloads: 81234567, url: "" })), 4];
    case "worlds": return [{ folder: "Nowy świat", size: 2.4e8, modified: 1.7984e9 }];
    case "backups": return [{ file: "Nowy świat__20261230-101500-ab12.zip", world: "Nowy świat", size: 1.1e8, created: 1.7984e9 }];
    case "log_files": return [{ name: "crash-reports/crash-2026-12-30.txt", size: 40000, modified: 1.7984e9 }, { name: "logs/latest.log", size: 120000, modified: 1.7983e9 }];
    case "read_log": return ["[10:12:01] [main/INFO]: Loading Minecraft 26.4.1\n[10:12:02] [main/WARN]: Missing sound\n[10:12:03] [main/ERROR]: Incompatible mods found!\n - Mod 'Iris' (iris) requires sodium, which is missing!", { problems: [{ title: "Brakuje wymaganego moda", detail: "Iris wymaga: sodium", fix: "Zainstaluj brakujący mod w zakładce Zawartość." }], mods: [], file: null, excerpt: "" }];
    case "launch": emit({ type: "progress", task: a.id, stage: "Zasoby gry", done: 1200, total: 5404 }); setTimeout(() => emit({ type: "started", instance: a.id }), 1500); return;
    case "stop": emit({ type: "exited", instance: a.id, code: 0, crash: null }); return;
    case "share_code": return "LISEK1-q1ZKVLJSyk8sSlWyUkpUqgUA";
    case "social_online": return true;
    case "social_call":
      if (a.path === "/friends") return { me: { uuid: "1", name: "Przyklad" }, friends: [{ uuid: "2", name: "Kasia_MC", state: "friend", online: true, detail: "Gra na serwerze", hat: "crown" }, { uuid: "3", name: "Borsuk", state: "friend", online: false, detail: "", hat: "none" }, { uuid: "4", name: "Nowy123", state: "received", online: false, detail: "", hat: "none" }] };
      if (a.path.startsWith("/chat")) return [{ from: "2", text: "Wbijasz na serwer?", ts: 1.7984e9 }, { from: "1", text: "Za 5 minut", ts: 1.7984e9 }];
      return {};
    default: return null;
  }
}
