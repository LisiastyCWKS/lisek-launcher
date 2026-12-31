import { motion } from "framer-motion";
import { Flag, KeyRound, UserRound } from "lucide-react";
import { useState } from "react";
import { inView, rise, SPRING, stagger } from "../lib/motion";
import { Fox, type Hat } from "./Fox";
import { Card, Heading } from "./ui";

const HATS: [Hat, string][] = [["none", "Brak"], ["fox_ears", "Uszy lisa"], ["crown", "Korona"], ["halo", "Aureola"]];

export function Wardrobe() {
  const [hat, setHat] = useState<Hat>("crown");
  return (
    <section id="szafka" className="overflow-x-clip px-5 py-20 sm:px-8 lg:py-28">
      <Heading light="Szafka" bold="na Twój styl">Zmień skin na koncie, dodaj pelerynę i coś na głowę. Szafka zadziała po uruchomieniu logowania Microsoft, a dodatki możesz już wypróbować na lisie.</Heading>
      <motion.div variants={stagger} initial="hidden" whileInView="show" viewport={inView} className="relative mx-auto mt-10 flex max-w-xl flex-col items-center">
        <div aria-hidden className="absolute top-10 h-[420px] w-[640px] max-w-[92vw] bg-[radial-gradient(closest-side,rgba(240,123,46,.2),transparent)]" />
        <motion.div variants={rise} className="relative pt-20 [--u:11px] sm:[--u:14px]"><div aria-hidden className="absolute -bottom-3 left-1/2 h-6 w-[130%] -translate-x-1/2 rounded-[50%] bg-black/45 blur-lg" /><Fox jump={hat} hat={hat} /></motion.div>
        <motion.div variants={rise} role="group" aria-label="Dodatek na głowę" className="glass relative mt-12 flex rounded-lg p-1">{HATS.map(([k, n]) => <button key={k} type="button" aria-pressed={hat === k} onClick={() => setHat(k)} className={`relative rounded-md px-3 py-2.5 text-sm transition-colors sm:px-5 sm:text-base ${hat === k ? "font-medium text-[#180b02]" : "text-ash hover:text-snow"}`}>{hat === k && <motion.span layoutId="hat" transition={SPRING} className="absolute inset-0 rounded-md bg-fox" />}<span className="relative">{n}</span></button>)}</motion.div>
      </motion.div>
      <motion.div variants={stagger} initial="hidden" whileInView="show" viewport={inView} className="mx-auto mt-16 grid max-w-[1200px] gap-5 lg:grid-cols-3">
        <Card icon={UserRound} title="Skin">Wgrywasz plik PNG, a zmiana trafi na konto Minecraft. Zobaczą ją wszyscy gracze.</Card>
        <Card icon={Flag} title="Peleryna i dodatki">Widzą je osoby, które grają z modem Lisek HUD i korzystają z tego samego serwera społeczności.</Card>
        <Card icon={KeyRound} title="Konto Microsoft">Logowanie w Lisku jest w przygotowaniu i wymaga zgody Mojangu. Do tego czasu w pełną wersję zagrasz przez oficjalny launcher, a Lisek przekaże mu Twój profil z modami.</Card>
      </motion.div>
    </section>
  );
}
