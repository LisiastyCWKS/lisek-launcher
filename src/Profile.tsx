import { open, save } from "@tauri-apps/plugin-dialog";
import { Archive, Copy, FolderOpen, MoreHorizontal, Play, Plus, RefreshCw, RotateCcw, SearchX, Share2, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { type Backup, call, type Diagnosis, type Instance, type Item, type Kind, kindName, type Loader, loaderName, type Manifest, played, type Settings, size, type Update, when, type World } from "./api";
import { Bisect } from "./Bisect";
import { PlayButton, usePlay } from "./Play";
import { Scene } from "./Scene";
import { Shots } from "./Shots";
import { Confirm, Empty, Field, Icon, Modal, Switch, Tabs, useLoad, useTask, useToast } from "./ui";

export interface LogLine { level: string; line: string }
interface Props {
  inst: Instance; all: Instance[]; settings: Settings; night: boolean; running: boolean; demo: boolean;
  /** Podane, gdy przed grą trzeba się zalogować. */
  login?: () => void;
  progress?: { stage: string; done: number; total: number }; logs: LogLine[];
  crash?: Diagnosis; clearCrash: () => void; reload: () => Promise<void>; browse: (kind: Kind) => void; removed: () => void;
  /** Serwer, z którym połączyć grę zaraz po otwarciu profilu. */
  join: string; joined: () => void;
}
type Tab = "overview" | Exclude<Kind, "modpack"> | "worlds" | "shots" | "logs" | "settings";

export function Profile(p: Props) {
  const { inst } = p;
  const [tab, setTab] = useState<Tab>("overview");
  const [menu, setMenu] = useState(false);
  const [dialog, setDialog] = useState<"" | "share" | "sync" | "bisect" | "delete">("");
  const [changed, setChanged] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => setTab("overview"), [inst.id]);
  const kinds: Exclude<Kind, "modpack">[] = inst.loader === "vanilla" ? ["resourcepack", "datapack"] : ["mod", "resourcepack", "shader", "datapack"];
  useEffect(() => {
    if (!menu) return;
    const f = (e: Event) => { if (!(e instanceof KeyboardEvent) ? !menuRef.current?.contains(e.target as Node) : e.key === "Escape") setMenu(false); };
    addEventListener("pointerdown", f);
    addEventListener("keydown", f);
    return () => { removeEventListener("pointerdown", f); removeEventListener("keydown", f); };
  }, [menu]);
  const toast = useToast();
  const bisect = () => (p.login ? toast("Szukanie zepsutego moda ruszy razem z logowaniem w Lisku.") : setDialog("bisect"));
  const s = usePlay(p), { run, official, play, playOfficial, preparing, pct } = s;
  useEffect(() => { if (p.join) { p.joined(); play(p.join); } }, [p.join]);
  const act = (f: () => void) => () => { setMenu(false); f(); };

  return (
    <section className="profile">
      <div className="title">
        <Scene seed={inst.id} night={p.night} cols={40} rows={32} className="cover" />
        <div>
          <h1>{inst.name}</h1>
          <p>Minecraft {inst.mc}, {loaderName[inst.loader]}{inst.loader_version && ` ${inst.loader_version}`}, {played(inst.play_seconds)}</p>
        </div>
        <PlayButton p={p} s={s} />
        <div className="menuwrap" ref={menuRef}>
          <button className="icon big" aria-label="Więcej" aria-expanded={menu} onClick={() => setMenu(!menu)}><MoreHorizontal size={20} /></button>
          {menu && <div className="menu">
            {p.demo && official && !p.login && !p.running && <button onClick={act(() => play(null))}><Play size={16} /> Graj w demo</button>}
            {!p.demo && official && !p.running && <button onClick={act(playOfficial)}><Play size={16} /> Graj przez oficjalny launcher</button>}
            <button onClick={act(() => run(() => call("open_folder", { id: inst.id })))}><FolderOpen size={16} /> Otwórz folder</button>
            <button onClick={act(() => setDialog("share"))}><Share2 size={16} /> Udostępnij</button>
            <button onClick={act(() => setDialog("sync"))}><RefreshCw size={16} /> Kopiuj ustawienia do…</button>
            <button onClick={act(() => run(() => call("duplicate_instance", { id: inst.id }), "Profil powielony").then(p.reload))}><Copy size={16} /> Powiel</button>
            {inst.loader !== "vanilla" && <button onClick={act(bisect)}><SearchX size={16} /> Znajdź zepsuty mod</button>}
            <button className="red" onClick={act(() => setDialog("delete"))}><Trash2 size={16} /> Usuń profil</button>
          </div>}
        </div>
      </div>
      {preparing && <div className="bar" role="progressbar" aria-valuenow={pct}><i style={{ width: `${pct}%` }} /><span>{p.progress?.stage ?? "Przygotowanie"}</span></div>}
      {p.crash && <Report d={p.crash} title="Gra została przerwana" onClose={p.clearCrash} onLogs={() => setTab("logs")} onBisect={inst.loader !== "vanilla" ? bisect : undefined} />}
      <Tabs value={tab} onChange={setTab} items={[["overview", "Przegląd"], ...kinds.map((k) => [k, kindName[k]] as [Tab, string]), ["worlds", "Światy"], ["shots", "Zrzuty"], ["logs", "Logi"], ["settings", "Ustawienia"]]} />
      {tab === "overview" && <Overview key={`${inst.id}${changed}`} inst={inst} kinds={kinds} go={setTab} />}
      {kinds.some((k) => k === tab) && <Content key={`${inst.id}${changed}${tab}`} inst={inst} kind={tab as Kind} browse={p.browse} />}
      {tab === "shots" && <Shots key={inst.id} id={inst.id} />}
      {tab === "worlds" && <Worlds key={inst.id} inst={inst} reload={p.reload} running={p.running} />}
      {tab === "logs" && <Logs key={inst.id} id={inst.id} live={p.logs} running={p.running} />}
      {tab === "settings" && <Options key={inst.id} inst={inst} settings={p.settings} reload={p.reload} />}
      {dialog === "share" && <Share inst={inst} onClose={() => setDialog("")} social={!!p.settings.social_url} />}
      {dialog === "sync" && <Sync inst={inst} all={p.all} onClose={() => setDialog("")} />}
      {dialog === "bisect" && <Bisect inst={inst} onClose={() => setDialog("")} onDone={() => { setChanged(changed + 1); p.clearCrash(); setTab("mod"); }} />}
      {dialog === "delete" && <Confirm title="Usunąć profil?" text={`„${inst.name}” zniknie razem ze światami i modami. Kopie zapasowe światów zostaną w folderze launchera.`} action="Usuń profil"
        onYes={() => run(() => call("delete_instance", { id: inst.id }), "Profil usunięty").then((ok) => ok && p.removed())} onClose={() => setDialog("")} />}
    </section>
  );
}

function Report({ d, title, onClose, onLogs, onBisect }: { d: Diagnosis; title?: string; onClose?: () => void; onLogs?: () => void; onBisect?: () => void }) {
  if (!title && !d.problems.length) return null;
  return (
    <div className="report" role="alert">
      {title && <h3>{title}</h3>}
      {d.problems.length ? <ul>{d.problems.map((x, i) => <li key={i}><b>{x.title}</b>{x.detail && <span>{x.detail}</span>}<em>{x.fix}</em></li>)}</ul> : <p>Nie rozpoznano przyczyny. Pełny zapis jest w zakładce Logi.</p>}
      {onClose && <footer>{onBisect && <button onClick={onBisect}>Znajdź zepsuty mod</button>}<button onClick={onLogs}>Pokaż logi</button><button onClick={onClose}>Zamknij</button></footer>}
    </div>
  );
}

function Overview({ inst, kinds, go }: { inst: Instance; kinds: Kind[]; go: (t: Tab) => void }) {
  const items = useLoad<Item[]>(() => call("content", { id: inst.id }), [inst.id], []);
  const worlds = useLoad<World[]>(() => call("worlds", { id: inst.id }), [inst.id], []);
  const shots = useLoad<{ name: string }[]>(() => call("screenshots", { id: inst.id }), [inst.id], []);
  const tiles: [Tab, string, number][] = [...kinds.map((k) => [k as Tab, kindName[k], items.data.filter((i) => i.kind === k && i.enabled).length] as [Tab, string, number]), ["worlds", "Światy", worlds.data.length], ["shots", "Zrzuty", shots.data.length]];
  const last = [...worlds.data].sort((a, b) => b.modified - a.modified)[0];
  return (
    <>
      <div className="tiles">{tiles.map(([t, n, c]) => <button key={t} onClick={() => go(t)}><b>{c}</b><span>{n}</span></button>)}</div>
      <dl className="sum">
        <div><dt>Ostatnia gra</dt><dd>{inst.last_played ? when(inst.last_played) : "Jeszcze nie"}</dd></div>
        <div><dt>Czas gry</dt><dd>{inst.play_seconds < 60 ? "Brak" : played(inst.play_seconds).replace(" gry", "")}</dd></div>
        {last && <div><dt>Ostatni świat</dt><dd>{last.folder}</dd></div>}
        <div><dt>Kopia przed startem</dt><dd>{inst.backup_on_launch ? "Włączona" : "Wyłączona"}</dd></div>
        <div><dt>Utworzono</dt><dd>{when(inst.created)}</dd></div>
      </dl>
    </>
  );
}

function Content({ inst, kind, browse }: { inst: Instance; kind: Kind; browse: (k: Kind) => void }) {
  const list = useLoad<Item[]>(() => call("content", { id: inst.id }), [inst.id], []);
  const [updates, setUpdates] = useState<Update[] | null>(null);
  const [busy, run] = useTask();
  const [filter, setFilter] = useState("");
  const [del, setDel] = useState<Item>();
  const toast = useToast();
  const items = list.data.filter((i) => i.kind === kind && (i.source?.title ?? i.name).toLowerCase().includes(filter.toLowerCase()));
  const check = () => run(async () => {
    const u = await call<Update[]>("updates", { id: inst.id });
    setUpdates(u);
    if (!u.length) toast("Wszystko jest aktualne");
  });
  const apply = (us: Update[]) => run(async () => {
    for (const u of us) {
      await call("apply_update", { id: inst.id, path: u.path, version: u.version });
      setUpdates((x) => x?.filter((y) => y !== u) ?? null);
    }
    list.reload();
  }, "Zaktualizowano");
  const addFile = () => run(async () => {
    const f = await open({ filters: [{ name: kindName[kind], extensions: kind === "mod" ? ["jar"] : ["zip"] }] });
    if (f) { await call("add_local", { id: inst.id, kind, file: f, world: null }); list.reload(); }
  });
  return (
    <>
      <div className="toolbar">
        <input type="search" placeholder="Szukaj w profilu" aria-label="Szukaj w profilu" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <button disabled={busy} onClick={updates?.length ? () => apply(updates) : check}><RefreshCw size={16} className={busy ? "spin" : ""} /> {updates?.length ? `Aktualizuj wszystko (${updates.length})` : "Sprawdź aktualizacje"}</button>
        {kind !== "datapack" && <button disabled={busy} onClick={addFile}>Dodaj plik</button>}
        <button className="primary" onClick={() => browse(kind)}><Plus size={16} /> Dodaj</button>
      </div>
      {list.error && <Empty>{list.error}</Empty>}
      {!list.loading && !items.length && !list.error && <Empty>{filter ? "Nic nie pasuje do wyszukiwania." : <>Tu jeszcze nic nie ma. <button className="link" onClick={() => browse(kind)}>Przeglądaj katalog</button></>}</Empty>}
      <ul className="rows">
        {items.map((i) => {
          const u = updates?.find((x) => x.path === i.path);
          return (
            <li key={i.path} className={i.enabled ? "" : "off"}>
              <Icon src={i.source?.icon} name={i.source?.title ?? i.name} />
              <div><b>{i.source?.title ?? i.name}</b><small>{i.source?.number || i.name}, {size(i.size)}</small></div>
              {u && <button disabled={busy} onClick={() => apply([u])}>Aktualizuj do {u.to}</button>}
              <Switch on={i.enabled} label={`Włącz ${i.source?.title ?? i.name}`} onChange={(v) => run(() => call("toggle_content", { id: inst.id, path: i.path, enabled: v })).then(list.reload)} />
              <button className="icon" aria-label={`Usuń ${i.name}`} onClick={() => setDel(i)}><Trash2 size={16} /></button>
            </li>
          );
        })}
      </ul>
      {del && <Confirm title="Usunąć z profilu?" text={`Plik ${del.name} zostanie usunięty.`} action="Usuń" onYes={() => run(() => call("remove_content", { id: inst.id, path: del.path })).then(list.reload)} onClose={() => setDel(undefined)} />}
    </>
  );
}

function Worlds({ inst, reload, running }: { inst: Instance; reload: () => Promise<void>; running: boolean }) {
  const w = useLoad<World[]>(() => call("worlds", { id: inst.id }), [inst.id], []);
  const b = useLoad<Backup[]>(() => call("backups", { id: inst.id }), [inst.id], []);
  const [busy, run] = useTask();
  const [ask, setAsk] = useState<{ b: Backup; del: boolean }>();
  return (
    <>
      <div className="line"><div><b>Kopia przed każdym startem</b><small>Zapisuje wszystkie światy, zanim włączy się gra.</small></div>
        <Switch on={inst.backup_on_launch} label="Kopia przed startem" onChange={(v) => run(() => call("save_instance", { instance: { ...inst, backup_on_launch: v } })).then(reload)} /></div>
      <h3>Światy</h3>
      {!w.loading && !w.data.length && <Empty>Nie ma jeszcze światów. Pojawią się po pierwszej grze.</Empty>}
      <ul className="rows">{w.data.map((x) => (
        <li key={x.folder}><div><b>{x.folder}</b><small>{size(x.size)}, ostatnio {when(x.modified)}</small></div>
          <button disabled={busy} onClick={() => run(() => call("backup_world", { id: inst.id, world: x.folder }), "Kopia gotowa").then(b.reload)}><Archive size={16} /> Zrób kopię</button></li>
      ))}</ul>
      {b.data.length > 0 && <h3>Kopie zapasowe</h3>}
      <ul className="rows">{b.data.map((x) => (
        <li key={x.file}><div><b>{x.world}</b><small>{when(x.created)}, {size(x.size)}</small></div>
          <button disabled={busy || running} onClick={() => setAsk({ b: x, del: false })}><RotateCcw size={16} /> Przywróć</button>
          <button className="icon" aria-label="Usuń kopię" onClick={() => setAsk({ b: x, del: true })}><Trash2 size={16} /></button></li>
      ))}</ul>
      {ask && <Confirm title={ask.del ? "Usunąć kopię?" : "Przywrócić świat?"} action={ask.del ? "Usuń kopię" : "Przywróć"} onClose={() => setAsk(undefined)}
        text={ask.del ? "Tej kopii nie da się odzyskać." : `Świat „${ask.b.world}” wróci do stanu z ${when(ask.b.created)}. Obecny stan najpierw zapiszemy jako nową kopię.`}
        onYes={() => run(() => call(ask.del ? "delete_backup" : "restore_backup", { id: inst.id, file: ask.b.file }), ask.del ? "Kopia usunięta" : "Świat przywrócony").then(() => { w.reload(); b.reload(); })} />}
    </>
  );
}

function Logs({ id, live, running }: { id: string; live: LogLine[]; running: boolean }) {
  const files = useLoad<{ name: string; size: number }[]>(() => call("log_files", { id }), [id, running], []);
  const [file, setFile] = useState(live.length ? "" : "latest");
  const [level, setLevel] = useState("all");
  const [q, setQ] = useState("");
  const name = file === "latest" ? files.data[0]?.name ?? "" : file;
  const log = useLoad<[string, Diagnosis] | null>(() => (name ? call("read_log", { id, name }) : Promise.resolve(null)), [id, name], null);
  const lines: LogLine[] = useMemo(() => {
    if (!name) return live;
    let last = "info";
    return (log.data?.[0] ?? "").split("\n").slice(-6000).map((line) => {
      const m = line.match(/\/(INFO|WARN|ERROR|FATAL|DEBUG)\]/)?.[1];
      if (m) last = m === "FATAL" ? "error" : m.toLowerCase();
      return { level: last, line };
    });
  }, [name, live, log.data]);
  const shown = useMemo(() => lines.filter((l) => (level === "all" || l.level === level || (level === "warn" && l.level === "error")) && l.line.toLowerCase().includes(q.toLowerCase())).slice(-2000), [lines, level, q]);
  const box = useRef<HTMLPreElement>(null);
  const stick = useRef(true);
  useEffect(() => { if (stick.current && box.current) box.current.scrollTop = box.current.scrollHeight; }, [shown]);
  return (
    <>
      <div className="toolbar">
        <select aria-label="Plik logu" value={name} onChange={(e) => setFile(e.target.value)}><option value="">Bieżąca gra</option>{files.data.map((f) => <option key={f.name}>{f.name}</option>)}</select>
        <select aria-label="Poziom" value={level} onChange={(e) => setLevel(e.target.value)}><option value="all">Wszystko</option><option value="warn">Ostrzeżenia i błędy</option><option value="error">Tylko błędy</option></select>
        <input type="search" placeholder="Szukaj w logu" aria-label="Szukaj w logu" value={q} onChange={(e) => setQ(e.target.value)} />
        <button onClick={() => navigator.clipboard.writeText(shown.map((l) => l.line).join("\n"))}><Copy size={16} /> Kopiuj</button>
      </div>
      {name && log.data && <Report d={log.data[1]} />}
      {shown.length ? <pre className="log" ref={box} tabIndex={0} onScroll={(e) => { const t = e.currentTarget; stick.current = t.scrollHeight - t.scrollTop - t.clientHeight < 40; }}>{shown.map((l, i) => <div key={i} className={l.level}>{l.line}</div>)}</pre>
        : <Empty>{log.loading && name ? "Wczytywanie…" : "Brak wpisów. Po uruchomieniu gry zobaczysz tu jej log."}</Empty>}
    </>
  );
}

function Options({ inst, settings, reload }: { inst: Instance; settings: Settings; reload: () => Promise<void> }) {
  const [v, setV] = useState(inst);
  const [busy, run] = useTask();
  const man = useLoad<Manifest | null>(() => call("manifest"), [], null);
  const lv = useLoad<{ version: string; stable: boolean }[]>(() => (v.loader === "vanilla" ? Promise.resolve([]) : call("loader_versions", { loader: v.loader, mc: v.mc })), [v.loader, v.mc], []);
  const set = (x: Partial<Instance>) => setV({ ...v, ...x });
  const pick = lv.data.find((x) => x.stable)?.version ?? lv.data[0]?.version ?? "";
  const known = lv.data.some((x) => x.version === v.loader_version);
  const lvv = v.loader === "vanilla" ? "" : known || lv.loading || lv.error ? v.loader_version : pick;
  const moved = v.mc !== inst.mc || v.loader !== inst.loader;
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); void run(() => call("save_instance", { instance: { ...v, loader_version: lvv } }), "Zapisano").then(reload); }}>
      <Field label="Nazwa"><input required value={v.name} onChange={(e) => set({ name: e.target.value })} /></Field>
      <div className="cols">
        <Field label="Wersja gry"><select value={v.mc} onChange={(e) => set({ mc: e.target.value })}>{!man.data?.versions.some((x) => x.id === v.mc) && <option>{v.mc}</option>}{man.data?.versions.filter((x) => x.type === "release" || x.id === v.mc).map((x) => <option key={x.id}>{x.id}</option>)}</select></Field>
        <Field label="Loader"><select value={v.loader} onChange={(e) => set({ loader: e.target.value as Loader })}>{Object.entries(loaderName).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Field>
        {v.loader !== "vanilla" && <Field label="Wersja loadera"><select value={lvv} onChange={(e) => set({ loader_version: e.target.value })}>{!known && lvv && <option>{lvv}</option>}{lv.data.map((x) => <option key={x.version} value={x.version}>{x.version}{x.stable ? "" : " (testowa)"}</option>)}</select></Field>}
      </div>
      {!lv.loading && v.loader !== "vanilla" && !lv.data.length && <p className="warn">{loaderName[v.loader]} nie ma jeszcze wydania dla Minecrafta {v.mc}.</p>}
      {moved && <p className="warn">Po zmianie wersji lub loadera zaktualizuj mody. Zrób też kopię światów, bo starsza gra może ich nie otworzyć.</p>}
      <Memory value={v.memory_mb} fallback={settings.memory_mb} onChange={(m) => set({ memory_mb: m })} />
      <Field label="Argumenty JVM" hint="Puste pole oznacza argumenty z ustawień launchera."><input spellCheck={false} value={v.jvm_args ?? ""} placeholder={settings.jvm_args} onChange={(e) => set({ jvm_args: e.target.value || null })} /></Field>
      <Field label="Własna Java" hint="Puste pole: launcher sam pobierze właściwą wersję."><input spellCheck={false} value={v.java_path ?? ""} onChange={(e) => set({ java_path: e.target.value || null })} /></Field>
      <footer><button className="primary" disabled={busy || (v.loader !== "vanilla" && !lvv)}>Zapisz</button></footer>
    </form>
  );
}
export function Memory({ value, fallback, onChange }: { value: number | null; fallback: number; onChange: (v: number | null) => void }) {
  const m = value ?? fallback;
  return (
    <div className="field"><span>Pamięć RAM: {(m / 1024).toLocaleString("pl-PL")} GB{value === null ? " (domyślnie)" : ""}</span>
      <div className="inline"><input type="range" aria-label="Pamięć RAM" min={1024} max={16384} step={512} value={m} onChange={(e) => onChange(+e.target.value)} />
        {value !== null && value !== fallback && <button type="button" onClick={() => onChange(null)}>Przywróć domyślną</button>}</div>
      <small>Dla czystej gry wystarczą 2–4 GB, dla dużych modpacków 6–8 GB.</small></div>
  );
}

function Share({ inst, onClose, social }: { inst: Instance; onClose: () => void; social: boolean }) {
  const code = useLoad<string>(() => call("share_code", { id: inst.id }), [inst.id], "");
  const [link, setLink] = useState("");
  const [busy, run] = useTask();
  const toast = useToast();
  const copy = (t: string) => navigator.clipboard.writeText(t).then(() => toast("Skopiowano"));
  return (
    <Modal title="Udostępnij profil" onClose={onClose}>
      <p>Kod zawiera wersję gry i listę modów z Modrinth i CurseForge. Druga osoba wkleja go w „Nowy profil”.</p>
      <textarea readOnly rows={4} aria-label="Kod profilu" value={code.error || code.data} onFocus={(e) => e.currentTarget.select()} />
      <div className="inline"><button className="primary" disabled={!code.data} onClick={() => copy(code.data)}>Kopiuj kod</button><button disabled={!code.data} onClick={() => copy("lisek://import/" + code.data)}>Kopiuj link</button></div>
      <h3>Z konfiguracją i własnymi plikami</h3>
      <p>Modpack zawiera też foldery ustawień oraz pliki spoza katalogów.</p>
      <div className="inline">
        <button disabled={busy} onClick={() => run(async () => { const f = await save({ defaultPath: `${inst.name}.mrpack`, filters: [{ name: "Modpack", extensions: ["mrpack"] }] }); if (f) { await call("export_pack", { id: inst.id, file: f }); toast("Modpack zapisany"); } })}>Zapisz jako .mrpack</button>
        <button disabled={busy || !social} title={social ? "" : "Ustaw serwer społeczności w Ustawieniach"} onClick={() => run(async () => setLink(await call("publish_pack", { id: inst.id })))}>Wyślij i utwórz link</button>
      </div>
      {link && <div className="inline"><input readOnly value={link} aria-label="Link do modpacka" /><button onClick={() => copy(link)}>Kopiuj</button></div>}
    </Modal>
  );
}

const SYNC: [string, string][] = [["options", "Ustawienia gry i sterowanie"], ["servers", "Lista serwerów"], ["config", "Konfiguracja modów"], ["resourcepacks", "Resource packi"], ["shaderpacks", "Shadery"]];
function Sync({ inst, all, onClose }: { inst: Instance; all: Instance[]; onClose: () => void }) {
  const [to, setTo] = useState<string[]>([]);
  const [items, setItems] = useState(["options", "servers"]);
  const [busy, run] = useTask();
  const flip = (l: string[], x: string) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x]);
  const others = all.filter((i) => i.id !== inst.id);
  return (
    <Modal title={`Kopiuj z „${inst.name}”`} onClose={onClose}>
      <fieldset><legend>Co skopiować</legend>{SYNC.map(([k, n]) => <label key={k} className="check"><input type="checkbox" checked={items.includes(k)} onChange={() => setItems(flip(items, k))} />{n}</label>)}</fieldset>
      <fieldset><legend>Do których profili</legend>{others.length ? others.map((i) => <label key={i.id} className="check"><input type="checkbox" checked={to.includes(i.id)} onChange={() => setTo(flip(to, i.id))} />{i.name} <small>{i.mc}</small></label>) : "Nie masz innych profili."}</fieldset>
      <p>Nadpisane pliki ustawień zostaną w folderze sync-backup profilu docelowego.</p>
      <footer><button onClick={onClose}>Anuluj</button><button className="primary" disabled={busy || !to.length || !items.length} onClick={() => run(() => call("sync_instances", { from: inst.id, to, items }), "Skopiowano").then((ok) => ok && onClose())}>Kopiuj</button></footer>
    </Modal>
  );
}
