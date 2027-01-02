import DOMPurify from "dompurify";
import { Check, ChevronLeft, ChevronRight, Download, ExternalLink, LayoutGrid, List, Search } from "lucide-react";
import { marked } from "marked";
import { type KeyboardEvent, type MouseEvent, useEffect, useMemo, useState } from "react";
import { call, count, type Hit, type Installed, type Instance, type Kind, kindName, loaderName, type Project, type Provider, type Release, size, type World } from "./api";
import { Back } from "./Shell";
import { Empty, Icon, Modal, Segments, Tabs, useLoad, useTask, useToast } from "./ui";

const MODS: [string, string][] = [["adventure", "Przygoda"], ["decoration", "Dekoracje"], ["economy", "Ekonomia"], ["equipment", "Ekwipunek"], ["food", "Jedzenie"], ["game-mechanics", "Mechaniki gry"], ["library", "Biblioteki"], ["magic", "Magia"], ["management", "Zarządzanie"], ["minigame", "Minigry"], ["mobs", "Moby"], ["optimization", "Optymalizacja"], ["social", "Społeczność"], ["storage", "Przechowywanie"], ["technology", "Technologia"], ["transportation", "Transport"], ["utility", "Narzędzia"], ["worldgen", "Generowanie świata"], ["cursed", "Dziwne"]];
/** Kategorie Modrinth (api.modrinth.com/v2/tag/category). */
const CATEGORIES: Record<Kind, [string, string][]> = {
  mod: MODS, datapack: MODS,
  resourcepack: [["vanilla-like", "Jak w oryginale"], ["realistic", "Realistyczne"], ["simplistic", "Proste"], ["themed", "Tematyczne"], ["combat", "Walka"], ["decoration", "Dekoracje"], ["modded", "Do modów"], ["tweaks", "Drobne zmiany"], ["utility", "Narzędzia"], ["cursed", "Dziwne"], ["16x", "16x"], ["32x", "32x"], ["64x", "64x"], ["128x", "128x"], ["256x", "256x"], ["512x+", "512x i więcej"]],
  shader: [["vanilla-like", "Jak w oryginale"], ["semi-realistic", "Półrealistyczne"], ["realistic", "Realistyczne"], ["fantasy", "Fantastyczne"], ["cartoon", "Kreskówkowe"], ["cursed", "Dziwne"], ["potato", "Bardzo słaby komputer"], ["low", "Małe wymagania"], ["medium", "Średnie wymagania"], ["high", "Duże wymagania"]],
  modpack: [["adventure", "Przygoda"], ["challenging", "Wyzwanie"], ["combat", "Walka"], ["kitchen-sink", "Wszystko naraz"], ["lightweight", "Lekkie"], ["magic", "Magia"], ["multiplayer", "Dla wielu graczy"], ["optimization", "Optymalizacja"], ["quests", "Zadania"], ["technology", "Technologia"]],
};
const KINDS: Kind[] = ["mod", "resourcepack", "shader", "datapack", "modpack"];

interface Props { inst?: Instance; all: Instance[]; kind: Kind; pick: (id: string) => void; done: (i: Installed) => void; goSettings: () => void }

export function Catalog({ inst, all, kind: k0, pick, done, goSettings }: Props) {
  const [provider, setProvider] = useState<Provider>("modrinth");
  const [kind, setKind] = useState<Kind>(k0);
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState("relevance");
  const [page, setPage] = useState(0);
  const [view, setView] = useState<"grid" | "list">(() => (localStorage.getItem("widok-katalogu") === "list" ? "list" : "grid"));
  const [world, setWorld] = useState("");
  const [busyId, setBusyId] = useState("");
  const [got, setGot] = useState<string[]>([]);
  const [hit, setHit] = useState<Hit>();
  const [, run] = useTask();
  const toast = useToast();
  useEffect(() => { const t = setTimeout(() => { if (q !== query) { setQuery(q); setPage(0); } }, 300); return () => clearTimeout(t); }, [q, query]);
  const mine = useLoad(async () => (inst ? (await call<{ source: { project: string } | null }[]>("content", { id: inst.id })).flatMap((i) => (i.source ? [i.source.project] : [])) : []), [inst?.id], [] as string[]);
  useEffect(() => setGot([]), [inst?.id]);
  const pack = kind === "modpack";
  const res = useLoad<[Hit[], number]>(() => call("search", { query: { provider, kind, query, mc: pack ? null : inst?.mc ?? null, loader: pack ? null : inst?.loader ?? null, offset: page * 20, category: provider === "modrinth" ? category || null : null, sort } }), [provider, kind, query, page, inst?.id, category, sort], [[], 0]);
  const worlds = useLoad<World[]>(() => (kind === "datapack" && inst ? call("worlds", { id: inst.id }) : Promise.resolve([])), [kind, inst?.id], []);
  const w = world || worlds.data[0]?.folder || null;
  const install = (h: Hit, version: string | null = null) => {
    setBusyId(h.id);
    void run(async () => {
      if (pack) return done(await call<Installed>("install_modpack", { provider: h.provider, project: h.id, version }));
      const l = await call<string[]>("install_content", { id: inst!.id, provider: h.provider, kind, project: h.id, version, world: w });
      setGot((g) => [...g, h.id]);
      toast(l.length > 1 ? `Zainstalowano ${h.title} i ${l.length - 1} wymagane` : `Zainstalowano ${h.title}`);
    }).finally(() => setBusyId(""));
  };
  const blocked = !pack && (!inst || (kind === "mod" && inst.loader === "vanilla") || (kind === "datapack" && !w));
  const have = (h: Hit) => !pack && (got.includes(h.id) || mine.data.includes(h.id));
  const reset = <T,>(f: (v: T) => void) => (v: T) => { f(v); setPage(0); };
  const pages = Math.min(Math.ceil(res.data[1] / 20), 500);
  const target = !pack && <select aria-label="Instaluj do profilu" value={inst?.id ?? ""} onChange={(e) => { pick(e.target.value); setPage(0); }}>{!inst && <option value="">Wybierz profil</option>}{all.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.mc} {loaderName[i.loader]})</option>)}</select>;
  const button = (h: Hit) => <button className={have(h) ? "" : "primary"} disabled={blocked || !!busyId || have(h)} onClick={(e) => { e.stopPropagation(); install(h); }}>{have(h) ? <Check size={16} /> : <Download size={16} />} {busyId === h.id ? "Instalowanie…" : have(h) ? "Zainstalowano" : "Zainstaluj"}</button>;
  const notice = kind === "mod" && inst?.loader === "vanilla" ? "Ten profil nie ma loadera. Wybierz Fabric, Quilt, Forge lub NeoForge w ustawieniach profilu." : kind === "datapack" && inst && !worlds.loading && !w ? "Data pack trafia do świata. Utwórz najpierw świat w grze." : !inst && !pack ? "Utwórz profil, żeby coś w nim zainstalować." : "";

  if (hit) return <ProjectPage hit={hit} kind={kind} inst={pack ? undefined : inst} back={() => setHit(undefined)} button={button(hit)} target={target} notice={notice} install={blocked || busyId ? undefined : (v) => install(hit, v)} />;
  return (
    <section className="page catalog">
      <div className="headline"><h1>Katalog</h1>
        {target}
        {kind === "datapack" && worlds.data.length > 0 && <select aria-label="Świat" value={w ?? ""} onChange={(e) => setWorld(e.target.value)}>{worlds.data.map((x) => <option key={x.folder}>{x.folder}</option>)}</select>}
        <i className="gap" />
        <Segments label="Źródło" value={provider} onChange={reset(setProvider)} items={[["modrinth", "Modrinth"], ["curseforge", "CurseForge"]]} />
        <label className="search"><Search size={15} /><input type="search" autoFocus placeholder="Szukaj w katalogu" aria-label="Szukaj w katalogu" value={q} onChange={(e) => setQ(e.target.value)} /></label></div>
      <Tabs value={kind} onChange={(k) => { setKind(k); setCategory(""); setPage(0); }} items={KINDS.map((k) => [k, kindName[k]])} />
      {notice && <p className="warn">{notice}</p>}
      <div className={provider === "modrinth" ? "withside" : ""}>
        {provider === "modrinth" && <nav className="cats" aria-label="Kategorie"><h2>Kategorie</h2>{[["", "Wszystkie"], ...CATEGORIES[kind]].map(([k, n]) => <button key={k} aria-pressed={k === category} onClick={() => reset(setCategory)(k)}>{n}</button>)}</nav>}
        <div className="results">
          <div className="resbar"><span>{res.loading ? "Szukam…" : res.data[1] ? `Wyniki: ${count(res.data[1])}` : ""}</span>
            <select aria-label="Sortowanie" value={sort} onChange={(e) => reset(setSort)(e.target.value)}><option value="relevance">Trafność</option><option value="downloads">Pobrania</option><option value="updated">Ostatnio zmienione</option><option value="newest">Najnowsze</option></select>
            <Segments label="Widok" value={view} onChange={(v) => { setView(v); localStorage.setItem("widok-katalogu", v); }} items={[["grid", <LayoutGrid size={16} />, "Kafelki"], ["list", <List size={16} />, "Lista"]]} /></div>
          {res.error ? <Empty>{res.error}{res.error.includes("klucza API") && <> <button className="link" onClick={goSettings}>Otwórz ustawienia</button></>}</Empty> : !res.loading && !res.data[0].length && <Empty>Brak wyników{inst && !pack ? ` dla Minecrafta ${inst.mc}` : ""}.</Empty>}
          {!res.error && <ul className={`hits ${view}${res.loading ? " dim" : ""}`}>{res.data[0].map((h) => (
            <li key={h.id} onClick={() => setHit(h)}>
              {view === "grid" && <div className="banner">{h.banner ? <img src={h.banner} alt="" loading="lazy" /> : h.icon && <img className="blur" src={h.icon} alt="" loading="lazy" />}</div>}
              <Icon src={h.icon} name={h.title} />
              <div className="about"><button className="name" onClick={() => setHit(h)}>{h.title}</button><small>{h.author}, {count(h.downloads)} pobrań</small><p>{h.description}</p></div>
              {button(h)}</li>
          ))}</ul>}
          {pages > 1 && !res.error && <Pager page={page} pages={pages} go={setPage} />}
        </div>
      </div>
    </section>
  );
}

function Pager({ page, pages, go }: { page: number; pages: number; go: (n: number) => void }) {
  const near = [...new Set([0, page - 1, page, page + 1, pages - 1])].filter((n) => n >= 0 && n < pages).sort((a, b) => a - b);
  return (
    <nav className="pager" aria-label="Strony wyników"><button className="icon line" aria-label="Poprzednia strona" disabled={!page} onClick={() => go(page - 1)}><ChevronLeft size={17} /></button>
      {near.map((n, i) => <span key={n}>{i > 0 && n - near[i - 1] > 1 && <i>…</i>}<button className="icon line" aria-current={n === page ? "page" : undefined} aria-label={`Strona ${n + 1}`} onClick={() => go(n)}>{n + 1}</button></span>)}
      <button className="icon line" aria-label="Następna strona" disabled={page + 1 >= pages} onClick={() => go(page + 1)}><ChevronRight size={17} /></button></nav>
  );
}

/** Opis pisze autor moda, więc zostaje sam tekst, obrazki i układ. Odnośniki tracą `href`, żeby okno nigdy samo nie przeszło na cudzą stronę. */
function clean(body: string) {
  const html = DOMPurify.sanitize(marked.parse(body, { async: false, gfm: true }), { USE_PROFILES: { html: true }, FORBID_TAGS: ["style", "form", "input", "button", "select", "textarea", "video", "audio", "area", "map", "dialog"], FORBID_ATTR: ["style", "class", "id", "name", "srcset", "background"] });
  const t = document.createElement("template");
  t.innerHTML = html;
  for (const a of t.content.querySelectorAll("a")) {
    const u = a.getAttribute("href") ?? "";
    for (const n of a.getAttributeNames()) a.removeAttribute(n);
    if (u.startsWith("https://")) { a.dataset.url = u; a.tabIndex = 0; a.setAttribute("role", "link"); }
  }
  for (const i of t.content.querySelectorAll("img")) i.loading = "lazy";
  return t.innerHTML;
}

function ProjectPage({ hit, kind, inst, back, button, target, notice, install }: { hit: Hit; kind: Kind; inst?: Instance; back: () => void; button: React.ReactNode; target: React.ReactNode; notice: string; install?: (version: string) => void }) {
  const [tab, setTab] = useState<"about" | "versions" | "gallery">("about");
  const [all, setAll] = useState(false);
  const [link, setLink] = useState("");
  const [zoom, setZoom] = useState<[string, string]>();
  const [, run] = useTask();
  const pr = useLoad<Project | null>(() => call("project", { provider: hit.provider, project: hit.id }), [hit.id], null);
  const rel = useLoad<Release[]>(() => (tab === "versions" ? call("releases", { provider: hit.provider, kind, project: hit.id, mc: all ? null : inst?.mc ?? null, loader: all ? null : inst?.loader ?? null }) : Promise.resolve([])), [hit.id, tab, all, inst?.id], []);
  const html = useMemo(() => (pr.data ? clean(pr.data.body) : ""), [pr.data]);
  // Klamry są ważne: nowy Chromium zwraca ze scrollTo obietnicę, a React wziąłby ją za sprzątanie.
  useEffect(() => { document.querySelector("main")?.scrollTo(0, 0); }, []);
  const follow = (e: MouseEvent | KeyboardEvent) => {
    if ("key" in e && e.key !== "Enter") return;
    const u = (e.target as Element).closest<HTMLElement>("[data-url]")?.dataset.url;
    if (u) setLink(u);
  };
  const d = pr.data;
  return (
    <section className="page project">
      <Back to="katalogu" onClick={back} />
      <div className="title"><Icon src={hit.icon} name={hit.title} /><div><h1>{hit.title}</h1><p>{hit.description}</p></div></div>
      <div className="withside right">
        <div className="results">
          <Tabs value={tab} onChange={setTab} items={[["about", "Opis"], ["versions", "Wersje"], ...(d?.gallery.length ? [["gallery", "Galeria"] as ["gallery", string]] : [])]} />
          {pr.error && <Empty>{pr.error}</Empty>}
          {tab === "about" && (pr.loading ? <Empty>Wczytywanie…</Empty> : <div className="prose" onClick={follow} onKeyDown={follow} dangerouslySetInnerHTML={{ __html: html }} />)}
          {tab === "versions" && <>
            {inst && <label className="check"><input type="checkbox" checked={all} onChange={() => setAll(!all)} />Pokaż też wersje niepasujące do profilu „{inst.name}”</label>}
            {rel.error ? <Empty>{rel.error}</Empty> : rel.loading ? <Empty>Wczytywanie…</Empty> : !rel.data.length && <Empty>Brak wersji{inst ? ` dla Minecrafta ${inst.mc}` : ""}.</Empty>}
            <ul className="rows">{rel.data.slice(0, 60).map((r) => <li key={r.id}><div><b>{r.name || r.number}</b><small>{new Date(r.date).toLocaleDateString("pl-PL")}, {size(r.size)}{r.channel !== "release" && ", wersja testowa"}</small></div><button disabled={!install} onClick={() => install?.(r.id)}><Download size={16} /> Zainstaluj</button></li>)}</ul></>}
          {tab === "gallery" && <div className="shots">{d?.gallery.map((g) => <button key={g[0]} onClick={() => setZoom(g)}><img src={g[0]} alt={g[1]} loading="lazy" />{g[1] && <span>{g[1]}</span>}</button>)}</div>}
        </div>
        <aside className="facts">
          {target}{button}
          {notice && <p className="warn">{notice}</p>}
          <dl><div><dt>Autor</dt><dd>{hit.author}</dd></div><div><dt>Pobrania</dt><dd>{count(hit.downloads)}</dd></div>{d?.updated && <div><dt>Zmiana</dt><dd>{new Date(d.updated).toLocaleDateString("pl-PL")}</dd></div>}{d?.license && <div><dt>Licencja</dt><dd>{d.license}</dd></div>}</dl>
          {hit.url && <button onClick={() => void run(() => call("open_page", { url: hit.url }))}><ExternalLink size={16} /> {hit.provider === "modrinth" ? "Strona na Modrinth" : "Strona na CurseForge"}</button>}
          {d?.links.map(([n, u]) => <button key={u} className="plain" onClick={() => setLink(u)}><ExternalLink size={15} /> {n}</button>)}
        </aside>
      </div>
      {link && <Modal title="Otworzyć stronę?" onClose={() => setLink("")}><p>Ten adres podał autor projektu. Otworzy się w przeglądarce.</p><p className="address"><b>{link}</b></p><footer><button onClick={() => setLink("")}>Anuluj</button><button className="primary" onClick={() => { void run(() => call("open_link", { url: link })); setLink(""); }}>Otwórz</button></footer></Modal>}
      {zoom && <Modal title={zoom[1] || hit.title} full onClose={() => setZoom(undefined)}><img className="zoom" src={zoom[0]} alt={zoom[1]} /></Modal>}
    </section>
  );
}
