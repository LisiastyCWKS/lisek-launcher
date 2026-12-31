import { GITHUB, ISSUES, LICENSE, NAV, RELEASES } from "../lib/site";
import { external } from "./ui";

const LINKS = [["Kod źródłowy", GITHUB], ["Wydania", RELEASES], ["Zgłoś błąd", ISSUES], ["Licencja", LICENSE]] as const;

export function Footer() {
  return (
    <footer className="border-t border-line bg-[#172130]/60 px-5 pt-14 pb-10 sm:px-8">
      <div className="mx-auto max-w-[1200px]">
        <div className="flex flex-wrap justify-between gap-10">
          <a href="#start" className="flex items-center gap-3 self-start text-2xl font-semibold tracking-tight"><img src="./icon.svg" alt="" width={40} height={40} />Lisek Launcher</a>
          <div className="flex gap-16 sm:gap-24">
            <div><h2 className="font-medium tracking-normal">Strona</h2><ul className="mt-4 space-y-2.5 text-ash">{NAV.map(([id, n]) => <li key={id}><a href={`#${id}`} className="transition-colors hover:text-snow">{n}</a></li>)}</ul></div>
            <div><h2 className="font-medium tracking-normal">Projekt</h2><ul className="mt-4 space-y-2.5 text-ash">{LINKS.map(([n, u]) => u && <li key={n}><a href={u} {...external} className="transition-colors hover:text-snow">{n}</a></li>)}</ul></div>
          </div>
        </div>
        <p className="mt-14 max-w-[80ch] text-sm leading-relaxed text-ash">To nie jest oficjalny produkt Minecraft. Projekt nie jest zatwierdzony przez Mojang ani Microsoft i nie jest z nimi powiązany. <span lang="en">Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft.</span></p>
      </div>
    </footer>
  );
}
