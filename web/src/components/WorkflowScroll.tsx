import { motion, type MotionValue, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";
import { Check } from "lucide-react";
import { type ReactNode, useRef } from "react";
import { CASES, Verdict } from "./Diagnosis";
import { Heading, Pill } from "./ui";

type P = { p: MotionValue<number> };
/** Pojawia się, gdy postęp kroku minie `at`. */
function Step({ p, at, children, className }: P & { at: number; children: ReactNode; className?: string }) {
  const opacity = useTransform(p, [at, at + 0.14], [0, 1]), y = useTransform(p, [at, at + 0.14], [16, 0]);
  return <motion.div style={{ opacity, y }} className={className}>{children}</motion.div>;
}
const Row = ({ k, v }: { k: string; v: ReactNode }) => <div className="flex items-center justify-between gap-4 rounded-xl border border-line px-4 py-3.5"><span className="text-ash">{k}</span><span className="text-right font-medium">{v}</span></div>;
const Bar = ({ p, from, to }: P & { from: number; to: number }) => <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10"><motion.div style={{ scaleX: useTransform(p, [from, to], [0, 1]) }} className="h-full origin-left rounded-full bg-fox" /></div>;

const Create = ({ p }: P) => <div className="space-y-3"><Step p={p} at={0}><Row k="Nazwa" v="Przetrwanie z ekipą" /></Step><Step p={p} at={0.14}><Row k="Wersja gry" v={<code className="font-mono">26.4.1</code>} /></Step><Step p={p} at={0.28}><Row k="Pamięć RAM" v="4 GB" /></Step><Step p={p} at={0.42} className="pt-1 text-sm text-ash">Profil dostaje własny folder na mody, światy i ustawienia.</Step></div>;
const Mods = ({ p }: P) => (
  <div><Step p={p} at={0} className="flex flex-wrap gap-1.5">{["Vanilla", "Fabric", "Quilt", "Forge", "NeoForge"].map((l) => <Pill key={l} on={l === "Fabric"}>{l}</Pill>)}</Step>
    <Step p={p} at={0.1} className="mt-5 mb-1 text-sm text-ash">Zestaw „Optymalizacja”</Step>
    <div className="divide-y divide-line">{["Sodium", "Lithium", "FerriteCore", "ImmediatelyFast", "Entity Culling"].map((m, i) => <Step key={m} p={p} at={0.16 + i * 0.09} className="flex items-center justify-between py-3"><span>{m}</span><Check size={17} className="text-fox" /></Step>)}</div></div>
);
const Java = ({ p }: P) => <div className="space-y-6">{([["Java 25", 0, 0.35], ["Biblioteki", 0.15, 0.5], ["Zasoby gry", 0.25, 0.62]] as const).map(([t, a, b]) => <div key={t}><p className="font-medium">{t}</p><Bar p={p} from={a} to={b} /></div>)}<Step p={p} at={0.55} className="text-sm leading-relaxed text-ash">Java pochodzi z listy Mojang, a zapasowo z Adoptium. Lisek sprawdza sumy kontrolne pobranych plików.</Step></div>;
const Launch = ({ p }: P) => (
  <div><div className="rounded-xl border border-line bg-black/40 p-4 font-mono text-xs leading-6">{CASES[0].log.map(([l, t], i) => <Step key={t} p={p} at={i * 0.1} className={`break-words ${l === "error" ? "text-[#f08a80]" : l === "warn" ? "text-[#e8c26a]" : "text-ash"}`}>{t}</Step>)}</div><Step p={p} at={0.46} className="mt-3"><Verdict c={CASES[0]} /></Step></div>
);

const STEPS: { title: string; text: string; panel: (x: P) => ReactNode }[] = [
  { title: "Tworzysz profil", text: "Podaj nazwę i wybierz wersję gry. Możesz też wkleić kod od znajomego albo wgrać modpack.", panel: Create },
  { title: "Dobierasz loader i mody", text: "Weź gotowy zestaw albo wybieraj z katalogu. Wymagane zależności dołączą same.", panel: Mods },
  { title: "Lisek pobiera Javę i pliki", text: "Zna wymagania każdej wersji gry. Nie musisz niczego instalować ani ustawiać.", panel: Java },
  { title: "Grasz, a on pilnuje logów", text: "Jeśli gra się wysypie, zobaczysz przyczynę i konkretną poprawkę zamiast samego raportu.", panel: Launch },
];
const N = STEPS.length;
const local = (i: number) => [i / N, (i + 1) / N];

function Text({ s, i, all }: { s: (typeof STEPS)[number]; i: number; all: MotionValue<number> }) {
  const [a, b] = local(i), last = i === N - 1;
  const opacity = useTransform(all, i === 0 ? [b - 0.03, b + 0.03] : last ? [a - 0.03, a + 0.03] : [a - 0.03, a + 0.03, b - 0.03, b + 0.03], i === 0 ? [1, 0.28] : last ? [0.28, 1] : [0.28, 1, 1, 0.28]);
  return <motion.li style={{ opacity }}><h3 className="text-2xl font-semibold">{s.title}</h3><p className="mt-2 max-w-[42ch] leading-relaxed text-ash">{s.text}</p></motion.li>;
}
/** Panel wjeżdża od dołu, a poprzedni cofa się w głąb. */
function Panel({ s, i, all, mobile }: { s: (typeof STEPS)[number]; i: number; all: MotionValue<number>; mobile?: boolean }) {
  const [a, b] = local(i), first = i === 0, last = i === N - 1;
  const p = useTransform(all, [first ? 0 : a - 0.02, b], [first ? 0.4 : 0, 1]);
  const opacity = useTransform(all, [a - 0.035, a + 0.02, b - 0.035, b + 0.01], [first ? 1 : 0, 1, 1, last ? 1 : 0]);
  const y = useTransform(all, [a - 0.035, a + 0.03, b - 0.035, b + 0.01], [first ? 0 : 70, 0, 0, last ? 0 : -40]);
  const scale = useTransform(all, [b - 0.035, b + 0.01], [1, last ? 1 : 0.95]);
  const Body = s.panel;
  return (
    <motion.div style={{ opacity, y, scale }} className="absolute inset-0 flex flex-col justify-center">
      {mobile && <div className="mb-5"><h3 className="text-2xl font-semibold">{s.title}</h3><p className="mt-2 leading-relaxed text-ash">{s.text}</p></div>}
      <div className="rounded-xl border border-line bg-raised p-5 shadow-2xl shadow-black/50 sm:p-7"><Body p={p} /></div>
    </motion.div>
  );
}

function Static() {
  const { scrollYProgress } = useScroll(), done = useTransform(scrollYProgress, () => 1);
  return <ol className="mx-auto mt-14 grid max-w-[1200px] gap-10 px-5 sm:px-8 md:grid-cols-2">{STEPS.map((s) => { const Body = s.panel; return <li key={s.title}><h3 className="text-2xl font-semibold">{s.title}</h3><p className="mt-2 mb-5 text-ash">{s.text}</p><div className="rounded-xl border border-line bg-raised p-6"><Body p={done} /></div></li>; })}</ol>;
}

export function WorkflowScroll() {
  const ref = useRef<HTMLDivElement>(null), still = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const all = useSpring(scrollYProgress, { stiffness: 260, damping: 42, restDelta: 0.0005 });
  const glow = useTransform(all, [0, 1], ["-20%", "25%"]);
  return (
    <section aria-label="Jak to działa" className="pt-24 lg:pt-32">
      <div className="mx-auto max-w-[1200px] px-5 sm:px-8"><Heading light="Od pomysłu do gry" bold="w czterech krokach" /></div>
      <div ref={ref} className={still ? "" : "relative h-[360vh]"}>
        {still ? <Static /> : <div className="sticky top-0 flex h-dvh items-center overflow-hidden px-5 pt-20 pb-6 sm:px-8">
          <motion.div aria-hidden style={{ y: glow }} className="pointer-events-none absolute top-0 right-0 size-[800px] bg-[radial-gradient(closest-side,rgba(240,123,46,.1),transparent)]" />
          <div className="relative mx-auto grid h-full w-full max-w-[1200px] items-center gap-16 lg:grid-cols-[1fr_1.15fr]">
            <div className="hidden gap-8 lg:flex">
              <div aria-hidden className="w-px shrink-0 bg-line"><motion.div style={{ scaleY: all }} className="h-full w-px origin-top bg-fox" /></div>
              <ol className="space-y-10 py-2">{STEPS.map((s, i) => <Text key={s.title} s={s} i={i} all={all} />)}</ol>
            </div>
            <div className="relative hidden h-[560px] lg:block">{STEPS.map((s, i) => <Panel key={s.title} s={s} i={i} all={all} />)}</div>
            <div className="relative h-full lg:hidden">{STEPS.map((s, i) => <Panel key={s.title} s={s} i={i} all={all} mobile />)}</div>
          </div>
        </div>}
      </div>
    </section>
  );
}
