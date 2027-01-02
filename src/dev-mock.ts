// Dane przykładowe do podglądu UI w przeglądarce (npm run dev bez Tauri). Nie trafiają do wydania.
import type { BisectView, CoreEvent, Instance } from "./api";

const subs = new Set<(e: CoreEvent) => void>();
export const subscribe = (f: (e: CoreEvent) => void) => (subs.add(f), () => void subs.delete(f));
const emit = (e: CoreEvent) => subs.forEach((f) => f(e));
const inst = (id: string, name: string, mc: string, loader: Instance["loader"], play = 0): Instance => ({
  id, name, mc, loader, loader_version: loader === "vanilla" ? "" : "0.20.1", memory_mb: null, jvm_args: null, java_path: null, icon: null,
  created: 1.79e9, last_played: play ? 1.7985e9 : null, play_seconds: play, backup_on_launch: false, source: null,
});
let bis: BisectView | null = null;
const packed = (i: Instance, source: string): Instance => ({ ...i, source });
let list = location.hash === "#pusto" ? [] : [inst("przetrwanie", "Przetrwanie z ekipą", "26.4.1", "fabric", 190000), packed(inst("magia", "Magia i maszyny", "1.21.1", "neoforge", 42000), "modpack"), packed(inst("klasyk", "Klasyk 1.7.10", "1.7.10", "forge", 0), "Prism Launcher"), inst("czysty", "Czysta gra", "26.4.1", "vanilla", 4000)];
const src = (title: string, number: string) => ({ provider: "modrinth", project: title, version: "x", title, icon: null, number });
let settings = { theme: "system", memory_mb: 4096, jvm_args: "", ms_client_id: "", curseforge_key: "", social_url: "", share_position: false, share_server: false, hide_on_launch: false, install_hud: true, skin_name: "" };

/** Obrazek zastępczy do podglądu. */
function shot(seed: string) {
  const c = document.createElement("canvas"), g = c.getContext("2d")!, h = [...seed].reduce((x, y) => x + y.charCodeAt(0) * 37, 0) % 360;
  c.width = 32; c.height = 18;
  for (let i = 0; i < 576; i++) { g.fillStyle = `hsl(${h} 45% ${i / 32 > 11 ? 24 + (i * 7) % 9 : 58 + (i * 5) % 7}%)`; g.fillRect(i % 32, i >> 5, 1, 1); }
  return c.toDataURL();
}

export function mock(cmd: string, a: Record<string, any>): unknown {
  switch (cmd) {
    case "get_settings": return settings;
    case "save_settings": settings = a.settings; return;
    case "player_skin":
      if (a.name === "brak") throw "Nie ma gracza o nicku brak";
      return import("./skin").then(({ foxSkin }) => ({ name: a.name, png: foxSkin().toDataURL(), slim: true }));
    case "demo_allowed": case "official_available": case "launch_official": return true;
    case "accounts": return location.hash === "#gosc" ? [] : [{ uuid: "1", name: "Przyklad", active: true }];
    case "instances": return [...list];
    case "manifest": return { latest: { release: "26.4.1" }, versions: ["26.4.1", "26.3", "1.21.1", "1.20.1", "1.12.2", "1.7.10"].map((id) => ({ id, type: "release", releaseTime: "" })) };
    case "loader_versions": return [{ version: "0.20.1", stable: true }, { version: "0.20.0", stable: false }];
    case "presets": return [["optimize", "Optymalizacja", "Więcej FPS i krótsze wczytywanie", ["sodium", "lithium"]], ["shaders", "Shadery", "Sodium z Irisem", ["iris"]], ["comfort", "Wygoda", "Lista modów, podgląd jedzenia, przepisy", ["jei"]]];
    case "create_instance": { const i = inst("n" + list.length, a.name, a.mc, a.loader); list = [i, ...list]; return i; }
    case "install_preset": case "running": case "detect_imports": case "scan_import": return [];
    case "content": return [["Sodium", "mod", "0.9.1"], ["Iris Shaders", "mod", "1.11"], ["Lithium", "mod", "0.22"], ["Faithful 32x", "resourcepack", "26.4"], ["Complementary", "shader", "r6"]].map(([t, kind, v], n) => ({ path: `mods/${t}.jar`, name: `${t}.jar`, kind, enabled: n !== 2, size: 1.2e6 * (n + 1), source: src(t, v) }));
    case "updates": return [{ path: "mods/Sodium.jar", title: "Sodium", from: "0.9.1", to: "0.9.2", version: "y" }];
    case "search": return [[["Sodium", "Szybszy silnik renderowania"], ["Lithium", "Optymalizacja logiki gry"], ["Iris Shaders", "Obsługa shaderów zgodna z Sodium"], ["JEI", "Przeglądarka przedmiotów i przepisów"]].map(([title, description]) => ({ provider: "modrinth", id: title, title, description, author: "autor", icon: null, downloads: 81234567, url: "https://modrinth.com/mod/x", banner: title === "JEI" ? null : shot(title) })), 480];
    case "project": return { title: a.project, description: "", body: "# Opis\n\n**Pogrubienie**, [odnośnik](https://example.com) i lista:\n\n- pierwsza\n- druga\n\n<img src=x onerror=alert(1)><script>window.zle=1</script><a href=\"javascript:alert(1)\">zły</a>\n\n| A | B |\n|---|---|\n| 1 | 2 |", icon: null, downloads: 81234567, updated: "2026-12-08T17:00:48Z", license: "MIT", gallery: [[shot("a"), "Widok"], [shot("b"), ""]], links: [["Kod źródłowy", "https://github.com/x/y"]] };
    case "releases": return ["0.9.2", "0.9.1", "0.9.0-beta"].map((n) => ({ id: n, name: `Wersja ${n}`, number: n, date: "2026-12-08T17:00:48Z", channel: n.includes("beta") ? "beta" : "release", size: 1.4e6 }));
    case "screenshots": return [1, 2, 3, 4, 5].map((n) => ({ name: `2026-12-3${n % 2}_10.0${n}.00.png`, size: 9e5 * n, modified: 1.7984e9 - n * 9000 }));
    // Do podglądu w przeglądarce można je wkleić do localStorage.
    case "textures": return JSON.parse(localStorage.getItem("tekstury") ?? "{}");
    case "screenshot": return shot(a.name);
    case "worlds": return [{ folder: "Nowy świat", size: 2.4e8, modified: 1.7984e9 }];
    case "backups": return [{ file: "Nowy świat__20261230-101500-ab12.zip", world: "Nowy świat", size: 1.1e8, created: 1.7984e9 }];
    case "log_files": return [{ name: "crash-reports/crash-2026-12-30.txt", size: 40000, modified: 1.7984e9 }, { name: "logs/latest.log", size: 120000, modified: 1.7983e9 }];
    case "read_log": return ["[10:12:01] [main/INFO]: Loading Minecraft 26.4.1\n[10:12:02] [main/WARN]: Missing sound\n[10:12:03] [main/ERROR]: Incompatible mods found!\n - Mod 'Iris' (iris) requires sodium, which is missing!", { problems: [{ title: "Brakuje wymaganego moda", detail: "Iris wymaga: sodium", fix: "Zainstaluj brakujący mod w zakładce Zawartość." }], mods: [], file: null, excerpt: "" }];
    case "launch": emit({ type: "progress", task: a.id, stage: "Zasoby gry", done: 1200, total: 5404 }); setTimeout(() => emit({ type: "started", instance: a.id }), 1500); return;
    case "stop": emit({ type: "exited", instance: a.id, code: 0, crash: null }); return;
    case "share_code": return "LISEK1-q1ZKVLJSyk8sSlWyUkpUqgUA";
    case "social_online": return true;
    case "social_call":
      if (a.path === "/friends") return { me: { uuid: "1", name: "Przyklad" }, friends: [{ uuid: "2", name: "Kasia_MC", state: "friend", online: true, detail: "Gra na serwerze", hat: "crown", join: { address: "mc.przyklad.pl", mc: "26.4.1" } }, { uuid: "3", name: "Borsuk", state: "friend", online: false, detail: "", hat: "none" }, { uuid: "4", name: "Nowy123", state: "received", online: false, detail: "", hat: "none" }] };
      if (a.path.startsWith("/chat")) return [{ from: "2", text: "Wbijasz na serwer?", ts: 1.7984e9 }, { from: "1", text: "Za 5 minut", ts: 1.7984e9 }];
      return {};
    case "bisect_view": return bis;
    case "bisect_start": bis = { auto: a.auto, phase: "idle", step: 1, left: 5, total: 14, testing: [], result: null, culprits: [], problem: null, error: null }; return;
    case "bisect_run": bis = { ...bis!, phase: "running" }; return;
    case "bisect_answer": bis = bis!.step < 4 ? { ...bis!, phase: bis!.auto ? "running" : "idle", step: bis!.step + 1, left: bis!.left - 1, testing: ["Fabric API", "Sodium", "Iris Shaders"] }
      : { ...bis!, phase: "done", result: "found", testing: [], culprits: [{ path: "mods/Iris.jar", name: "Iris Shaders", also: ["Dodatek do Irisa"] }, { path: "mods/Lithium.jar", name: "Lithium", also: [] }], problem: { title: "Konflikt modów", detail: "Iris nie działa z: lithium", fix: "" } }; return;
    case "bisect_end": bis = null; return;
    case "check_update": return { version: "0.3.0", notes: "Przykładowa aktualizacja" };
    case "install_update": throw "To tylko podgląd";
    default: return null;
  }
}
