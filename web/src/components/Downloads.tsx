import { motion } from "framer-motion";
import { ArrowDownToLine, ExternalLink } from "lucide-react";
import { inView, rise, stagger } from "../lib/motion";
import { assetOf, missing, type Build, BUILDS, mb, type State, useRelease } from "../lib/releases";
import { DOWNLOADS, RELEASES, VERSION } from "../lib/site";
import { Button, external, Heading, Spotlight } from "./ui";

function File({ b, s }: { b: Build; s: State }) {
  const a = assetOf(s, b);
  const body = <><span className="min-w-0 flex-1"><span className="block font-medium">{b.name}</span><span className="mt-0.5 block text-sm text-ash">{b.note}</span></span><code className="font-mono text-xs text-ash">{a ? mb(a.size) : missing(s, b) ? "wkrótce" : b.ext}</code>{a && <ArrowDownToLine size={18} className="text-fox" />}</>;
  const look = "flex items-center gap-3 rounded-xl border border-line px-4 py-3.5";
  return a ? <a href={a.browser_download_url} className={`${look} transition-colors hover:border-white/20 hover:bg-white/[0.05]`}>{body}</a> : <div className={`${look} ${missing(s, b) ? "opacity-60" : ""}`}>{body}</div>;
}

const NOTES = {
  Windows: "Instalator nie ma podpisu systemowego, więc SmartScreen może pokazać ostrzeżenie.",
  macOS: "Aplikacja nie ma podpisu Apple, więc system może poprosić o dodatkową zgodę przy pierwszym uruchomieniu.",
  Linux: "Wersja testowa. Uruchamia się na Ubuntu 24.04 i Fedorze, ale sprawdziliśmy ją tylko na serwerach GitHuba.",
};
const REQ: [string, string][] = [
  ["Konto", "Microsoft z kupionym Minecraft: Java Edition"],
  ["Start gry", "Na razie przez oficjalny launcher Minecraft"],
  ["Pamięć", "2–4 GB dla czystej gry, 6–8 GB dla dużych modpacków"],
  ["Java", "Nie musisz jej instalować"],
  ["Linux", "WebKitGTK 4.1"],
];

export function Downloads() {
  const s = useRelease(), ready = s.status === "ready";
  const tag = ready ? s.release.tag_name : `v${VERSION}`;
  const status = ready ? `Wydanie z ${new Date(s.release.published_at).toLocaleDateString("pl-PL", { day: "numeric", month: "long", year: "numeric" })}` : s.status === "none" ? "Jeszcze nieopublikowana" : s.status === "error" ? "Sprawdź wydania na GitHubie" : "Sprawdzam wydania";
  return (
    <section id="pobieranie" className="px-5 py-20 sm:px-8 lg:py-28">
      <div className="mx-auto max-w-[1200px]">
        <Heading light="Pobierz" bold="Liska">{s.status === "none" ? "Pierwsze publiczne wydanie jest w przygotowaniu. Gdy się ukaże, pliki do pobrania pojawią się tutaj same." : ready && BUILDS.some((b) => missing(s, b)) ? "Launcher jest darmowy. Wybierz plik dla swojego systemu. Wersji oznaczonych „wkrótce” jeszcze nie ma." : "Wybierz plik dla swojego systemu. Launcher jest darmowy."}</Heading>
        <p className="mt-6 flex items-center justify-center gap-3 text-sm text-ash"><code className="glass rounded-lg px-2.5 py-1.5 font-mono text-snow">{tag}</code>{status}</p>
        <motion.div variants={stagger} initial="hidden" whileInView="show" viewport={inView} className="mt-12 grid gap-5 lg:grid-cols-3">
          {(["Windows", "macOS", "Linux"] as const).map((os) => <Spotlight key={os}><div className="flex h-full flex-col p-6 sm:p-7"><h3 className="mb-5 text-2xl font-semibold">{os}</h3><div className="space-y-2">{BUILDS.filter((b) => b.os === os).map((b) => <File key={b.id} b={b} s={s} />)}</div>{NOTES[os] && <p className="mt-auto pt-6 text-sm leading-relaxed text-ash">{NOTES[os]}</p>}</div></Spotlight>)}
        </motion.div>
        <motion.div variants={stagger} initial="hidden" whileInView="show" viewport={inView} className="mt-14 grid gap-10 lg:grid-cols-[1.4fr_1fr] lg:gap-20">
          <motion.div variants={rise}><h3 className="text-xl font-semibold">Wymagania</h3><dl className="mt-4">{REQ.map(([k, v]) => <div key={k} className="grid grid-cols-[6rem_1fr] gap-4 border-t border-line py-3.5"><dt className="text-ash">{k}</dt><dd>{v}</dd></div>)}</dl></motion.div>
          <motion.div variants={rise}><h3 className="text-xl font-semibold">Skąd pobierać</h3><p className="mt-4 leading-relaxed text-ash">Jedyne oficjalne źródło to repozytorium wydań na GitHubie. Tam też zgłosisz błąd i zobaczysz listę zmian.</p><Button href={ready ? RELEASES : DOWNLOADS} {...external} className="mt-6">{ready ? "Wszystkie wydania" : "Obserwuj projekt na GitHubie"}<ExternalLink size={16} /></Button></motion.div>
        </motion.div>
      </div>
    </section>
  );
}
