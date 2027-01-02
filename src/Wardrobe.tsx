import { open } from "@tauri-apps/plugin-dialog";
import { useState } from "react";
import { type Account, call, type Settings } from "./api";
import { Nick } from "./Home";
import { forgetSkin, SkinView } from "./skins";
import { Tabs, useTask } from "./ui";

const HATS: [string, string, string][] = [["none", "Brak", "Sama postać"], ["fox_ears", "Uszy lisa", "Rude i zawsze czujne"], ["crown", "Korona", "Sześć złotych zębów"], ["halo", "Aureola", "Świeci nad głową"]];

export function Wardrobe({ account, nick, settings, save }: { account?: Account; nick: string; settings: Settings; save: (s: Settings) => Promise<unknown> }) {
  const [tab, setTab] = useState<"skin" | "cape" | "hat">("hat");
  const [busy, run] = useTask();
  const [hat, setHat] = useState("fox_ears");
  const [worn, setWorn] = useState("");
  const [slim, setSlim] = useState(false);
  const [version, setVersion] = useState(0);
  const [naming, setNaming] = useState(false);
  const png = () => open({ filters: [{ name: "PNG", extensions: ["png"] }] });
  return (
    <section className="split">
      <div className="splitmain">
        <div className="headline"><div><h1>Szafka</h1><p>Przymierz dodatki i zmień wygląd postaci.</p></div></div>
        <Tabs value={tab} onChange={setTab} items={[["hat", "Dodatki"], ["skin", "Skin"], ["cape", "Peleryna"]]} />
        {!account && <p className="warn">Przymierzać możesz od razu. Zapisywanie zmian ruszy razem z logowaniem w Lisku.</p>}
        {tab === "hat" && <>
          <div className="hats">{HATS.map(([k, n, d]) => <button key={k} aria-pressed={hat === k} onClick={() => setHat(k)}><b>{n}</b><small>{worn === k ? "Założone" : d}</small></button>)}</div>
          <div className="line"><div><b>Załóż w grze</b><small>Dodatek widzą osoby z modem Lisek HUD.</small></div><button className="primary" disabled={busy || !account || worn === hat} onClick={() => run(() => call("social_call", { method: "PUT", path: "/hat", body: { hat } }), "Zapisano").then((ok) => ok && setWorn(hat))}>{worn === hat ? "Założone" : "Załóż"}</button></div></>}
        {tab === "skin" && <>
          <div className="line"><div><b>Nowy skin</b><small>Zmienia skin na koncie Minecraft, więc zobaczą go wszyscy gracze. PNG 64×64.</small></div>
            <label className="check"><input type="checkbox" checked={slim} onChange={() => setSlim(!slim)} />Wąskie ręce</label>
            <button className="primary" disabled={busy || !account} onClick={() => run(async () => { const f = await png(); if (f) { await call("upload_skin", { file: f, slim }); forgetSkin(nick); setVersion(version + 1); } })}>Wybierz skin</button></div>
          {!account && <div className="line"><div><b>Podgląd gracza</b><small>Pokaż skin dowolnego nicku. Niczego nie zmienia na koncie.</small></div><button onClick={() => setNaming(true)}>{nick ? `Zmień: ${nick}` : "Podaj nick"}</button></div>}</>}
        {tab === "cape" && <div className="line"><div><b>Własna peleryna</b><small>Widzą ją osoby z modem Lisek HUD. PNG 64×32 lub większy w tych samych proporcjach.</small></div>
          <button disabled={busy || !account} onClick={() => run(() => call("upload_cape", { file: null }), "Peleryna zdjęta")}>Zdejmij</button>
          <button className="primary" disabled={busy || !account} onClick={() => run(async () => { const f = await png(); if (f) await call("upload_cape", { file: f }); })}>Wybierz pelerynę</button></div>}
      </div>
      <aside className="details"><SkinView nick={nick} hat={hat} version={version} /><h2>{nick || "Lis"}</h2><p className="quiet">{HATS.find(([k]) => k === hat)?.[1] === "Brak" ? "Bez dodatków" : HATS.find(([k]) => k === hat)?.[1]}</p></aside>
      {naming && <Nick value={settings.skin_name} onClose={() => setNaming(false)} save={(skin_name) => save({ ...settings, skin_name })} />}
    </section>
  );
}
