import { motion } from "framer-motion";
import { Coffee, Feather, Moon, WifiOff } from "lucide-react";
import { EASE, inView, rise, stagger } from "../lib/motion";
import { Card, Heading } from "./ui";
import { Java } from "./Widgets";

/** Zmierzone na Lisku 0.2.0: assets, libraries, versions i java kontra folder profilu. */
const SIZES = [["Pierwszy profil", 764, "bg-white/25"], ["Każdy następny", 36, "bg-fox"]] as const;

export function Performance() {
  return (
    <section id="wydajnosc" className="px-5 py-20 sm:px-8 lg:py-28">
      <Heading light="Moc komputera" bold="zostaje dla gry">Lisek pobiera wspólne pliki raz i nie wozi ze sobą całej przeglądarki. Instalator na Windows waży około 6 MB.</Heading>
      <motion.div variants={stagger} initial="hidden" whileInView="show" viewport={inView} className="mx-auto mt-14 max-w-[860px]">
        {SIZES.map(([n, mb, color]) => <motion.div key={n} variants={rise} className="mb-6"><p className="mb-2.5 flex items-baseline justify-between text-lg"><span>{n}</span><span className="text-3xl font-semibold tabular-nums">{mb} MB</span></p><div className="h-4 overflow-hidden rounded-full bg-[#1b2738]"><motion.div initial={{ scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true }} transition={{ duration: 1.1, delay: 0.25, ease: EASE }} style={{ width: `${(mb / SIZES[0][1]) * 100}%` }} className={`h-full origin-left rounded-full ${color}`} /></div></motion.div>)}
        <motion.p variants={rise} className="text-center text-sm text-ash">Miejsce na dysku zmierzone na profilu Fabric 26.4.1 z zestawem „Optymalizacja”, bez światów.</motion.p>
      </motion.div>
      <motion.div variants={stagger} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.15 }} className="mx-auto mt-14 grid max-w-[1200px] gap-5 md:grid-cols-2 lg:grid-cols-4">
        <Card icon={Coffee} title="Właściwa Java" extra={<Java />}>Lisek pobiera wersję, której wymaga gra.</Card>
        <Card icon={Feather} title="Lekki rdzeń">Pobieraniem i procesami gry zajmuje się Rust. Okno działa na Tauri 2 i silniku przeglądarki z systemu.</Card>
        <Card icon={Moon} title="Cicho w tle">Scena 3D staje, gdy okno launchera nie jest aktywne. Możesz też ukryć je na czas gry.</Card>
        <Card icon={WifiOff} title="Także offline">Gdy logowanie w Lisku będzie gotowe, zainstalowany profil uruchomisz też bez internetu, z zapisaną sesją konta.</Card>
      </motion.div>
    </section>
  );
}
