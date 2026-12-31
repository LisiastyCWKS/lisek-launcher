import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Download, MessageCircleQuestion } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { EASE, rise, stagger } from "../lib/motion";
import { BUILDS, hrefOf, missing, useRelease } from "../lib/releases";
import { GITHUB, ISSUES, VERSION } from "../lib/site";
import { LauncherMockup } from "./LauncherMockup";
import { Button, external, GitHubMark, Magnetic } from "./ui";

export function DownloadButton() {
  const release = useRelease();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const f = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false); };
    addEventListener("pointerdown", f);
    addEventListener("keydown", f);
    return () => { removeEventListener("pointerdown", f); removeEventListener("keydown", f); };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <Magnetic className="flex gap-px">
        <Button look="primary" href={hrefOf(release, BUILDS[0])} className="rounded-r-none"><Download size={18} />Pobierz na Windows</Button>
        <button type="button" aria-label="Inne systemy i formaty" aria-expanded={open} onClick={() => setOpen(!open)} className="grid h-12 w-11 place-items-center rounded-r-lg bg-fox text-[#180b02] transition-[filter] hover:brightness-110">
          <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.25, ease: EASE }}><ChevronDown size={18} /></motion.span>
        </button>
      </Magnetic>
      <AnimatePresence>
        {open && <motion.ul initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.98 }} transition={{ duration: 0.18, ease: EASE }} className="absolute top-14 left-0 z-30 w-72 max-w-[calc(100vw-2.5rem)] origin-top rounded-lg border border-line bg-[#172130] text-left p-1.5 shadow-2xl shadow-black/60">
          {BUILDS.map((b) => <li key={b.id}><a href={hrefOf(release, b)} onClick={() => setOpen(false)} className="flex items-baseline gap-2 rounded-lg px-3 py-2.5 text-sm hover:bg-white/[0.06]"><span className="font-medium">{b.os}</span><span className="text-ash">{b.name}</span><code className="ml-auto font-mono text-xs text-ash">{missing(release, b) ? "wkrótce" : b.ext}</code></a></li>)}
        </motion.ul>}
      </AnimatePresence>
    </div>
  );
}

export function Hero() {
  const release = useRelease();
  return (
    <section id="start" className="relative overflow-x-clip px-5 pt-32 pb-24 sm:px-8 lg:pt-40">
      <motion.div variants={stagger} initial="hidden" animate="show" className="relative z-20 mx-auto flex max-w-4xl flex-col items-center text-center">
        <motion.h1 variants={rise} className="text-[clamp(2.6rem,5.6vw,4.25rem)] leading-[1.08] font-light">Twój Minecraft, <span className="font-semibold">bez bałaganu.</span></motion.h1>
        <motion.p variants={rise} className="mt-7 max-w-[56ch] text-lg leading-relaxed text-[#d5deea] sm:text-xl">Lisek trzyma każdy zestaw modów w osobnym profilu i sam dobiera Javę. A gdy gra padnie, wyjaśnia po polsku, co się stało.</motion.p>
        <motion.div variants={rise} className="mt-9 flex flex-wrap justify-center gap-3"><DownloadButton /><Magnetic><Button href={ISSUES} {...external}><MessageCircleQuestion size={18} />Pomoc</Button></Magnetic><Magnetic><Button href={GITHUB} {...external}><GitHubMark />Kod na GitHubie</Button></Magnetic></motion.div>
        <motion.p variants={rise} className="mt-5 text-sm text-ash">{release.status === "ready" ? `Najnowsze wydanie: ${release.release.tag_name}. Darmowe.` : release.status === "none" ? `Wersja ${VERSION} jest w przygotowaniu. Pierwsze wydanie pojawi się na GitHubie.` : "Darmowy launcher na Windows."}</motion.p>
      </motion.div>
      <motion.div initial={{ opacity: 0, y: 40, filter: "blur(12px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ duration: 1.1, delay: 0.35, ease: EASE }} className="relative mx-auto mt-16 max-w-[1080px]"><LauncherMockup /></motion.div>
    </section>
  );
}
