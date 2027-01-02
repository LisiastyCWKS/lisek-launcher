import { Eye, EyeOff, Mountain, Smile } from "lucide-react";
import { type ReactNode, useState } from "react";
import { LANDS, type Mood } from "./mood";
import { Popover } from "./Shell";
import { Segments, Switch } from "./ui";
import type { Emote } from "./world";

const Pick = ({ name, value, onChange, items }: { name: string; value: string; onChange: (v: string) => void; items: [string, string][] }) =>
  <label className="opt"><span>{name}</span><select value={value} onChange={(e) => onChange(e.target.value)}>{items.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>;
const Flip = ({ name, on, onChange }: { name: ReactNode; on: boolean; onChange: (v: boolean) => void }) => <div className="opt"><span>{name}</span><Switch label={String(name)} on={on} onChange={onChange} /></div>;
const EMOTES: [Emote, string][] = [["wave", "Pomachaj"], ["clap", "Bij brawo"], ["dance", "Zatańcz"], ["sit", "Usiądź"]];

interface Props { mood: Mood; set: (m: Partial<Mood>) => void; emote: (e: Emote) => void; bare: boolean; setBare: (v: boolean) => void; social: boolean; enter: () => void }
/** Przyciski świata: wygląd sceny, emotki i chowanie interfejsu. */
export function WorldMenu({ mood: m, set, emote, bare, setBare, social, enter }: Props) {
  const [tips, setTips] = useState(false);
  if (bare) return <div className="tools"><button className="icon" aria-label="Pokaż interfejs" title="Pokaż interfejs (H)" onClick={() => setBare(false)}><Eye size={19} /></button></div>;
  return (
    <div className="tools">
      <Popover label="Świat" icon={<Mountain size={19} />}>{(close) => <>
        <Pick name="Kraina" value={String(m.land)} onChange={(v) => set({ land: v === "profile" || v === "random" ? v : Number(v) })} items={[["profile", "Jak w profilu"], ["random", "Losowa"], ...LANDS.map((n, i): [string, string] => [String(i), n])]} />
        <Pick name="Pora dnia" value={m.time} onChange={(v) => set({ time: v as Mood["time"] })} items={[["theme", "Jak motyw"], ["real", "Jak za oknem"], ["day", "Dzień"], ["dusk", "Zachód słońca"], ["night", "Noc"]]} />
        <Pick name="Wejście postaci" value={m.arrive} onChange={(v) => set({ arrive: v as Mood["arrive"] })} items={[["random", "Losowe"], ["run", "Przybiega"], ["drop", "Spada z nieba"], ["none", "Od razu stoi"]]} />
        <Pick name="Odsłonięcie świata" value={m.reveal} onChange={(v) => set({ reveal: v as Mood["reveal"] })} items={[["random", "Losowe"], ["wave", "Teren wyrasta"], ["focus", "Łapie ostrość"], ["light", "Robi się jasno"]]} />
        <Flip name="Liski" on={m.foxes} onChange={(foxes) => set({ foxes })} />
        {social && <Flip name="Znajomi online" on={m.friends} onChange={(friends) => set({ friends })} />}
        <Flip name="Lekka grafika" on={m.lite} onChange={(lite) => set({ lite })} />
        <div className="opt tall"><span>Dźwięk</span><Segments label="Dźwięk" value={m.sound} onChange={(sound) => set({ sound })} items={[["off", "Cisza"], ["nature", "Przyroda"], ["music", "Z melodią"]]} /></div>
        {m.sound !== "off" && <label className="opt"><span>Głośność</span><input type="range" min={5} max={100} step={5} value={m.volume} onChange={(e) => set({ volume: Number(e.target.value) })} /></label>}
        <button onClick={() => { close(); enter(); }}>Powtórz wejście</button>
      </>}</Popover>
      <Popover label="Emotki" icon={<Smile size={19} />}>{(close) => <>
        <div className="emotes">{EMOTES.map(([k, n]) => <button key={k} onClick={() => { close(); emote(k); }}>{n}</button>)}</div>
        <button aria-expanded={tips} onClick={() => setTips(!tips)}>Sterowanie</button>
        {tips && <ul className="tips"><li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> chodzenie</li><li><kbd>Spacja</kbd> skok, <kbd>Shift</kbd> kucanie</li><li><kbd>Klik</kbd> uderzenie</li><li><kbd>H</kbd> chowa interfejs</li><li>Złap postać i przeciągnij, żeby ją podnieść.</li><li>Kliknij postać 3 razy, a pomacha.</li><li>Kliknij liska, żeby go pogłaskać.</li></ul>}
      </>}</Popover>
      <button className="icon" aria-label="Ukryj interfejs" title="Ukryj interfejs (H)" onClick={() => setBare(true)}><EyeOff size={19} /></button>
    </div>
  );
}
