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
  const fur = "#d8722c", dark = "#3a2a26", cream = "#f6e9d8", coat = "#3f7a4a", coat2 = "#35683f";
  box(fur, 0, 0, [8, 8, 8]);
  r("#c66322", 8, 0, 8, 3);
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
