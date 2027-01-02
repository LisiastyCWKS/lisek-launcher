import { call } from "./api";

export type Textures = Record<string, HTMLImageElement>;
let all: Promise<Textures> | undefined;

/** Tekstury z pliku gry na tym komputerze. Bez nich (np. offline przy pierwszym starcie) zostaje pusty zbiór. */
export const textures = (): Promise<Textures> => (all ??= call<Record<string, string>>("textures").then(async (m) => {
  const out: Textures = {};
  await Promise.all(Object.entries(m).map(async ([k, url]) => { const i = new Image(); i.src = url; await i.decode(); out[k] = i; }));
  return out;
}).catch(() => { all = undefined; return {}; }));
