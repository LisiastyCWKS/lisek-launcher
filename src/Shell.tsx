import { getCurrentWindow } from "@tauri-apps/api/window";
import { ArrowLeft, BarChart3, Bell, Download, LogIn, Maximize2, Minus, Moon, Settings as Cog, Trash2, Users, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { type Account, type AppUpdate, native } from "./api";
import { Face } from "./skins";
import { Switch } from "./ui";

export type Page = "home" | "profiles" | "profile" | "browse" | "social" | "wardrobe" | "settings";
export interface Note { id: number; text: string; bad?: boolean; at: number }
export type Progress = Record<string, { stage: string; done: number; total: number; at: number }>;
export const backTo: Record<Page, string> = { home: "startu", profiles: "profili", profile: "profilu", browse: "katalogu", social: "znajomych", wardrobe: "szafki", settings: "ustawień" };

/** Lis z ikony launchera, narysowany z pikseli. */
export const Fox = ({ size = 30 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="2 2 12 12" shapeRendering="crispEdges" aria-hidden>
    <path fill="var(--logo)" d="M3 3h2v1h1v1h4V4h1V3h2v6h-1v2h-1v1h-1v1H6v-1H5v-1H4V9H3z" /><path fill="#fff3e6" d="M3 8h2v1h2v2h2V9h2V8h2v1h-1v2h-1v1h-1v1H6v-1H5v-1H4V9H3z" /><path fill="#1b212b" d="M5 7h1v1H5zM10 7h1v1h-1zM7 11h2v1H7z" /></svg>
);

export function WindowButtons() {
  if (!native) return null;
  const w = getCurrentWindow();
  return (
    <div className="winbtns">
      <button className="icon" aria-label="Minimalizuj" onClick={() => void w.minimize()}><Minus size={18} /></button>
      <button className="icon" aria-label="Maksymalizuj" onClick={() => void w.toggleMaximize()}><Maximize2 size={16} /></button>
      <button className="icon close" aria-label="Zamknij okno" onClick={() => void w.close()}><X size={19} /></button>
    </div>
  );
}

/** Przycisk z panelem. Zamyka go klik obok i Escape. */
export function Popover({ label, icon, className = "", onOpen, children }: { label: string; icon: ReactNode; className?: string; onOpen?: () => void; children: (close: () => void) => ReactNode }) {
  const [on, set] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!on) return;
    const f = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) set(false); };
    addEventListener("pointerdown", f);
    addEventListener("keydown", f);
    return () => { removeEventListener("pointerdown", f); removeEventListener("keydown", f); };
  }, [on]);
  return (
    <div className={"popwrap " + className} ref={ref}>
      <button className="icon" aria-label={label} title={label} aria-expanded={on} onClick={() => { if (!on) onOpen?.(); set(!on); }}>{icon}</button>
      {on && <div className="pop">{children(() => set(false))}</div>}
    </div>
  );
}

interface Props {
  page: Page; go: (p: Page) => void; notes: Note[]; clearNotes: () => void; progress: Progress; nick: string;
  account?: Account; login?: () => void; logging: boolean; update: AppUpdate | null; askUpdate: () => void; night: boolean; setNight: (v: boolean) => void; stats: () => void;
}
const LINKS: [Page, string][] = [["home", "Start"], ["profiles", "Profile"], ["browse", "Katalog"], ["wardrobe", "Szafka"]];

export function NavBar(p: Props) {
  const [seen, setSeen] = useState(0);
  const last = p.notes[0]?.at ?? 0, fresh = last > seen || (!!p.update && !seen);
  const at = p.page === "profile" ? "profiles" : p.page;
  return (
    <header className="nav" data-tauri-drag-region>
      <div className="brand" data-tauri-drag-region><Fox /><span data-tauri-drag-region>LISEK</span></div>
      <nav aria-label="Nawigacja">{LINKS.map(([k, n]) => <button key={k} aria-current={at === k ? "page" : undefined} onClick={() => p.go(k)}>{n}</button>)}</nav>
      <div className="navend">
        <button className="icon" aria-label="Znajomi" title="Znajomi" aria-current={p.page === "social" ? "page" : undefined} onClick={() => p.go("social")}><Users size={19} /></button>
        <Popover label="Powiadomienia" onOpen={() => setSeen(Date.now())} icon={<span className={fresh ? "bell dot" : "bell"}><Bell size={19} /></span>}>{(close) => {
          const busy = Object.entries(p.progress).filter(([, x]) => x.done < x.total && Date.now() - x.at < 20000);
          return <>
            <div className="pophead"><b>Powiadomienia</b>{p.notes.length > 0 && <button className="icon" aria-label="Wyczyść powiadomienia" onClick={p.clearNotes}><Trash2 size={15} /></button>}</div>
            {p.update && <button className="note" onClick={() => { close(); p.askUpdate(); }}><Download size={16} /><span>Wersja {p.update.version} jest gotowa do pobrania</span></button>}
            {busy.map(([k, x]) => <div key={k} className="note"><span>{x.stage}<progress max={x.total} value={x.done} /></span></div>)}
            {p.notes.map((n) => <div key={n.id} className={n.bad ? "note bad" : "note"}><span>{n.text}<small>{new Date(n.at).toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" })}</small></span></div>)}
            {!p.notes.length && !busy.length && !p.update && <p className="quiet">Nic nowego. Zobaczysz tu pobieranie, instalacje i błędy.</p>}
          </>;
        }}</Popover>
        <Popover label="Konto" className="me" icon={<Face nick={p.nick} />}>{(close) => <>
          <div className="pophead"><Face nick={p.nick} /><span><b>{p.account?.name ?? (p.nick || "Gracz")}</b><small>{p.account ? "Zalogowano przez Microsoft" : "Grasz przez oficjalny launcher"}</small></span></div>
          {!p.account && p.login && <button disabled={p.logging} onClick={() => { close(); p.login!(); }}><LogIn size={16} /> {p.logging ? "Dokończ w przeglądarce…" : "Zaloguj przez Microsoft"}</button>}
          <div className="opt note"><Moon size={16} /><span>Ciemny motyw</span><Switch label="Ciemny motyw" on={p.night} onChange={p.setNight} /></div>
          <button onClick={() => { close(); p.stats(); }}><BarChart3 size={16} /> Statystyki</button>
          <button onClick={() => { close(); p.go("settings"); }}><Cog size={16} /> Ustawienia</button>
        </>}</Popover>
        <WindowButtons />
      </div>
    </header>
  );
}

export const Back = ({ to, onClick }: { to: string; onClick: () => void }) => <button className="back" onClick={onClick}><ArrowLeft size={15} /> Wróć do {to}</button>;
