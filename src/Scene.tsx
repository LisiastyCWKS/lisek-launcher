import { memo, useLayoutEffect, useRef } from "react";
import { BIOMES, hash, rng } from "./biomes";
import { photo, takePhoto } from "./photos";

/** Widok świata profilu, zawsze taki sam. Zanim będzie gotowe zdjęcie, widać rysowany krajobraz. */
export const Scene = memo(function Scene({ seed, night, cols = 96, rows = 22, className, moonless }: { moonless?: boolean; seed: string; night: boolean; cols?: number; rows?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const c = ref.current!, g = c.getContext("2d")!, w = Math.round(cols * 8.8), hh = Math.round(rows * 8.8);
    let live = true;
    const show = (p: HTMLCanvasElement) => { c.width = w; c.height = hh; c.classList.add("photo"); g.drawImage(p, 0, 0); };
    const had = photo(seed, night, w, hh);
    if (had) return show(had);
    void takePhoto(seed, night, w, hh).then((p) => live && p && show(p));
    c.classList.remove("photo");
    c.width = cols;
    c.height = rows;
    const h = hash(seed), r = rng(h), b = BIOMES[h % BIOMES.length];
    const px = (x: number, y: number, col: string, w = 1, hh = 1) => ((g.fillStyle = col), g.fillRect(x, y, w, hh));
    px(0, 0, night ? b[1] : b[0], cols, rows);
    if (night) for (let i = 0; i < cols / 3; i++) px(Math.floor(r() * cols), Math.floor(r() * rows * 0.6), "#ffffff66");
    else for (let i = 0; i < 4; i++) { const x = Math.floor(r() * cols), y = 2 + Math.floor(r() * 4); px(x, y, "#ffffff99", 9, 1); px(x + 2, y - 1, "#ffffff99", 5, 1); }
    const s = Math.max(2, Math.round(rows / 7)), sx = Math.floor(cols * (0.55 + r() * 0.35));
    if (!moonless) px(sx, Math.round(rows * 0.12), night ? "#e8edf5" : "#fff3c4", s, s);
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
    return () => { live = false; };
  }, [seed, night, cols, rows, moonless]);
  return <canvas ref={ref} className={"scene " + (className ?? "")} aria-hidden />;
});
