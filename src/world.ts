import { DoubleSide, InstancedMesh, MathUtils, Matrix4, MeshBasicMaterial, MeshLambertMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Quaternion, Scene, Vector3, WebGLRenderer } from "three";
import { BIOMES } from "./biomes";
import { type Body, buildBody } from "./skin";
import { buildTerrain, SUN, type Terrain } from "./terrain";
import type { Textures } from "./textures";

const damp = MathUtils.damp, clamp = MathUtils.clamp, PI = Math.PI;
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const SCALE = 0.94 / 16, WALK = 4.3, RUN = 5.6, SNEAK = 1.3, GRAVITY = 30, JUMP = 8.7, HALF = 0.3;
/** Najkrótsza droga z kąta a do b. */
const turn = (a: number, b: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a));
const KEYS: Record<string, string> = { KeyW: "up", ArrowUp: "up", KeyS: "down", ArrowDown: "down", KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right", Space: "jump", ShiftLeft: "sneak", ShiftRight: "sneak" };
type Fall = "petal" | "snow" | "leaf" | "ember" | "dust" | "firefly";

/** Ekran startowy: świat z bloków wybranego profilu i postać, którą można po nim chodzić. */
export class World {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(32, 1, 0.1, 700);
  private body: Body | null = null;
  private land: Terrain | null = null;
  private flakes: { mesh: InstancedMesh; kind: Fall; at: { p: Vector3; s: number; o: number }[] } | null = null;
  private frame = 0;
  private last = 0;
  private t = 0;
  private pointer = { x: 0, y: 0, seen: false };
  private held = new Set<string>();
  private pos = new Vector3(0.5, 0, 0.5);
  private speed = new Vector3();
  private grounded = true;
  private sneaking = false;
  private running = false;
  private tapped = 0;
  /** Sekundy od ostatniego ruchu. Po chwili postać znów odwraca się do gracza. */
  private still = 99;
  private stride = 0;
  private pace = 0;
  private crouch = 0;
  private hit = 9;
  private look = { yaw: 0, pitch: 0, body: 0 };
  /** Kamera: kąt wokół postaci (0 = przed nią), pochylenie, przybliżenie i 0..1 między portretem a spacerem. */
  private cam = { yaw: 0, pitch: 0.1, zoom: 1, roam: 0, far: 7.6, at: new Vector3() };
  private drag: { x: number; y: number; moved: boolean; button: number } | null = null;
  private wave = 0;
  private work = 0;
  private size = { w: 1, h: 1 };
  private off: (() => void)[] = [];
  working = false;

  constructor(private canvas: HTMLCanvasElement, private onTag: (x: number, y: number, shown: boolean) => void, private onMove: () => void) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "low-power" });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    const on = <K extends keyof WindowEventMap>(k: K, f: (e: WindowEventMap[K]) => void) => { addEventListener(k, f); this.off.push(() => removeEventListener(k, f)); };
    on("pointermove", (e) => { this.pointer = { x: e.clientX, y: e.clientY, seen: true }; this.swivel(e); this.wake(); });
    on("focus", () => this.wake());
    on("blur", () => { this.pointer.seen = false; this.held.clear(); this.drag = null; });
    on("keydown", (e) => this.key(e));
    on("keyup", (e) => { const k = KEYS[e.code]; if (k) this.held.delete(k); });
    const own = <K extends keyof HTMLElementEventMap>(k: K, f: (e: HTMLElementEventMap[K]) => void) => { canvas.addEventListener(k, f); this.off.push(() => canvas.removeEventListener(k, f)); };
    own("pointerdown", (e) => { this.drag = { x: e.clientX, y: e.clientY, moved: false, button: e.button }; canvas.setPointerCapture(e.pointerId); });
    own("pointerup", () => { if (this.drag && !this.drag.moved && this.drag.button === 0) this.swing(); this.drag = null; });
    own("pointercancel", () => { this.drag = null; });
    own("contextmenu", (e) => e.preventDefault());
    own("wheel", (e) => { this.cam.zoom = clamp(this.cam.zoom * (1 + Math.sign(e.deltaY) * 0.1), 0.55, 1.7); this.wake(); });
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

  private key(e: KeyboardEvent) {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const on = document.activeElement;
    if (on?.closest("input, textarea, select") || document.querySelector("dialog[open]")) return;
    if (e.code === "F5") { e.preventDefault(); this.cam.yaw += PI; this.still = Math.min(this.still, 1); this.wake(); return; }
    const k = KEYS[e.code];
    // Spacja na przycisku wybranym klawiaturą ma go wcisnąć, a nie skakać.
    if (!k || (k === "jump" && on?.closest("button, a, [role=tab]"))) return;
    if (k !== "sneak") e.preventDefault();
    if (e.repeat) return;
    if (k === "up") { this.running = performance.now() - this.tapped < 280; this.tapped = performance.now(); }
    this.held.add(k);
    this.onMove();
    this.wake();
  }

  /** Przeciąganie myszą obraca kamerę. */
  private swivel(e: PointerEvent) {
    const d = this.drag;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 5) return;
    d.moved = true;
    d.x = e.clientX; d.y = e.clientY;
    this.cam.yaw -= dx * 0.0065;
    this.cam.pitch = clamp(this.cam.pitch + dy * 0.005, -0.25, 1.25);
    this.still = Math.min(this.still, 1);
    this.onMove();
  }

  /** Uderzenie ręką w powietrze. */
  swing() {
    if (this.hit > 0.22) this.hit = 0;
    this.onMove();
    this.wake();
  }

  private resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.draw(0);
    this.wake();
  }

  setSkin(skin: HTMLCanvasElement, slim: boolean) {
    const first = !this.body;
    if (this.body) { this.scene.remove(this.body.root); this.body.dispose(); }
    this.body = buildBody(skin, slim);
    this.body.root.scale.setScalar(SCALE);
    this.scene.add(this.body.root);
    if (!first) this.greet();
    this.wake();
  }

  /** Podskok i machnięcie ręką. */
  greet() {
    if (calm.matches) return;
    if (this.grounded) { this.speed.y = 6; this.grounded = false; }
    this.wave = 1.7;
    this.wake();
  }

  setWorld(seed: string, night: boolean, tex: Textures, fresh = true) {
    this.clear();
    const land = (this.land = buildTerrain(seed, night, tex)), b = BIOMES[land.biome];
    this.scene.fog = land.fog;
    this.scene.add(land.group);
    const { sun } = land;
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 80 });
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.04;
    if (fresh) {
      this.pos.set(0.5, land.ground(0, 0), 0.5);
      this.speed.set(0, 0, 0);
      this.still = 99;
      this.look = { yaw: 0, pitch: 0, body: 0 };
      this.cam = { ...this.cam, yaw: 0, pitch: 0.1, roam: 0 };
      this.cam.at.copy(this.pos);
      land.rise.value = calm.matches ? 9 : 0;
    }
    const kind: Fall = land.biome === 3 ? "petal" : land.biome === 2 ? "snow" : land.biome === 4 ? "ember" : night ? "firefly" : land.biome === 1 ? "dust" : "leaf";
    const color = { petal: "#f7b3cf", snow: "#ffffff", ember: "#ff9a3d", firefly: "#e9ff8a", dust: "#f1dda8", leaf: b[6] }[kind];
    const count = kind === "snow" ? 260 : kind === "firefly" ? 30 : kind === "petal" ? 110 : 40;
    const s = kind === "snow" ? 0.05 : kind === "firefly" || kind === "ember" ? 0.045 : 0.085;
    const Mat = kind === "ember" || kind === "firefly" || kind === "snow" ? MeshBasicMaterial : MeshLambertMaterial;
    const mesh = new InstancedMesh(new PlaneGeometry(s, s), new Mat({ color, side: DoubleSide }), count);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    this.flakes = { mesh, kind, at: Array.from({ length: count }, () => ({ p: new Vector3((Math.random() * 2 - 1) * 9, Math.random() * 7, (Math.random() * 2 - 1) * 9), s: 0.5 + Math.random(), o: Math.random() * 9 })) };
    this.wake();
  }

  private clear() {
    if (this.land) { this.scene.remove(this.land.group); this.land.dispose(); this.land = null; }
    if (this.flakes) { const { mesh } = this.flakes; this.scene.remove(mesh); mesh.geometry.dispose(); (mesh.material as MeshBasicMaterial).dispose(); mesh.dispose(); this.flakes = null; }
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
    if (!document.hidden && (document.hasFocus() || this.pointer.seen || (this.land?.rise.value ?? 9) < 2.5)) this.frame = requestAnimationFrame(this.tick);
  };

  /** Czy postać o tej wysokości weszłaby w blok. */
  private blocked(x: number, y: number, z: number, tall: number) {
    for (const a of [x - HALF, x + HALF]) for (const c of [z - HALF, z + HALF]) for (let q = y + 0.001; ; q = Math.min(q + 0.9, y + tall)) { if (this.land!.solid(a, q, c)) return true; if (q >= y + tall) break; }
    return false;
  }

  private walk(dt: number) {
    const land = this.land!, has = (k: string) => this.held.has(k), p = this.pos, v = this.speed;
    const f = +has("up") - +has("down"), s = +has("right") - +has("left"), moving = f !== 0 || s !== 0;
    this.sneaking = has("sneak") || (this.sneaking && this.blocked(p.x, p.y, p.z, 1.8));
    if (f <= 0 || this.sneaking) this.running = false;
    const pace = this.sneaking ? SNEAK : this.running ? RUN : WALK, sin = Math.sin(this.cam.yaw), cos = Math.cos(this.cam.yaw), n = Math.hypot(f, s) || 1;
    // Przód to kierunek, w który patrzy kamera.
    const wx = ((-sin * f + cos * s) / n) * pace * +moving, wz = ((-cos * f - sin * s) / n) * pace * +moving, grip = this.grounded ? 14 : 4;
    v.x = damp(v.x, wx, grip, dt);
    v.z = damp(v.z, wz, grip, dt);
    if (has("jump") && this.grounded) { v.y = JUMP; this.grounded = false; }
    const tall = this.sneaking ? 1.5 : 1.8, steps = Math.max(1, Math.ceil(dt / 0.012)), d = dt / steps;
    for (let i = 0; i < steps; i++) {
      for (const a of ["x", "z"] as const) {
        const q = p[a] + v[a] * d, nx = a === "x" ? q : p.x, nz = a === "z" ? q : p.z;
        const edge = this.sneaking && this.grounded && !this.blocked(nx, p.y - 0.2, nz, 0.1);
        if (this.blocked(nx, p.y, nz, tall) || edge || Math.hypot(nx, nz) > land.limit) v[a] = 0; else p[a] = q;
      }
      v.y = Math.max(-40, v.y - GRAVITY * d);
      const y = p.y + v.y * d;
      if (!this.blocked(p.x, y, p.z, tall)) { p.y = y; this.grounded = false; }
      else { if (v.y < 0) { p.y = Math.floor(y) + 1; this.grounded = true; } v.y = 0; }
    }
    this.still = moving || has("jump") || has("sneak") || this.drag?.moved ? 0 : this.still + dt;
  }

  private draw(dt: number) {
    const idle = calm.matches ? 0 : 1, land = this.land;
    this.t += dt * idle;
    if (land) {
      if (dt) this.walk(dt);
      if (land.rise.value < 9) land.rise.value += dt;
      land.drift(dt * idle);
    }
    this.aim(dt);
    if (this.body) this.pose(this.body, dt, idle);
    if (land) {
      // Cień idzie za postacią skokami o cały blok, żeby krawędzie nie migotały.
      const x = Math.round(this.pos.x), y = Math.round(this.pos.y), z = Math.round(this.pos.z);
      land.sun.target.position.set(x, y, z);
      land.sun.position.set(x + SUN[0], y + SUN[1], z + SUN[2]);
      land.dome.position.set(this.camera.position.x, 0, this.camera.position.z);
    }
    if (this.flakes) this.float(dt, idle);
    this.renderer.render(this.scene, this.camera);
  }

  /** Kamera z trzeciej osoby: podąża za postacią i nie wchodzi w bloki. */
  private aim(dt: number) {
    const { cam, size: { w, h } } = this, free = this.still < 6 ? 1 : 0;
    cam.roam = damp(cam.roam, free, free ? 5 : 1.6, dt);
    if (!free && !this.drag) cam.pitch = damp(cam.pitch, 0.1, 1.6, dt);
    const lag = calm.matches ? 60 : 14;
    cam.at.set(damp(cam.at.x, this.pos.x, lag, dt), damp(cam.at.y, this.pos.y, 9, dt), damp(cam.at.z, this.pos.z, lag, dt));
    const eye = cam.at.clone();
    eye.y += MathUtils.lerp(0.98, 1.3, cam.roam);
    const c = Math.cos(cam.pitch), dir = new Vector3(Math.sin(cam.yaw) * c, Math.sin(cam.pitch), Math.cos(cam.yaw) * c), want = MathUtils.lerp(7.6, 5.4, cam.roam) * cam.zoom;
    let far = want;
    if (this.land) for (let q = 0.5; q < want; q += 0.15) if (this.land.solid(eye.x + dir.x * q, eye.y + dir.y * q, eye.z + dir.z * q)) { far = Math.max(0.9, q - 0.35); break; }
    cam.far = far < cam.far ? far : damp(cam.far, far, 5, dt);
    this.camera.position.copy(eye).addScaledVector(dir, cam.far);
    this.camera.lookAt(eye);
    this.camera.fov = MathUtils.lerp(32, 55, cam.roam);
    // Postać stoi po prawej, a miejsce po lewej zostaje na tytuł i przycisk. Dół zajmują karty.
    this.camera.setViewOffset(w, h, (0.5 - (w < 820 ? 0.72 : 0.68)) * w, h * 0.1, w, h);
    this.camera.updateMatrixWorld();
  }

  private float(dt: number, idle: number) {
    const { mesh, kind, at } = this.flakes!, m = new Matrix4(), q = new Quaternion(), axis = new Vector3(1, 0.6, 0.2).normalize(), one = new Vector3(1, 1, 1), c = this.cam.at, v = new Vector3();
    const up = kind === "ember", glow = kind === "firefly", wrap = (x: number, n: number) => ((((x + n) % (2 * n)) + 2 * n) % (2 * n)) - n;
    at.forEach((f, i) => {
      if (glow) f.p.x += Math.sin(this.t * 0.6 + f.o) * dt * 0.25 * idle;
      else { f.p.y += dt * f.s * (up ? 0.5 : kind === "snow" ? -0.9 : -0.42) * idle; f.p.x += dt * (0.2 + Math.sin(this.t + f.o) * 0.3) * (kind === "dust" ? 2 : 1) * idle; }
      // Drobinki zostają w świecie, a te za daleko od postaci wracają z drugiej strony.
      v.set(c.x + wrap(f.p.x - c.x, 9), glow ? c.y + 0.5 + f.s * 0.8 + Math.sin(this.t * 0.8 + f.o * 3) * 0.3 : c.y + 2.5 + wrap(f.p.y - c.y, 3.5), c.z + wrap(f.p.z - c.z, 9));
      const near = v.distanceToSquared(this.camera.position) < 7 ? 0 : 1;
      q.setFromAxisAngle(axis, glow || kind === "snow" ? 0 : this.t * f.s * 1.6 + f.o);
      mesh.setMatrixAt(i, m.compose(v, q, one.setScalar(near * (glow ? Math.max(0, Math.sin(this.t * 1.4 + f.o * 5)) : 1))));
    });
    mesh.instanceMatrix.needsUpdate = true;
  }

  private pose(b: Body, dt: number, idle: number) {
    const r = this.canvas.getBoundingClientRect(), p = this.pos, L = this.look, flat = Math.hypot(this.speed.x, this.speed.z), posing = this.still > 2.5;
    const v = new Vector3(p.x, p.y + 27.5 * SCALE, p.z).project(this.camera), hx = r.left + ((v.x + 1) / 2) * this.size.w, hy = r.top + ((1 - v.y) / 2) * this.size.h, reach = this.size.h * 0.55;
    let face = L.body, yaw: number, pitch: number;
    if (posing) {
      const a = this.pointer.seen
        ? { yaw: Math.atan((this.pointer.x - hx) / reach) * 1.05, pitch: clamp(Math.atan((this.pointer.y - hy) / reach) * 0.85, -0.7, 0.75) }
        : { yaw: Math.sin(this.t * 0.45) * 0.45 * idle + 0.2, pitch: Math.sin(this.t * 0.3) * 0.08 * idle };
      yaw = this.cam.yaw + clamp(a.yaw, -1.25, 1.25);
      pitch = a.pitch;
      face = this.cam.yaw + clamp(a.yaw, -1.25, 1.25) * 0.38;
    } else {
      // Podczas spaceru głowa patrzy tam, gdzie kamera, a tułów tam, gdzie idziemy.
      yaw = this.cam.yaw + PI;
      pitch = clamp(this.cam.pitch * 0.8 - 0.05, -0.5, 0.8);
      if (this.held.size && flat > 0.3) { face = Math.atan2(this.speed.x, this.speed.z); if (Math.abs(turn(0, face - yaw)) > 1.7) yaw = face; }
      else if (Math.abs(turn(0, yaw - L.body)) > 1.2) yaw = this.hit < 0.3 ? yaw : L.body;
    }
    L.body = damp(L.body, turn(L.body, face), posing ? 3.5 : 11, dt);
    L.yaw = damp(L.yaw, turn(L.yaw, yaw), 10, dt);
    L.pitch = damp(L.pitch, pitch, 9, dt);
    b.root.rotation.y = L.body;
    const c = (this.crouch = damp(this.crouch, this.sneaking ? 1 : 0, 18, dt));
    this.pace = damp(this.pace, this.grounded ? Math.min(flat / WALK, 1.25) : 0.25, 12, dt);
    this.stride += flat * dt * 2.35;
    const air = this.grounded ? 0 : 1, swing = Math.sin(this.stride) * this.pace * (1 - c * 0.45);

    this.wave = Math.max(0, this.wave - dt);
    this.hit += dt;
    this.work = damp(this.work, this.working ? 1 : 0, 8, dt);
    const br = Math.sin(this.t * 1.9) * idle, up = Math.min(1, this.wave * 4) * Math.min(1, (1.7 - this.wave) * 6 + 0.01), k = Math.min(1, this.hit / 0.3);
    const punch = Math.sin(Math.sqrt(k) * PI), twist = k < 1 ? Math.sin(Math.sqrt(k) * 2 * PI) * 0.22 : 0;
    b.root.position.set(p.x, p.y - c * 1.6 * SCALE, p.z);
    b.torso.rotation.set(c * 0.42 + this.work * 0.08, twist, 0);
    b.head.rotation.set(L.pitch - c * 0.42, clamp(turn(0, L.yaw - L.body) - twist, -1.3, 1.3), 0, "YXZ");
    // Podczas przygotowywania gry postać kopie.
    const dig = Math.abs(Math.sin(this.t * 7)) * this.work;
    b.armL.rotation.set(swing * 0.85 - air * 0.35 + br * 0.03, 0, 0.05 + br * 0.025 + air * 0.25);
    b.armR.rotation.set((-swing * 0.85 - air * 0.35) * (1 - up) - br * 0.03 - this.work * 0.7 - dig * 0.9 - punch * 1.75, 0, -0.05 - br * 0.025 - air * 0.25 * (1 - up) - up * (2.55 + Math.sin(this.t * 13) * 0.28) + punch * 0.35);
    b.legR.rotation.set(swing * 1.05 + air * 0.3, 0, -0.015);
    b.legL.rotation.set(-swing * 1.05 - air * 0.3, 0, 0.015);
    b.legR.position.z = b.legL.position.z = -c;

    const tag = new Vector3(p.x, p.y + (35.5 - c * 4) * SCALE, p.z).project(this.camera);
    this.onTag(((tag.x + 1) / 2) * this.size.w, ((1 - tag.y) / 2) * this.size.h, tag.z < 1 && this.cam.far > 1.6);
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.frame = -1;
    this.off.forEach((f) => f());
    this.clear();
    this.body?.dispose();
    this.renderer.dispose();
  }
}
