/** Zdjęcia światów do kart i teł. three.js wczytujemy dopiero, gdy któreś jest potrzebne. */
const done = new Map<string, HTMLCanvasElement>();
let queue: Promise<unknown> = Promise.resolve();
const key = (seed: string, night: boolean, w: number, h: number) => `${seed}|${night}|${w}x${h}`;

export const photo = (seed: string, night: boolean, w: number, h: number) => done.get(key(seed, night, w, h));

export function takePhoto(seed: string, night: boolean, w: number, h: number): Promise<HTMLCanvasElement | null> {
  const k = key(seed, night, w, h);
  const job = queue.then(async () => {
    const had = done.get(k);
    if (had) return had;
    const { textures } = await import("./textures"), tex = await textures();
    if (!tex.dirt) return null; // Bez tekstur z gry zostaje nasz rysowany krajobraz.
    const c = (await import("./snapshot")).snapshot(seed, night, tex, w, h);
    done.set(k, c);
    if (done.size > 80) done.delete(done.keys().next().value!);
    await new Promise((r) => setTimeout(r)); // Oddech dla interfejsu między zdjęciami.
    return c;
  }).catch(() => null);
  queue = job;
  return job;
}
