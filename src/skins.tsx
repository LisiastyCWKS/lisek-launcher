import { useEffect, useRef, useState } from "react";
import { call } from "./api";

export interface Skin { name: string; png: string | null; slim: boolean }
const cache = new Map<string, Promise<Skin>>();
/** Skin gracza o danym nicku. Błędów nie zapamiętujemy, żeby sieć mogła wrócić. */
export function skinOf(name: string): Promise<Skin> {
  let p = cache.get(name);
  if (!p) { p = call<Skin>("player_skin", { name }); cache.set(name, p); p.catch(() => cache.delete(name)); }
  return p;
}
export const forgetSkin = (name: string) => void cache.delete(name);

export function useSkin(nick: string, version = 0) {
  const [s, set] = useState<Skin | null>(null);
  useEffect(() => {
    let live = true;
    set(null);
    if (nick) skinOf(nick).then((x) => live && set(x), () => live && set({ name: nick, png: null, slim: false }));
    return () => { live = false; };
  }, [nick, version]);
  return s;
}

/** Płótno skina: podanego gracza albo lisa. */
export async function skinCanvas(s: Skin | null) {
  const { foxSkin, loadSkin } = await import("./skin");
  return s?.png ? loadSkin(s.png).catch(foxSkin) : foxSkin();
}

export function Face({ nick }: { nick: string }) {
  const ref = useRef<HTMLCanvasElement>(null), skin = useSkin(nick);
  useEffect(() => {
    if (nick && !skin) return;
    let live = true;
    void skinCanvas(skin).then((c) => {
      const g = ref.current?.getContext("2d");
      if (!live || !g) return;
      g.clearRect(0, 0, 8, 8);
      g.drawImage(c, 8, 8, 8, 8, 0, 0, 8, 8);
      g.drawImage(c, 40, 8, 8, 8, 0, 0, 8, 8);
    });
    return () => { live = false; };
  }, [nick, skin]);
  return <canvas ref={ref} width={8} height={8} className="face" aria-hidden />;
}

/** Postać 3D, którą można obracać. */
export function SkinView({ nick, hat = "none", version = 0 }: { nick: string; hat?: string; version?: number }) {
  const ref = useRef<HTMLCanvasElement>(null), view = useRef<import("./viewer").Viewer | null>(null);
  const [state, setState] = useState<"" | "ready" | "flat">("");
  const skin = useSkin(nick, version);
  useEffect(() => {
    let live = true;
    void import("./viewer").then(({ Viewer }) => { if (live && ref.current) { view.current = new Viewer(ref.current); setState("ready"); } }).catch(() => live && setState("flat"));
    return () => { live = false; view.current?.dispose(); view.current = null; };
  }, []);
  useEffect(() => {
    if (state !== "ready" || (nick && !skin)) return;
    let live = true;
    void skinCanvas(skin).then((c) => live && view.current?.setSkin(c, !!skin?.png && skin.slim));
    return () => { live = false; };
  }, [state, skin, nick]);
  useEffect(() => view.current?.setHat(hat), [state, hat]);
  return <div className="skinview">{state === "flat" ? <p className="quiet">Podgląd 3D wymaga karty graficznej z WebGL.</p> : <><canvas ref={ref} role="img" aria-label="Podgląd postaci" /><small>Przeciągnij, aby obrócić</small></>}</div>;
}
