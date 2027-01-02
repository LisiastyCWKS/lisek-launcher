import { AnimatePresence, motion, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";
import { Bell, LayoutGrid, Play, SlidersHorizontal, Square, Users } from "lucide-react";
import { type PointerEvent, useEffect, useRef, useState } from "react";
import { EASE, SOFT } from "../lib/motion";

/** Krainy to zrzuty ze sceny startowej launchera. */
const INSTANCES = [
  { name: "Przetrwanie z ekipą", mc: "26.4.1", loader: "Fabric", java: 25, land: "laka" },
  { name: "Magia i maszyny", mc: "1.21.1", loader: "NeoForge", java: 21, land: "snieg" },
  { name: "Klasyk", mc: "1.7.10", loader: "Forge", java: 8, land: "nether" },
  { name: "Ogród", mc: "1.21.1", loader: "Quilt", java: 21, land: "wisnie" },
];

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
        <div className="relative h-[560px] overflow-hidden sm:h-[min(62vw,640px)] sm:min-h-[470px]">
          <AnimatePresence initial={false}>
            <motion.img key={inst.land} src={`./krainy/${inst.land}.webp`} alt="" draggable={false} width={1280} height={760} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.45, ease: EASE }} className="absolute inset-0 size-full object-cover object-[72%_0] sm:object-[50%_0]" />
          </AnimatePresence>
          <div aria-hidden className="absolute inset-0 bg-[linear-gradient(180deg,rgba(13,19,29,.8),transparent_18%,transparent_40%,rgba(13,19,29,.88)_82%)] sm:bg-[linear-gradient(180deg,rgba(13,19,29,.72),transparent_16%),linear-gradient(90deg,rgba(13,19,29,.78),rgba(13,19,29,.3)_42%,transparent_58%),linear-gradient(0deg,rgba(13,19,29,.7),transparent_34%)]" />
          <div aria-hidden className="absolute inset-x-0 top-0 flex h-14 items-center px-4 sm:px-6">
            <span className="flex flex-1 items-center gap-2.5 text-lg font-bold"><img src="./icon.svg" alt="" width={26} height={26} />LISEK</span>
            <span className="hidden gap-1 text-sm font-medium text-[#d5deea] sm:flex">{["Start", "Profile", "Katalog", "Szafka"].map((l, i) => <i key={l} className={`rounded-md px-3 py-1.5 not-italic ${i ? "" : "border border-white/10 bg-[#1a2433] text-snow"}`}>{l}</i>)}</span>
            <span className="flex flex-1 items-center justify-end gap-4"><Users size={18} /><Bell size={18} /><span className="hidden gap-4 pl-2 text-ash sm:flex"><i className="mt-1.5 h-px w-2.5 bg-current" /><i className="size-2.5 border border-current" /><i className="relative size-2.5 before:absolute before:top-1/2 before:h-px before:w-3 before:rotate-45 before:bg-current after:absolute after:top-1/2 after:h-px after:w-3 after:-rotate-45 after:bg-current" /></span></span>
          </div>
          <div className="absolute inset-x-4 bottom-4 text-left sm:inset-x-6 sm:bottom-6">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div key={at} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.35, ease: EASE }}>
                <p className="text-3xl leading-none font-bold tracking-[-0.035em] sm:text-[clamp(1.9rem,4vw,3.1rem)]">{inst.name}</p>
              </motion.div>
            </AnimatePresence>
            <p aria-live="polite" className="mt-3 text-sm font-medium text-[#e6ecf4]">{step !== null ? stages[step] : running ? "Gra uruchomiona" : `Minecraft ${inst.mc}, ${inst.loader}`}</p>
            <div className="mt-4 flex items-center gap-4">
              <motion.button type="button" whileTap={{ y: 2 }} onClick={() => (running ? setRunning(false) : step === null && setStep(0))} className={`relative h-13 min-w-44 overflow-hidden rounded-[3px] pb-1 text-lg font-bold ${running ? "bg-[#222d3e] shadow-[inset_0_-5px_0_#35435a]" : "bg-fox text-[#180b02] shadow-[inset_0_-5px_0_#b4520f]"}`}>
                {step !== null && <motion.i aria-hidden className="absolute inset-0 origin-left bg-[#ffb27a]" initial={{ scaleX: 0 }} animate={{ scaleX: (step + 1) / stages.length }} transition={{ duration: 0.8, ease: EASE }} />}
                <span className="relative inline-flex items-center gap-2">{running ? <><Square size={16} />Zatrzymaj</> : step !== null ? "Uruchamiam" : <><Play size={17} fill="currentColor" />Graj</>}</span>
              </motion.button>
              <SlidersHorizontal aria-hidden size={21} />
            </div>
            <div className="mt-6 flex h-20 gap-2 sm:h-[clamp(96px,11vw,122px)] sm:gap-3" role="group" aria-label="Przykładowe profile">
              {INSTANCES.map((i, n) => <button key={i.name} type="button" aria-label={i.name} aria-pressed={n === at} onClick={() => pick(n)} className={`relative min-w-0 flex-1 rounded-lg text-left outline-2 focus-visible:outline-snow transition-[outline-color] ${n === at ? "outline-fox" : "outline-transparent hover:outline-white/40"}`}>
                <img src={`./krainy/${i.land}-karta.webp`} alt="" draggable={false} width={400} height={225} className="absolute inset-0 size-full rounded-lg object-cover" />
                <span className="absolute inset-0 hidden rounded-lg flex-col justify-end bg-gradient-to-t from-[#0d131d]/90 to-transparent p-3 sm:flex"><b className="truncate text-[15px] font-semibold">{i.name}</b><small className="truncate text-xs text-[#d5deea]">{i.mc} {i.loader}</small></span></button>)}
              <span aria-hidden className="hidden w-20 shrink-0 place-items-center rounded-lg bg-[#0d131d]/60 lg:grid"><LayoutGrid size={22} /></span>
            </div>
          </div>
        </div>
      </motion.div>
      <p className="mt-5 text-center text-sm text-ash">To działający podgląd z przykładowymi profilami. Wybierz jeden i kliknij Graj.</p>
    </div>
  );
}
