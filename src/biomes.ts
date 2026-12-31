/** Biomy: [niebo dzień, niebo noc, góry, ziemia wierzch, ziemia, drzewo pień, korona]. */
export const BIOMES = [
  ["#9fd0ee", "#1c2b4a", "#8fb3bd", "#69a83f", "#7a5637", "#5b3f28", "#3f7a34"], // równiny
  ["#f3cf9b", "#3a2a48", "#d99a5e", "#e6cf8f", "#cfae68", "#4f8a3c", "#4f8a3c"], // pustynia
  ["#c9dcea", "#1e2c48", "#a9bccb", "#eef4f8", "#7d868f", "#4b3524", "#3d6657"], // śnieg
  ["#f2b9cf", "#352a4e", "#b98fb0", "#79b356", "#7a5637", "#5a3345", "#f0a2c4"], // wiśnie
  ["#e39a6a", "#331d2b", "#a34a3a", "#c4533f", "#6e2b2b", "#7c3a4a", "#2f9c94"], // nether
  ["#a6d9c6", "#16323b", "#6fa894", "#4f9440", "#654a31", "#4a3a22", "#2c6b33"], // dżungla
];

/** Niebo za sceną 3D, od góry do horyzontu. */
export function skyOf(seed: string, night: boolean) {
  const b = BIOMES[hash(seed) % BIOMES.length];
  return night ? `linear-gradient(color-mix(in oklab, ${b[1]}, #070c18 60%), ${b[1]} 80%)` : `linear-gradient(${b[0]}, color-mix(in oklab, ${b[0]}, #fff 45%) 70%)`;
}

export function hash(s: string) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
  return h >>> 0;
}
export function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
