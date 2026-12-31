import { AnimatePresence, motion, useInView, useReducedMotion } from "framer-motion";
import { Wrench } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { EASE, SPRING } from "../lib/motion";

type Level = "info" | "warn" | "error";
/** Linie i rozpoznania w formacie z crates/core/src/logs.rs. */
export const CASES: { tab: string; log: [Level, string][]; title: string; detail: string; fix: string }[] = [
  { tab: "Brakujący mod", log: [["info", "[21:14:02] [main/INFO]: Loading Minecraft 26.4.1 with Fabric Loader"], ["warn", "[21:14:02] [main/WARN]: Mod resolution failed"], ["error", "[21:14:03] [main/ERROR]: Incompatible mods found!"], ["error", " - Mod 'Iris' (iris) requires any version of sodium, which is missing!"]], title: "Brakuje wymaganego moda", detail: "Iris wymaga: any version of sodium, which is missing", fix: "Zainstaluj brakujący mod w zakładce Zawartość." },
  { tab: "Mało RAM-u", log: [["info", "[18:40:11] [Render thread/INFO]: Created: 4096x4096x4 minecraft:textures/atlas/blocks.png-atlas"], ["warn", "[18:52:37] [Server thread/WARN]: Can't keep up! Is the server overloaded?"], ["error", "[18:52:49] [Server thread/ERROR]: Encountered an unexpected exception"], ["error", "java.lang.OutOfMemoryError: Java heap space"]], title: "Za mało pamięci RAM", detail: "Gra zużyła cały przydzielony limit.", fix: "Zwiększ RAM w ustawieniach profilu, najlepiej o 1–2 GB." },
  { tab: "Zła Java", log: [["info", "[12:05:30] [main/INFO]: ModLauncher running"], ["error", "java.lang.UnsupportedClassVersionError: net/minecraft/client/main/Main"], ["error", "has been compiled by a more recent version (class file version 65.0)"]], title: "Zła wersja Javy", detail: "Potrzebna jest Java 21 lub nowsza.", fix: "Usuń własną ścieżkę Javy z profilu, a launcher dobierze właściwą." },
];
const tone = { info: "text-ash", warn: "text-[#e8c26a]", error: "text-[#f08a80]" };

export function LogLines({ log }: { log: [Level, string][] }) {
  return <>{log.map(([l, t]) => <motion.div key={t} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3, ease: EASE }} className={`break-words whitespace-pre-wrap ${tone[l]}`}>{t}</motion.div>)}</>;
}
export function Verdict({ c }: { c: (typeof CASES)[number] }) {
  return <div className="rounded-xl border border-fox/30 bg-[#2a2222] p-4"><p className="font-medium text-cream">{c.title}</p><p className="mt-1 font-mono text-xs leading-relaxed break-words text-ash">{c.detail}</p><p className="mt-3 flex gap-2 text-sm"><Wrench size={16} className="mt-0.5 shrink-0 text-fox" />{c.fix}</p></div>;
}

export function Diagnosis() {
  const ref = useRef<HTMLDivElement>(null), seen = useInView(ref, { amount: 0.4 }), still = useReducedMotion();
  const [at, setAt] = useState(0), [n, setN] = useState(0), c = CASES[at], full = still || n > c.log.length;
  useEffect(() => {
    if (!seen || full) return;
    const t = setTimeout(() => setN(n + 1), n ? 520 : 200);
    return () => clearTimeout(t);
  }, [seen, n, full]);
  return (
    <div ref={ref} className="mt-6 flex flex-1 flex-col">
      <div role="tablist" aria-label="Przykłady awarii" className="flex flex-wrap gap-1">
        {CASES.map((x, i) => <button key={x.tab} type="button" role="tab" aria-selected={i === at} onClick={() => { setAt(i); setN(0); }} className={`relative rounded-lg px-3 py-2 text-sm transition-colors ${i === at ? "text-snow" : "text-ash hover:text-snow"}`}>{i === at && <motion.span layoutId="case" transition={SPRING} className="absolute inset-0 rounded-lg bg-white/[0.08]" />}<span className="relative">{x.tab}</span></button>)}
      </div>
      <div className="mt-3 min-h-44 flex-1 rounded-xl border border-line bg-[#0c121b] p-4 font-mono text-xs leading-6"><div key={at}><LogLines log={still ? c.log : c.log.slice(0, n)} /></div></div>
      <div className="mt-3 min-h-40"><AnimatePresence mode="wait">{full && <motion.div key={at} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.4, ease: EASE }}><Verdict c={c} /></motion.div>}</AnimatePresence></div>
    </div>
  );
}
