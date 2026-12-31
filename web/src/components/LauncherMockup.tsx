import { AnimatePresence, motion, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";
import { Compass, House, Play, Plus, Settings, Shirt, SlidersHorizontal, Square, Users } from "lucide-react";
import { type PointerEvent, useEffect, useRef, useState } from "react";
import { EASE, SOFT, SPRING } from "../lib/motion";
import { type Land, paint } from "../lib/pixels";
import { Fox } from "./Fox";

const INSTANCES: { name: string; mc: string; loader: string; java: number; land: Land }[] = [
  { name: "Przetrwanie z ekipą", mc: "26.4.1", loader: "Fabric", java: 25, land: { seed: 11, sky: ["#0a0d1a", "#2a2f55"], far: "#262b4b", mid: "#1c2039", near: "#12152a", ground: "#0d0f1e" } },
  { name: "Magia i maszyny", mc: "1.21.1", loader: "NeoForge", java: 21, land: { seed: 42, sky: ["#120b1c", "#4a2c55"], far: "#3c2547", mid: "#2a1a35", near: "#1b1025", ground: "#130b1b" } },
  { name: "Klasyk", mc: "1.7.10", loader: "Forge", java: 8, land: { seed: 7, sky: ["#130d10", "#5a3226"], far: "#47291f", mid: "#301c18", near: "#1e1211", ground: "#150c0c" } },
  { name: "Zimowe budowanie", mc: "1.21.1", loader: "Quilt", java: 21, land: { seed: 90, sky: ["#0b1118", "#33505f"], far: "#48636f", mid: "#2c434f", near: "#1a2a34", ground: "#8a9ba6" } },
  { name: "Czysta gra", mc: "26.4.1", loader: "Vanilla", java: 25, land: { seed: 63, sky: ["#0a1214", "#1f4644"], far: "#1c3c3b", mid: "#142b2c", near: "#0c1d1f", ground: "#091517" } },
];
const NAV = [[House, "Start"], [Compass, "Katalog"], [Users, "Znajomi"], [Shirt, "Szafka"], [Settings, "Ustawienia"]] as const;

function Landscape({ land, cols, rows, className }: { land: Land; cols: number; rows: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => paint(ref.current!, land, cols, rows), [land, cols, rows]);
  return <canvas ref={ref} aria-hidden className={`pixelated ${className}`} />;
}

export function LauncherMockup() {
  const still = useReducedMotion(), ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0), [step, setStep] = useState<number | null>(null), [running, setRunning] = useState(false);
  const inst = INSTANCES[at], stages = ["Sprawdzanie plików", `Java ${inst.java}`, "Zasoby gry"];
  // Uruchamianie w podglądzie: te same etapy, które pokazuje aplikacja.
  useEffect(() => {
    if (step === null) return;
    const t = setTimeout(() => { if (step < stages.length - 1) setStep(step + 1); else { setStep(null); setRunning(true); } }, 850);
    return () => clearTimeout(t);
  }, [step, stages.length]);
  const pick = (i: number) => { setAt(i); setStep(null); setRunning(false); };

  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "center center"] });
  const tilt = useSpring(useTransform(scrollYProgress, [0.1, 1], [24, 0]), SOFT), lift = useTransform(scrollYProgress, [0, 1], [30, 0]);
  const mx = useSpring(0, SOFT), my = useSpring(0, SOFT), rotateX = useTransform(() => tilt.get() + my.get());
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    mx.set(((e.clientX - r.left) / r.width - 0.5) * 5);
    my.set(((e.clientY - r.top) / r.height - 0.5) * -3.5);
  };
  return (
    <div ref={ref} style={{ perspective: "1500px" }} onPointerMove={move} onPointerLeave={() => { mx.set(0); my.set(0); }}>
      <motion.div style={still ? undefined : { rotateX, rotateY: mx, y: lift }} role="group" aria-label="Interaktywny podgląd launchera" className="origin-top overflow-hidden rounded-2xl border border-white/10 bg-[#121a26] shadow-[0_40px_120px_-20px_rgba(0,0,0,.8)]">
        <div className="flex h-9 items-center gap-2 border-b border-white/[0.06] bg-[#0d131d] px-3 text-xs text-ash"><img src="./icon.svg" alt="" width={16} height={16} />Lisek Launcher<span className="ml-auto flex gap-4 pr-1" aria-hidden><i className="mt-1.5 h-px w-2.5 bg-ash" /><i className="size-2.5 border border-ash" /><i className="relative size-2.5 before:absolute before:top-1/2 before:h-px before:w-3 before:rotate-45 before:bg-ash after:absolute after:top-1/2 after:h-px after:w-3 after:-rotate-45 after:bg-ash" /></span></div>
        <div className="flex h-[600px] sm:h-[min(60vw,600px)] sm:min-h-[440px]">
          <div aria-hidden className="hidden w-[76px] shrink-0 flex-col gap-1.5 bg-[#121a26] p-2 sm:flex">
            {NAV.map(([I, l], i) => <div key={l} className={`flex h-14 flex-col items-center justify-center gap-1 rounded-md text-[11px] ${i ? "text-[#a3b3c7]" : "bg-[#222d3e] text-snow"}`}><I size={19} />{l}</div>)}
          </div>
          <div className="relative min-w-0 flex-1 overflow-hidden">
            <AnimatePresence initial={false}>
              <motion.div key={at} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.45, ease: EASE }} className="absolute inset-0"><Landscape land={inst.land} cols={260} rows={153} className="size-full object-cover object-bottom" /></motion.div>
            </AnimatePresence>
            <div className="absolute bottom-[116px] left-1/2 -translate-x-1/2 [--u:6.2px] sm:bottom-[14%] sm:left-[27%] sm:[--u:clamp(7.5px,0.92vw,11px)]">
              <div aria-hidden className="absolute -bottom-2 left-1/2 h-4 w-[130%] -translate-x-1/2 rounded-[50%] bg-black/45 blur-md" />
              <Fox jump={`${at}${running}`} />
            </div>
            <div className="absolute inset-x-5 top-6 sm:inset-x-auto sm:top-[27%] sm:right-6 sm:left-[50%]">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.div key={at} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.35, ease: EASE }}>
                  <p className="text-3xl leading-none font-bold tracking-[-0.035em] sm:text-[clamp(1.9rem,4vw,3.1rem)]">{inst.name}</p>
                  <p className="mt-3 flex flex-wrap gap-1.5 font-mono text-xs"><span className="rounded bg-black/40 px-2 py-1">Minecraft {inst.mc}</span><span className="rounded bg-[#79bf5a]/20 px-2 py-1 text-[#c4e8b2]">{inst.loader}</span></p>
                </motion.div>
              </AnimatePresence>
              <div className="mt-5 flex flex-wrap gap-2">
                <motion.button type="button" whileTap={{ y: 2 }} onClick={() => (running ? setRunning(false) : step === null && setStep(0))} className={`relative h-14 min-w-44 overflow-hidden rounded-[3px] pb-1 text-lg font-bold ${running ? "bg-[#222d3e] shadow-[inset_0_-5px_0_#35435a]" : "bg-[#79bf5a] text-[#10200a] shadow-[inset_0_-5px_0_#4d8a35]"}`}>
                  {step !== null && <motion.i aria-hidden className="absolute inset-0 origin-left bg-[#4d8a35]" initial={{ scaleX: 0 }} animate={{ scaleX: (step + 1) / stages.length }} transition={{ duration: 0.8, ease: EASE }} />}
                  <span className="relative inline-flex items-center gap-2">{running ? <><Square size={16} />Zatrzymaj</> : step !== null ? "Uruchamiam" : <><Play size={17} fill="currentColor" />Graj</>}</span>
                </motion.button>
                <span className="hidden h-14 items-center gap-2 rounded-[3px] bg-[#222d3e] px-4 text-sm font-semibold lg:flex"><SlidersHorizontal size={16} />Mody i światy</span>
              </div>
              <p aria-live="polite" className="mt-3 h-5 font-mono text-xs text-[#c0cde2]">{step !== null ? stages[step] : running ? "Gra uruchomiona" : ""}</p>
            </div>
            <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 gap-1 rounded bg-black/45 p-1" role="group" aria-label="Przykładowe profile">
              {INSTANCES.map((i, n) => <button key={i.name} type="button" aria-label={i.name} aria-pressed={n === at} onClick={() => pick(n)} className="relative size-11 rounded-[2px] p-1 sm:size-12">
                {n === at && <motion.span layoutId="slot" transition={SPRING} className="absolute -inset-0.5 rounded-[3px] bg-snow" />}
                <Landscape land={i.land} cols={16} rows={16} className="relative size-full rounded-[1px]" /></button>)}
              <span aria-hidden className="hidden size-12 place-items-center text-ash sm:grid"><Plus size={18} /></span>
            </div>
          </div>
        </div>
      </motion.div>
      <p className="mt-5 text-center text-sm text-ash">To działający podgląd z przykładowymi profilami. Wybierz jeden i kliknij Graj.</p>
    </div>
  );
}
