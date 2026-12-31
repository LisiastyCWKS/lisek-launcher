import { memo, useEffect, useRef } from "react";

/** Biomy: [niebo dzień, niebo noc, góry, ziemia wierzch, ziemia, drzewo pień, korona]. */
const BIOMES = [
  ["#9fd0ee", "#1c2b4a", "#8fb3bd", "#69a83f", "#7a5637", "#5b3f28", "#3f7a34"], // równiny
  ["#f3cf9b", "#3a2a48", "#d99a5e", "#e6cf8f", "#cfae68", "#4f8a3c", "#4f8a3c"], // pustynia
  ["#c9dcea", "#1e2c48", "#a9bccb", "#eef4f8", "#7d868f", "#4b3524", "#3d6657"], // śnieg
  ["#f2b9cf", "#352a4e", "#b98fb0", "#79b356", "#7a5637", "#5a3345", "#f0a2c4"], // wiśnie
  ["#e39a6a", "#331d2b", "#a34a3a", "#c4533f", "#6e2b2b", "#7c3a4a", "#2f9c94"], // nether
  ["#a6d9c6", "#16323b", "#6fa894", "#4f9440", "#654a31", "#4a3a22", "#2c6b33"], // dżungla
];

function hash(s: string) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
  return h >>> 0;
}
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Krajobraz z klocków, zawsze taki sam dla danego profilu. Noc w ciemnym motywie. */
export const Scene = memo(function Scene({ seed, night, cols = 96, rows = 22, className }: { seed: string; night: boolean; cols?: number; rows?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!, g = c.getContext("2d")!;
    c.width = cols;
    c.height = rows;
    const h = hash(seed), r = rng(h), b = BIOMES[h % BIOMES.length];
    const px = (x: number, y: number, col: string, w = 1, hh = 1) => ((g.fillStyle = col), g.fillRect(x, y, w, hh));
    px(0, 0, night ? b[1] : b[0], cols, rows);
    if (night) for (let i = 0; i < cols / 3; i++) px(Math.floor(r() * cols), Math.floor(r() * rows * 0.6), "#ffffff66");
    else for (let i = 0; i < 4; i++) { const x = Math.floor(r() * cols), y = 2 + Math.floor(r() * 4); px(x, y, "#ffffff99", 9, 1); px(x + 2, y - 1, "#ffffff99", 5, 1); }
    const s = Math.max(2, Math.round(rows / 7)), sx = Math.floor(cols * (0.55 + r() * 0.35));
    px(sx, Math.round(rows * 0.12), night ? "#e8edf5" : "#fff3c4", s, s);
    const p = [r() * 9, r() * 9, r() * 9];
    for (let x = 0; x < cols; x++) {
      const m = Math.round(rows * 0.52 - Math.sin(x / 11 + p[0]) * rows * 0.13 - Math.sin(x / 5 + p[1]) * rows * 0.05);
      px(x, m, b[2], 1, rows - m);
    }
    const ground = (x: number) => Math.round(rows * 0.76 - Math.sin(x / 14 + p[2]) * rows * 0.09 - Math.sin(x / 6 + p[0]) * rows * 0.03);
    for (let x = 0; x < cols; x++) {
      const y = ground(x);
      px(x, y, b[4], 1, rows - y);
      px(x, y, b[3], 1, 1);
      if (r() < 0.25) px(x, y + 2 + Math.floor(r() * 3), "#00000022");
    }
    for (let x = 4; x < cols - 4; x += 5 + Math.floor(r() * 9)) {
      const y = ground(x), t = 2 + Math.floor(r() * 2);
      px(x, y - t, b[5], 1, t);
      px(x - 1, y - t - 2, b[6], 3, 2);
      if (b[5] !== b[6]) px(x, y - t - 3, b[6]);
    }
    if (night) px(0, 0, "#0b142b66", cols, rows);
  }, [seed, night, cols, rows]);
  return <canvas ref={ref} className={"scene " + (className ?? "")} aria-hidden />;
});
