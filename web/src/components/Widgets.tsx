import { animate, motion, useInView, useReducedMotion } from "framer-motion";
import { Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { SPRING } from "../lib/motion";

/** Licznik, który chodzi tylko wtedy, gdy kartę widać. */
export function useTicker(ms: number) {
  const ref = useRef<HTMLDivElement>(null), seen = useInView(ref, { amount: 0.3 }), still = useReducedMotion(), [n, set] = useState(0);
  useEffect(() => {
    if (!seen || still) return;
    const t = setInterval(() => set((x) => x + 1), ms);
    return () => clearInterval(t);
  }, [seen, still, ms]);
  return [ref, n] as const;
}
/** Szesnaście modów, z których każda próba odrzuca połowę, aż zostanie winny. */
const LEFT = [16, 8, 4, 2, 1, 1], CULPRIT = 10;
export function Finder() {
  const [ref, n] = useTicker(1200), still = useReducedMotion(), step = still ? 4 : n % LEFT.length, left = LEFT[step], from = Math.floor(CULPRIT / left) * left;
  return (
    <div ref={ref} className="mt-auto pt-8">
      <div aria-hidden className="grid grid-cols-8 gap-1.5">{Array.from({ length: 16 }, (_, i) => {
        const suspect = i >= from && i < from + left, found = left === 1 && suspect;
        return <motion.span key={i} animate={{ opacity: suspect ? 1 : 0.18, scale: found ? 1.08 : suspect ? 1 : 0.86 }} transition={SPRING} className={`aspect-square rounded-md transition-colors duration-300 ${found ? "bg-fox" : "bg-white/20"}`} />;
      })}</div>
      <p className="mt-4 font-mono text-xs text-ash">{left === 1 ? "Winny znaleziony" : `Podejrzane mody: ${left}`}</p>
    </div>
  );
}

const JAVA: [string, number][] = [["1.12.2", 8], ["1.20.1", 17], ["1.21.1", 21], ["26.4.1", 25]];
export function Java() {
  const [ref, n] = useTicker(1600), at = n % JAVA.length;
  return <div ref={ref} className="mt-auto pt-6 font-mono text-sm">{JAVA.map(([mc, j], i) => <p key={mc} className={`flex justify-between border-t border-line py-2 transition-colors duration-300 ${i === at ? "text-cream" : "text-ash"}`}><span>Minecraft {mc}</span><span>Java {j}</span></p>)}</div>;
}

const CODE = "LISEK1-q1ZKVLJSyk8sSlWyUkpU";
export function Share() {
  const ref = useRef<HTMLDivElement>(null), seen = useInView(ref, { once: true, amount: 0.6 }), still = useReducedMotion(), [n, set] = useState(0), len = still ? CODE.length : n;
  useEffect(() => { if (!seen || still) return; const c = animate(0, CODE.length, { duration: 1.1, ease: "linear", onUpdate: (v) => set(Math.round(v)) }); return () => c.stop(); }, [seen, still]);
  return <div ref={ref} className="mt-auto pt-6"><p className="sr-only">Przykładowy kod: {CODE}</p><div aria-hidden className="flex items-center gap-3 rounded-xl border border-line bg-black/40 p-4 font-mono text-sm"><span className="min-w-0 flex-1 break-all text-cream">{CODE.slice(0, len)}<span className="opacity-0">{CODE.slice(len)}</span></span><Copy size={16} className="shrink-0 text-ash" /></div><p className="mt-3 text-sm text-ash">Profil wyeksportujesz też jako modpack <code className="font-mono text-xs text-snow">.mrpack</code>.</p></div>;
}

