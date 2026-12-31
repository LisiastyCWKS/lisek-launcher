import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "framer-motion";
import { Boxes, Download, Gauge, Menu, Shirt, Sparkles, Wrench, X } from "lucide-react";
import { useEffect, useState } from "react";
import { EASE, SPRING } from "../lib/motion";
import { GITHUB, NAV } from "../lib/site";
import { external, GitHubMark } from "./ui";

const ICONS = { funkcje: Sparkles, mody: Boxes, awarie: Wrench, wydajnosc: Gauge, szafka: Shirt, pobieranie: Download };

export function Navbar() {
  const [active, setActive] = useState(""), [open, setOpen] = useState(false), [docked, setDocked] = useState(false);
  const { scrollY } = useScroll();
  useMotionValueEvent(scrollY, "change", (y) => setDocked(y > 40));
  useEffect(() => {
    // Aktywna jest sekcja, która przecina środek okna.
    const io = new IntersectionObserver((l) => l.forEach((e) => setActive((a) => (e.isIntersecting ? e.target.id : a === e.target.id ? "" : a))), { rootMargin: "-45% 0px -54% 0px" });
    NAV.forEach(([id]) => { const el = document.getElementById(id); if (el) io.observe(el); });
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!open) return;
    const f = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    addEventListener("keydown", f);
    return () => removeEventListener("keydown", f);
  }, [open]);
  const links = NAV.filter(([id]) => id !== "pobieranie");
  return (
    <motion.header initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: EASE }} className="fixed inset-x-0 top-0 z-50">
      <div aria-hidden className={`absolute inset-0 border-b border-line bg-[#131c29]/85 backdrop-blur-xl transition-opacity duration-300 ${docked || open ? "opacity-100" : "opacity-0"}`} />
      <nav aria-label="Główna" className="relative mx-auto max-w-[1280px] px-5 sm:px-8">
        <div className={`flex items-center gap-2 transition-[height] duration-300 ${docked ? "h-[72px]" : "h-[72px] lg:h-28"}`}>
          <a href="#start" className="flex items-center gap-3 rounded-lg text-xl font-semibold tracking-tight lg:w-56"><img src="./icon.svg" alt="" width={34} height={34} />Lisek</a>
          <div className="mx-auto hidden items-center lg:flex">
            {links.map(([id, label]) => { const I = ICONS[id]; return (
              <a key={id} href={`#${id}`} aria-current={active === id || undefined} className={`relative flex items-center gap-2 rounded-lg px-3.5 py-2 text-[15px] transition-colors ${active === id ? "text-snow" : "text-[#d5deea] hover:text-snow"}`}>
                {active === id && <motion.span layoutId="nav" transition={SPRING} className="absolute inset-0 rounded-lg bg-white/[0.08]" />}<I size={17} strokeWidth={1.7} className="relative" /><span className="relative">{label}</span>
              </a>); })}
          </div>
          <div className="ml-auto flex items-center justify-end gap-2.5 lg:ml-0 lg:w-56">
            <a href={GITHUB} {...external} aria-label="Kod na GitHubie" className="glass hidden size-10 place-items-center rounded-lg transition-colors hover:bg-[#2b3a50] sm:grid"><GitHubMark /></a>
            <motion.a href="#pobieranie" whileTap={{ scale: 0.96 }} className="flex h-10 items-center gap-2 rounded-lg bg-fox px-4 text-[15px] font-medium text-[#180b02] transition-[filter] hover:brightness-110"><Download size={17} />Pobierz</motion.a>
            <button type="button" aria-label={open ? "Zamknij menu" : "Otwórz menu"} aria-expanded={open} onClick={() => setOpen(!open)} className="grid size-10 place-items-center rounded-lg lg:hidden">{open ? <X size={22} /> : <Menu size={22} />}</button>
          </div>
        </div>
        <AnimatePresence>
          {open && <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2, ease: EASE }} className="grid gap-1 border-t border-line py-3 lg:hidden">
            {links.map(([id, label]) => { const I = ICONS[id]; return <a key={id} href={`#${id}`} onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-lg px-2 py-3 hover:bg-white/5"><I size={18} />{label}</a>; })}
            <a href={GITHUB} {...external} className="flex items-center gap-3 rounded-lg px-2 py-3 hover:bg-white/5"><GitHubMark />Kod na GitHubie</a>
          </motion.div>}
        </AnimatePresence>
      </nav>
    </motion.header>
  );
}
