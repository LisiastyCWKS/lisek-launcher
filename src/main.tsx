import "@fontsource-variable/onest";
import { getCurrent, onOpenUrl } from "@tauri-apps/plugin-deep-link";
import { Compass, Download, Plus, Settings as Cog, Shirt, Users } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { getVersion } from "@tauri-apps/api/app";
import { type Account, type AppUpdate, call, type CoreEvent, type Diagnosis, type Installed, type Instance, type Kind, loaderName, native, onCore, type Settings } from "./api";
import { Browse, NewProfile, SettingsPage, Social, Wardrobe } from "./Pages";
import { type LogLine, Profile } from "./Profile";
import { Scene } from "./Scene";
import "./style.css";
import { Empty, Modal, Toast } from "./ui";

type Page = "profile" | "browse" | "social" | "wardrobe" | "settings";
const dark = matchMedia("(prefers-color-scheme: dark)");

function App() {
  const [page, setPage] = useState<Page>("profile");
  const [kind, setKind] = useState<Kind>("mod");
  const [instances, setInstances] = useState<Instance[] | null>(null);
  const [current, setCurrent] = useState("");
  const [settings, setSettings] = useState<Settings | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [running, setRunning] = useState<string[]>([]);
  const [progress, setProgress] = useState<Record<string, { stage: string; done: number; total: number }>>({});
  const [logs, setLogs] = useState<Record<string, LogLine[]>>({});
  const [crash, setCrash] = useState<Record<string, Diagnosis>>({});
  const [social, setSocial] = useState<CoreEvent | null>(null);
  const [creating, setCreating] = useState<string | null>(null);
  const [manual, setManual] = useState<string[]>([]);
  const [toasts, setToasts] = useState<{ id: number; text: string; bad?: boolean }[]>([]);
  const [sys, setSys] = useState(dark.matches);
  const [logging, setLogging] = useState(false);
  const [join, setJoin] = useState("");
  const [version, setVersion] = useState("");
  const [update, setUpdate] = useState<AppUpdate | null>(null);
  const [asking, setAsking] = useState(false);

  const toast = useCallback((text: string, bad?: boolean) => {
    const id = Math.random();
    setToasts((t) => [...t.slice(-3), { id, text, bad }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), bad ? 9000 : 3500);
  }, []);
  const reload = useCallback(async () => setInstances(await call<Instance[]>("instances")), []);
  const [demoAllowed, setDemoAllowed] = useState(false);
  useEffect(() => void call<boolean>("demo_allowed").then(setDemoAllowed), []);
  const loadAccounts = useCallback(() => void call<Account[]>("accounts").then(setAccounts, (e) => toast(String(e), true)), [toast]);

  const buf = useRef<Record<string, LogLine[]>>({});
  useEffect(() => {
    void reload().catch((e) => toast(String(e), true));
    void call<Settings>("get_settings").then(setSettings);
    void call<string[]>("running").then(setRunning);
    loadAccounts();
    if (native) void getVersion().then(setVersion);
    // Brak sieci albo serwera aktualizacji nie jest błędem, o którym trzeba mówić przy starcie.
    void call<AppUpdate | null>("check_update").then(setUpdate, () => {});
    // Log może mieć tysiące linii na sekundę, więc odświeżamy widok partiami.
    const flush = setInterval(() => {
      const b = buf.current;
      if (!Object.keys(b).length) return;
      buf.current = {};
      setLogs((l) => { const n = { ...l }; for (const k in b) n[k] = [...(n[k] ?? []), ...b[k]].slice(-5000); return n; });
    }, 250);
    const off = onCore((e) => {
      if (e.type === "progress") setProgress((p) => ({ ...p, [e.task]: e }));
      else if (e.type === "log") (buf.current[e.instance] ??= []).push(e);
      else if (e.type === "started") { setRunning((r) => [...r, e.instance]); buf.current[e.instance] = []; setLogs((l) => ({ ...l, [e.instance]: [] })); }
      else if (e.type === "exited") { setRunning((r) => r.filter((x) => x !== e.instance)); if (e.crash) setCrash((c) => ({ ...c, [e.instance]: e.crash! })); void reload(); }
      else if (e.type === "social") setSocial(e);
    });
    const th = () => setSys(dark.matches);
    dark.addEventListener("change", th);
    const link = (u: string[] | null) => { const l = u?.find((x) => x.startsWith("lisek://")); if (l) setCreating(l); };
    if (native) void getCurrent().then(link);
    const offLink = native ? onOpenUrl(link) : null;
    return () => { clearInterval(flush); void off.then((f) => f()); void offLink?.then((f) => f()); dark.removeEventListener("change", th); };
  }, [reload, loadAccounts, toast]);

  const night = settings?.theme === "dark" || (settings?.theme !== "light" && sys);
  useEffect(() => { document.documentElement.dataset.theme = night ? "dark" : "light"; }, [night]);

  if (!settings || !instances) return null;
  const inst = instances.find((i) => i.id === current) ?? instances[0];
  const account = accounts.find((a) => a.active);
  const done = async (r: Installed) => { await reload(); setCurrent(r.instance.id); setPage("profile"); setCreating(null); setManual(r.manual); toast(`Profil „${r.instance.name}” jest gotowy`); };
  const login = () => { setLogging(true); void call<Account>("login").then((a) => toast(`Zalogowano jako ${a.name}`), (e) => toast(String(e), true)).finally(() => { setLogging(false); loadAccounts(); }); };
  const nav = (p: Page, I: typeof Cog, label: string) => <button aria-current={page === p ? "page" : undefined} onClick={() => setPage(p)}><I size={18} /> {label}</button>;

  return (
    <Toast.Provider value={toast}>
      <nav className="side" aria-label="Nawigacja">
        <div className="heading"><span>Profile</span><button className="icon" aria-label="Nowy profil" onClick={() => setCreating("")}><Plus size={18} /></button></div>
        <div className="profiles">{instances.map((i) => (
          <button key={i.id} aria-current={page === "profile" && i.id === inst?.id ? "page" : undefined} onClick={() => { setCurrent(i.id); setPage("profile"); }}>
            <Scene seed={i.id} night={night} cols={14} rows={14} /><span><b>{i.name}</b><small>{running.includes(i.id) ? "Gra uruchomiona" : `${i.mc} ${loaderName[i.loader]}`}</small></span></button>
        ))}</div>
        <div className="links">{nav("browse", Compass, "Katalog")}{nav("social", Users, "Znajomi")}{nav("wardrobe", Shirt, "Szafka")}{nav("settings", Cog, "Ustawienia")}</div>
        {update && <button className="update" onClick={() => setAsking(true)}><Download size={16} /> {progress.update ? `Pobieranie ${progress.update.total ? Math.round((progress.update.done / progress.update.total) * 100) : 0}%` : `Zaktualizuj do ${update.version}`}</button>}
        <div className="who">{account ? <><b>{account.name}</b><small>Zalogowano</small></> : <button className="primary" disabled={logging} onClick={login}>{logging ? "Dokończ w przeglądarce…" : "Zaloguj przez Microsoft"}</button>}</div>
      </nav>
      <main>
        {page === "profile" && (inst
          ? <Profile inst={inst} all={instances} settings={settings} night={night} running={running.includes(inst.id)} demo={!account} login={account || demoAllowed ? undefined : login} progress={progress[inst.id]} logs={logs[inst.id] ?? []}
              crash={crash[inst.id]} clearCrash={() => setCrash(({ [inst.id]: _, ...c }) => c)} reload={reload} browse={(k) => { setKind(k); setPage("browse"); }} removed={() => { setCurrent(""); void reload(); }} join={join} joined={() => setJoin("")} />
          : <section className="page welcome"><Scene seed="witaj" night={night} cols={110} rows={40} /><h1>Zbuduj pierwszy profil</h1><p>Profil to osobna gra: własna wersja, mody, światy i ustawienia.</p><button className="play" onClick={() => setCreating("")}><Plus size={18} /> Nowy profil</button></section>)}
        {page === "browse" && <Browse inst={inst} all={instances} kind={kind} pick={setCurrent} done={done} />}
        {page === "social" && <Social settings={settings} account={account} events={social} all={instances} onJoin={(id, a) => { setCurrent(id); setPage("profile"); setJoin(a); }} goSettings={() => setPage("settings")} />}
        {page === "wardrobe" && <Wardrobe account={account} />}
        {page === "settings" && <SettingsPage settings={settings} accounts={accounts} save={async (s) => { await call("save_settings", { settings: s }); setSettings(s); }} reloadAccounts={loadAccounts} login={login} version={version} update={update} setUpdate={setUpdate} />}
      </main>
      {creating !== null && <NewProfile key={creating} code={creating} onClose={() => setCreating(null)} done={done} />}
      {asking && update && <Modal title={`Wersja ${update.version}`} onClose={() => setAsking(false)}>
        <p className="notes">{update.notes || "Poprawki i nowe funkcje."}</p><p>Launcher pobierze aktualizację i uruchomi się ponownie.</p>
        <footer><button onClick={() => setAsking(false)}>Później</button><button className="primary" onClick={() => { setAsking(false); void call("install_update").catch((e) => { setProgress(({ update: _, ...r }) => r); toast(String(e), true); }); }}>Zaktualizuj</button></footer></Modal>}
      {manual.length > 0 && <Modal title="Dodaj te pliki ręcznie" onClose={() => setManual([])}><p>Ich autorzy nie pozwalają na pobieranie przez inne programy albo plik nie pochodzi z katalogu.</p><ul>{manual.map((m) => <li key={m}>{m}</li>)}</ul></Modal>}
      {progress.modpack && progress.modpack.done < progress.modpack.total && <div className="float">{progress.modpack.stage} {progress.modpack.done}/{progress.modpack.total}</div>}
      <div className="toasts" aria-live="polite">{toasts.map((t) => <div key={t.id} className={t.bad ? "bad" : ""}>{t.text}</div>)}</div>
      {!instances && <Empty>Wczytywanie…</Empty>}
    </Toast.Provider>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
