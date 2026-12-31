import { motion } from "framer-motion";
import { Archive, ScrollText, SearchX, Stethoscope, Undo2 } from "lucide-react";
import { stagger } from "../lib/motion";
import { Diagnosis } from "./Diagnosis";
import { Card, Heading } from "./ui";
import { Finder } from "./Widgets";

export function Crashes() {
  return (
    <section id="awarie" className="px-5 py-20 sm:px-8 lg:py-28">
      <Heading light="Gdy gra się wysypie," bold="wiesz dlaczego">Zamiast ściany angielskiego tekstu dostajesz przyczynę i konkretną poprawkę po polsku.</Heading>
      <motion.div variants={stagger} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.08 }} className="mx-auto mt-14 grid max-w-[1200px] gap-5 lg:grid-cols-6">
        <Card className="lg:col-span-4" icon={Stethoscope} title="Diagnoza z logu" extra={<Diagnosis />}>Wybierz przykład i zobacz, jak Lisek czyta log.</Card>
        <Card className="lg:col-span-2" icon={SearchX} title="Szukanie zepsutego moda" extra={<Finder />}>Każda próba odrzuca część listy, aż zostanie winny. Lisek pamięta, które mody zależą od siebie. Ruszy razem z logowaniem w Lisku.</Card>
        <Card className="lg:col-span-2" icon={Archive} title="Kopie światów">Zrób kopię ręcznie albo włącz ją przed każdym startem gry.</Card>
        <Card className="lg:col-span-2" icon={Undo2} title="Bezpieczny powrót">Przywracasz świat jednym kliknięciem, a jego obecny stan też zostaje w kopiach.</Card>
        <Card className="lg:col-span-2" icon={ScrollText} title="Czytelny log">Otwierasz zapis każdej gry, a ostrzeżenia i błędy mają własny kolor. Podgląd na żywo ruszy razem z logowaniem.</Card>
      </motion.div>
    </section>
  );
}
