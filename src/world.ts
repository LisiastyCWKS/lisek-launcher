import { BoxGeometry, CanvasTexture, Color, DirectionalLight, DoubleSide, Fog, Group, HemisphereLight, InstancedMesh, MathUtils, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, NearestFilter, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PointLight, Quaternion, Scene, Vector3, WebGLRenderer } from "three";
import { BIOMES, hash, rng } from "./biomes";
import { type Body, buildBody } from "./skin";

const W = 20, FRONT = 6, BACK = -17;
const damp = MathUtils.damp, clamp = MathUtils.clamp;
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const easeOut = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;

/** Piksele na klockach, rysowane u nas: launcher nie używa grafik z gry. */
function grain(r: () => number) {
  const c = document.createElement("canvas");
  c.width = c.height = 16;
  const g = c.getContext("2d")!;
  for (let i = 0; i < 256; i++) {
    const v = 218 + Math.floor(r() * 5) * 9;
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(i % 16, i >> 4, 1, 1);
  }
  const t = new CanvasTexture(c);
  t.magFilter = t.minFilter = NearestFilter;
  t.generateMipmaps = false;
  return t;
}

interface Piece { x: number; y: number; z: number; sx: number; sy: number; sz: number; color: Color; delay: number }
type Fall = "petal" | "snow" | "leaf" | "ember" | "dust" | "firefly";

/** Ekran startowy: świat z klocków dla wybranego profilu i postać patrząca za kursorem. */
export class World {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(32, 1, 0.1, 80);
  private sun = new DirectionalLight();
  private fill = new DirectionalLight();
  private sky = new HemisphereLight();
  private lamp = new PointLight("#ffb45e", 0, 9, 1.6);
  private body: Body | null = null;
  private land: Group | null = null;
  private pieces: { mesh: InstancedMesh; list: Piece[] }[] = [];
  private clouds = new Group();
  private flakes: { mesh: InstancedMesh; kind: Fall; at: { p: Vector3; s: number; o: number }[] } | null = null;
  private tex = grain(rng(7));
  private born = 0;
  private frame = 0;
  private last = 0;
  private t = 0;
  private pointer = { x: 0, y: 0, seen: false };
  private look = { yaw: 0, pitch: 0, body: 0 };
  private hop = 9;
  private wave = 0;
  private work = 0;
  private size = { w: 1, h: 1 };
  private off: (() => void)[] = [];
  working = false;

  constructor(private canvas: HTMLCanvasElement, private onTag: (x: number, y: number) => void) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.sun.castShadow = true;
    this.sun.position.set(-5, 8, 7);
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -5, near: 1, far: 26 });
    this.sun.shadow.bias = -0.0015;
    this.sun.shadow.normalBias = 0.03;
    this.fill.position.set(2, 2.5, 9);
    this.lamp.position.set(1.5, 0.8, 1.1);
    this.scene.add(this.sun, this.fill, this.sky, this.lamp, this.clouds);
    const on = <K extends keyof WindowEventMap>(k: K, f: (e: WindowEventMap[K]) => void) => { addEventListener(k, f); this.off.push(() => removeEventListener(k, f)); };
    on("pointermove", (e) => { this.pointer = { x: e.clientX, y: e.clientY, seen: true }; this.wake(); });
    on("focus", () => this.wake());
    on("blur", () => { this.pointer.seen = false; });
    const out = () => { this.pointer.seen = false; };
    document.documentElement.addEventListener("pointerleave", out);
    this.off.push(() => document.documentElement.removeEventListener("pointerleave", out));
    const vis = () => this.wake();
    document.addEventListener("visibilitychange", vis);
    this.off.push(() => document.removeEventListener("visibilitychange", vis));
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(canvas);
    this.off.push(() => ro.disconnect());
    this.resize();
  }

  private resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    const narrow = w < 820;
    // Postać stoi po prawej, a miejsce po lewej zostaje na tytuł i przycisk. Dół zajmują karty.
    const cx = narrow ? 0.72 : 0.68;
    this.camera.aspect = w / h;
    this.camera.position.set(0, 1.75, 7.6);
    this.camera.lookAt(0, 0.98, 0);
    this.camera.setViewOffset(w, h, (0.5 - cx) * w, h * 0.1, w, h);
    this.camera.updateProjectionMatrix();
    this.draw(0);
    this.wake();
  }

  setSkin(skin: HTMLCanvasElement, slim: boolean) {
    const first = !this.body;
    if (this.body) { this.scene.remove(this.body.root); this.body.dispose(); }
    this.body = buildBody(skin, slim);
    this.body.root.scale.setScalar(0.94 / 16);
    this.scene.add(this.body.root);
    if (!first) this.greet();
    this.wake();
  }

  /** Podskok i machnięcie ręką. */
  greet() {
    if (calm.matches) return;
    if (this.hop > 0.6) this.hop = 0;
    this.wave = 1.7;
    this.wake();
  }

  setWorld(seed: string, night: boolean, rebuild = true) {
    const h = hash(seed), r = rng(h), biome = h % BIOMES.length, b = BIOMES[biome];
    const horizon = new Color(night ? b[1] : b[0]);
    if (!night) horizon.lerp(new Color("#ffffff"), 0.25);
    this.scene.fog = new Fog(horizon, 13, 34);
    this.sun.color.set(night ? "#93a9e0" : "#fff2d8");
    this.sun.intensity = night ? 0.95 : 2.7;
    this.sky.color.set(night ? "#5b6ea6" : "#dcecff");
    this.sky.groundColor.set(night ? "#1a1c2e" : b[4]);
    this.sky.intensity = night ? 0.95 : 1.5;
    this.fill.color.set(night ? "#b9c6f2" : "#ffffff");
    this.fill.intensity = night ? 1 : 0.35;
    this.lamp.intensity = night ? 6 : 0;

    if (this.land) this.clear();
    const land = (this.land = new Group()), top: Piece[] = [], dirt: Piece[] = [], wood: Piece[] = [], far: Piece[] = [];
    const tint = (c: string, k = 0.09) => new Color(c).multiplyScalar(1 - k / 2 + r() * k);
    const p = [r() * 9, r() * 9, r() * 9];
    const height = (x: number, z: number) => {
      const d = Math.max(0, Math.hypot(x, z * 0.8) - 3.6);
      const back = clamp(-z / 12, 0, 1);
      const y = Math.max(-1, Math.round(Math.min(d / 7, 1) * (Math.sin(x / 3.1 + p[0]) + Math.sin(z / 2.7 + p[1]) + Math.sin((x + z) / 5 + p[2])) * 0.7 + back * 0.5));
      // Za napisami po lewej teren jest niski, żeby dało się je przeczytać.
      return x < 0 && z < -1 ? Math.min(y, 0) : y;
    };
    for (let z = BACK; z <= FRONT; z++) for (let x = -W; x <= W; x++) {
      const y = height(x, z), delay = Math.hypot(x, z) * 0.035 + r() * 0.08;
      top.push({ x, y: y - 0.14, z, sx: 1, sy: 0.28, sz: 1, color: tint(b[3]), delay });
      dirt.push({ x, y: y - 1.78, z, sx: 1, sy: 3, sz: 1, color: tint(b[4]), delay });
    }
    // Drzewa omijają postać i niebo za przyciskiem.
    const spots: [number, number][] = [];
    for (let i = 0; i < 260 && spots.length < 17; i++) {
      const x = Math.round((r() * 2 - 1) * (W - 2)), z = Math.round(BACK + 2 + r() * (-BACK - 1));
      if (Math.hypot(x, z) < 3.6 || (x < 3 && x > -11) || spots.some(([a, c]) => Math.hypot(a - x, c - z) < 3)) continue;
      spots.push([x, z]);
    }
    const block = (x: number, y: number, z: number, c: string, d: number, s = 1) => wood.push({ x, y: y + s / 2, z, sx: s, sy: s, sz: s, color: tint(c, 0.16), delay: d });
    for (const [x, z] of spots) {
      const y = height(x, z), d = Math.hypot(x, z) * 0.035 + 0.3, t = 2 + Math.floor(r() * 2);
      if (biome === 1) { for (let i = 0; i < t; i++) block(x, y + i, z, b[6], d + i * 0.05, 0.86); continue; }
      for (let i = 0; i < t; i++) block(x, y + i, z, b[5], d + i * 0.05, 0.9);
      const layers = biome === 2 ? [2, 1, 1, 0] : [2, 2, 1];
      layers.forEach((n, l) => { for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) if (n < 2 || Math.abs(i) + Math.abs(j) < 4) if (n === 0 || r() > 0.06) block(x + i, y + t + l - 0.5, z + j, b[6], d + 0.15 + l * 0.06); });
    }
    for (let i = 0; i < 130; i++) {
      const x = Math.round((r() * 2 - 1) * W), z = Math.round(BACK + r() * 21), q = Math.hypot(x, z);
      if (q < 1.6 || z > 3 || (x < 0 && z < -2)) continue;
      const s = 0.1 + r() * 0.12, y = height(x, z);
      const c = biome === 1 ? "#a98a4c" : biome === 2 ? "#c7d3dd" : r() < 0.3 ? ["#f5d44f", "#e8e8f4", "#e0719a"][Math.floor(r() * 3)] : b[6];
      wood.push({ x: x + r() * 0.7 - 0.35, y: y + s, z: z + r() * 0.7 - 0.35, sx: s, sy: s * 2, sz: s, color: new Color(c), delay: q * 0.035 + 0.35 });
    }
    for (let x = -17; x <= 17; x++) for (let row = 0; row < 2; row++) {
      const y = 1.6 + row * 1.1 + (Math.sin(x / 2.6 + p[0]) + Math.sin(x / 1.3 + p[1]) * 0.6) * 1.1;
      far.push({ x: x * 2, y: Math.round(y) - 3, z: -21 - row * 4, sx: 2, sy: 8, sz: 2, color: tint(b[2], 0.05), delay: 0.25 + Math.abs(x) * 0.012 });
    }
    const mat = new MeshLambertMaterial({ map: this.tex }), box = new BoxGeometry(1, 1, 1);
    this.pieces = [top, dirt, wood, far].map((list) => {
      const mesh = new InstancedMesh(box, mat, list.length);
      list.forEach((q, i) => mesh.setColorAt(i, q.color));
      mesh.receiveShadow = true;
      mesh.castShadow = list === wood;
      mesh.frustumCulled = false;
      land.add(mesh);
      return { mesh, list };
    });
    // Latarnia: w nocy świeci na postać.
    const lantern = new Group();
    const lit = (c: string, w: number, hh: number, y: number, glow: boolean) => { const m = new Mesh(new BoxGeometry(w, hh, w), glow ? new MeshBasicMaterial({ color: c }) : new MeshLambertMaterial({ color: c })); m.position.y = y; m.castShadow = !glow; lantern.add(m); };
    lit("#3c4354", 0.36, 0.07, 0.035, false); lit(night ? "#ffd486" : "#e9dcb8", 0.27, 0.32, 0.23, true); lit("#3c4354", 0.36, 0.07, 0.42, false); lit("#3c4354", 0.16, 0.1, 0.5, false);
    lantern.position.set(1.5, 0, 0.55);
    land.add(lantern);

    const disc = new Mesh(new PlaneGeometry(3, 3), new MeshBasicMaterial({ color: night ? "#e8edf5" : "#fff6d6", fog: false }));
    disc.position.set(-3, 12.5, -38);
    land.add(disc);
    if (night) {
      const n = 150, stars = new InstancedMesh(new PlaneGeometry(0.13, 0.13), new MeshBasicMaterial({ fog: false, transparent: true, opacity: 0.75 }), n), m = new Matrix4();
      for (let i = 0; i < n; i++) { const s = r() < 0.15 ? 1.9 : 1; stars.setMatrixAt(i, m.makeScale(s, s, 1).setPosition((r() * 2 - 1) * 34, 3 + r() * 16, -40)); }
      stars.frustumCulled = false;
      land.add(stars);
    }
    this.clouds.clear();
    const cm = new MeshBasicMaterial({ color: night ? "#4a5a83" : "#ffffff", transparent: true, opacity: night ? 0.35 : 0.8, fog: false });
    for (let i = 0; i < 7; i++) {
      const c = new Group(), w = 3 + r() * 4;
      for (const [cw, x, y] of [[w, 0, 0], [w * 0.55, w * (r() * 0.3 - 0.15), 0.5]]) { const m = new Mesh(box, cm); m.scale.set(cw, 0.5, 1.5); m.position.set(x, y, 0); c.add(m); }
      c.position.set(-26 + i * 8 + r() * 3, 7.5 + r() * 4.5, -31);
      this.clouds.add(c);
    }

    const kind: Fall = biome === 3 ? "petal" : biome === 2 ? "snow" : biome === 4 ? "ember" : night ? "firefly" : biome === 1 ? "dust" : "leaf";
    const color = { petal: "#f7b3cf", snow: "#ffffff", ember: "#ff9a3d", firefly: "#e9ff8a", dust: "#f1dda8", leaf: b[6] }[kind];
    const count = kind === "snow" ? 170 : kind === "firefly" ? 26 : kind === "petal" ? 80 : 34;
    const s = kind === "snow" ? 0.05 : kind === "firefly" || kind === "ember" ? 0.045 : 0.085;
    const Mat = kind === "ember" || kind === "firefly" || kind === "snow" ? MeshBasicMaterial : MeshLambertMaterial;
    const mesh = new InstancedMesh(new PlaneGeometry(s, s), new Mat({ color, side: DoubleSide }), count);
    mesh.frustumCulled = false;
    land.add(mesh);
    this.flakes = { mesh, kind, at: Array.from({ length: count }, () => ({ p: new Vector3((r() * 2 - 1) * 8, r() * 5.5, -7 + r() * 11), s: 0.5 + r(), o: r() * 9 })) };
    this.scene.add(land);
    this.born = rebuild && !calm.matches ? 0 : 9;
    this.place();
    if (rebuild && this.body && !calm.matches) this.hop = 0;
    this.wake();
  }

  private clear() {
    const land = this.land!;
    this.scene.remove(land);
    land.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.geometry.dispose();
      (o.material as MeshBasicMaterial).dispose();
      if (o instanceof InstancedMesh) o.dispose();
    });
  }

  /** Klocki wyrastają spod ziemi, zaczynając od miejsca, w którym stoi postać. */
  private place() {
    const m = new Matrix4();
    for (const { mesh, list } of this.pieces) {
      list.forEach((q, i) => {
        const k = clamp((this.born - q.delay) / 0.55, 0, 1);
        m.makeScale(q.sx, q.sy, q.sz).setPosition(q.x, q.y - (1 - easeOut(k)) * 5, q.z);
        mesh.setMatrixAt(i, m);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private wake() {
    if (!this.frame) { this.last = performance.now(); this.frame = requestAnimationFrame(this.tick); }
  }
  /** Bez fokusu okna (np. podczas gry) scena stoi i nie zajmuje karty graficznej. */
  private tick = (now: number) => {
    this.frame = 0;
    // Najwyżej ok. 120 klatek: na szybszych monitorach więcej tylko grzeje kartę.
    if (now - this.last < 7.5) { this.frame = requestAnimationFrame(this.tick); return; }
    const dt = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;
    this.draw(dt);
    if (!document.hidden && (document.hasFocus() || this.pointer.seen || this.born < 2)) this.frame = requestAnimationFrame(this.tick);
  };

  private draw(dt: number) {
    const idle = calm.matches ? 0 : 1;
    this.t += dt * idle;
    if (this.born < 2) { this.born += dt; this.place(); }
    if (this.body) this.pose(this.body, dt, idle);
    for (const c of this.clouds.children) { c.position.x += dt * 0.16 * idle; if (c.position.x > 30) c.position.x = -30; }
    if (this.flakes) {
      const { mesh, kind, at } = this.flakes, m = new Matrix4(), q = new Quaternion(), axis = new Vector3(1, 0.6, 0.2).normalize(), one = new Vector3(1, 1, 1);
      const up = kind === "ember", glow = kind === "firefly";
      at.forEach((f, i) => {
        if (glow) { f.p.x += Math.sin(this.t * 0.6 + f.o) * dt * 0.25 * idle; f.p.y = 0.5 + f.s * 0.8 + Math.sin(this.t * 0.8 + f.o * 3) * 0.3; }
        else {
          f.p.y += dt * f.s * (up ? 0.5 : kind === "snow" ? -0.7 : -0.42) * idle;
          f.p.x += dt * (0.2 + Math.sin(this.t + f.o) * 0.3) * (kind === "dust" ? 2 : 1) * idle;
          if (f.p.y < 0.05) f.p.y = 5.5;
          if (f.p.y > 5.6) f.p.y = 0.05;
          if (f.p.x > 8) f.p.x = -8;
        }
        q.setFromAxisAngle(axis, glow || kind === "snow" ? 0 : this.t * f.s * 1.6 + f.o);
        const s = glow ? Math.max(0, Math.sin(this.t * 1.4 + f.o * 5)) : 1;
        mesh.setMatrixAt(i, m.compose(f.p, q, one.setScalar(s)));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.renderer.render(this.scene, this.camera);
  }

  private pose(b: Body, dt: number, idle: number) {
    const s = 0.94 / 16, r = this.canvas.getBoundingClientRect(), v = new Vector3(0, 27.5 * s, 0).project(this.camera);
    const hx = r.left + ((v.x + 1) / 2) * this.size.w, hy = r.top + ((1 - v.y) / 2) * this.size.h, reach = this.size.h * 0.55;
    const aim = this.pointer.seen
      ? { yaw: Math.atan((this.pointer.x - hx) / reach) * 1.05, pitch: clamp(Math.atan((this.pointer.y - hy) / reach) * 0.85, -0.7, 0.75) }
      : { yaw: Math.sin(this.t * 0.45) * 0.45 * idle + 0.2, pitch: Math.sin(this.t * 0.3) * 0.08 * idle };
    this.look.yaw = damp(this.look.yaw, clamp(aim.yaw, -1.25, 1.25), 9, dt);
    this.look.pitch = damp(this.look.pitch, aim.pitch, 9, dt);
    this.look.body = damp(this.look.body, this.look.yaw * 0.38, 3.5, dt);
    b.root.rotation.y = this.look.body;
    b.head.rotation.set(this.look.pitch, this.look.yaw - this.look.body, 0, "YXZ");

    this.hop += dt;
    const h = this.hop < 0.55 ? Math.sin((this.hop / 0.55) * Math.PI) : 0;
    b.root.position.y = h * 0.42;
    this.wave = Math.max(0, this.wave - dt);
    this.work = damp(this.work, this.working ? 1 : 0, 8, dt);
    const br = Math.sin(this.t * 1.9) * idle, up = Math.min(1, this.wave * 4) * Math.min(1, (1.7 - this.wave) * 6 + 0.01);
    b.torso.rotation.x = this.work * 0.08;
    b.armL.rotation.set(-h * 0.5 + br * 0.03, 0, 0.05 + br * 0.025 + h * 0.5);
    // Podczas przygotowywania gry postać kopie.
    const dig = Math.abs(Math.sin(this.t * 7)) * this.work;
    b.armR.rotation.set(-h * 0.5 * (1 - up) - br * 0.03 - this.work * 0.7 - dig * 0.9, 0, -0.05 - br * 0.025 - h * 0.5 * (1 - up) - up * (2.55 + Math.sin(this.t * 13) * 0.28));
    b.legR.rotation.x = h * 0.35;
    b.legL.rotation.x = -h * 0.35;
    b.legR.rotation.z = -0.015;
    b.legL.rotation.z = 0.015;

    const tag = new Vector3(0, 35.5 * s + b.root.position.y, 0).project(this.camera);
    this.onTag(((tag.x + 1) / 2) * this.size.w, ((1 - tag.y) / 2) * this.size.h);
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.frame = -1;
    this.off.forEach((f) => f());
    if (this.land) this.clear();
    this.body?.dispose();
    this.tex.dispose();
    this.renderer.dispose();
  }
}
