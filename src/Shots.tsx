import { ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { call, type Shot, size, when } from "./api";
import { Confirm, Empty, Modal, useLoad, useTask } from "./ui";

/** Obraz wczytuje się dopiero, gdy widać jego miejsce. */
function Lazy({ id, name }: { id: string; name: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [src, setSrc] = useState("");
  useEffect(() => {
    let live = true;
    const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { o.disconnect(); void call<string>("screenshot", { id, name }).then((s) => live && setSrc(s), () => {}); } }, { rootMargin: "200px" });
    o.observe(ref.current!);
    return () => { live = false; o.disconnect(); };
  }, [id, name]);
  return <span ref={ref} className="lazy">{src && <img src={src} alt="" />}</span>;
}

export function Shots({ id }: { id: string }) {
  const l = useLoad<Shot[]>(() => call("screenshots", { id }), [id], []);
  const [at, setAt] = useState(-1);
  const [del, setDel] = useState<Shot>();
  const [, run] = useTask();
  const s = l.data[at], n = l.data.length;
  return (
    <>
      {l.error ? <Empty>{l.error}</Empty> : !l.loading && !n && <Empty>Nie ma jeszcze zrzutów ekranu. W grze zrobisz je klawiszem F2.</Empty>}
      <div className="shots">{l.data.map((x, i) => <button key={x.name} onClick={() => setAt(i)}><Lazy id={id} name={x.name} /><span>{when(x.modified)}</span></button>)}</div>
      {s && <Modal title={when(s.modified)} full onClose={() => setAt(-1)}>
        <div className="viewer" onKeyDown={(e) => { if (e.key === "ArrowLeft") setAt((at + n - 1) % n); if (e.key === "ArrowRight") setAt((at + 1) % n); }}>
          <Lazy key={s.name} id={id} name={s.name} /></div>
        <footer><small className="quiet">{s.name}, {size(s.size)}</small>{n > 1 && <><button className="icon line" aria-label="Poprzedni" onClick={() => setAt((at + n - 1) % n)}><ChevronLeft size={18} /></button><button className="icon line" aria-label="Następny" onClick={() => setAt((at + 1) % n)}><ChevronRight size={18} /></button></>}<button onClick={() => { setDel(s); setAt(-1); }}><Trash2 size={16} /> Usuń</button></footer></Modal>}
      {del && <Confirm title="Usunąć zrzut?" text={`Pliku ${del.name} nie da się odzyskać.`} action="Usuń zrzut" onClose={() => setDel(undefined)} onYes={() => void run(() => call("delete_screenshot", { id, name: del.name }), "Zrzut usunięty").then(l.reload)} />}
    </>
  );
}
