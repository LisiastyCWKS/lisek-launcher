import { motion } from "framer-motion";
import { Apple, BookOpen, Box, Boxes, Cable, Code2, Cog, EyeOff, Flame, Gauge, HardDrive, Image, Layers, Lightbulb, ListTree, type LucideIcon, Map, Mic, Mountain, MousePointer2, PackageOpen, Rocket, Sprout, Sun, Zap } from "lucide-react";
import { stagger } from "../lib/motion";
import { Card, Heading } from "./ui";
import { Share } from "./Widgets";

/** Górny rząd: mody z gotowych zestawów launchera (crates/core/src/content.rs). */
const PRESETS: [string, LucideIcon][] = [["Sodium", Flame], ["Lithium", Zap], ["FerriteCore", HardDrive], ["ImmediatelyFast", Rocket], ["Entity Culling", EyeOff], ["ModernFix", Cog], ["Iris Shaders", Sun], ["Mod Menu", ListTree], ["AppleSkin", Apple], ["Mouse Tweaks", MousePointer2], ["JEI", BookOpen]];
/** Dolny rząd: przykłady projektów dostępnych w katalogu Modrinth. */
const MORE: [string, LucideIcon][] = [["Create", Cog], ["Simple Voice Chat", Mic], ["Xaero's Minimap", Map], ["Distant Horizons", Mountain], ["Farmer's Delight", Sprout], ["Continuity", Layers], ["Jade", Lightbulb], ["Terralith", Mountain], ["Complementary", Sun], ["Faithful 32x", Image], ["Fabric API", Code2], ["Sodium Extra", Gauge]];

function Row({ items, back }: { items: [string, LucideIcon][]; back?: boolean }) {
  return (
    <div className="marquee-row overflow-hidden"><div className={`marquee flex w-max ${back ? "back" : ""}`}>
      {[0, 1].map((k) => <ul key={k} aria-hidden={k === 1} className="flex">{items.map(([n, I]) => (
        <li key={n} className="group mr-5 w-44 overflow-hidden rounded-xl border border-line bg-[#182231] sm:w-60"><span className="grid h-24 place-items-center text-[#d5deea] sm:h-28"><I size={38} strokeWidth={1.4} className="transition-transform duration-300 group-hover:scale-110" /></span><span className="block bg-fox px-2 py-2 text-center font-medium text-[#180b02]">{n}</span></li>))}</ul>)}
    </div></div>
  );
}

export function Mods() {
  return (
    <section id="mody" className="py-20 lg:py-28">
      <div className="px-5 sm:px-8"><Heading light="Mody, które lubisz," bold="w jednym katalogu">Zacznij od gotowego zestawu albo szukaj wśród projektów z Modrinth i CurseForge. Fabric, Quilt, Forge i NeoForge Lisek instaluje sam.</Heading></div>
      <div className="mt-14 space-y-5"><Row items={PRESETS} /><Row items={MORE} back /></div>
      <motion.div variants={stagger} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.15 }} className="mx-auto mt-16 grid max-w-[1200px] gap-5 px-5 sm:px-8 lg:grid-cols-3">
        <Card icon={Cable} title="Zależności dołączą same">Instalujesz jeden mod, a Lisek dobiera to, czego on wymaga. Aktualizacje sprawdzisz jednym przyciskiem dla całego profilu.</Card>
        <Card icon={PackageOpen} title="Modpacki i przesiadka">Zainstaluj modpack z katalogu lub pliku. Lisek skopiuje też instancje z Prism Launchera, MultiMC, CurseForge i Modrinth App.</Card>
        <Card icon={Boxes} title="Profil w jednym kodzie" extra={<Share />}>Znajomy wkleja kod i dostaje tę samą wersję gry, loader i mody.</Card>
      </motion.div>
      <p className="mx-auto mt-6 flex max-w-[1200px] items-center gap-2 px-5 text-sm text-ash sm:px-8"><Box size={15} className="shrink-0" />CurseForge wymaga darmowego klucza API. Modrinth działa od razu.</p>
    </section>
  );
}
