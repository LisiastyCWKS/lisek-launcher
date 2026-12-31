import { Pencil, Plus, SlidersHorizontal } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { type Account, call, type Instance, loaderName, played, type Settings } from "./api";
import { skyOf } from "./biomes";
import { PlayButton, type PlayProps, usePlay } from "./Play";
import { Scene } from "./Scene";
import { Field, Modal, useTask } from "./ui";
import type { World } from "./world";

interface Skin { name: string; png: string | null; slim: boolean }
type Props = Omit<PlayProps, "inst"> & {
  inst?: Instance; all: Instance[]; settings: Settings; night: boolean; account?: Account; crashed: boolean;
  pick: (id: string) => void; open: (id: string) => void; create: () => void; save: (s: Settings) => Promise<unknown>;
};
/** Profile na pasku. Klawisze 1–9 wybierają je jak przedmioty w grze. */
const SLOTS = 9;

export function Home(p: Props) {
  const { inst, night } = p;
  const canvas = useRef<HTMLCanvasElement>(null), tag = useRef<HTMLButtonElement>(null), world = useRef<World | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "flat">("loading");
  const [skin, setSkin] = useState<Skin | null>(null);
  const [naming, setNaming] = useState(false);
  const seed = inst?.id ?? "witaj", shown = useRef({ seed: "", night });
  const nick = p.account?.name ?? p.settings.skin_name;

  useEffect(() => {
    let live = true;
    void import("./world").then(({ World }) => {
      if (!live || !canvas.current) return;
      world.current = new World(canvas.current, (x, y) => { if (tag.current) tag.current.style.translate = `calc(${x.toFixed(1)}px - 50%) calc(${y.toFixed(1)}px - 100%)`; });
      setState("ready");
    }).catch(() => live && setState("flat")); // Bez WebGL zostaje płaski pejzaż.
    return () => { live = false; world.current?.dispose(); world.current = null; };
  }, []);
  useEffect(() => {
    if (state !== "ready") return;
    world.current?.setWorld(seed, night, shown.current.seed !== seed);
    shown.current = { seed, night };
  }, [state, seed, night]);

  useEffect(() => {
    let live = true;
    if (!nick) { setSkin(null); return; }
    call<Skin>("player_skin", { name: nick }).then((s) => live && setSkin(s), () => live && setSkin({ name: nick, png: null, slim: false }));
    return () => { live = false; };
  }, [nick]);
  useEffect(() => {
    if (state !== "ready" || (nick && !skin)) return;
    let live = true;
    void import("./skin").then(async ({ foxSkin, loadSkin }) => {
      const c = skin?.png ? await loadSkin(skin.png).catch(foxSkin) : foxSkin();
      if (live) world.current?.setSkin(c, !!skin?.png && skin.slim);
    });
    return () => { live = false; };
  }, [state, skin, nick]);

  const slots = p.all.slice(0, SLOTS), at = slots.findIndex((i) => i.id === inst?.id);
  const keys = useRef({ slots, pick: p.pick });
  keys.current = { slots, pick: p.pick };
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey || (e.target as Element).closest?.("input, textarea, select, dialog")) return;
      const i = keys.current.slots[Number(e.key) - 1];
      if (i) keys.current.pick(i.id);
    };
    addEventListener("keydown", f);
    return () => removeEventListener("keydown", f);
  }, []);
  const wheel = useRef(0);
  const scroll = (dy: number) => {
    if (slots.length < 2 || Math.abs(dy) < 4 || Date.now() - wheel.current < 160) return;
    wheel.current = Date.now();
    p.pick(slots[(at + Math.sign(dy) + slots.length) % slots.length].id);
  };

  return (
    <section className={`home ${state}`} style={{ background: skyOf(seed, night) }}>
      {state === "flat" && <Scene seed={seed} night={night} cols={120} rows={78} />}
      <canvas ref={canvas} className="world" aria-hidden onClick={() => world.current?.greet()} />
      {state === "ready" && <button ref={tag} className="nametag" title={p.account ? undefined : "Zmień nick"} disabled={!!p.account} onClick={() => setNaming(true)}>{skin?.name || nick || "Wpisz swój nick"}{!p.account && <Pencil size={13} />}</button>}
      {inst ? <Stage key={inst.id} {...p} inst={inst} world={world} /> : <div className="stage">
        <h1>Zbuduj pierwszy profil</h1><p>Profil to osobna gra: własna wersja, mody, światy i ustawienia.</p>
        <div className="go"><button className="play" onClick={p.create}><Plus size={18} /> Nowy profil</button></div></div>}
      {inst && <div className="hotbar" role="group" aria-label="Profile" onWheel={(e) => scroll(e.deltaY)}>
        {slots.map((i, n) => <button key={i.id} aria-pressed={i.id === inst.id} aria-label={i.name} title={i.name} onClick={() => p.pick(i.id)} onDoubleClick={() => p.open(i.id)}><Scene seed={i.id} night={night} cols={14} rows={14} /><kbd>{n + 1}</kbd></button>)}
        <button className="add" aria-label="Nowy profil" title="Nowy profil" onClick={p.create}><Plus size={20} /></button>
      </div>}
      {naming && <Nick value={p.settings.skin_name} onClose={() => setNaming(false)} save={(skin_name) => p.save({ ...p.settings, skin_name })} />}
    </section>
  );
}

function Stage(p: Props & { inst: Instance; world: React.RefObject<World | null> }) {
  const s = usePlay(p);
  useEffect(() => { if (p.world.current) p.world.current.working = s.preparing; }, [s.preparing, p.world]);
  useEffect(() => { if (p.running) p.world.current?.greet(); }, [p.running, p.world]);
  const { inst } = p;
  return (
    <div className="stage">
      <h1>{inst.name}</h1>
      <p>Minecraft {inst.mc}, {loaderName[inst.loader]}{inst.play_seconds >= 60 && `, ${played(inst.play_seconds)}`}</p>
      <div className="go"><PlayButton p={p} s={s} /><button className="glass" onClick={() => p.open(inst.id)}><SlidersHorizontal size={17} /> Mody i światy</button></div>
      {s.preparing && p.progress && <p className="stageinfo">{p.progress.stage}</p>}
      {p.crashed && <p className="crashed">Ostatnia gra została przerwana. <button className="link" onClick={() => p.open(inst.id)}>Zobacz, co się stało</button></p>}
    </div>
  );
}

function Nick({ value, save, onClose }: { value: string; save: (v: string) => Promise<unknown>; onClose: () => void }) {
  const [v, setV] = useState(value);
  const [busy, run] = useTask();
  const send = (e: FormEvent) => {
    e.preventDefault();
    const name = v.trim();
    // Najpierw sprawdzamy, czy taki gracz istnieje, żeby nie zapisać literówki.
    void run(async () => { if (name) await call("player_skin", { name }); await save(name); }).then((ok) => ok && onClose());
  };
  return (
    <Modal title="Twój skin" onClose={onClose}>
      <form className="form" onSubmit={send}>
        <Field label="Nick w Minecraft" hint="Pokaże Twój skin na ekranie startowym. To tylko podgląd, bez logowania."><input autoFocus maxLength={16} spellCheck={false} autoComplete="off" value={v} onChange={(e) => setV(e.target.value)} /></Field>
        <footer>{value && <button type="button" className="quiet" disabled={busy} onClick={() => run(() => save("")).then((ok) => ok && onClose())}>Pokaż lisa</button>}<button className="primary" disabled={busy}>{busy ? "Szukam skina…" : "Pokaż skin"}</button></footer>
      </form>
    </Modal>
  );
}
