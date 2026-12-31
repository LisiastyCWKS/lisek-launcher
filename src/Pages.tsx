import { open } from "@tauri-apps/plugin-dialog";
import { Download, ExternalLink, LogIn, Send, UserPlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { type Account, type AppUpdate, call, count, type CoreEvent, type Found, type Friend, type Hit, type Installed, type Instance, type Kind, kindName, type Loader, loaderName, type Manifest, type Provider, type Settings, type World } from "./api";
import { Memory } from "./Profile";
import { Empty, Field, Icon, Modal, Switch, Tabs, useLoad, useTask, useToast } from "./ui";

export function Browse({ inst, all, kind: k0, pick, done }: { inst?: Instance; all: Instance[]; kind: Kind; pick: (id: string) => void; done: (i: Installed) => void }) {
  const [provider, setProvider] = useState<Provider>("modrinth");
  const [kind, setKind] = useState<Kind>(k0);
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [world, setWorld] = useState("");
  const [busyId, setBusyId] = useState("");
  const [got, setGot] = useState<string[]>([]);
  const [, run] = useTask();
  const toast = useToast();
  useEffect(() => { const t = setTimeout(() => { setQuery(q); setPage(0); }, 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => setGot([]), [inst?.id]);
  const pack = kind === "modpack";
  const res = useLoad<[Hit[], number]>(() => call("search", { query: { provider, kind, query, mc: pack ? null : inst?.mc ?? null, loader: pack ? null : inst?.loader ?? null, offset: page * 20 } }), [provider, kind, query, page, inst?.id], [[], 0]);
  const worlds = useLoad<World[]>(() => (kind === "datapack" && inst ? call("worlds", { id: inst.id }) : Promise.resolve([])), [kind, inst?.id], []);
  const w = world || worlds.data[0]?.folder || null;
  const install = (h: Hit) => {
    setBusyId(h.id);
    void run(async () => {
      if (pack) return done(await call<Installed>("install_modpack", { provider, project: h.id, version: null }));
      const l = await call<string[]>("install_content", { id: inst!.id, provider, kind, project: h.id, version: null, world: w });
      setGot((g) => [...g, h.id]);
      toast(l.length > 1 ? `Zainstalowano ${h.title} i ${l.length - 1} wymagane` : `Zainstalowano ${h.title}`);
    }).finally(() => setBusyId(""));
  };
  const blocked = !pack && (!inst || (kind === "mod" && inst.loader === "vanilla") || (kind === "datapack" && !w));
  return (
    <section className="page">
      <h1>Katalog</h1>
      <Tabs value={kind} onChange={(k) => { setKind(k); setPage(0); }} items={(["mod", "resourcepack", "shader", "datapack", "modpack"] as Kind[]).map((k) => [k, kindName[k]])} />
      <div className="toolbar">
        <input type="search" autoFocus placeholder={`Szukaj: ${kindName[kind].toLowerCase()}`} aria-label="Szukaj w katalogu" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Źródło" value={provider} onChange={(e) => { setProvider(e.target.value as Provider); setPage(0); }}><option value="modrinth">Modrinth</option><option value="curseforge">CurseForge</option></select>
        {!pack && <select aria-label="Instaluj do profilu" value={inst?.id ?? ""} onChange={(e) => pick(e.target.value)}>{!inst && <option value="">Wybierz profil</option>}{all.map((i) => <option key={i.id} value={i.id}>Do: {i.name}</option>)}</select>}
        {kind === "datapack" && <select aria-label="Świat" value={w ?? ""} onChange={(e) => setWorld(e.target.value)}>{!worlds.data.length && <option value="">Brak światów</option>}{worlds.data.map((x) => <option key={x.folder}>{x.folder}</option>)}</select>}
      </div>
      {kind === "mod" && inst?.loader === "vanilla" && <p className="warn">Ten profil nie ma loadera. Wybierz Fabric, Quilt, Forge lub NeoForge w ustawieniach profilu.</p>}
      {res.error ? <Empty>{res.error}</Empty> : !res.loading && !res.data[0].length && <Empty>Brak wyników{inst && !pack ? ` dla Minecrafta ${inst.mc}` : ""}.</Empty>}
      <ul className={"rows" + (res.loading ? " dim" : "")}>{res.data[0].map((h) => (
        <li key={h.id}><Icon src={h.icon} name={h.title} /><div><b>{h.title}</b><span>{h.description}</span><small>{h.author}, {count(h.downloads)} pobrań</small></div>
          {h.url && <button className="icon" aria-label={`Strona ${h.title}`} onClick={() => run(() => call("open_page", { url: h.url }))}><ExternalLink size={16} /></button>}
          <button className="primary" disabled={blocked || !!busyId || got.includes(h.id)} onClick={() => install(h)}><Download size={16} /> {busyId === h.id ? "Instalowanie…" : got.includes(h.id) ? "Zainstalowano" : "Zainstaluj"}</button></li>
      ))}</ul>
      {res.data[1] > 20 && <div className="pager"><button disabled={!page} onClick={() => setPage(page - 1)}>Poprzednie</button><span>Strona {page + 1} z {count(Math.ceil(res.data[1] / 20))}</span><button disabled={(page + 1) * 20 >= res.data[1]} onClick={() => setPage(page + 1)}>Następne</button></div>}
    </section>
  );
}

export function NewProfile({ onClose, done, code: c0 }: { onClose: () => void; done: (i: Installed) => void; code: string }) {
  const [tab, setTab] = useState<"new" | "code" | "import">(c0 ? "code" : "new");
  const [name, setName] = useState("");
  const [mc, setMc] = useState("");
  const [snap, setSnap] = useState(false);
  const [loader, setLoader] = useState<Loader>("fabric");
  const [presets, setPresets] = useState<string[]>(["optimize"]);
  const [code, setCode] = useState(c0);
  const [busy, run] = useTask();
  const toast = useToast();
  const man = useLoad<Manifest | null>(() => call("manifest"), [], null);
  const pre = useLoad<[string, string, string, string[]][]>(() => call("presets"), [], []);
  const found = useLoad<Found[]>(() => call("detect_imports"), [], []);
  const v = mc || man.data?.latest.release || "";
  const create = () => run(async () => {
    const instance = await call<Instance>("create_instance", { name: name || `Minecraft ${v}`, mc: v, loader, version: null });
    const manual: string[] = [];
    if (loader !== "vanilla") for (const p of presets) manual.push(...(await call<string[]>("install_preset", { id: instance.id, preset: p })));
    if (manual.length) toast(`Pominięto mody bez wersji dla ${v}: ${manual.map((m) => m.split(":")[0]).join(", ")}`, true);
    done({ instance, manual: [] });
  });
  const bring = (f: Found) => run(async () => done({ instance: await call("import_instance", { found: f }), manual: [] }));
  return (
    <Modal title="Nowy profil" onClose={onClose} wide>
      <Tabs value={tab} onChange={setTab} items={[["new", "Od zera"], ["code", "Z kodu lub pliku"], ["import", "Z innego launchera"]]} />
      {tab === "new" && <form className="form" onSubmit={(e) => { e.preventDefault(); void create(); }}>
        <Field label="Nazwa"><input autoFocus value={name} placeholder={`Minecraft ${v}`} maxLength={60} onChange={(e) => setName(e.target.value)} /></Field>
        <div className="cols">
          <Field label="Wersja gry"><select value={v} onChange={(e) => setMc(e.target.value)}>{man.data?.versions.filter((x) => snap || x.type === "release").map((x) => <option key={x.id}>{x.id}</option>)}</select></Field>
          <Field label="Loader"><select value={loader} onChange={(e) => setLoader(e.target.value as Loader)}>{Object.entries(loaderName).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Field>
        </div>
        <label className="check"><input type="checkbox" checked={snap} onChange={() => setSnap(!snap)} />Pokaż wersje testowe i archiwalne</label>
        {man.error && <p className="warn">{man.error}</p>}
        {loader !== "vanilla" && <fieldset><legend>Dodaj na start</legend>{pre.data.map(([id, n, d]) => <label key={id} className="check"><input type="checkbox" checked={presets.includes(id)} onChange={() => setPresets(presets.includes(id) ? presets.filter((x) => x !== id) : [...presets, id])} /><span>{n}<small>{d}</small></span></label>)}</fieldset>}
        <footer><button type="button" onClick={onClose}>Anuluj</button><button className="primary" disabled={busy || !v}>{busy ? "Tworzenie…" : "Utwórz profil"}</button></footer>
      </form>}
      {tab === "code" && <div className="form">
        <Field label="Kod lub link" hint="Zaczyna się od LISEK1- albo lisek://. Importuj tylko od osób, którym ufasz: mody mogą uruchamiać dowolny kod."><textarea rows={4} spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)} /></Field>
        <footer><button disabled={busy} onClick={() => run(async () => { const f = await open({ filters: [{ name: "Modpack", extensions: ["mrpack", "zip"] }] }); if (f) done(await call("install_pack_file", { file: f })); })}>Wybierz plik modpacka</button>
          <button className="primary" disabled={busy || !code.trim()} onClick={() => run(async () => done(await call("import_code", { code })))}>{busy ? "Importowanie…" : "Importuj"}</button></footer>
      </div>}
      {tab === "import" && <div className="form">
        <p>Kopiujemy pliki do nowego profilu. Oryginał zostaje bez zmian.</p>
        {!found.loading && !found.data.length && <Empty>Nie znaleziono instancji MultiMC, Prism, CurseForge ani Modrinth App.</Empty>}
        <ul className="rows">{found.data.map((f) => <li key={f.game_dir}><div><b>{f.name}</b><small>{f.launcher}, {f.mc}, {loaderName[f.loader]}</small></div><button disabled={busy} onClick={() => bring(f)}>Importuj</button></li>)}</ul>
        <footer><button disabled={busy} onClick={() => run(async () => { const d = await open({ directory: true }); if (!d) return; const l = await call<Found[]>("scan_import", { dir: d }); if (!l.length) throw "W tym folderze nie ma znanej instancji"; found.setData(l); })}>Wskaż folder</button></footer>
      </div>}
    </Modal>
  );
}

interface Msg { from: string; text: string; ts: number }
/** Adres podał znajomy, więc pokazujemy go przed połączeniem. */
function Join({ friend, all, onClose, onJoin }: { friend: Friend; all: Instance[]; onClose: () => void; onJoin: (id: string, address: string) => void }) {
  const { address, mc } = friend.join!;
  const list = [...all].sort((a, b) => Number(b.mc === mc) - Number(a.mc === mc));
  const [id, setId] = useState(list[0]?.id ?? "");
  const sel = list.find((i) => i.id === id);
  return (
    <Modal title={`Dołącz do gracza ${friend.name}`} onClose={onClose}>
      <p>Serwer: <b className="address">{address}</b>{mc && `, Minecraft ${mc}`}</p>
      {list.length ? <Field label="Profil"><select value={id} onChange={(e) => setId(e.target.value)}>{list.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.mc} {loaderName[i.loader]})</option>)}</select></Field> : <p className="warn">Najpierw utwórz profil{mc && ` z wersją ${mc}`}.</p>}
      {sel && mc && sel.mc !== mc && <p className="warn">Znajomy gra w {mc}, a ten profil ma {sel.mc}. Serwer może go nie wpuścić.</p>}
      <footer><button onClick={onClose}>Anuluj</button><button className="primary" disabled={!sel} onClick={() => onJoin(id, address)}>Uruchom i dołącz</button></footer>
    </Modal>
  );
}

export function Social({ settings, account, events, goSettings, all, onJoin }: { all: Instance[]; onJoin: (id: string, address: string) => void; settings: Settings; account?: Account; events: CoreEvent | null; goSettings: () => void }) {
  const [on, setOn] = useState(false);
  const [me, setMe] = useState("");
  const [friends, setFriends] = useState<Friend[]>([]);
  const [peer, setPeer] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [joining, setJoining] = useState<Friend>();
  const [busy, run] = useTask();
  const end = useRef<HTMLDivElement>(null);
  const load = () => call<{ me: { uuid: string }; friends: Friend[] }>("social_call", { method: "GET", path: "/friends", body: null }).then((r) => { setMe(r.me.uuid); setFriends(r.friends); }, () => {});
  useEffect(() => { void call<boolean>("social_online").then((v) => { setOn(v); if (v) void load(); }); }, []);
  useEffect(() => {
    if (events?.type !== "social") return;
    const p = events.payload;
    if (p.t === "connected") { setOn(true); void load(); }
    if (p.t === "disconnected") setOn(false);
    if (p.t === "friends_changed" || p.t === "presence") void load();
    if (p.t === "chat" && (p.from === peer || p.to === peer)) setMsgs((m) => [...m, p as unknown as Msg]);
  }, [events]);
  useEffect(() => { setMsgs([]); if (peer) void run(async () => setMsgs(await call("social_call", { method: "GET", path: `/chat/${peer}`, body: null }))); }, [peer]);
  useEffect(() => { void end.current?.scrollIntoView({ block: "end" }); }, [msgs]);
  const post = (path: string, body: unknown, ok?: string) => run(() => call("social_call", { method: "POST", path, body }), ok).then(() => void load());
  if (!on) return (
    <section className="page"><h1>Znajomi</h1><Empty>{!settings.social_url ? <>Podaj adres serwera społeczności, aby korzystać ze znajomych, czatu i szafki. <button className="link" onClick={goSettings}>Otwórz ustawienia</button></> : !account ? "Zaloguj się kontem Microsoft, aby zobaczyć znajomych." : <button className="primary" disabled={busy} onClick={() => run(() => call("social_connect")).then((ok) => { if (ok) { setOn(true); void load(); } })}>{busy ? "Łączenie…" : "Połącz"}</button>}</Empty></section>
  );
  const sel = friends.find((f) => f.uuid === peer && f.state === "friend");
  return (
    <section className="page social">
      <aside>
        <h1>Znajomi</h1>
        <form className="inline" onSubmit={(e) => { e.preventDefault(); void post("/friends/request", { name }, "Zaproszenie wysłane"); setName(""); }}><input required placeholder="Nick gracza" aria-label="Nick gracza" value={name} onChange={(e) => setName(e.target.value)} /><button className="primary icon" aria-label="Zaproś" disabled={busy}><UserPlus size={16} /></button></form>
        {!friends.length && <Empty>Zaproś pierwszą osobę po nicku.</Empty>}
        <ul className="people">{friends.map((f) => <li key={f.uuid}>
          <button className="person" aria-pressed={f.uuid === peer} disabled={f.state !== "friend"} onClick={() => setPeer(f.uuid)}><i className={f.online ? "on" : ""} /><span><b>{f.name}</b><small>{f.state === "sent" ? "Zaproszenie wysłane" : f.state === "received" ? "Zaprasza cię" : f.online ? f.detail || "Online" : "Offline"}</small></span></button>
          {f.state === "received" && <button className="primary" onClick={() => post("/friends/accept", { uuid: f.uuid })}>Przyjmij</button>}
          {f.state !== "friend" && <button onClick={() => post("/friends/remove", { uuid: f.uuid })}>{f.state === "sent" ? "Cofnij" : "Odrzuć"}</button>}
        </li>)}</ul>
      </aside>
      <div className="chat">{sel ? <>
        <header><h2>{sel.name}</h2>{sel.join && <button className="primary" onClick={() => setJoining(sel)}><LogIn size={16} /> Dołącz</button>}<button onClick={() => post("/friends/remove", { uuid: sel.uuid }, "Usunięto ze znajomych").then(() => setPeer(""))}>Usuń ze znajomych</button></header>
        <div className="msgs">{!msgs.length && <Empty>Napisz pierwszą wiadomość.</Empty>}{msgs.map((m, i) => <p key={i} className={m.from === me ? "mine" : ""} title={new Date(m.ts * 1000).toLocaleString("pl-PL")}>{m.text}</p>)}<div ref={end} /></div>
        <form className="inline" onSubmit={(e) => { e.preventDefault(); const t = text.trim(); if (t) void run(() => call("social_send", { message: { t: "chat", to: peer, text: t } })).then((ok) => ok && setText("")); }}><input maxLength={500} autoFocus placeholder={`Napisz do ${sel.name}`} aria-label="Wiadomość" value={text} onChange={(e) => setText(e.target.value)} /><button className="primary icon" aria-label="Wyślij"><Send size={16} /></button></form>
      </> : <Empty>Wybierz znajomego, aby otworzyć czat.</Empty>}</div>
      {joining?.join && <Join friend={joining} all={all} onClose={() => setJoining(undefined)} onJoin={onJoin} />}
    </section>
  );
}

const HATS: [string, string][] = [["none", "Brak"], ["fox_ears", "Uszy lisa"], ["crown", "Korona"], ["halo", "Aureola"]];
export function Wardrobe({ account }: { account?: Account }) {
  const [busy, run] = useTask();
  const [hat, setHat] = useState("");
  const [slim, setSlim] = useState(false);
  const png = () => open({ filters: [{ name: "PNG", extensions: ["png"] }] });
  return (
    <section className="page"><h1>Szafka</h1>
      {!account && <p className="warn">Zaloguj się, aby zmieniać wygląd.</p>}
      <div className="line"><div><b>Skin</b><small>Zmienia skin na koncie Minecraft, więc zobaczą go wszyscy gracze. PNG 64×64.</small></div>
        <label className="check"><input type="checkbox" checked={slim} onChange={() => setSlim(!slim)} />Wąskie ręce</label>
        <button disabled={busy || !account} onClick={() => run(async () => { const f = await png(); if (f) await call("upload_skin", { file: f, slim }); })}>Wybierz skin</button></div>
      <div className="line"><div><b>Peleryna</b><small>Widzą ją osoby z modem Lisek HUD. PNG 64×32 lub większy w tych samych proporcjach.</small></div>
        <button disabled={busy || !account} onClick={() => run(() => call("upload_cape", { file: null }), "Peleryna zdjęta")}>Zdejmij</button>
        <button disabled={busy || !account} onClick={() => run(async () => { const f = await png(); if (f) await call("upload_cape", { file: f }); })}>Wybierz pelerynę</button></div>
      <div className="line"><div><b>Dodatek na głowę</b><small>Widzą go osoby z modem Lisek HUD.</small></div>
        <div className="chips">{HATS.map(([k, n]) => <button key={k} aria-pressed={hat === k} disabled={busy || !account} onClick={() => run(() => call("social_call", { method: "PUT", path: "/hat", body: { hat: k } }), "Zapisano").then((ok) => ok && setHat(k))}>{n}</button>)}</div></div>
    </section>
  );
}

export function SettingsPage({ settings, accounts, save, reloadAccounts, login, version, update, setUpdate }: { version: string; update: AppUpdate | null; setUpdate: (u: AppUpdate | null) => void; settings: Settings; accounts: Account[]; save: (s: Settings) => Promise<unknown>; reloadAccounts: () => void; login: () => void }) {
  const [v, setV] = useState(settings);
  const toast = useToast();
  const [busy, run] = useTask();
  const now = (x: Partial<Settings>) => { const n = { ...v, ...x }; setV(n); void run(() => save(n)); };
  const lazy = (k: "jvm_args" | "ms_client_id" | "curseforge_key" | "social_url", type = "text") => <input type={type} spellCheck={false} autoComplete="off" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} onBlur={() => v[k] !== settings[k] && now({})} />;
  return (
    <section className="page form"><h1>Ustawienia</h1>
      <h3>Wygląd</h3>
      <div className="chips">{([["system", "Jak system"], ["light", "Jasny"], ["dark", "Ciemny"]] as const).map(([k, n]) => <button key={k} aria-pressed={v.theme === k} onClick={() => now({ theme: k })}>{n}</button>)}</div>
      <h3>Konta</h3>
      <ul className="rows">{accounts.map((a) => <li key={a.uuid}><div><b>{a.name}</b><small>{a.active ? "Aktywne" : "Nieaktywne"}</small></div>{!a.active && <button onClick={() => run(() => call("select_account", { uuid: a.uuid })).then(reloadAccounts)}>Używaj</button>}<button onClick={() => run(() => call("remove_account", { uuid: a.uuid }), "Wylogowano").then(reloadAccounts)}>Wyloguj</button></li>)}</ul>
      <div><button disabled={busy} onClick={login}>Dodaj konto Microsoft</button></div>
      <Field label="Id aplikacji Microsoft" hint="Potrzebny do logowania. Jak go uzyskać, opisuje docs/KONFIGURACJA.md.">{lazy("ms_client_id")}</Field>
      <h3>Gra</h3>
      <Memory value={v.memory_mb} fallback={v.memory_mb} onChange={(m) => m && now({ memory_mb: m })} />
      <Field label="Argumenty JVM">{lazy("jvm_args")}</Field>
      <div className="line"><div><b>Lisek HUD</b><small>Dodaje mod HUD do profili Fabric w obsługiwanej wersji gry. W grze otwiera go prawy Shift.</small></div><Switch label="Lisek HUD" on={v.install_hud} onChange={(x) => now({ install_hud: x })} /></div>
      <div className="line"><div><b>Ukryj launcher podczas gry</b><small>Okno wróci po zamknięciu gry.</small></div><Switch label="Ukryj launcher" on={v.hide_on_launch} onChange={(x) => now({ hide_on_launch: x })} /></div>
      <h3>Społeczność</h3>
      <Field label="Adres serwera społeczności" hint="Własny serwer uruchomisz z folderu server.">{lazy("social_url")}</Field>
      <div className="line"><div><b>Udostępniaj pozycję znajomym</b><small>Znajomi na tym samym serwerze zobaczą twój nick i odległość przez ściany, a ty ich. Niektóre serwery tego zabraniają. Działa od następnego startu gry.</small></div><Switch label="Udostępniaj pozycję" on={v.share_position} onChange={(x) => now({ share_position: x })} /></div>
      <div className="line"><div><b>Pozwól znajomym dołączać</b><small>Znajomi zobaczą adres serwera, na którym grasz, i dołączą jednym kliknięciem. Działa od następnego startu gry.</small></div><Switch label="Pozwól znajomym dołączać" on={v.share_server} onChange={(x) => now({ share_server: x })} /></div>
      <h3>CurseForge</h3>
      <Field label="Klucz API" hint="Bezpłatny klucz z console.curseforge.com. Modrinth działa bez klucza.">{lazy("curseforge_key", "password")}</Field>
      <h3>Launcher</h3>
      <div className="line"><div><b>Wersja {version}</b><small>{update ? `Dostępna jest wersja ${update.version}.` : "Launcher sprawdza aktualizacje przy starcie."}</small></div>
        <button disabled={busy} onClick={() => run(async () => { const u = await call<AppUpdate | null>("check_update"); setUpdate(u); if (!u) toast("Masz najnowszą wersję"); })}>Sprawdź aktualizacje</button></div>
      <p><small>Nieoficjalny produkt, niezatwierdzony przez Mojang ani Microsoft i z nimi niepowiązany. NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.</small></p>
    </section>
  );
}
