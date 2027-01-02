import { BoxGeometry, Group, Mesh, MeshLambertMaterial } from "three";

type B = [x: number, y: number, z: number, w: number, h: number, d: number];
const ring = (y: number, r: number, h: number, t = 1): B[] => [[-r, y, -r, 2 * r, h, t], [-r, y, r - t, 2 * r, h, t], [-r, y, -r + t, t, h, 2 * r - 2 * t], [r - t, y, -r + t, t, h, 2 * r - 2 * t]];
/** Te same klocki co w modzie Lisek HUD (HatLayer.java), z osią Y w górę. */
const HATS: Record<string, { color: string; boxes: B[]; glow?: boolean }> = {
  fox_ears: { color: "#e8772e", boxes: [[-4.5, 8, 0, 3, 3, 1], [1.5, 8, 0, 3, 3, 1]] },
  crown: { color: "#f7c842", boxes: [...ring(8, 4.5, 2), ...([[-4, -4], [0, -4], [4, -4], [-4, 4], [0, 4], [4, 4]].map(([x, z]) => [x - 0.5, 10, z - 0.5, 1, 1.5, 1]) as B[])] },
  halo: { color: "#fff4b4", glow: true, boxes: ring(12, 4, 1) },
};

/** Dodatek na głowę albo null, gdy go nie ma. */
export function buildHat(id: string): Group | null {
  const h = HATS[id];
  if (!h) return null;
  const g = new Group(), mat = new MeshLambertMaterial({ color: h.color, emissive: h.glow ? h.color : "#000000", emissiveIntensity: 0.45 });
  for (const [x, y, z, w, hh, d] of h.boxes) { const m = new Mesh(new BoxGeometry(w, hh, d), mat); m.position.set(x + w / 2, y + hh / 2, z + d / 2); g.add(m); }
  // Zewnętrzna warstwa skina wystaje ponad głowę, więc dodatek jest o włos większy.
  g.scale.setScalar(1.03);
  return g;
}
export function dropHat(g: Group) {
  g.removeFromParent();
  g.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); (o.material as MeshLambertMaterial).dispose(); } });
}
