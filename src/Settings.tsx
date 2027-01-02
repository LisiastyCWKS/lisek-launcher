import { Code2, Gamepad2, Info, KeyRound, Monitor, Palette, Search, UserRound, Users } from "lucide-react";
import { createContext, type ReactNode, useContext, useState } from "react";
import { type Account, type AppUpdate, call, type Settings } from "./api";
import { Nick } from "./Home";
import { Memory } from "./Profile";
import { Face, SkinView } from "./skins";
import { Empty, Segments, Switch, useTask, useToast } from "./ui";

const Find = createContext("");
/** Jeden wiersz ustawień. Podczas szukania znikają te, które nie pasują. */
function Row({ name, hint, children, wide }: { name: string; hint?: string; children: ReactNode; wide?: boolean }) {
  const q = useContext(Find);
  if (q && !`${name} ${hint ?? ""}`.toLowerCase().includes(q)) return null;
  return <div className={wide ? "line wide" : "line"}><div><b>{name}</b>{hint && <small>{hint}</small>}</div>{children}</div>;
}
type Section = "look" | "launcher" | "social" | "api" | "game" | "accounts" | "about";
const NAV: [string, [Section, string, typeof Info][]][] = [
  ["Launcher", [["look", "Wygląd", Palette], ["launcher", "Działanie", Monitor], ["social", "Społeczność", Users], ["api", "Klucze API", KeyRound]]],
  ["Gra", [["game", "Minecraft", Gamepad2], ["accounts", "Konta", UserRound]]],
  ["Informacje", [["about", "O programie", Info]]],
];

interface Props { settings: Settings; accounts: Account[]; nick: string; save: (s: Settings) => Promise<unknown>; reloadAccounts: () => void; login?: () => void; version: string; update: AppUpdate | null; setUpdate: (u: AppUpdate | null) => void; tour: () => void }

export function SettingsPage({ settings, accounts, nick, save, reloadAccounts, login, version, update, setUpdate, tour }: Props) {
  const [at, setAt] = useState<Section>("look");
  const [q, setQ] = useState("");
  const [v, setV] = useState(settings);
  const [naming, setNaming] = useState(false);
  const toast = useToast();
  const [busy, run] = useTask();
  const now = (x: Partial<Settings>) => { const n = { ...v, ...x }; setV(n); void run(() => save(n)); };
  const text = (k: "jvm_args" | "ms_client_id" | "curseforge_key" | "social_url", label: string, type = "text") => <input type={type} aria-label={label} spellCheck={false} autoComplete="off" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} onBlur={() => v[k] !== settings[k] && now({})} />;
  const active = accounts.find((a) => a.active);
  const body: Record<Section, ReactNode> = {
    look: <>
      <Row name="Motyw" hint="Jasny to dzień w świecie lisa, ciemny to noc."><Segments label="Motyw" value={v.theme} onChange={(theme) => now({ theme })} items={[["light", "Jasny"], ["dark", "Ciemny"], ["system", "Jak system"]]} /></Row>
      {!active && <Row name="Postać na ekranie startowym" hint="Podaj nick, żeby zamiast lisa stanął tam Twój skin."><button onClick={() => setNaming(true)}>{v.skin_name || "Podaj nick"}</button></Row>}
      <Row name="Wprowadzenie" hint="Pokaż jeszcze raz ekrany z pierwszego uruchomienia."><button onClick={tour}>Otwórz</button></Row></>,
    launcher: <>
      <Row name="Ukryj launcher podczas gry" hint="Okno wróci po zamknięciu gry."><Switch label="Ukryj launcher" on={v.hide_on_launch} onChange={(x) => now({ hide_on_launch: x })} /></Row>
      <Row name="Aktualizacje" hint={update ? `Dostępna jest wersja ${update.version}.` : "Launcher sprawdza je przy starcie."}><button disabled={busy} onClick={() => run(async () => { const u = await call<AppUpdate | null>("check_update"); setUpdate(u); if (!u) toast("Nie ma nowszej wersji"); })}>Sprawdź teraz</button></Row></>,
    social: <>
      <Row wide name="Adres serwera społeczności" hint="Własny serwer uruchomisz z folderu server.">{text("social_url", "Adres serwera społeczności")}</Row>
      <Row name="Udostępniaj pozycję znajomym" hint="Znajomi na tym samym serwerze zobaczą Twój nick i odległość przez ściany, a Ty ich. Niektóre serwery tego zabraniają. Działa od następnego startu gry."><Switch label="Udostępniaj pozycję" on={v.share_position} onChange={(x) => now({ share_position: x })} /></Row>
      <Row name="Pozwól znajomym dołączać" hint="Znajomi zobaczą adres serwera, na którym grasz, i dołączą jednym kliknięciem. Działa od następnego startu gry."><Switch label="Pozwól znajomym dołączać" on={v.share_server} onChange={(x) => now({ share_server: x })} /></Row></>,
    api: <>
      <Row wide name="Klucz CurseForge" hint="Bezpłatny klucz z console.curseforge.com. Modrinth działa bez klucza.">{text("curseforge_key", "Klucz CurseForge", "password")}</Row>
      <Row wide name="Id aplikacji Microsoft" hint="Potrzebny do logowania w Lisku. Jak go uzyskać, opisuje docs/KONFIGURACJA.md.">{text("ms_client_id", "Id aplikacji Microsoft")}</Row></>,
    game: <>
      {(!q || "pamięć ram".includes(q)) && <Memory value={v.memory_mb} fallback={v.memory_mb} onChange={(m) => m && now({ memory_mb: m })} />}
      <Row wide name="Argumenty JVM" hint="Dla wszystkich profili, które nie mają własnych.">{text("jvm_args", "Argumenty JVM")}</Row>
      <Row name="Lisek HUD" hint="Dodaje mod HUD do profili Fabric w obsługiwanej wersji gry. W grze otwiera go prawy Shift."><Switch label="Lisek HUD" on={v.install_hud} onChange={(x) => now({ install_hud: x })} /></Row></>,
    accounts: q ? null : <>
      <div className="account"><SkinView nick={nick} /><div><h2>{active?.name ?? (nick || "Lis")}</h2><p>{active ? "Konto Microsoft" : login ? "Nie zalogowano." : "Logowanie w Lisku jeszcze nie działa. Grasz przez oficjalny launcher Minecraft."}</p>{login && <button className="primary" disabled={busy} onClick={login}>Dodaj konto Microsoft</button>}</div></div>
      <ul className="rows">{accounts.map((a) => <li key={a.uuid}><Face nick={a.name} /><div><b>{a.name}</b><small>{a.active ? "Aktywne" : "Nieaktywne"}</small></div>{!a.active && <button onClick={() => run(() => call("select_account", { uuid: a.uuid })).then(reloadAccounts)}>Używaj</button>}<button onClick={() => run(() => call("remove_account", { uuid: a.uuid }), "Wylogowano").then(reloadAccounts)}>Wyloguj</button></li>)}</ul></>,
    about: <>
      <Row name={`Lisek Launcher ${version}`} hint="Kod na licencji MIT."><button onClick={() => void run(() => call("open_link", { url: "https://github.com/LisiastyCWKS/lisek-launcher" }))}><Code2 size={16} /> Kod źródłowy</button></Row>
      <Row name="Błędy i pomysły" hint="Zgłoszenia zbieramy na GitHubie."><button onClick={() => void run(() => call("open_link", { url: "https://github.com/LisiastyCWKS/lisek-launcher-releases/issues" }))}>Zgłoś błąd</button></Row>
      {!q && <p><small>Nieoficjalny produkt, niezatwierdzony przez Mojang ani Microsoft i z nimi niepowiązany. NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.</small></p>}</>,
  };
  const all = NAV.flatMap(([, l]) => l), name = all.find(([k]) => k === at)![1];
  return (
    <section className="page withside set">
      <nav className="cats" aria-label="Ustawienia">{NAV.map(([g, l]) => <div key={g}><h2>{g}</h2>{l.map(([k, n, I]) => <button key={k} aria-pressed={!q && k === at} onClick={() => { setQ(""); setAt(k); }}><I size={17} /> {n}</button>)}</div>)}</nav>
      <div className="results">
        <div className="headline"><h1>{q ? "Szukaj w ustawieniach" : name}</h1><i className="gap" /><label className="search"><Search size={15} /><input type="search" placeholder="Szukaj ustawień" aria-label="Szukaj ustawień" value={q} onChange={(e) => setQ(e.target.value)} /></label></div>
        <Find.Provider value={q.trim().toLowerCase()}><div className={q ? "found" : ""}>{q.trim() ? <>{all.map(([k]) => <div key={k}>{body[k]}</div>)}<Empty>Nic nie pasuje do wyszukiwania.</Empty></> : body[at]}</div></Find.Provider>
      </div>
      {naming && <Nick value={settings.skin_name} onClose={() => setNaming(false)} save={(skin_name) => { setV({ ...v, skin_name }); return save({ ...settings, skin_name }); }} />}
    </section>
  );
}
