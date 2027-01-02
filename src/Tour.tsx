import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { call, type Installed, type Instance, type Loader, loaderName, type Manifest, type Settings } from "./api";
import { Scene } from "./Scene";
import { Fox, WindowButtons } from "./Shell";
import { SkinView, skinOf } from "./skins";
import { Field, Segments, useLoad, useTask, useToast } from "./ui";

const STEPS = ["Witaj", "Wygląd", "Postać", "Zestawy", "Podsumowanie"];
interface Props { settings: Settings; night: boolean; locked: boolean; nick: string; save: (s: Settings) => Promise<unknown>; close: () => void; bring: () => void; done: (i: Installed) => void }

/** Pierwsze uruchomienie: od powitania do gotowego profilu. */
export function Tour({ settings, night, locked, nick: known, save, close, bring, done }: Props) {
  const [step, setStep] = useState(0);
  const [nick, setNick] = useState(settings.skin_name);
  const [mc, setMc] = useState("");
  const [loader, setLoader] = useState<Loader>("fabric");
  const [presets, setPresets] = useState(["optimize"]);
  const [busy, run] = useTask();
  const toast = useToast();
  const man = useLoad<Manifest | null>(() => call("manifest"), [], null);
  const pre = useLoad<[string, string, string, string[]][]>(() => call("presets"), [], []);
  const v = mc || man.data?.latest.release || "", last = STEPS.length - 1;
  useEffect(() => { document.querySelector<HTMLElement>(".tour h1")?.focus(); }, [step]);
  const next = () => run(async () => {
    if (step === 2 && !locked && nick.trim() !== settings.skin_name) { if (nick.trim()) await skinOf(nick.trim()); await save({ ...settings, skin_name: nick.trim() }); }
    if (step < last) return setStep(step + 1);
    const instance = await call<Instance>("create_instance", { name: `Minecraft ${v}`, mc: v, loader, version: null });
    const skipped: string[] = [];
    // Profil już istnieje, więc błąd zestawu nie może go cofnąć: mody można dodać później.
    if (loader !== "vanilla") for (const p of presets) await call<string[]>("install_preset", { id: instance.id, preset: p }).then((m) => skipped.push(...m), (e) => toast(String(e), true));
    if (skipped.length) toast(`Pominięto mody bez wersji dla ${v}: ${skipped.map((m) => m.split(":")[0]).join(", ")}`, true);
    done({ instance, manual: [] });
  });
  const flip = (id: string) => setPresets(presets.includes(id) ? presets.filter((x) => x !== id) : [...presets, id]);
  return (
    <section className="tour" aria-label="Pierwsze uruchomienie">
      <i className="steps" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
      <header className="nav" data-tauri-drag-region><div className="brand" data-tauri-drag-region><Fox /><span data-tauri-drag-region>LISEK</span></div><div className="navend"><WindowButtons /></div></header>
      <div className="tourbody" key={step}>
        <div className="tourart">{step === 2 ? <SkinView nick={locked ? known : settings.skin_name} /> : <Scene seed={["witaj", "las", "", "modpack", "start"][step]} night={night} cols={72} rows={80} />}</div>
        <div className="tourtext">
          {step === 0 && <><h1 tabIndex={-1}>Cześć, tu Lisek</h1><p>Ułoży Twoje wersje gry, mody i światy w osobne profile. Przygotowanie pierwszego zajmie kilka kliknięć.</p><p className="quiet">Potrzebujesz konta z kupionym Minecraft: Java Edition i oficjalnego launchera Minecraft, przez który na razie uruchamiasz grę.</p><div><button onClick={bring}>Mam już profile w innym launcherze</button></div></>}
          {step === 1 && <><h1 tabIndex={-1}>Dzień czy noc?</h1><p>Motyw zmienisz później w ustawieniach.</p><Segments label="Motyw" value={settings.theme} onChange={(theme) => void run(() => save({ ...settings, theme }))} items={[["light", "Jasny"], ["dark", "Ciemny"], ["system", "Jak system"]]} /></>}
          {step === 2 && <><h1 tabIndex={-1}>Kto stanie na starcie?</h1><p>Podaj swój nick, a zobaczysz swój skin. Zostaw puste pole, a zostanie lis.</p>{locked ? <p><b>{known}</b></p> : <form onSubmit={(e) => { e.preventDefault(); void run(async () => { const n = nick.trim(); if (n) await skinOf(n); await save({ ...settings, skin_name: n }); }); }} className="inline"><input aria-label="Nick w Minecraft" placeholder="Nick w Minecraft" maxLength={16} spellCheck={false} value={nick} onChange={(e) => setNick(e.target.value)} /><button disabled={busy}>Pokaż</button></form>}</>}
          {step === 3 && <><h1 tabIndex={-1}>Co wrzucić na start?</h1><div className="cols"><Field label="Wersja gry"><select value={v} onChange={(e) => setMc(e.target.value)}>{man.data?.versions.filter((x) => x.type === "release").map((x) => <option key={x.id}>{x.id}</option>)}</select></Field>
            <Field label="Loader"><select value={loader} onChange={(e) => setLoader(e.target.value as Loader)}>{Object.entries(loaderName).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Field></div>
            {man.error && <p className="warn">{man.error} <button className="link" onClick={man.reload}>Spróbuj ponownie</button></p>}
            {loader === "vanilla" ? <p className="quiet">Vanilla to czysta gra bez modów, więc zestawów tu nie ma.</p> : <div className="bundles">{pre.data.map(([id, n, d, mods]) => <button key={id} aria-pressed={presets.includes(id)} onClick={() => flip(id)}><i>{presets.includes(id) && <Check size={13} strokeWidth={3} />}</i><b>{n}</b><span>{d}</span><small>{mods.length} {mods.length === 1 ? "mod" : mods.length < 5 ? "mody" : "modów"}</small></button>)}</div>}</>}
          {step === 4 && <><h1 tabIndex={-1}>Wszystko gotowe</h1><p>Lisek utworzy profil i pobierze mody z Modrinth.</p><dl className="sum"><div><dt>Profil</dt><dd>Minecraft {v}</dd></div><div><dt>Loader</dt><dd>{loaderName[loader]}</dd></div><div><dt>Zestawy</dt><dd>{loader === "vanilla" || !presets.length ? "Bez modów" : pre.data.filter(([id]) => presets.includes(id)).map(([, n]) => n).join(", ")}</dd></div></dl></>}
        </div>
      </div>
      <footer><button className="link" disabled={busy} onClick={close}>Pomiń</button><i className="gap" />{step > 0 && <button disabled={busy} onClick={() => setStep(step - 1)}>Wstecz</button>}<button className="primary" disabled={busy || (step >= 3 && !v)} onClick={() => void next()}>{step === last ? (busy ? "Tworzenie…" : "Utwórz profil") : "Dalej"}</button></footer>
    </section>
  );
}
