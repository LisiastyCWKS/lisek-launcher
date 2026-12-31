import { Play, Square } from "lucide-react";
import { useEffect, useState } from "react";
import { call, type Instance } from "./api";
import { useTask, useToast } from "./ui";

export interface PlayProps {
  inst: Instance; running: boolean; demo: boolean;
  /** Podane, gdy przed grą trzeba się zalogować. */
  login?: () => void;
  progress?: { stage: string; done: number; total: number };
  clearCrash: () => void; reload: () => Promise<void>;
}

/** Wszystkie sposoby uruchomienia profilu, wspólne dla ekranu startowego i strony profilu. */
export function usePlay(p: PlayProps) {
  const [busy, run] = useTask();
  const toast = useToast();
  const [official, setOfficial] = useState(false);
  useEffect(() => void call<boolean>("official_available").then(setOfficial), []);
  const { inst } = p;
  const play = (server: string | null = null) => { p.clearCrash(); void run(() => call("launch", { id: inst.id, world: null, server })).then(p.reload); };
  const playOfficial = () => {
    p.clearCrash();
    void run(async () => {
      const opened = await call<boolean>("launch_official", { id: inst.id });
      toast(`${opened ? "Otwieram" : "Otwórz"} oficjalny launcher. Wybierz w nim profil „${inst.name}” i kliknij Graj.`);
    }).then(p.reload);
  };
  const stop = () => void run(() => call("stop", { id: inst.id }));
  const preparing = busy && !p.running;
  const pct = p.progress?.total ? Math.round((p.progress.done / p.progress.total) * 100) : 0;
  return { busy, run, official, play, playOfficial, stop, preparing, pct };
}

export function PlayButton({ p, s }: { p: PlayProps; s: ReturnType<typeof usePlay> }) {
  if (p.running) return <button className="play stop" onClick={s.stop}><Square size={18} /> Zatrzymaj</button>;
  const viaOfficial = p.demo && s.official;
  if (p.login && !viaOfficial) return <button className="play" onClick={p.login}>Zaloguj, aby grać</button>;
  return (
    <button className={viaOfficial && !s.preparing ? "play two" : "play"} disabled={s.busy} onClick={() => (viaOfficial ? s.playOfficial() : s.play())}>
      {s.preparing && <i className="fill" style={{ width: `${s.pct}%` }} />}
      {s.preparing ? <span>{s.pct}%</span> : viaOfficial ? <>Graj<small>przez oficjalny launcher</small></> : <><Play size={18} fill="currentColor" /> {p.demo ? "Graj w demo" : "Graj"}</>}
    </button>
  );
}
