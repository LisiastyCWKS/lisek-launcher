import { BackSide, BoxGeometry, BufferGeometry, CanvasTexture, Color, DirectionalLight, DoubleSide, Float32BufferAttribute, Fog, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshLambertMaterial, NearestFilter, NearestMipmapLinearFilter, PlaneGeometry, PointLight, RepeatWrapping, SphereGeometry, SRGBColorSpace, AdditiveBlending, type Material } from "three";
import { BIOMES, hash, rng } from "./biomes";
import type { Light } from "./mood";
import type { Textures } from "./textures";

/** Kafelek: nazwa tekstury, kolor biomu i opcjonalnie barwiona nakładka (bok trawy). */
type Tile = [name: string, tint?: string, overlay?: string];
interface Kind { top: Tile; side: Tile; under: Tile; deep: Tile; log: Tile; ring: Tile; leaf: Tile; plants: Tile[]; density: number; trees: number }
const grassy = (tint: string, log: string, leaf: Tile, plants: Tile[], trees: number, density = 0.16): Kind => ({
  top: ["grass_block_top", tint], side: ["grass_block_side", tint, "grass_block_side_overlay"], under: ["dirt"], deep: ["stone"],
  log: [`${log}_log`], ring: [`${log}_log_top`], leaf, plants, density, trees,
});
const tuft = (c: string, n = 5): Tile[] => Array.from({ length: n }, () => ["short_grass", c]);
/** Ta sama kolejność co `BIOMES`. Kolory trawy i liści to barwy biomów z gry. */
const KINDS: Kind[] = [
  grassy("#91bd59", "oak", ["oak_leaves", "#77ab2f"], [...tuft("#91bd59", 7), ["poppy"], ["dandelion"], ["cornflower"], ["oxeye_daisy"]], 34),
  { top: ["sand"], side: ["sand"], under: ["sand"], deep: ["sandstone"], log: ["cactus_side"], ring: ["cactus_top"], leaf: ["cactus_side"], plants: [["dead_bush"]], density: 0.02, trees: 30 },
  { ...grassy("#80b497", "spruce", ["spruce_leaves", "#619961"], [["fern", "#80b497"]], 38, 0.03), top: ["snow"], side: ["grass_block_snow"] },
  grassy("#b6db61", "cherry", ["cherry_leaves"], [...tuft("#b6db61"), ["pink_tulip"], ["azure_bluet"]], 24),
  { top: ["crimson_nylium"], side: ["crimson_nylium_side"], under: ["netherrack"], deep: ["netherrack"], log: ["crimson_stem"], ring: ["crimson_stem_top"], leaf: ["nether_wart_block"], plants: [["crimson_roots"], ["crimson_roots"], ["crimson_fungus"]], density: 0.13, trees: 26 },
  grassy("#59c93c", "jungle", ["jungle_leaves", "#30bb0b"], [...tuft("#59c93c", 3), ["fern", "#59c93c"], ["fern", "#59c93c"]], 46, 0.24),
];
const TOP = 1, UNDER = 2, DEEP = 3, LOG = 4, LEAF = 5, GLOW = 6, CACTUS = 7, PLANT = 8;
const H = 52, BASE = 12;
/** Ściany bloku: normalna i cztery rogi przeciwnie do ruchu wskazówek zegara. */
const FACES: [number[], number[][]][] = [
  [[1, 0, 0], [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]]], [[-1, 0, 0], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]]],
  [[0, 1, 0], [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]]], [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]]],
  [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]], [[0, 0, -1], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]]],
];
const UV = [[0, 0], [1, 0], [1, 1], [0, 1]], SHADE = [0.5, 0.68, 0.85, 1];

export interface Terrain {
  group: Group; fog: Fog; sun: DirectionalLight; biome: number; dome: Group;
  /** Jak daleko od środka można dojść. Dalej świat kończy się we mgle. */
  limit: number;
  /** Postęp wyrastania terenu w sekundach. */
  rise: { value: number };
  solid: (x: number, y: number, z: number) => boolean;
  ground: (x: number, z: number) => number;
  drift: (dt: number) => void;
  dispose: () => void;
}

/** Świat z bloków dla profilu, zawsze taki sam dla tego samego identyfikatora. */
export function buildTerrain(seed: string, light: Light, tex: Textures, R = 80): Terrain {
  const night = light === "night", dusk = light === "dusk";
  const h0 = hash(seed), r = rng(h0), biome = h0 % BIOMES.length, flat = BIOMES[biome], K = KINDS[biome], S = 2 * R;
  const trash: { dispose(): void }[] = [], group = new Group(), rise = { value: 9 };
  const keep = <T extends { dispose(): void }>(x: T) => (trash.push(x), x);

  // Teren
  const noise = (k: number) => { const s = Math.floor(r() * 1e9), at = (x: number, z: number) => { let n = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ s; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
    const f = (t: number) => t * t * (3 - 2 * t);
    return (x: number, z: number) => { const X = x / k, Z = z / k, i = Math.floor(X), j = Math.floor(Z), u = f(X - i), v = f(Z - j); return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; }; };
  const big = noise(17), small = noise(7);
  const height = (x: number, z: number) => {
    const d = Math.hypot(x, z), near = Math.min(1, Math.max(0, (d - 5) / 15));
    // Na wprost od startu teren opada, żeby było widać okolicę, a nie ścianę ziemi.
    const view = z < 0 ? Math.max(0, 1 - Math.abs(x + 2) / 15) * Math.min(1, -z / 6) : 0;
    return Math.max(3, Math.round(BASE + near * ((big(x, z) - 0.48) * 10 * (1 - view * 0.7) - view * 1.6 + (small(x, z) - 0.5) * 2)));
  };
  const cells = new Uint8Array(S * S * H), ix = (x: number, y: number, z: number) => ((z + R) * S + x + R) * H + y;
  const inside = (x: number, y: number, z: number) => x >= -R && x < R && z >= -R && z < R && y >= 0 && y < H;
  const get = (x: number, y: number, z: number) => (inside(x, y, z) ? cells[ix(x, y, z)] : y >= H ? 0 : DEEP);
  const put = (x: number, y: number, z: number, b: number, over = false) => { if (inside(x, y, z) && (over || !cells[ix(x, y, z)] || cells[ix(x, y, z)] >= PLANT)) cells[ix(x, y, z)] = b; };
  const tall = new Int16Array(S * S);
  for (let z = -R; z < R; z++) for (let x = -R; x < R; x++) {
    const t = Math.min(H - 14, height(x, z));
    tall[(z + R) * S + x + R] = t;
    for (let y = 0; y < t; y++) cells[ix(x, y, z)] = y === t - 1 ? TOP : y > t - 5 ? UNDER : DEEP;
  }
  const ground = (x: number, z: number) => tall[(Math.min(R - 1, Math.max(-R, Math.floor(z))) + R) * S + Math.min(R - 1, Math.max(-R, Math.floor(x))) + R];

  // Drzewa zostawiają miejsce na postać, kamerę i napisy po lewej.
  const spots: number[][] = [], want = Math.round(K.trees * (R / 48) ** 2);
  for (let i = 0; i < 900 && spots.length < want; i++) {
    const x = Math.floor((r() * 2 - 1) * (R - 5)), z = Math.floor((r() * 2 - 1) * (R - 5));
    if (Math.hypot(x, z) < 6 || (x > -9 && x < 3 && z > -9 && z < 11) || (x > -3 && x < 8 && z > 0 && z < 11) || spots.some(([a, c]) => Math.hypot(a - x, c - z) < 5)) continue;
    spots.push([x, z]);
  }
  const disc = (x: number, y: number, z: number, n: number, b: number, holes = 0) => { for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) if (i * i + j * j <= n * n + (n > 1 ? 1 : 0) && (i * i + j * j < n * n - 1 || r() >= holes)) put(x + i, y, z + j, b); };
  for (const [x, z] of spots) {
    const y = ground(x, z);
    if (biome === 1) { const n = 1 + Math.floor(r() * 3); for (let i = 0; i < n; i++) put(x, y + i, z, CACTUS); continue; }
    const t = biome === 2 ? 6 + Math.floor(r() * 3) : biome === 5 ? 7 + Math.floor(r() * 4) : biome === 4 ? 5 + Math.floor(r() * 3) : 4 + Math.floor(r() * 3);
    for (let i = 0; i < t; i++) put(x, y + i, z, LOG, true);
    if (biome === 2) { for (let i = 2; i < t; i++) disc(x, y + i, z, (t - i) % 2 ? 1 : i < t / 2 + 1 ? 2 : 1, LEAF); put(x, y + t, z, LEAF); disc(x, y + t - 1, z, 1, LEAF); put(x, y + t + 1, z, LEAF); }
    else if (biome === 3) { disc(x, y + t - 1, z, 3, LEAF, 0.5); disc(x, y + t, z, 3, LEAF, 0.15); disc(x, y + t + 1, z, 2, LEAF, 0.2); }
    else if (biome === 4) { disc(x, y + t - 1, z, 2, LEAF, 0.55); disc(x, y + t, z, 2, LEAF); disc(x, y + t + 1, z, 1, LEAF); for (let i = 0; i < 2; i++) put(x + (r() < 0.5 ? -1 : 1), y + t - 1, z + Math.floor(r() * 3) - 1, GLOW, true); }
    else { disc(x, y + t - 2, z, 2, LEAF, 0.25); disc(x, y + t - 1, z, 2, LEAF, 0.25); disc(x, y + t, z, 1, LEAF); put(x, y + t + 1, z, LEAF); if (biome === 0) for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put(x + a, y + t + 1, z + c, LEAF); }
  }
  const patch = noise(7);
  for (let z = -R; z < R; z++) for (let x = -R; x < R; x++) if (r() < K.density * 2 * patch(x, z) && (x || z) && !(x === 2 && z === 0)) put(x, ground(x, z), z, PLANT + Math.floor(r() * K.plants.length));

  // Siatka: tylko odsłonięte ściany, po jednym zestawie na teksturę.
  const meshes = new Map<string, { tile: Tile; cut: boolean; both: boolean; p: number[]; n: number[]; u: number[]; c: number[]; i: number[] }>();
  const bucket = (tile: Tile, cut = false, both = false) => { const k = tile.join(); let m = meshes.get(k); if (!m) meshes.set(k, (m = { tile, cut, both, p: [], n: [], u: [], c: [], i: [] })); return m; };
  const opaque = (b: number) => b > 0 && b < LEAF || b === GLOW, blocks = (b: number) => b > 0 && b < CACTUS;
  const leafCut = biome !== 4, GLOWS: Tile = ["shroomlight"];
  for (let z = -R; z < R; z++) for (let x = -R; x < R; x++) for (let y = Math.max(0, ground(x, z) - 7); y < Math.min(H, ground(x, z) + 24); y++) {
    const b = cells[ix(x, y, z)];
    if (!b) continue;
    if (b >= PLANT) {
      const m = bucket(K.plants[b - PLANT], true, true), ox = x + 0.5 + (r() - 0.5) * 0.4, oz = z + 0.5 + (r() - 0.5) * 0.4;
      // Dwa zestawy trójkątów zamiast DoubleSide, bo ono odwraca światło i tył rośliny czernieje.
      for (const [a, c] of [[0.4, 0.4], [0.4, -0.4]]) { const at = m.p.length / 3; m.p.push(ox - a, y, oz - c, ox + a, y, oz + c, ox + a, y + 0.9, oz + c, ox - a, y + 0.9, oz - c); for (const [u, v] of UV) { m.u.push(u, v); m.n.push(0, 1, 0); m.c.push(1, 1, 1); } m.i.push(at, at + 1, at + 2, at, at + 2, at + 3, at + 2, at + 1, at, at + 3, at + 2, at); }
      continue;
    }
    for (let f = 0; f < 6; f++) {
      const [n, corners] = FACES[f], nb = get(x + n[0], y + n[1], z + n[2]);
      if (opaque(nb) || (b === LEAF && nb === LEAF) || (b === LEAF && !leafCut && nb === GLOW) || (!leafCut && nb === LEAF && b !== CACTUS)) continue;
      if (b === CACTUS && nb === CACTUS) continue;
      const up = f === 2 || f === 3;
      const m = b === LOG || b === CACTUS ? bucket(up ? K.ring : K.log, b === CACTUS) : b === LEAF ? bucket(K.leaf, leafCut) : b === GLOW ? bucket(GLOWS) : bucket(b === TOP ? (f === 2 ? K.top : f === 3 ? K.under : K.side) : b === UNDER ? K.under : K.deep);
      const at = m.p.length / 3, axes = [0, 1, 2].filter((a) => !n[a]), ao: number[] = [], inset = b === CACTUS && !up ? 1 / 16 : 0;
      corners.forEach((c, k) => {
        const q = [x + n[0], y + n[1], z + n[2]], s = axes.map((a) => (c[a] ? 1 : -1));
        const t = (i: number, j: number) => { const w = [...q]; w[axes[0]] += i; w[axes[1]] += j; return blocks(get(w[0], w[1], w[2])) ? 1 : 0; };
        const e1 = t(s[0], 0), e2 = t(0, s[1]), o = e1 && e2 ? 0 : 3 - e1 - e2 - t(s[0], s[1]);
        ao.push(o);
        m.p.push(x + c[0] - n[0] * inset, y + c[1], z + c[2] - n[2] * inset);
        m.n.push(n[0], n[1], n[2]);
        m.u.push(UV[k][0], UV[k][1]);
        m.c.push(SHADE[o], SHADE[o], SHADE[o]);
      });
      if (ao[0] + ao[2] >= ao[1] + ao[3]) m.i.push(at, at + 1, at + 2, at, at + 2, at + 3); else m.i.push(at + 1, at + 2, at + 3, at + 1, at + 3, at);
    }
  }

  // Obraz kafelka. Bez tekstur z gry rysujemy własny szum w kolorze biomu.
  const spare: Record<string, string> = { [K.top[0]]: flat[3], [K.side[0]]: flat[4], [K.under[0]]: flat[4], stone: "#85878a", sandstone: "#d8c584", [K.log[0]]: flat[5], [K.ring[0]]: flat[5], [K.leaf[0]]: flat[6], shroomlight: "#ffb65c" };
  const image = ([name, tint, over]: Tile) => {
    const c = document.createElement("canvas");
    c.width = c.height = 16;
    const g = c.getContext("2d")!, img = tex[name];
    if (!img) {
      const q = rng(hash(name)), plant = !spare[name];
      for (let i = 0; i < 256; i++) { const x = i % 16, y = i >> 4; if (plant && (x % 4 !== 1 || y < 5 + (x * 7) % 6)) continue; g.fillStyle = plant ? flat[6] : spare[name]; g.fillRect(x, y, 1, 1); g.fillStyle = `rgba(0,0,0,${Math.floor(q() * 4) * 0.045})`; g.fillRect(x, y, 1, 1); }
      return c;
    }
    const paint = (i: HTMLImageElement, color?: string) => {
      const t = document.createElement("canvas"), o = t.getContext("2d")!, w = i.width;
      t.width = t.height = 16;
      o.imageSmoothingEnabled = false;
      // Animowane tekstury mają klatki jedna pod drugą: wystarczy pierwsza.
      o.drawImage(i, 0, 0, w, w, 0, 0, 16, 16);
      if (color) { o.globalCompositeOperation = "multiply"; o.fillStyle = color; o.fillRect(0, 0, 16, 16); o.globalCompositeOperation = "destination-in"; o.drawImage(i, 0, 0, w, w, 0, 0, 16, 16); }
      g.drawImage(t, 0, 0);
    };
    paint(img, over ? undefined : tint);
    if (over && tex[over]) paint(tex[over], tint);
    return c;
  };
  const map = (c: TexImageSource) => { const t = keep(new CanvasTexture(c as HTMLCanvasElement)); t.colorSpace = SRGBColorSpace; t.magFilter = NearestFilter; t.minFilter = NearestMipmapLinearFilter; t.anisotropy = 4; return t; };
  /** Teren wyrasta spod ziemi, zaczynając od miejsca, w którym stoi postać. */
  const grow = (m: Material, plant: boolean) => { m.customProgramCacheKey = () => (plant ? "roslina" : "blok"); m.onBeforeCompile = (s) => {
    // Roślina tuż przed kamerą zasłoniłaby postać.
    if (plant) s.fragmentShader = s.fragmentShader.replace("#include <alphatest_fragment>", "#include <alphatest_fragment>\nif (length(vViewPosition) < 3.6) discard;");
    s.uniforms.uRise = rise; s.vertexShader = "uniform float uRise;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat k = clamp((uRise - length(position.xz) * 0.022) / 0.6, 0.0, 1.0) - 1.0;\ntransformed.y += (2.2 * k * k * k + 1.2 * k * k) * 9.0;"); }; return m; };
  for (const m of meshes.values()) {
    const g = keep(new BufferGeometry());
    g.setAttribute("position", new Float32BufferAttribute(m.p, 3));
    g.setAttribute("normal", new Float32BufferAttribute(m.n, 3));
    g.setAttribute("uv", new Float32BufferAttribute(m.u, 2));
    g.setAttribute("color", new Float32BufferAttribute(m.c, 3));
    g.setIndex(m.i);
    const glow = m.tile[0] === "shroomlight";
    const mat = keep(grow(new MeshLambertMaterial({ map: map(image(m.tile)), vertexColors: true, alphaTest: m.cut ? 0.35 : 0, ...(glow && { emissive: "#ff9a3d", emissiveIntensity: 0.7 }) }), m.both));
    const mesh = new Mesh(g, mat);
    mesh.castShadow = !m.both;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  }

  // Światło i niebo
  const zenith = new Color(night ? flat[1] : flat[0]), horizon = zenith.clone();
  if (night) zenith.lerp(new Color("#050914"), 0.6); else if (dusk) { zenith.lerp(new Color("#3d4486"), 0.75); horizon.set("#ffa468"); } else { horizon.lerp(new Color("#ffffff"), 0.5); if (biome === 0 || biome === 5) zenith.lerp(new Color("#6ca6f5"), 0.6); }
  const fog = new Fog(horizon, R * 0.3, R * 0.64);
  const sun = new DirectionalLight(night ? "#9db2ea" : dusk ? "#ffb070" : "#fff3dc", night ? 2.2 : dusk ? 2.3 : biome === 2 ? 1.9 : 2.7);
  group.add(sun, sun.target, new HemisphereLight(night ? "#6d80ba" : dusk ? "#c3a9d6" : "#e4f0ff", night ? "#3a3f63" : flat[4], night ? 2.7 : dusk ? 1.7 : biome === 2 ? 1.35 : 1.75));
  const dome = new Group(), ball = keep(new SphereGeometry(180, 24, 24)), tone: number[] = [], pos = ball.getAttribute("position");
  for (let i = 0; i < pos.count; i++) { const c = horizon.clone().lerp(zenith, Math.min(1, Math.max(0, pos.getY(i) / 180) * 1.9)); tone.push(c.r, c.g, c.b); }
  ball.setAttribute("color", new Float32BufferAttribute(tone, 3));
  const sky = (o: Mesh, order: number) => { o.renderOrder = order; o.frustumCulled = false; dome.add(o); return o; };
  sky(new Mesh(ball, keep(new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false, depthWrite: false, depthTest: false }))), -9);
  if (night) {
    const dots: number[] = [], face: number[] = [];
    for (let i = 0; i < 420; i++) { const a = r() * 6.283, e = Math.asin(0.05 + r() * 0.95), s = r() < 0.12 ? 0.75 : 0.42, [cx, cy, cz] = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)], rx = [-Math.sin(a), 0, Math.cos(a)], ry = [-Math.cos(a) * Math.sin(e), Math.cos(e), -Math.sin(a) * Math.sin(e)], k = dots.length / 3; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) dots.push(cx * 170 + (rx[0] * u + ry[0] * v) * s, cy * 170 + ry[1] * v * s, cz * 170 + (rx[2] * u + ry[2] * v) * s); face.push(k, k + 1, k + 2, k, k + 2, k + 3); }
    const g = keep(new BufferGeometry()); g.setAttribute("position", new Float32BufferAttribute(dots, 3)); g.setIndex(face);
    sky(new Mesh(g, keep(new MeshBasicMaterial({ color: "#ffffff", fog: false, depthWrite: false, depthTest: false, side: DoubleSide, transparent: true, opacity: 0.7 }))), -8);
  }
  const star = tex[night ? "moon" : "sun"];
  const orb = sky(new Mesh(keep(new PlaneGeometry(star ? 52 : 14, star ? 52 : 14)), keep(new MeshBasicMaterial({ fog: false, depthWrite: false, depthTest: false, transparent: true, ...(star ? { map: map(star), blending: AdditiveBlending } : { color: night ? "#e8edf5" : "#fff6d6" }) }))), -7);
  // Widać je na wprost od startu, a światło pada z tej strony, z której oświetla twarz.
  orb.position.set(-62, dusk ? 34 : 74, -130);
  orb.lookAt(0, 0, 0);
  const cloud = tex.clouds && new Mesh(keep(new PlaneGeometry(900, 900)), keep(new MeshBasicMaterial({ map: map(tex.clouds), color: night ? "#3b4870" : dusk ? "#ffc3a0" : "#ffffff", transparent: true, opacity: night ? 0.5 : 0.85, side: DoubleSide, fog: false, depthWrite: false })));
  if (cloud) {
    const m = cloud.material.map!;
    m.wrapS = m.wrapT = RepeatWrapping;
    m.repeat.setScalar(900 / (256 * 5));
    m.offset.set(r(), r());
    m.minFilter = NearestFilter;
    m.generateMipmaps = false;
    cloud.rotation.x = -Math.PI / 2;
    cloud.position.y = 46;
    cloud.renderOrder = -6;
    dome.add(cloud);
  }
  group.add(dome);

  // Latarnia przy starcie: w nocy świeci na postać.
  const lamp = new PointLight("#ffb45e", (night ? 1 : dusk ? 0.5 : 0) * (biome === 1 || biome === 2 ? 5 : 14), 13, 1.5), stand = new Group(), at = ground(2, 0);
  const part = (w: number, h: number, y: number, side: number[], cap: number[]) => {
    const g = keep(new BoxGeometry(w / 16, h / 16, w / 16)), uv = g.getAttribute("uv"), img = tex.lantern;
    for (let f = 0; f < 6; f++) { const [u, v, a, b] = f === 2 || f === 3 ? cap : side; [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(([i, j], n) => uv.setXY(f * 4 + n, (u + i * a) / 16, 1 - (v + j * b) / 16)); }
    const m = new Mesh(g, keep(img ? new MeshLambertMaterial({ map: lit!, emissiveMap: lit!, emissive: "#ffffff", emissiveIntensity: night || dusk ? 0.95 : 0.15 }) : new MeshLambertMaterial({ color: "#4a5266", emissive: night ? "#ffb45e" : "#000000" })));
    m.position.y = (y + h / 2) / 16;
    m.castShadow = true;
    stand.add(m);
  };
  const lit = tex.lantern && map(image(["lantern"]));
  part(6, 7, 0, [0, 2, 6, 7], [0, 9, 6, 6]);
  part(4, 2, 7, [1, 0, 4, 2], [1, 10, 4, 4]);
  stand.position.set(2.1, at, 0.3);
  lamp.position.set(2, at + 0.9, 1);
  group.add(stand, lamp);

  return {
    group, fog, sun, biome, dome, limit: R * 0.35, rise, ground,
    solid: (x, y, z) => { const b = get(Math.floor(x), Math.floor(y), Math.floor(z)); return b > 0 && b < PLANT; },
    drift: (dt) => { if (cloud) cloud.material.map!.offset.x += dt * 0.0006; },
    dispose: () => { trash.forEach((x) => x.dispose()); sun.dispose(); lamp.dispose(); },
  };
}
/** Skąd świeci słońce względem postaci. */
export const SUN = [-14, 22, 17] as const;
