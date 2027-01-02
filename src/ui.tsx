import { X } from "lucide-react";
import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from "react";

export const Toast = createContext<(text: string, bad?: boolean) => void>(() => {});
export const useToast = () => useContext(Toast);

/** Uruchamia zadanie, blokuje przycisk i pokazuje błąd. */
export function useTask() {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const run = async (f: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await f();
      if (ok) toast(ok);
      return true;
    } catch (e) {
      toast(String(e), true);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return [busy, run] as const;
}

export function useLoad<T>(f: () => Promise<T>, deps: unknown[], initial: T) {
  const [data, setData] = useState<T>(initial);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    setLoading(true);
    f().then((d) => live && (setData(d), setError("")), (e) => live && setError(String(e))).finally(() => live && setLoading(false));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  return { data, setData, error, loading, reload: () => setN((x) => x + 1) };
}

export function Modal({ title, onClose, children, wide, full }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; full?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className={full ? "modal full" : wide ? "modal wide" : "modal"} onClose={onClose} aria-label={title}>
      <header><h2>{title}</h2><button className="icon" aria-label="Zamknij" onClick={() => ref.current?.close()}><X size={18} /></button></header>
      {children}
    </dialog>
  );
}
export function Confirm({ title, text, action, onYes, onClose }: { title: string; text: string; action: string; onYes: () => void; onClose: () => void }) {
  return (
    <Modal title={title} onClose={onClose}>
      <p>{text}</p>
      <footer><button onClick={onClose}>Anuluj</button><button className="danger" onClick={() => { onYes(); onClose(); }}>{action}</button></footer>
    </Modal>
  );
}
export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button role="switch" aria-checked={on} aria-label={label} className="switch" onClick={() => onChange(!on)}><i /></button>;
}
export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: [T, string][] }) {
  return (
    <div className="tabs" role="tablist">
      {items.map(([k, l]) => <button key={k} role="tab" aria-selected={k === value} onClick={() => onChange(k)}>{l}</button>)}
    </div>
  );
}
export function Segments<T extends string>({ label, value, onChange, items }: { label: string; value: T; onChange: (v: T) => void; items: [T, ReactNode, string?][] }) {
  return <div className="segments" role="group" aria-label={label}>{items.map(([k, n, title]) => <button key={k} type="button" aria-pressed={k === value} aria-label={title} title={title} onClick={() => onChange(k)}>{n}</button>)}</div>;
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
export function Icon({ src, name }: { src: string | null | undefined; name: string }) {
  const [bad, setBad] = useState(false);
  return src && !bad ? <img className="thumb" src={src} alt="" loading="lazy" onError={() => setBad(true)} /> : <span className="thumb" aria-hidden>{name.slice(0, 1).toUpperCase()}</span>;
}
export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}
