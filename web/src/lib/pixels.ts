/** Prostokąty ścian w układzie skina: +x, -x, góra, dół, przód, tył. */
export type Box = [w: number, h: number, d: number];
export const faces = (u: number, v: number, [w, h, d]: Box) => [[u + d + w, v + d, d, h], [u, v + d, d, h], [u + d, v, w, d], [u + d + w, v, w, d], [u + d, v + d, w, h], [u + 2 * d + w, v + d, w, h]] as const;

let fox = "";
/** Lis, który stoi na ekranie startowym launchera. Rysowany w kodzie, jak w src/skin.ts aplikacji. */
export function foxSkin() {
  if (fox) return fox;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const r = (col: string, x: number, y: number, w: number, h: number) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  const box = (col: string, u: number, v: number, b: Box) => faces(u, v, b).forEach(([x, y, w, h]) => r(col, x, y, w, h));
  const fur = "#e0762d", dark = "#2b2226", cream = "#fff0e0", coat = "#3a4152", coat2 = "#313747";
  box(fur, 0, 0, [8, 8, 8]);
  r("#cd6824", 8, 0, 8, 3);
  r(cream, 8, 13, 8, 3); r(cream, 8, 12, 2, 1); r(cream, 14, 12, 2, 1);
  r(dark, 9, 11, 2, 1); r(dark, 13, 11, 2, 1); r("#ffffff", 10, 11, 1, 1); r("#ffffff", 13, 11, 1, 1);
  r(dark, 11, 13, 2, 1);
  r(cream, 4, 13, 4, 3); r(cream, 16, 13, 4, 3);
  box(coat, 16, 16, [8, 12, 4]);
  r(coat2, 20, 26, 8, 6); r(cream, 23, 20, 2, 4); r(dark, 20, 31, 8, 1);
  for (const [u, v] of [[40, 16], [32, 48]]) { box(coat, u, v, [4, 12, 4]); r(fur, u, v + 12, 16, 1); r(dark, u, v + 13, 16, 3); r(dark, u + 8, v, 4, 4); }
  for (const [u, v] of [[0, 16], [16, 48]]) { box("#4b4f63", u, v, [4, 12, 4]); r(dark, u, v + 13, 16, 3); r(dark, u + 8, v, 4, 4); }
  return (fox = c.toDataURL());
}

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Land { seed: number; sky: [string, string]; far: string; mid: string; near: string; ground: string }

/** Nocny pejzaż z pikseli, zawsze taki sam dla danego profilu. */
export function paint(c: HTMLCanvasElement, l: Land, cols: number, rows: number) {
  c.width = cols;
  c.height = rows;
  const g = c.getContext("2d")!, r = rng(l.seed);
  const px = (x: number, y: number, col: string, w = 1, h = 1) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  const sky = g.createLinearGradient(0, 0, 0, rows * 0.75);
  sky.addColorStop(0, l.sky[0]);
  sky.addColorStop(1, l.sky[1]);
  g.fillStyle = sky;
  g.fillRect(0, 0, cols, rows);
  for (let i = 0; i < (cols * rows) / 210; i++) px(Math.floor(r() * cols), Math.floor(r() * rows * 0.6), `rgba(255,255,255,${(0.08 + r() * 0.3).toFixed(2)})`);
  const s = Math.max(2, Math.round(rows / 13));
  px(Math.floor(cols * 0.84), Math.round(rows * 0.12), "#e9e6e0", s, s);
  const p = Array.from({ length: 6 }, () => r() * 9);
  const ridge = (base: number, amp: number, step: number, col: string, a: number) => {
    for (let x = 0; x < cols; x += step) {
      const y = Math.round((base - Math.sin(x / (cols / 7) + p[a]) * amp - Math.sin(x / (cols / 17) + p[a + 1]) * amp * 0.45) * rows / step) * step;
      px(x, y, col, step, rows - y);
    }
  };
  ridge(0.56, 0.1, 4, l.far, 0);
  ridge(0.68, 0.06, 2, l.mid, 2);
  const top = (x: number) => Math.round(rows * (0.8 - Math.sin(x / (cols / 9) + p[4]) * 0.022));
  for (let x = 3; x < cols - 3; x += 4 + Math.floor(r() * 9)) {
    const y = top(x), t = 3 + Math.floor(r() * 4);
    px(x, y - t, l.near, 1, t);
    px(x - 1, y - t - 1, l.near, 3, 3);
    px(x, y - t - 2, l.near);
  }
  for (let x = 0; x < cols; x++) { const y = top(x); px(x, y, l.ground, 1, rows - y); px(x, y, l.near); if (r() < 0.3) px(x, y + 2 + Math.floor(r() * 12), "rgba(255,255,255,.035)", 2, 1); }
}
