import { AnimatePresence, motion, useInView } from "framer-motion";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { type KeyboardEvent, useRef, useState } from "react";
import { EASE, SPRING } from "../lib/motion";

const SLIDES = [
  { id: "start", tab: "Ekran startowy", light: "Twoja postać", bold: "czeka na starcie", text: "Chodzi, skacze i kuca, a Ty możesz ją złapać myszą albo włączyć emotkę. Wybierasz jedną z sześciu krain i porę dnia, a za postacią biegają dwa lisy." },
  { id: "menu", tab: "Menu w grze", light: "Twój świat także", bold: "w menu Minecrafta", text: "Lisek HUD zamienia tło menu głównego w świat, po którym chodzisz swoją postacią. Działa na Fabric i Minecraft 26.4.1, a zwykłe menu przywrócisz jednym przełącznikiem." },
  { id: "profil", tab: "Profile", light: "Każdy zestaw", bold: "to osobna gra", text: "Własne mody, światy, logi i ustawienia. Mod wyłączysz przełącznikiem, bez szukania pliku w folderach." },
  { id: "katalog", tab: "Katalog", light: "Mody pod ręką,", bold: "bez przeglądarki", text: "Lisek pokazuje mody z Modrinth i CurseForge dla wybranego profilu, a potem instaluje je razem z zależnościami." },
  { id: "szukanie", tab: "Zepsuty mod", light: "Znajdzie winnego", bold: "za Ciebie", text: "Uruchamia grę z kolejnymi częściami listy modów, aż wskaże ten, który psuje grę. Działa na kopii, więc Twój profil zostaje nietknięty. Funkcja ruszy razem z logowaniem w Lisku." },
  { id: "znajomi", tab: "Znajomi", light: "Od czatu", bold: "prosto na serwer", text: "Widzisz, kto gra, piszesz i dołączasz jednym kliknięciem. Funkcja czeka na logowanie Microsoft i wymaga serwera społeczności, który uruchamiasz z kodu projektu." },
  { id: "hud", tab: "HUD w grze", light: "Informacje", bold: "tam, gdzie chcesz", text: "Lisek HUD to nasz mod dla Fabric na Minecraft 26.4.1. Prawy Shift otwiera panel, w którym włączasz i przesuwasz moduły." },
];
const N = SLIDES.length;

export function Showcase() {
  const [at, setAt] = useState(0), tabs = useRef<HTMLDivElement>(null), s = SLIDES[at];
  // Wszystkie zrzuty wczytują się, gdy sekcja jest blisko, więc przełączanie nie czeka na sieć.
  const close = useInView(tabs, { once: true, margin: "800px 0px" });
  const go = (i: number) => {
    const n = (i + N) % N, row = tabs.current, b = row?.children[n] as HTMLElement | undefined;
    setAt(n);
    if (row && b) row.scrollTo({ left: b.offsetLeft - (row.clientWidth - b.clientWidth) / 2, behavior: "smooth" });
    return b;
  };
  const key = (e: KeyboardEvent) => { const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (d) { e.preventDefault(); go(at + d)?.focus(); } };
  return (
    <section id="funkcje" aria-label="Funkcje" className="overflow-x-clip py-20 lg:py-24">
      <div ref={tabs} role="tablist" aria-label="Ekrany launchera" onKeyDown={key} className="relative mx-auto flex max-w-[1080px] gap-1 overflow-x-auto px-5 [scrollbar-width:none] md:justify-between">
        {SLIDES.map((x, i) => <button key={x.id} id={`tab-${x.id}`} type="button" role="tab" aria-selected={i === at} aria-controls="ekran" tabIndex={i === at ? 0 : -1} onClick={() => go(i)} className={`relative shrink-0 px-4 py-3 transition-colors ${i === at ? "font-medium text-snow" : "text-ash hover:text-snow"}`}>{x.tab}{i === at && <motion.span layoutId="slide" transition={SPRING} className="absolute inset-x-6 bottom-0 h-0.5 rounded-full bg-fox" />}</button>)}
      </div>
      <div className="relative mx-auto mt-8 w-[min(1020px,86vw)]">
        <motion.div drag="x" dragConstraints={{ left: 0, right: 0 }} dragElastic={0.18} dragSnapToOrigin onDragEnd={(_, i) => { if (Math.abs(i.offset.x) > 60 || Math.abs(i.velocity.x) > 400) go(at - Math.sign(i.offset.x)); }} className="relative aspect-[1600/1003] cursor-grab touch-pan-y active:cursor-grabbing">
          {SLIDES.map((x, i) => {
            const d = ((i - at + N + Math.floor(N / 2)) % N) - Math.floor(N / 2), near = Math.abs(d) <= 1;
            return <motion.img key={x.id} src={`./ekrany/${x.id}.webp`} alt={d ? "" : `Zrzut ekranu: ${x.tab}`} aria-hidden={d !== 0} draggable={false} loading={close ? "eager" : "lazy"} width={1600} height={x.id === "menu" ? 900 : 1003} initial={false}
              animate={{ x: `${d * 105}%`, scale: d ? 0.9 : 1, opacity: d === 0 ? 1 : near ? 0.38 : 0 }} transition={{ type: "spring", stiffness: 190, damping: 28 }} className="absolute inset-0 m-auto h-auto w-full rounded-xl border border-line object-cover shadow-[0_30px_80px_-20px_rgba(0,0,0,.7)] select-none" />;
          })}
        </motion.div>
        {([[-1, "Poprzedni ekran", ArrowLeft, "-left-[5.2rem]"], [1, "Następny ekran", ArrowRight, "-right-[5.2rem]"]] as const).map(([d, label, I, pos]) => <button key={d} type="button" aria-label={label} onClick={() => go(at + d)} className={`absolute top-1/2 hidden size-14 -translate-y-1/2 place-items-center rounded-full text-snow transition-[background-color] hover:bg-white/10 min-[1240px]:grid ${pos}`}><I size={32} strokeWidth={1.6} /></button>)}
      </div>
      <div id="ekran" role="tabpanel" aria-labelledby={`tab-${s.id}`} className="mx-auto mt-10 min-h-56 w-[min(960px,86vw)] md:min-h-32">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={s.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.28, ease: EASE }} className="grid gap-5 md:grid-cols-2 md:gap-12">
            <h2 className="text-3xl leading-[1.25] font-light sm:text-4xl">{s.light}<br /><span className="font-semibold">{s.bold}</span></h2>
            <p className="text-lg leading-relaxed text-[#d5deea]">{s.text}</p>
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}
