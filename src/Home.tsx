import { LayoutGrid, Pencil, Plus, SlidersHorizontal } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { type Instance, loaderName, played, type Settings } from "./api";
import { skyOf } from "./biomes";
import { PlayButton, type PlayProps, usePlay } from "./Play";
import { Scene } from "./Scene";
import { skinCanvas, skinOf, useSkin } from "./skins";
import { type Textures, textures } from "./textures";
import { Field, Modal, useTask } from "./ui";
import type { World } from "./world";

type Props = Omit<PlayProps, "inst"> & {
  inst?: Instance; recent: Instance[]; settings: Settings; night: boolean; nick: string; locked: boolean; crashed: boolean;
  pick: (id: string) => void; open: (id: string) => void; create: () => void; grid: () => void; save: (s: Settings) => Promise<unknown>;
};
/** Karty na dole startu. Klawisze 1–3 wybierają je jak przedmioty w grze. */
const CARDS = 3;

export function Home(p: Props) {
  const { inst, night, nick } = p;
  const canvas = useRef<HTMLCanvasElement>(null), tag = useRef<HTMLButtonElement>(null), world = useRef<World | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "flat">("loading");
  const [naming, setNaming] = useState(false);
  const [hint, setHint] = useState(() => !localStorage.getItem("sterowanie"));
  useEffect(() => { if (!hint) localStorage.setItem("sterowanie", "1"); }, [hint]);
  const seed = inst?.id ?? "witaj", shown = useRef({ seed: "", night });
  const skin = useSkin(nick);

  useEffect(() => {
    let live = true;
    void import("./world").then(({ World }) => {
      if (!live || !canvas.current) return;
      world.current = new World(canvas.current, (x, y, on) => { if (!tag.current) return; tag.current.style.visibility = on ? "" : "hidden"; tag.current.style.translate = `calc(${x.toFixed(1)}px - 50%) calc(${y.toFixed(1)}px - 100%)`; }, () => setHint(false));
      setState("ready");
    }).catch(() => live && setState("flat")); // Bez WebGL zostaje płaski pejzaż.
    return () => { live = false; world.current?.dispose(); world.current = null; };
  }, []);
  useEffect(() => {
    if (state !== "ready") return;
    let live = true, built = false;
    const build = (t: Textures) => { if (!live) return; world.current?.setWorld(seed, night, t, shown.current.seed !== seed); shown.current = { seed, night }; built = true; };
    void textures().then(build);
    // Pierwsze pobranie tekstur może potrwać, więc do tego czasu świat ma własne kolory.
    const wait = setTimeout(() => { if (!built) build({}); }, 700);
    return () => { live = false; clearTimeout(wait); };
  }, [state, seed, night]);
  useEffect(() => {
    if (state !== "ready" || (nick && !skin)) return;
    let live = true;
    void skinCanvas(skin).then((c) => live && world.current?.setSkin(c, !!skin?.png && skin.slim));
    return () => { live = false; };
  }, [state, skin, nick]);

  // Wybrany profil zawsze ma kartę, nawet gdy dawno w niego nie grano.
  const first = p.recent.slice(0, CARDS), cards = !inst || first.some((i) => i.id === inst.id) ? first : [...first.slice(0, CARDS - 1), inst];
  const keys = useRef({ cards, pick: p.pick });
  keys.current = { cards, pick: p.pick };
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey || (e.target as Element).closest?.("input, textarea, select, dialog")) return;
      const i = keys.current.cards[Number(e.key) - 1];
      if (i) keys.current.pick(i.id);
    };
    addEventListener("keydown", f);
    return () => removeEventListener("keydown", f);
  }, []);

  return (
    // Po kliknięciu myszą przycisk oddaje klawiaturę światu, żeby spacja skakała, a nie klikała drugi raz.
    <section onClick={(e) => { if (e.detail) (document.activeElement as HTMLElement | null)?.blur(); }} className={`home ${state}`} style={{ background: skyOf(seed, night) }}>
      {state === "flat" && <Scene seed={seed} night={night} cols={120} rows={78} />}
      <canvas ref={canvas} className="world" aria-hidden />
      <div className="veil" />
      {state === "ready" && <button ref={tag} className="nametag" title={p.locked ? undefined : "Zmień nick"} disabled={p.locked} onClick={() => setNaming(true)}>{skin?.name || nick || "Wpisz swój nick"}{!p.locked && <Pencil size={13} />}</button>}
      {state === "ready" && hint && <p className="controls"><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> chodzenie</span><span><kbd>Spacja</kbd> skok</span><span><kbd>Shift</kbd> kucanie</span><span><kbd>Klik</kbd> uderzenie</span><span>Przeciągnij, żeby się rozejrzeć</span></p>}
      <div className="front">
        {inst ? <Stage key={inst.id} {...p} inst={inst} world={world} /> : <div className="stage">
          <h1>Zbuduj pierwszy profil</h1><p>Profil to osobna gra: własna wersja, mody, światy i ustawienia.</p>
          <div className="go"><button className="play" onClick={p.create}><Plus size={18} /> Nowy profil</button></div></div>}
        {inst && <div className="cards" role="group" aria-label="Ostatnie profile">
          {cards.map((i) => <button key={i.id} className="card" aria-pressed={i.id === inst.id} onClick={() => p.pick(i.id)} onDoubleClick={() => p.open(i.id)}><Scene seed={i.id} night={night} cols={72} rows={44} /><span><b>{i.name}</b><small>{i.mc} {loaderName[i.loader]}</small></span></button>)}
          <button className="more" aria-label="Wszystkie profile" title="Wszystkie profile" onClick={p.grid}><LayoutGrid size={26} /></button>
        </div>}
      </div>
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
      <p>{s.preparing && p.progress ? p.progress.stage : `Minecraft ${inst.mc}, ${loaderName[inst.loader]}${inst.play_seconds >= 60 ? `, ${played(inst.play_seconds)}` : ""}`}</p>
      {p.crashed && <p className="crashed">Ostatnia gra została przerwana. <button className="link" onClick={() => p.open(inst.id)}>Zobacz, co się stało</button></p>}
      <div className="go"><PlayButton p={p} s={s} /><button className="tune" aria-label="Mody, światy i ustawienia" title="Mody, światy i ustawienia" onClick={() => p.open(inst.id)}><SlidersHorizontal size={22} /></button></div>
    </div>
  );
}

export function Nick({ value, save, onClose }: { value: string; save: (v: string) => Promise<unknown>; onClose: () => void }) {
  const [v, setV] = useState(value);
  const [busy, run] = useTask();
  const send = (e: FormEvent) => {
    e.preventDefault();
    const name = v.trim();
    // Najpierw sprawdzamy, czy taki gracz istnieje, żeby nie zapisać literówki.
    void run(async () => { if (name) await skinOf(name); await save(name); }).then((ok) => ok && onClose());
  };
  return (
    <Modal title="Twój skin" onClose={onClose}>
      <form className="form" onSubmit={send}>
        <Field label="Nick w Minecraft" hint="Pokaże Twój skin w launcherze. To tylko podgląd, bez logowania."><input autoFocus maxLength={16} spellCheck={false} autoComplete="off" value={v} onChange={(e) => setV(e.target.value)} /></Field>
        <footer>{value && <button type="button" className="quiet" disabled={busy} onClick={() => run(() => save("")).then((ok) => ok && onClose())}>Pokaż lisa</button>}<button className="primary" disabled={busy}>{busy ? "Szukam skina…" : "Pokaż skin"}</button></footer>
      </form>
    </Modal>
  );
}
