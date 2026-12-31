import { BoxGeometry, BufferAttribute, CanvasTexture, Color, Group, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, NearestFilter, SRGBColorSpace, Vector3 } from "three";

type Box = [w: number, h: number, d: number];
/** Prostokąty ścian w układzie skina, w kolejności ścian BoxGeometry: +x, -x, +y, -y, +z, -z. */
const faces = (u: number, v: number, [w, h, d]: Box) => [[u + d + w, v + d, d, h], [u, v + d, d, h], [u + d, v, w, d], [u + d + w, v, w, d], [u + d, v + d, w, h], [u + 2 * d + w, v + d, w, h]];

function canvas(w = 64, h = 64) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d", { willReadFrequently: true })!] as const;
}

/** Zamienia skin w starym formacie 64×32 na 64×64: lewe kończyny są lustrem prawych. */
export async function loadSkin(url: string): Promise<HTMLCanvasElement> {
  const img = new Image();
  img.src = url;
  await img.decode();
  if (img.width !== 64 || (img.height !== 64 && img.height !== 32)) throw new Error("Nieobsługiwany rozmiar skina");
  const [c, g] = canvas();
  g.drawImage(img, 0, 0);
  if (img.height === 32) {
    const mirror = (fu: number, fv: number, tu: number, tv: number, b: Box) => {
      const a = faces(fu, fv, b), z = faces(tu, tv, b);
      a.forEach(([x, y, w, h], i) => {
        const [tx, ty] = z[i === 0 ? 1 : i === 1 ? 0 : i];
        g.save();
        g.translate(tx + w, ty);
        g.scale(-1, 1);
        g.drawImage(c, x, y, w, h, 0, 0, w, h);
        g.restore();
      });
    };
    mirror(0, 16, 16, 48, [4, 12, 4]);
    mirror(40, 16, 32, 48, [4, 12, 4]);
    // Stare skiny bez przezroczystości mają w miejscu czapki jednolite tło.
    const hat = g.getImageData(32, 0, 32, 16).data;
    if (hat.every((x, i) => i % 4 !== 3 || x === 255)) g.clearRect(32, 0, 32, 16);
  }
  return c;
}

/** Lis: postać, dopóki gracz nie poda nicku. */
export function foxSkin(): HTMLCanvasElement {
  const [c, g] = canvas();
  const r = (col: string, x: number, y: number, w: number, h: number) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  const box = (col: string, u: number, v: number, b: Box) => faces(u, v, b).forEach(([x, y, w, h]) => r(col, x, y, w, h));
  const fur = "#d8722c", dark = "#3a2a26", cream = "#f6e9d8", coat = "#3f7a4a", coat2 = "#35683f";
  box(fur, 0, 0, [8, 8, 8]);
  r("#c66322", 8, 0, 8, 3);
  r(cream, 8, 13, 8, 3); r(cream, 8, 12, 2, 1); r(cream, 14, 12, 2, 1);
  r(dark, 9, 11, 2, 1); r(dark, 13, 11, 2, 1); r("#ffffff", 10, 11, 1, 1); r("#ffffff", 13, 11, 1, 1);
  r(dark, 11, 13, 2, 1);
  r(cream, 4, 13, 4, 3); r(cream, 16, 13, 4, 3);
  r(fur, 40, 8, 2, 2); r(fur, 46, 8, 2, 2); r(dark, 40, 7, 2, 1); r(dark, 46, 7, 2, 1); r(fur, 40, 6, 2, 1); r(fur, 46, 6, 2, 1);
  box(coat, 16, 16, [8, 12, 4]);
  r(coat2, 20, 26, 8, 6); r(cream, 23, 20, 2, 4); r(dark, 20, 31, 8, 1);
  r(coat2, 20, 37, 8, 2); r(coat2, 32, 37, 8, 2);
  for (const [u, v] of [[40, 16], [32, 48]]) { box(coat, u, v, [4, 12, 4]); r(fur, u, v + 12, 16, 1); r(dark, u, v + 13, 16, 3); r(dark, u + 8, v, 4, 4); }
  for (const [u, v] of [[0, 16], [16, 48]]) { box("#4b4f63", u, v, [4, 12, 4]); r(dark, u, v + 13, 16, 3); r(dark, u + 8, v, 4, 4); }
  return c;
}

/** Zewnętrzna warstwa jako wypukłe klocki, po jednym na piksel. */
function overlay(data: ImageData, u: number, v: number, b: Box, thick: number, mat: MeshLambertMaterial) {
  const [w, h, d] = b.map((x) => x / 2), V = (x: number, y: number, z: number) => new Vector3(x, y, z);
  const base = [
    [V(w, h, d), V(0, 0, -1), V(0, -1, 0), V(1, 0, 0)], [V(-w, h, -d), V(0, 0, 1), V(0, -1, 0), V(-1, 0, 0)],
    [V(-w, h, -d), V(1, 0, 0), V(0, 0, 1), V(0, 1, 0)], [V(-w, -h, d), V(1, 0, 0), V(0, 0, -1), V(0, -1, 0)],
    [V(-w, h, d), V(1, 0, 0), V(0, -1, 0), V(0, 0, 1)], [V(w, h, -d), V(-1, 0, 0), V(0, -1, 0), V(0, 0, -1)],
  ];
  const at: Matrix4[] = [], col: Color[] = [];
  faces(u, v, b).forEach(([x, y, fw, fh], f) => {
    const [o, du, dv, n] = base[f];
    for (let j = 0; j < fh; j++) for (let i = 0; i < fw; i++) {
      const k = ((y + j) * 64 + x + i) * 4;
      if (data.data[k + 3] < 128) continue;
      const p = o.clone().addScaledVector(du, i + 0.5).addScaledVector(dv, j + 0.5).addScaledVector(n, thick / 2);
      const s = V(1.03, 1.03, 1.03).add(n.clone().set(Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)).multiplyScalar(thick - 1.03));
      at.push(new Matrix4().makeScale(s.x, s.y, s.z).setPosition(p));
      col.push(new Color().setRGB(data.data[k] / 255, data.data[k + 1] / 255, data.data[k + 2] / 255, SRGBColorSpace));
    }
  });
  if (!at.length) return null;
  const m = new InstancedMesh(new BoxGeometry(1, 1, 1), mat, at.length);
  at.forEach((a, i) => { m.setMatrixAt(i, a); m.setColorAt(i, col[i]); });
  m.castShadow = true;
  return m;
}

export interface Body { root: Group; head: Group; torso: Group; armR: Group; armL: Group; legR: Group; legL: Group; dispose(): void }

/** Postać w pikselach skina: stopy na y = 0, przód w stronę +z. */
export function buildBody(skin: HTMLCanvasElement, slim: boolean): Body {
  const tex = new CanvasTexture(skin);
  tex.magFilter = tex.minFilter = NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = SRGBColorSpace;
  const mat = new MeshLambertMaterial({ map: tex, alphaTest: 0.5 }), flat = new MeshLambertMaterial();
  const data = skin.getContext("2d")!.getImageData(0, 0, 64, 64);
  const root = new Group(), a = slim ? 3 : 4;
  const part = (b: Box, [u, v]: number[], over: number[], pivot: number[], off: number, thick: number, parent: Group) => {
    const g = new Group(), geo = new BoxGeometry(...b), uv = geo.getAttribute("uv") as BufferAttribute;
    faces(u, v, b).forEach(([x, y, w, h], f) => [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(([i, j], n) => uv.setXY(f * 4 + n, (x + i * w) / 64, 1 - (y + j * h) / 64)));
    const m = new Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    m.position.y = off;
    g.add(m);
    const o = overlay(data, over[0], over[1], b, thick, flat);
    if (o) { o.position.y = off; g.add(o); }
    g.position.set(pivot[0], pivot[1], pivot[2]);
    parent.add(g);
    return g;
  };
  // Głowa i ręce wiszą na tułowiu, więc obracają się razem z nim.
  const torso = part([8, 12, 4], [16, 16], [16, 32], [0, 12, 0], 6, 0.5, root);
  const head = part([8, 8, 8], [0, 0], [32, 0], [0, 12, 0], 4, 0.8, torso);
  const armR = part([a, 12, 4], [40, 16], [40, 32], [-4 - a / 2, 10, 0], -4, 0.5, torso);
  const armL = part([a, 12, 4], [32, 48], [48, 48], [4 + a / 2, 10, 0], -4, 0.5, torso);
  const legR = part([4, 12, 4], [0, 16], [0, 32], [-2, 12, 0], -6, 0.45, root);
  const legL = part([4, 12, 4], [16, 48], [0, 48], [2, 12, 0], -6, 0.45, root);
  return { root, head, torso, armR, armL, legR, legL, dispose: () => { tex.dispose(); mat.dispose(); flat.dispose(); root.traverse((o) => { if (o instanceof Mesh) o.geometry.dispose(); if (o instanceof InstancedMesh) o.dispose(); }); } };
}
