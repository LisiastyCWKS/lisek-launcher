import "@fontsource-variable/onest";
import { getCurrent, onOpenUrl } from "@tauri-apps/plugin-deep-link";
import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { getVersion } from "@tauri-apps/api/app";
import { Stats } from "./Stats";
import { type Account, type AppUpdate, call, type CoreEvent, type Diagnosis, type Installed, type Instance, type Kind, native, onCore, type Settings } from "./api";
import { Catalog } from "./Catalog";
import { NewProfile, Social } from "./Pages";
import { Profiles } from "./Profiles";
import { SettingsPage } from "./Settings";
import { Back, backTo, NavBar, type Note, type Page, type Progress } from "./Shell";
import { Tour } from "./Tour";
import { Wardrobe } from "./Wardrobe";
import { Home } from "./Home";
import { type LogLine, Profile } from "./Profile";
import { Scene } from "./Scene";
import "./style.css";
import { Modal, Toast } from "./ui";

const still = matchMedia("(prefers-reduced-motion: reduce)");
/** Płynne przejście między stronami. Bez wsparcia silnika strona zmienia się od razu. */
const morph = (f: () => void) => { if (document.startViewTransition && !still.matches && !document.hidden) document.startViewTransition(() => flushSync(f)); else f(); };
/** Krótkie potwierdzenia, których nie ma po co trzymać w powiadomieniach. */
const brief = new Set(["Skopiowano", "Zapisano", "Wszystko jest aktualne", "Nie ma nowszej wersji"]);
const dark = matchMedia("(prefers-color-scheme: dark)");

function App() {
  const [page, show] = useState<Page>("home");
  const trail = useRef<Page[]>([]), here = useRef<Page>("home");
  /** Przejście na stronę. Poprzednią zapamiętujemy dla przycisku powrotu. */
  const jump = useCallback((p: Page) => { if (p === here.current) return; trail.current = p === "home" ? [] : [...trail.current.filter((x) => x !== p), here.current].slice(-8); here.current = p; show(p); }, []);
  const setPage = useCallback((p: Page) => morph(() => jump(p)), [jump]);
  const back = useCallback(() => morph(() => { const p = trail.current.pop() ?? "home"; here.current = p; show(p); }), []);
  const [kind, setKind] = useState<Kind>("mod");
  const [instances, setInstances] = useState<Instance[] | null>(null);
  const [current, setCurrent] = useState("");
  const [settings, setSettings] = useState<Settings | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [running, setRunning] = useState<string[]>([]);
  const [progress, setProgress] = useState<Progress>({});
  const [logs, setLogs] = useState<Record<string, LogLine[]>>({});
  const [crash, setCrash] = useState<Record<string, Diagnosis>>({});
  const [social, setSocial] = useState<CoreEvent | null>(null);
  const [creating, setCreating] = useState<string | null>(null);
  const [start, setStart] = useState<"new" | "import">("new");
  const [notes, setNotes] = useState<Note[]>([]);
  const [tour, setTour] = useState(false);
  const [manual, setManual] = useState<string[]>([]);
  const [toasts, setToasts] = useState<{ id: number; text: string; bad?: boolean }[]>([]);
  const [sys, setSys] = useState(dark.matches);
  const [logging, setLogging] = useState(false);
  const [join, setJoin] = useState("");
  const [version, setVersion] = useState("");
  const [update, setUpdate] = useState<AppUpdate | null>(null);
  const [asking, setAsking] = useState(false);
  const [stats, setStats] = useState(false);

  const toast = useCallback((text: string, bad?: boolean) => {
    const id = Math.random();
    setToasts((t) => [...t.slice(-3), { id, text, bad }]);
    if (!brief.has(text)) setNotes((n) => [{ id, text, bad, at: Date.now() }, ...n].slice(0, 30));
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
      if (e.type === "progress") setProgress((p) => ({ ...p, [e.task]: { ...e, at: Date.now() } }));
      else if (e.type === "log") (buf.current[e.instance] ??= []).push(e);
      else if (e.type === "started") { setRunning((r) => [...r, e.instance]); buf.current[e.instance] = []; setLogs((l) => ({ ...l, [e.instance]: [] })); }
      else if (e.type === "exited") { setRunning((r) => r.filter((x) => x !== e.instance)); if (e.crash) setCrash((c) => ({ ...c, [e.instance]: e.crash! })); void reload(); }
      else if (e.type === "social") setSocial(e);
    });
    // Boczny przycisk myszy i Alt ze strzałką wracają tak jak w przeglądarce.
    const side = (e: globalThis.MouseEvent) => { if (e.button === 3) { e.preventDefault(); back(); } };
    const alt = (e: globalThis.KeyboardEvent) => { if (e.altKey && e.key === "ArrowLeft") { e.preventDefault(); back(); } };
    addEventListener("mouseup", side);
    addEventListener("keydown", alt);
    const th = () => setSys(dark.matches);
    dark.addEventListener("change", th);
    const link = (u: string[] | null) => { const l = u?.find((x) => x.startsWith("lisek://")); if (l) setCreating(l); };
    if (native) void getCurrent().then(link);
    const offLink = native ? onOpenUrl(link) : null;
    return () => { clearInterval(flush); removeEventListener("mouseup", side); removeEventListener("keydown", alt); void off.then((f) => f()); void offLink?.then((f) => f()); dark.removeEventListener("change", th); };
  }, [reload, loadAccounts, toast, back]);

  const night = settings?.theme === "dark" || (settings?.theme !== "light" && sys);
  useEffect(() => { document.documentElement.dataset.theme = night ? "dark" : "light"; }, [night]);

  // Nowa osoba zaczyna od wprowadzenia.
  const empty = instances?.length === 0;
  useEffect(() => { if (empty && !localStorage.getItem("wprowadzenie")) setTour(true); }, [empty]);

  if (!settings || !instances) return null;
  const inst = instances.find((i) => i.id === current) ?? instances[0];
  const account = accounts.find((a) => a.active);
  const closeTour = () => { localStorage.setItem("wprowadzenie", "1"); setTour(false); };
  const done = async (r: Installed) => { await reload(); setCurrent(r.instance.id); closeTour(); setPage("profile"); setCreating(null); setManual(r.manual); toast(`Profil „${r.instance.name}” jest gotowy`); };
  const login = () => { setLogging(true); void call<Account>("login").then((a) => toast(`Zalogowano jako ${a.name}`), (e) => toast(String(e), true)).finally(() => { setLogging(false); loadAccounts(); }); };
  const save = async (s: Settings) => { await call("save_settings", { settings: s }); setSettings(s); };
  const open = (id: string) => morph(() => { setCurrent(id); jump("profile"); });
  const home = page === "home", nick = account?.name ?? settings.skin_name;
  const canLogin = settings.ms_client_id ? login : undefined;
  const create = (from: "new" | "import" = "new") => { setStart(from); setCreating(""); };
  const play = { running: !!inst && running.includes(inst.id), demo: !account, login: account || demoAllowed ? undefined : login, progress: inst && progress[inst.id], reload,
    clearCrash: () => { if (inst) setCrash(({ [inst.id]: _, ...c }) => c); } };
  const prev = trail.current.at(-1);

  return (
    <Toast.Provider value={toast}>
      {tour ? <Tour settings={settings} night={night} locked={!!account} nick={nick} save={save} close={closeTour} bring={() => { closeTour(); create("import"); }} done={done} /> : <>
      {!home && <div className="backdrop"><Scene seed={inst?.id ?? "witaj"} night={night} cols={150} rows={34} moonless /></div>}
      <NavBar page={page} go={setPage} notes={notes} clearNotes={() => setNotes([])} progress={progress} nick={nick} account={account} login={canLogin} logging={logging} update={update} askUpdate={() => setAsking(true)} night={night} setNight={(v) => void save({ ...settings, theme: v ? "dark" : "light" }).catch((e) => toast(String(e), true))} stats={() => setStats(true)} />
      <main className={home ? "full" : ""}>
        {!home && page !== "profiles" && prev && <Back to={backTo[prev]} onClick={back} />}
        {home && <Home {...play} inst={inst} recent={instances} settings={settings} night={night} nick={nick} locked={!!account} crashed={!!inst && !!crash[inst.id]} pick={setCurrent} open={open} create={() => create()} grid={() => setPage("profiles")} save={save} />}
        {page === "profiles" && <Profiles {...play} inst={inst} recent={instances} night={night} active={running} pick={setCurrent} open={open} create={() => create()} />}
        {page === "profile" && inst && <Profile inst={inst} all={instances} settings={settings} night={night} {...play} logs={logs[inst.id] ?? []}
          crash={crash[inst.id]} browse={(k) => { setKind(k); setPage("browse"); }} removed={() => { setCurrent(""); void reload(); trail.current = []; setPage("profiles"); }} join={join} joined={() => setJoin("")} />}
        {page === "browse" && <Catalog inst={inst} all={instances} kind={kind} pick={setCurrent} done={done} goSettings={() => setPage("settings")} />}
        {page === "social" && <Social settings={settings} account={account} events={social} all={instances} onJoin={(id, a) => { setCurrent(id); setPage("profile"); setJoin(a); }} goSettings={() => setPage("settings")} />}
        {page === "wardrobe" && <Wardrobe account={account} nick={nick} settings={settings} save={save} />}
        {page === "settings" && <SettingsPage settings={settings} accounts={accounts} nick={nick} save={save} reloadAccounts={loadAccounts} login={canLogin} version={version} update={update} setUpdate={setUpdate} tour={() => setTour(true)} />}
      </main></>}
      {creating !== null && <NewProfile key={creating} code={creating} start={start} onClose={() => setCreating(null)} done={done} />}
      {stats && <Stats all={instances} onClose={() => setStats(false)} />}
      {asking && update && <Modal title={`Wersja ${update.version}`} onClose={() => setAsking(false)}>
        <p className="notes">{update.notes || "Poprawki i nowe funkcje."}</p><p>Launcher pobierze aktualizację i uruchomi się ponownie.</p>
        <footer><button onClick={() => setAsking(false)}>Później</button><button className="primary" onClick={() => { setAsking(false); void call("install_update").catch((e) => { setProgress(({ update: _, ...r }) => r); toast(String(e), true); }); }}>Zaktualizuj</button></footer></Modal>}
      {manual.length > 0 && <Modal title="Dodaj te pliki ręcznie" onClose={() => setManual([])}><p>Ich autorzy nie pozwalają na pobieranie przez inne programy albo plik nie pochodzi z katalogu.</p><ul>{manual.map((m) => <li key={m}>{m}</li>)}</ul></Modal>}
      {progress.modpack && progress.modpack.done < progress.modpack.total && <div className="float">{progress.modpack.stage} {progress.modpack.done}/{progress.modpack.total}</div>}
      <div className="toasts" aria-live="polite">{toasts.map((t) => <div key={t.id} className={t.bad ? "bad" : ""}>{t.text}</div>)}</div>
    </Toast.Provider>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
