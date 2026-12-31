import type { LucideIcon } from "lucide-react";
import { type HTMLMotionProps, motion, useMotionValue, useReducedMotion, useSpring } from "framer-motion";
import type { PointerEvent, ReactNode } from "react";
import { inView, rise, SOFT, SPRING, stagger } from "../lib/motion";

/** GitHub nie ma już ikony w lucide-react, więc znak jest tutaj. */
export function GitHubMark({ size = 18 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8" /></svg>;
}

/** Element, który lekko ciągnie za kursorem. Tylko mysz, bo na dotyku nie ma czego śledzić. */
export function Magnetic({ children, className }: { children: ReactNode; className?: string }) {
  const still = useReducedMotion();
  const x = useSpring(0, { stiffness: 260, damping: 18, mass: 0.4 }), y = useSpring(0, { stiffness: 260, damping: 18, mass: 0.4 });
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (still || e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    x.set((e.clientX - r.left - r.width / 2) * 0.16);
    y.set((e.clientY - r.top - r.height / 2) * 0.22);
  };
  return <motion.div className={className} style={{ x, y }} onPointerMove={move} onPointerLeave={() => { x.set(0); y.set(0); }}>{children}</motion.div>;
}

const looks = {
  primary: "bg-fox text-[#180b02] hover:brightness-110",
  ghost: "glass text-snow hover:border-white/20 hover:bg-[#2b3a50]",
};
export function Button({ look = "ghost", className = "", ...p }: HTMLMotionProps<"a"> & { look?: keyof typeof looks }) {
  return <motion.a whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.97 }} transition={SPRING} className={`inline-flex h-12 items-center justify-center gap-2.5 rounded-lg px-5 font-medium whitespace-nowrap transition-[background-color,border-color,filter] duration-200 ${looks[look]} ${className}`} {...p} />;
}
export const external = { target: "_blank", rel: "noreferrer" } as const;

/** Nagłówek sekcji: lekki początek i mocne zakończenie. */
export function Heading({ light, bold, children, id }: { light: string; bold: string; children?: ReactNode; id?: string }) {
  return (
    <motion.div variants={stagger} initial="hidden" whileInView="show" viewport={inView} className="mx-auto max-w-3xl text-center">
      <motion.h2 id={id} variants={rise} className="text-4xl leading-[1.12] font-light sm:text-5xl">{light} <span className="font-semibold">{bold}</span></motion.h2>
      {children && <motion.p variants={rise} className="mx-auto mt-6 max-w-[56ch] text-lg leading-relaxed text-[#d5deea]">{children}</motion.p>}
    </motion.div>
  );
}
export function Card({ icon: Icon, title, children, extra, className = "" }: { icon?: LucideIcon; title: string; children: ReactNode; extra?: ReactNode; className?: string }) {
  return <Spotlight className={className}><div className="flex h-full flex-col p-6"><h3 className="flex items-center gap-3.5 text-xl font-medium">{Icon && <Icon size={22} strokeWidth={1.6} className="shrink-0 text-fox" />}{title}</h3><p className="mt-3 leading-relaxed text-ash">{children}</p>{extra}</div></Spotlight>;
}

/** Karta z poświatą, która idzie za kursorem. Porusza się warstwa, więc nic nie jest przemalowywane. */
export function Spotlight({ children, className = "" }: { children: ReactNode; className?: string }) {
  const x = useMotionValue(-400), y = useMotionValue(-400), sx = useSpring(x, SOFT), sy = useSpring(y, SOFT);
  const at = (e: PointerEvent<HTMLElement>) => { const r = e.currentTarget.getBoundingClientRect(); return [e.clientX - r.left - 240, e.clientY - r.top - 240] as const; };
  return (
    <motion.article variants={rise} onPointerEnter={(e) => { const [a, b] = at(e); sx.jump(a); sy.jump(b); x.jump(a); y.jump(b); }} onPointerMove={(e) => { const [a, b] = at(e); x.set(a); y.set(b); }}
      className={`group relative min-w-0 overflow-hidden rounded-xl bg-[rgba(163,184,214,.16)] p-px ${className}`}>
      <motion.div aria-hidden style={{ x: sx, y: sy }} className="pointer-events-none absolute top-0 left-0 size-[480px] rounded-full bg-[radial-gradient(closest-side,rgba(255,190,140,.85),transparent)] opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
      <div className="relative flex h-full flex-col overflow-hidden rounded-[11px] bg-[#172130]/[0.95]">{children}</div>
    </motion.article>
  );
}

export function Pill({ children, on }: { children: ReactNode; on?: boolean }) {
  return <span className={`rounded-md border px-2 py-1 font-mono text-xs transition-colors duration-300 ${on ? "border-fox/50 bg-fox/10 text-cream" : "border-line bg-glass text-ash"}`}>{children}</span>;
}
