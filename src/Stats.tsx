import { type Instance, loaderName, played, when } from "./api";
import { Empty, Modal } from "./ui";

/** Ile i w co grano, według czasu zapisanego w profilach. */
export function Stats({ all, onClose }: { all: Instance[]; onClose: () => void }) {
  const list = all.filter((i) => i.play_seconds >= 60).sort((a, b) => b.play_seconds - a.play_seconds);
  const sum = list.reduce((n, i) => n + i.play_seconds, 0), last = Math.max(0, ...all.map((i) => i.last_played ?? 0));
  return (
    <Modal title="Statystyki" onClose={onClose}>
      {!list.length ? <Empty>Zagraj chwilę, a pokażą się tu Twoje wyniki.</Empty> : <>
        <div className="sum"><div><small>Razem</small><b>{played(sum).replace(" gry", "")}</b></div><div><small>Profile</small><b>{all.length}</b></div>{last > 0 && <div><small>Ostatnia gra</small><b>{when(last).split(",")[0]}</b></div>}</div>
        <ul className="stats">{list.slice(0, 8).map((i) => <li key={i.id}><b>{i.name}</b><span>{played(i.play_seconds).replace(" gry", "")}</span><small>Minecraft {i.mc}, {loaderName[i.loader]}</small><meter min={0} max={list[0].play_seconds} value={i.play_seconds} aria-label={`Czas gry: ${i.name}`} /></li>)}</ul></>}
    </Modal>
  );
}
