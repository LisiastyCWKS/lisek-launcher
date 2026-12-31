import { Check, CircleHelp, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { type BisectView, call, type CoreEvent, type Instance, onCore } from "./api";
import { Modal, useTask } from "./ui";

const outcome: Record<string, [string, string]> = {
  not_mods: ["To nie wina modów", "Problem występuje także bez żadnego moda. Sprawdź ustawienia gry, argumenty JVM, RAM i sterownik karty graficznej."],
  not_reproduced: ["Problem się nie pojawił", "Z kompletem modów gra zadziałała. Kopia nie ma Twoich światów, więc przyczyną może być konkretny świat albo problem, który pojawia się tylko czasem."],
  unstable: ["Wyniki się wykluczają", "Ten sam zestaw modów raz działał, a raz nie. Spróbuj jeszcze raz i oceniaj próby samodzielnie."],
};

/** Szukanie zepsutego moda. Zamknięcie okna go nie przerywa. */
export function Bisect({ inst, onClose, onDone }: { inst: Instance; onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState<BisectView | null>();
  const [auto, setAuto] = useState(true);
  const [load, setLoad] = useState("");
  const [pick, setPick] = useState("");
  const [busy, run] = useTask();
  const a = { id: inst.id };
  const fetchView = () => call<BisectView | null>("bisect_view", a).then(setV);
  useEffect(() => {
    void run(fetchView);
    const off = onCore((e: CoreEvent) => {
      if (e.type === "bisect" && e.instance === inst.id) { setV(e.state); setLoad(""); }
      if (e.type === "progress" && e.task === `bisect:${inst.id}`) setLoad(e.done < e.total ? `${e.stage} ${Math.round((e.done / e.total) * 100)}%` : "");
    });
    return () => void off.then((f) => f());
  }, [inst.id]);
  const start = () => run(async () => { await call("bisect_start", { ...a, auto }); await call("bisect_run", a); await fetchView(); });
  const next = () => run(async () => { await call("bisect_run", a); await fetchView(); });
  const answer = (bad: boolean) => run(async () => { await call("bisect_answer", { ...a, bad }); await fetchView(); });
  const end = (disable: string | null) => run(() => call("bisect_end", { ...a, disable }), disable ? "Mod wyłączony" : undefined).then((ok) => { if (ok) { onDone(); onClose(); } });

  const verdict = <><button disabled={busy} onClick={() => answer(false)}>Działa dobrze</button><button disabled={busy} onClick={() => answer(true)}>Problem wystąpił</button></>;
  const chosen = v?.culprits.find((c) => c.path === pick) ?? v?.culprits[0];
  return (
    <Modal title="Znajdź zepsuty mod" onClose={onClose}>
      {v === null && <>
        <p>Launcher uruchomi grę kilka razy z różnymi modami i wskaże winnego. Próby działają na kopii profilu, bez Twoich światów.</p>
        <fieldset><legend>Co się dzieje?</legend>
          <label className="check"><input type="radio" name="tryb" checked={auto} onChange={() => setAuto(true)} /><span>Gra wyłącza się przy starcie<small>Launcher sprawdzi wszystko sam. Okna gry będą się otwierać i zamykać.</small></span></label>
          <label className="check"><input type="radio" name="tryb" checked={!auto} onChange={() => setAuto(false)} /><span>Inny problem, np. błąd w świecie lub niski FPS<small>Po każdej próbie powiesz, czy problem wystąpił.</small></span></label>
        </fieldset>
        <footer><button onClick={onClose}>Anuluj</button><button className="primary" disabled={busy} onClick={start}><Search size={16} /> {busy ? "Kopiowanie profilu…" : "Zacznij szukać"}</button></footer>
      </>}
      {v && v.phase !== "done" && <>
        <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={v.step + v.left - 1} aria-valuenow={v.step - 1}><i style={{ width: `${((v.step - 1) / (v.step + v.left - 1)) * 100}%` }} /><span>Próba {v.step}, zostało około {v.left} {v.left === 1 ? "próby" : "prób"}</span></div>
        <p>{v.testing.length ? `Włączone mody: ${v.testing.length} z ${v.total}.` : "Najpierw gra bez modów."}{load && ` ${load}`}</p>
        {v.testing.length > 0 && <details><summary>Pokaż listę</summary><p className="notes">{v.testing.join("\n")}</p></details>}
        {v.error && <p className="warn">{v.error}</p>}
        {v.phase === "running" && (v.auto ? <p>Launcher sam oceni wynik. Jeśli widzisz go wcześniej, możesz odpowiedzieć.</p> : <p>Sprawdź w grze, czy problem występuje. Potrzebny świat utwórz na próbę, po szukaniu zniknie.</p>)}
        {v.phase === "ask" && <p className="ask"><CircleHelp size={18} /> Gra się zamknęła. Czy problem wystąpił?</p>}
        <footer><button className="quiet" disabled={busy} onClick={() => end(null)}>Przerwij szukanie</button>
          {v.phase === "ask" && <button disabled={busy} onClick={next}>Powtórz próbę</button>}
          {v.phase === "idle" ? <button className="primary" disabled={busy} onClick={next}>Uruchom próbę</button> : verdict}</footer>
      </>}
      {v?.phase === "done" && v.result === "found" && chosen && <>
        <p>{v.culprits.length === 1 ? <>Problem powoduje <b>{chosen.name}</b>.</> : <>Te mody psują grę, gdy działają razem. Wybierz, który wyłączyć.</>}</p>
        {v.culprits.length > 1 && <fieldset>{v.culprits.map((c) => <label key={c.path} className="check"><input type="radio" name="winny" checked={c === chosen} onChange={() => setPick(c.path)} /><span>{c.name}</span></label>)}</fieldset>}
        {v.problem && <p className="warn"><b>{v.problem.title}</b><br />{v.problem.detail}</p>}
        {chosen.also.length > 0 && <p>Razem z nim wyłączymy mody, które go wymagają: {chosen.also.join(", ")}.</p>}
        <p>Zanim go usuniesz na stałe, sprawdź, czy nie ma aktualizacji.</p>
        <footer><button disabled={busy} onClick={() => end(null)}>Zostaw bez zmian</button><button className="primary" disabled={busy} onClick={() => end(chosen.path)}><Check size={16} /> Wyłącz {chosen.name}</button></footer>
      </>}
      {v?.phase === "done" && v.result && outcome[v.result] && <>
        <h3>{outcome[v.result][0]}</h3><p>{outcome[v.result][1]}</p>
        {v.problem && v.result === "not_mods" && <p className="warn"><b>{v.problem.title}</b><br />{v.problem.detail}</p>}
        <footer><button className="primary" disabled={busy} onClick={() => end(null)}>Zakończ</button></footer>
      </>}
    </Modal>
  );
}
