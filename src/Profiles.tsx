import { FolderOpen, LayoutGrid, List, Plus, Search, Settings as Cog } from "lucide-react";
import { useState } from "react";
import { call, type Instance, loaderName, played, when } from "./api";
import { PlayButton, type PlayProps, usePlay } from "./Play";
import { Scene } from "./Scene";
import { Empty, Segments, Tabs } from "./ui";

type Group = "own" | "pack" | "import";
const names: Record<Group, string> = { own: "Własne", pack: "Modpacki", import: "Zaimportowane" };
const groupOf = (i: Instance): Group => (!i.source ? "own" : i.source === "modpack" ? "pack" : "import");
const byVersion = (a: Instance, b: Instance) => b.mc.localeCompare(a.mc, "pl", { numeric: true }) || a.name.localeCompare(b.name, "pl");

type Props = Omit<PlayProps, "inst"> & { inst?: Instance; recent: Instance[]; night: boolean; active: string[]; pick: (id: string) => void; open: (id: string) => void; create: () => void };

export function Profiles(p: Props) {
  const [tab, setTab] = useState<"all" | Group>("all");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("recent");
  const [view, setView] = useState<"grid" | "list">(() => (localStorage.getItem("widok-profili") === "list" ? "list" : "grid"));
  const has = (Object.keys(names) as Group[]).filter((g) => p.recent.some((i) => groupOf(i) === g));
  const list = p.recent.filter((i) => `${i.name} ${i.mc} ${loaderName[i.loader]}`.toLowerCase().includes(q.trim().toLowerCase()));
  if (sort === "version") list.sort(byVersion);
  if (sort === "name") list.sort((a, b) => a.name.localeCompare(b.name, "pl"));
  const shown = has.filter((g) => tab === "all" || tab === g).map((g) => [g, list.filter((i) => groupOf(i) === g)] as const).filter(([, l]) => l.length);
  return (
    <section className="split">
      <div className="splitmain">
        <div className="headline"><div><h1>Profile</h1><p>Każdy ma własną wersję gry, mody, światy i ustawienia.</p></div><button className="primary" onClick={p.create}><Plus size={17} /> Nowy profil</button></div>
        <div className="tabrow"><Tabs value={tab} onChange={setTab} items={[["all", "Wszystkie"], ...has.map((g) => [g, names[g]] as [Group, string])]} />
          <label className="search"><Search size={15} /><input type="search" placeholder="Szukaj profilu" aria-label="Szukaj profilu" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          <select aria-label="Kolejność" value={sort} onChange={(e) => setSort(e.target.value)}><option value="recent">Ostatnio grane</option><option value="version">Wersja gry</option><option value="name">Nazwa</option></select>
          <Segments label="Widok" value={view} onChange={(v) => { setView(v); localStorage.setItem("widok-profili", v); }} items={[["list", <List size={16} />, "Lista"], ["grid", <LayoutGrid size={16} />, "Kafelki"]]} /></div>
        {!shown.length && <Empty>{p.recent.length ? "Nic nie pasuje do wyszukiwania." : "Nie masz jeszcze żadnego profilu."}</Empty>}
        {shown.map(([g, l]) => <div key={g} className="group">
          <h2>{names[g]} <small>{l.length}</small></h2>
          <div className={view}>{l.map((i) => <button key={i.id} className="card" aria-pressed={i.id === p.inst?.id} onClick={() => p.pick(i.id)} onDoubleClick={() => p.open(i.id)}><Scene seed={i.id} night={p.night} cols={72} rows={44} /><span><b>{i.name}</b><small>{p.active.includes(i.id) ? "Gra uruchomiona" : `${i.mc} ${loaderName[i.loader]}`}</small></span></button>)}</div>
        </div>)}
      </div>
      {p.inst && <Details key={p.inst.id} {...p} inst={p.inst} />}
    </section>
  );
}

function Details(p: Props & { inst: Instance }) {
  const { inst } = p, s = usePlay(p);
  const rows: [string, string][] = [["Minecraft", inst.mc], ["Loader", loaderName[inst.loader] + (inst.loader_version ? ` ${inst.loader_version}` : "")], ["Ostatnia gra", inst.last_played ? when(inst.last_played) : "Jeszcze nie"], ["Czas gry", inst.play_seconds < 60 ? "Brak" : played(inst.play_seconds).replace(" gry", "")]];
  return (
    <aside className="details">
      <div className="art"><Scene seed={inst.id} night={p.night} cols={90} rows={56} /><span className="badge">{names[groupOf(inst)]}</span></div>
      <h2>{inst.name}</h2>
      <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {s.preparing && p.progress && <p className="quiet">{p.progress.stage}</p>}
      <footer><PlayButton p={p} s={s} /><button className="icon line" aria-label="Zarządzaj profilem" title="Zarządzaj profilem" onClick={() => p.open(inst.id)}><Cog size={18} /></button><button className="icon line" aria-label="Otwórz folder" title="Otwórz folder" onClick={() => void s.run(() => call("open_folder", { id: inst.id }))}><FolderOpen size={18} /></button></footer>
    </aside>
  );
}
