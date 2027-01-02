import { Color, DoubleSide, InstancedMesh, MathUtils, Matrix4, type Mesh, MeshBasicMaterial, MeshLambertMaterial, PCFShadowMap, PerspectiveCamera, Plane, PlaneGeometry, Quaternion, Raycaster, Scene, Vector2, Vector3, WebGLRenderer } from "three";
import { Bits, Fox, Guest, shadeSkin, type Visitor } from "./actors";
import { BIOMES } from "./biomes";
import type { Light, Mood } from "./mood";
import { type Body, buildBody } from "./skin";
import { buildTerrain, SUN, type Terrain } from "./terrain";
import type { Textures } from "./textures";

const damp = MathUtils.damp, clamp = MathUtils.clamp, PI = Math.PI;
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const SCALE = 0.94 / 16, WALK = 4.3, RUN = 5.6, SNEAK = 1.3, GRAVITY = 30, JUMP = 8.7, HALF = 0.3;
/** Najkrótsza droga z kąta a do b. */
const turn = (a: number, b: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a));
const KEYS: Record<string, string> = { KeyW: "up", ArrowUp: "up", KeyS: "down", ArrowDown: "down", KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right", Space: "jump", ShiftLeft: "sneak", ShiftRight: "sneak" };
/** Góra, góra, dół, dół, lewo, prawo, lewo, prawo, B, A. */
const CODE = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "KeyB", "KeyA"];
const UP = new Vector3(0, 1, 0), NECK = 1.4, GOLD = new Color("#ffb347");
/** Miejsca dla znajomych, za postacią i po jej bokach. */
const SEATS = [[1.5, -3.4], [-1.9, -3.8], [3.2, -5.6], [-0.2, -6]];
export type Emote = "wave" | "clap" | "dance" | "sit";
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
  private drag: { x: number; y: number; moved: boolean; button: number; body: boolean } | null = null;
  /** Postać złapana myszą, jej wychylenie na „lince” i resztki po upadku. */
  private held3d = false;
  private hang = { a: 0, w: 0, lift: 0 };
  private peak = 0;
  private squash = 0;
  private daze = 0;
  /** Dokąd postać sama biegnie przy wejściu i ile jeszcze ma na to czasu. */
  private goal: { at: Vector3; left: number } | null = null;
  private intro = 0;
  private emoting: { kind: Emote; t: number } | null = null;
  private pokes = { n: 0, at: 0 };
  private duck = 0;
  private typed = 0;
  private gold = 0;
  private spin = 0;
  private box = { x0: 0, x1: 0, y0: 0, y1: 0 };
  private foxes: Fox[] = [];
  private visitors: Visitor[] = [];
  private guests: Guest[] = [];
  private shade: Guest | null = null;
  private stare = 0;
  private bits = new Bits();
  private base = { sun: new Color(), fog: new Color() };
  private opt: Pick<Mood, "arrive" | "foxes" | "lite"> = { arrive: "random", foxes: true, lite: false };
  private wave = 0;
  private drift = { x: 0, y: 0 };
  private work = 0;
  private size = { w: 1, h: 1 };
  private off: (() => void)[] = [];
  working = false;

  constructor(private canvas: HTMLCanvasElement, private onTag: (x: number, y: number, shown: boolean) => void, private onMove: () => void) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "low-power" });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.scene.add(this.bits.mesh);
    const on = <K extends keyof WindowEventMap>(k: K, f: (e: WindowEventMap[K]) => void) => { addEventListener(k, f); this.off.push(() => removeEventListener(k, f)); };
    on("pointermove", (e) => { this.pointer = { x: e.clientX, y: e.clientY, seen: true }; this.swivel(e); this.wake(); });
    on("focus", () => this.wake());
    on("blur", () => { this.pointer.seen = false; this.held.clear(); this.release(); });
    on("keydown", (e) => this.key(e));
    on("keyup", (e) => { const k = KEYS[e.code]; if (k) this.held.delete(k); });
    const own = <K extends keyof HTMLElementEventMap>(k: K, f: (e: HTMLElementEventMap[K]) => void) => { canvas.addEventListener(k, f); this.off.push(() => canvas.removeEventListener(k, f)); };
    own("pointerdown", (e) => { this.drag = { x: e.clientX, y: e.clientY, moved: false, button: e.button, body: e.button === 0 && this.over(e.clientX, e.clientY) }; canvas.setPointerCapture(e.pointerId); });
    own("pointerup", (e) => { const d = this.drag; if (d && !d.moved && d.button === 0) this.click(e.clientX, e.clientY, d.body); this.release(); });
    own("pointercancel", () => this.release());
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
    if (!e.repeat) this.cheat(e.code);
    const k = KEYS[e.code];
    // Spacja na przycisku wybranym klawiaturą ma go wcisnąć, a nie skakać.
    if (!k || (k === "jump" && on?.closest("button, a, [role=tab]"))) return;
    if (k !== "sneak") e.preventDefault();
    if (e.repeat) return;
    if (k === "up") { this.running = performance.now() - this.tapped < 280; this.tapped = performance.now(); }
    this.held.add(k);
    this.emoting = null;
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
    if (d.body) { if (!this.held3d) { this.held3d = true; this.goal = null; this.emoting = null; this.onMove(); } return; }
    d.x = e.clientX; d.y = e.clientY;
    this.cam.yaw -= dx * 0.0065;
    this.cam.pitch = clamp(this.cam.pitch + dy * 0.005, -0.25, 1.25);
    this.still = Math.min(this.still, 1);
    this.onMove();
  }

  /** Czy punkt ekranu leży na postaci. */
  private over(x: number, y: number) { const r = this.canvas.getBoundingClientRect(), b = this.box; x -= r.left; y -= r.top; return x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1; }
  private screen(p: Vector3) { const v = p.clone().project(this.camera); return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h, on: v.z < 1 }; }

  private click(x: number, y: number, body: boolean) {
    const r = this.canvas.getBoundingClientRect(), hit = (p: Vector3, h: number) => { const a = this.screen(p), b = this.screen(new Vector3(p.x, p.y + h, p.z)), s = Math.abs(a.y - b.y); return a.on && Math.abs(x - r.left - a.x) < s * 0.6 && Math.abs(y - r.top - (a.y + b.y) / 2) < s * 0.65; };
    if (!body) {
      const fox = this.foxes.find((f) => hit(f.pos, 0.75));
      if (fox) { fox.pet(); this.bits.hearts(new Vector3(fox.pos.x, fox.pos.y + 0.9, fox.pos.z)); this.onMove(); this.wake(); return; }
      const pal = this.guests.find((g) => hit(g.pos, 1.9));
      if (pal) { pal.wave = 1.6; this.emote("wave"); return; }
      this.swing();
      return;
    }
    // Trzy szybkie kliknięcia: machanie. Osiem: szybkie kucanie, jak na serwerze.
    const now = performance.now();
    this.pokes = { n: now - this.pokes.at < 500 ? this.pokes.n + 1 : 1, at: now };
    if (this.pokes.n === 3) this.emote("wave");
    else if (this.pokes.n === 8) { this.pokes.n = 0; this.wave = 0; this.duck = 1.3; }
    else if (this.pokes.n < 3) this.swing();
    this.wake();
  }

  /** Puszczona postać leci tam, gdzie ją rzucono. */
  private release() {
    this.drag = null;
    if (!this.held3d) return;
    this.held3d = false;
    this.grounded = false;
    this.peak = this.pos.y;
    this.speed.clampLength(0, 9);
  }

  emote(kind: Emote) {
    if (kind === "wave") { this.emoting = null; this.wave = 1.7; } else this.emoting = { kind, t: 0 };
    this.goal = null;
    this.still = Math.max(this.still, 2.6);
    this.wake();
  }

  /** Tajny kod: złota godzina i obrót. */
  private cheat(code: string) {
    this.typed = code === CODE[this.typed] ? this.typed + 1 : code === CODE[0] ? (this.typed === 2 ? 2 : 1) : 0;
    if (this.typed < CODE.length) return;
    this.typed = 0;
    this.gold = 6;
    this.spin = calm.matches ? 0 : 1;
    this.wake();
  }

  /** Lekki tryb: bez cieni i w niższej rozdzielczości. */
  setOptions(o: Pick<Mood, "arrive" | "foxes" | "lite">) {
    this.opt = { arrive: o.arrive, foxes: o.foxes, lite: o.lite };
    this.renderer.setPixelRatio(o.lite ? 0.75 : Math.min(devicePixelRatio, 2));
    if (this.land) this.land.sun.castShadow = !o.lite;
    this.breed();
    this.resize();
  }

  private breed() {
    const { land } = this, want = this.opt.foxes && land ? 2 : 0;
    while (this.foxes.length > want) this.foxes.pop()!.dispose();
    while (land && this.foxes.length < want) {
      const f = new Fox(land.biome === 2, this.foxes.length ? 0.72 : 0.9), n = this.foxes.length;
      f.place(land, this.pos.x + (n ? -1.3 : 1.25), this.pos.z + (n ? -0.6 : 1));
      this.foxes.push(f);
      this.scene.add(f.root);
    }
  }

  setGuests(v: Visitor[]) { this.visitors = v.slice(0, SEATS.length); this.seat(); this.wake(); }
  private seat() {
    this.guests.forEach((g) => g.dispose());
    this.guests = [];
    const { land } = this;
    if (!land) return;
    this.visitors.forEach((v, i) => { const [x, z] = SEATS[i]; this.guests.push(new Guest(v, this.scene, new Vector3(x + 0.5, land.ground(x + 0.5, z + 0.5), z + 0.5), Math.atan2(-x * 0.35, 7.6 - z))); });
  }

  /** Raz na jakiś czas ktoś stoi w oddali. Znika, gdy się zbliżysz albo za długo na niego patrzysz. */
  private haunt() {
    this.shade?.dispose();
    this.shade = null;
    this.stare = 0;
    const { land } = this;
    if (!land || (Math.random() > 0.04 && !localStorage.getItem("cien"))) return;
    for (let i = 0; i < 40; i++) {
      const a = PI + (Math.random() - 0.5) * 0.5, d = 17 + Math.random() * 8, x = Math.round(Math.sin(a) * d) + 0.5, z = Math.round(Math.cos(a) * d) + 0.5, y = land.ground(x, z);
      let clear = !land.solid(x, y + 0.5, z);
      for (let q = 0.04; q < 0.96 && clear; q += 0.03) if (land.solid(x * q, MathUtils.lerp(land.ground(0, 0) + 1.5, y + 1.4, q), z * q)) clear = false;
      if (!clear) continue;
      this.shade = new Guest({ name: "", skin: shadeSkin(), slim: false, hat: "none" }, this.scene, new Vector3(x, y, z), Math.atan2(-x, -z), true);
      this.shade.wave = 0;
      return;
    }
  }

  /** Wejście: bieg z boku albo skok z nieba. */
  private arrive(land: Terrain) {
    this.goal = null;
    const how = calm.matches ? "none" : this.opt.arrive === "random" ? (Math.random() < 0.6 ? "run" : "drop") : this.opt.arrive;
    this.intro = calm.matches ? 0 : 1;
    if (how === "none") return;
    if (how === "run") for (const [x, z] of [[8, -4], [8, -1], [7, -7], [3, -9], [9, 2], [-3, -10]]) {
      let clear = true, last = land.ground(x, z);
      for (let q = 0; q <= 1 && clear; q += 0.03) { const a = x + (0.5 - x) * q, c = z + (0.5 - z) * q, g = land.ground(a, c); if (Math.abs(g - last) > 1 || land.solid(a + 0.3, g + 0.5, c) || land.solid(a - 0.3, g + 0.5, c) || land.solid(a, g + 2.5, c)) clear = false; last = g; }
      if (!clear) continue;
      this.goal = { at: this.pos.clone(), left: 4.5 };
      this.pos.set(x, land.ground(x, z), z);
      this.look.body = Math.atan2(-x, -z);
      return;
    }
    this.pos.y += 15;
    this.peak = this.pos.y;
    this.grounded = false;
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

  setWorld(seed: string, light: Light, tex: Textures, fresh = true, grow = true) {
    this.clear();
    const night = light === "night", land = (this.land = buildTerrain(seed, light, tex)), b = BIOMES[land.biome];
    this.base.sun.copy(land.sun.color);
    this.base.fog.copy(land.fog.color);
    this.scene.fog = land.fog;
    this.scene.add(land.group);
    const { sun } = land;
    sun.castShadow = !this.opt.lite;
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
      land.rise.value = calm.matches || !grow ? 9 : 0;
      this.hang = { a: 0, w: 0, lift: 0 };
      this.arrive(land);
      this.haunt();
    }
    this.breed();
    this.seat();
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
    this.foxes.forEach((f) => f.dispose());
    this.foxes = [];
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
    if (moving || this.held.size) this.goal = null;
    this.sneaking = has("sneak") || (this.sneaking && this.blocked(p.x, p.y, p.z, 1.8));
    if (f <= 0 || this.sneaking) this.running = false;
    const pace = this.sneaking ? SNEAK : this.running ? RUN : WALK, sin = Math.sin(this.cam.yaw), cos = Math.cos(this.cam.yaw), n = Math.hypot(f, s) || 1;
    // Przód to kierunek, w który patrzy kamera.
    const go = this.goal, gx = go ? go.at.x - p.x : 0, gz = go ? go.at.z - p.z : 0, gd = Math.hypot(gx, gz) || 1;
    if (go && ((go.left -= dt) < 0 || gd < 0.25)) this.goal = null;
    const wx = go ? (gx / gd) * RUN : ((-sin * f + cos * s) / n) * pace * +moving, wz = go ? (gz / gd) * RUN : ((-cos * f - sin * s) / n) * pace * +moving, grip = this.grounded ? 14 : 4;
    v.x = damp(v.x, wx, grip, dt);
    v.z = damp(v.z, wz, grip, dt);
    if (go && this.grounded && this.blocked(p.x + (gx / gd) * 0.5, p.y, p.z + (gz / gd) * 0.5, 0.9)) { v.y = JUMP; this.grounded = false; }
    if (has("jump") && this.grounded) { v.y = JUMP; this.grounded = false; }
    const air = !this.grounded;
    if (air) this.peak = Math.max(this.peak, p.y); else this.peak = p.y;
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
    if (air && this.grounded) this.land3d(this.peak - p.y);
    this.still = moving || has("jump") || has("sneak") || (this.drag?.moved && !this.held3d) ? 0 : this.still + dt;
  }

  /** Lądowanie z wysoka: przysiad, kurz, a z bardzo wysoka zawrót głowy. */
  private land3d(fall: number) {
    if (fall < 1.7) return;
    this.squash = 0.28;
    this.bits.puff(new Vector3(this.pos.x, this.pos.y + 0.1, this.pos.z), BIOMES[this.land!.biome][3], Math.min(20, 5 + Math.round(fall * 1.5)));
    if (fall > 3.2) this.daze = 1.4;
  }

  /** Postać wisi na kursorze jak na lince i kołysze się, gdy nią machasz. */
  private carry(dt: number) {
    const p = this.pos, land = this.land!, r = this.canvas.getBoundingClientRect(), { at } = this.cam, ray = new Raycaster(), hit = new Vector3();
    const toCam = new Vector3().subVectors(this.camera.position, p).setY(0).normalize();
    ray.setFromCamera(new Vector2(((this.pointer.x - r.left) / this.size.w) * 2 - 1, 1 - ((this.pointer.y - r.top) / this.size.h) * 2), this.camera);
    if (!ray.ray.intersectPlane(new Plane().setFromNormalAndCoplanarPoint(toCam, p), hit)) return;
    const dx = hit.x - at.x, dz = hit.z - at.z, d = Math.hypot(dx, dz), far = Math.min(1, 5 / (d || 1));
    hit.set(at.x + dx * far, 0, at.z + dz * far).y = clamp(ray.ray.at(ray.ray.origin.distanceTo(hit.clone().setY(p.y + NECK)), new Vector3()).y - NECK, at.y - 2, at.y + 3);
    if (Math.hypot(hit.x, hit.z) > land.limit) { hit.x = p.x; hit.z = p.z; }
    const old = p.clone(), v0 = this.speed.clone(), right = new Vector3(toCam.z, 0, -toCam.x);
    p.set(damp(p.x, hit.x, 16, dt), damp(p.y, hit.y, 16, dt), damp(p.z, hit.z, 16, dt));
    for (let i = 0; i < 40 && this.blocked(p.x, p.y, p.z, 1.8); i++) p.y += 0.1;
    this.speed.subVectors(p, old).divideScalar(dt);
    const push = clamp(this.speed.clone().sub(v0).dot(right) / dt, -160, 160), h = this.hang, L = 0.85, n = 4;
    for (let i = 0; i < n; i++) { h.w += ((-GRAVITY * Math.sin(h.a) - push * Math.cos(h.a)) / L) * (dt / n); h.w *= Math.exp((-1.6 * dt) / n); h.a += h.w * (dt / n); if (Math.abs(h.a) > 1.25) { h.a = Math.sign(h.a) * 1.25; h.w *= -0.3; } }
    if (calm.matches) h.a *= 0.3;
    this.grounded = false;
    this.peak = p.y;
  }

  private cast(dt: number, idle: number) {
    const { land } = this;
    if (!land) return;
    if (idle) for (const f of this.foxes) f.update(dt, land, this.pos, this.cam.yaw, Math.hypot(this.speed.x, this.speed.z) > 1 && !this.held3d);
    else for (const f of this.foxes) f.update(0, land, this.pos, 0, false);
    const aim = (p: Vector3) => { const s = this.screen(new Vector3(p.x, p.y + 1.6, p.z)), r = this.canvas.getBoundingClientRect(); return this.pointer.seen ? clamp((this.pointer.x - r.left - s.x) / (this.size.h * 0.7), -1, 1) : 0; };
    for (const g of this.guests) g.update(dt * idle, aim(g.pos));
    if (this.shade) {
      const s = this.screen(new Vector3(this.shade.pos.x, this.shade.pos.y + 1, this.shade.pos.z)), r = this.canvas.getBoundingClientRect(), seen = this.pointer.seen && Math.hypot(this.pointer.x - r.left - s.x, this.pointer.y - r.top - s.y) < 46;
      this.stare = seen ? this.stare + dt : 0;
      this.shade.turn(Math.atan2(this.camera.position.x - this.shade.pos.x, this.camera.position.z - this.shade.pos.z));
      if (this.stare > 0.45 || this.shade.pos.distanceTo(this.pos) < 11) { this.bits.puff(this.shade.pos.clone().setY(this.shade.pos.y + 1), "#1a1c24", 14); this.shade.dispose(); this.shade = null; }
    }
    this.bits.update(dt, this.camera);
    if (this.gold > 0) {
      this.gold = Math.max(0, this.gold - dt);
      const k = Math.min(1, (6 - this.gold) / 1.2, this.gold / 1.2);
      land.sun.color.copy(this.base.sun).lerp(GOLD, k * 0.85);
      land.fog.color.copy(this.base.fog).lerp(GOLD, k * 0.55);
      ((land.dome.children[0] as Mesh).material as MeshBasicMaterial).color.set("#ffffff").lerp(GOLD, k * 0.8);
    }
  }

  private draw(dt: number) {
    const idle = calm.matches ? 0 : 1, land = this.land;
    this.t += dt * idle;
    if (land) {
      if (dt && this.held3d) this.carry(dt); else if (dt) this.walk(dt);
      if (land.rise.value < 9) land.rise.value += dt;
      land.drift(dt * idle);
    }
    this.aim(dt);
    if (this.body) this.pose(this.body, dt, idle);
    this.cast(dt, idle);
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
    this.intro = Math.max(0, this.intro - dt / 2.6);
    // W biegu na miejsce i w ręku gracza postać porusza się przed nieruchomą kamerą.
    if (!this.held3d && !this.goal && !(this.intro > 0 && !this.grounded)) cam.at.set(damp(cam.at.x, this.pos.x, lag, dt), damp(cam.at.y, this.pos.y, 9, dt), damp(cam.at.z, this.pos.z, lag, dt));
    const eye = cam.at.clone();
    eye.y += MathUtils.lerp(0.98, 1.3, cam.roam);
    // Najazd na początku, a potem lekkie kołysanie i ruch za kursorem.
    const e = this.intro ** 3, rest = (1 - cam.roam) * (calm.matches ? 0 : 1), px = this.pointer.seen ? this.pointer.x / w - 0.5 : 0, py = this.pointer.seen ? this.pointer.y / h - 0.5 : 0;
    this.drift.x = damp(this.drift.x, px, 3, dt);
    this.drift.y = damp(this.drift.y, py, 3, dt);
    const yaw = cam.yaw + e * 0.5 + (Math.sin(this.t * 0.17) * 0.02 - this.drift.x * 0.07) * rest, pitch = cam.pitch + e * 0.3 + (Math.sin(this.t * 0.23 + 2) * 0.008 + this.drift.y * 0.035) * rest;
    const c = Math.cos(pitch), dir = new Vector3(Math.sin(yaw) * c, Math.sin(pitch), Math.cos(yaw) * c), want = MathUtils.lerp(7.6, 5.4, cam.roam) * cam.zoom + e * 4;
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
    const r = this.canvas.getBoundingClientRect(), p = this.pos, L = this.look, flat = Math.hypot(this.speed.x, this.speed.z), posing = this.still > 2.5 && !this.goal;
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
      if ((this.held.size || this.goal) && flat > 0.3) { face = Math.atan2(this.speed.x, this.speed.z); if (Math.abs(turn(0, face - yaw)) > 1.7) yaw = face; }
      else if (Math.abs(turn(0, yaw - L.body)) > 1.2) yaw = this.hit < 0.3 ? yaw : L.body;
    }
    L.body = damp(L.body, turn(L.body, face), posing ? 3.5 : 11, dt);
    L.yaw = damp(L.yaw, turn(L.yaw, yaw), 10, dt);
    L.pitch = damp(L.pitch, pitch, 9, dt);
    this.squash = Math.max(0, this.squash - dt);
    this.daze = Math.max(0, this.daze - dt);
    this.duck = Math.max(0, this.duck - dt);
    this.spin = Math.max(0, this.spin - dt);
    const em = this.emoting, e = em ? Math.min(1, em.t * 5) : 0, hang = this.hang;
    if (em) { em.t += dt; if (em.kind !== "sit" && em.t > (em.kind === "dance" ? 6 : 2.4)) this.emoting = null; }
    hang.lift = damp(hang.lift, this.held3d ? 1 : 0, this.held3d ? 14 : 9, dt);
    if (!this.held3d) { hang.a = damp(hang.a, 0, 9, dt); hang.w = 0; }
    const ducked = this.sneaking || this.squash > 0 || (this.duck > 0 && Math.floor(this.duck / 0.16) % 2 === 0);
    const c = (this.crouch = damp(this.crouch, ducked ? 1 : 0, 22, dt));
    this.pace = damp(this.pace, this.grounded ? Math.min(flat / WALK, 1.25) : 0.25, 12, dt);
    this.stride += flat * dt * 2.35;
    const air = this.grounded ? 0 : 1, swing = Math.sin(this.stride) * this.pace * (1 - c * 0.45);

    this.wave = Math.max(0, this.wave - dt);
    this.hit += dt;
    this.work = damp(this.work, this.working ? 1 : 0, 8, dt);
    const br = Math.sin(this.t * 1.9) * idle, up = Math.min(1, this.wave * 4) * Math.min(1, (1.7 - this.wave) * 6 + 0.01), k = Math.min(1, this.hit / 0.3);
    const punch = Math.sin(Math.sqrt(k) * PI), twist = k < 1 ? Math.sin(Math.sqrt(k) * 2 * PI) * 0.22 : 0;
    // Obrót tułowia i wychylenie wokół karku, za który trzyma kursor.
    const tip = new Quaternion().setFromAxisAngle(new Vector3().subVectors(this.camera.position, p).setY(0).normalize(), hang.a), s = this.spin;
    b.root.quaternion.setFromAxisAngle(UP, L.body + (s > 0 ? (1 - s) * (1 - s) * (1 + 2 * s) * 2 * PI : 0)).premultiply(tip);
    b.root.position.copy(new Vector3(0, -NECK - c * 1.6 * SCALE, 0).applyQuaternion(tip)).add(p).y += NECK;
    b.torso.rotation.set(c * 0.42 + this.work * 0.08, twist, 0);
    b.head.rotation.set(L.pitch - c * 0.42, clamp(turn(0, L.yaw - L.body) - twist, -1.3, 1.3), 0, "YXZ");
    // Podczas przygotowywania gry postać kopie.
    const dig = Math.abs(Math.sin(this.t * 7)) * this.work;
    b.armL.rotation.set(swing * 0.85 - air * 0.35 + br * 0.03, 0, 0.05 + br * 0.025 + air * 0.25);
    b.armR.rotation.set((-swing * 0.85 - air * 0.35) * (1 - up) - br * 0.03 - this.work * 0.7 - dig * 0.9 - punch * 1.75, 0, -0.05 - br * 0.025 - air * 0.25 * (1 - up) - up * (2.55 + Math.sin(this.t * 13) * 0.28) + punch * 0.35);
    b.legR.rotation.set(swing * 1.05 + air * 0.3, 0, -0.015);
    b.legL.rotation.set(-swing * 1.05 - air * 0.3, 0, 0.015);
    b.legR.position.z = b.legL.position.z = -c;
    if (this.daze > 0) { const d = Math.min(1, this.daze * 2); b.head.rotation.z = Math.sin(this.t * 9) * 0.28 * d; b.head.rotation.x += 0.15 * d; }
    if (em) this.act(b, em.kind, em.t, e);
    if (hang.lift > 0.01) {
      // Macha rękami i nogami, dopóki ktoś trzyma go w powietrzu.
      const k2 = hang.lift, t = this.t, mix = (a: number, z: number) => MathUtils.lerp(a, z, k2);
      b.armR.rotation.set(mix(b.armR.rotation.x, -0.45 + Math.sin(t * 14) * 0.5), 0, mix(b.armR.rotation.z, -1.05 - Math.sin(t * 10) * 0.3));
      b.armL.rotation.set(mix(b.armL.rotation.x, -0.45 - Math.sin(t * 14) * 0.5), 0, mix(b.armL.rotation.z, 1.05 + Math.sin(t * 10) * 0.3));
      b.legR.rotation.x = mix(b.legR.rotation.x, Math.sin(t * 17) * 0.55);
      b.legL.rotation.x = mix(b.legL.rotation.x, -Math.sin(t * 17) * 0.55);
    }
    // Obszar postaci na ekranie, do klikania i łapania.
    const foot = this.screen(p), top = this.screen(new Vector3(p.x, p.y + 1.95, p.z)), wide = Math.abs(foot.y - top.y) * 0.24;
    this.box = { x0: Math.min(foot.x, top.x) - wide, x1: Math.max(foot.x, top.x) + wide, y0: Math.min(foot.y, top.y), y1: Math.max(foot.y, top.y) };
    if (!this.drag) this.canvas.style.cursor = this.pointer.seen && this.over(this.pointer.x, this.pointer.y) ? "pointer" : "";

    const tag = new Vector3(p.x, p.y + (35.5 - c * 4) * SCALE, p.z).project(this.camera);
    this.onTag(((tag.x + 1) / 2) * this.size.w, ((1 - tag.y) / 2) * this.size.h, tag.z < 1 && this.cam.far > 1.6);
  }

  private act(b: Body, kind: Emote, t: number, e: number) {
    const mix = (a: number, z: number) => MathUtils.lerp(a, z, e);
    if (kind === "clap") {
      const k = Math.abs(Math.sin(t * 9)) * 0.32;
      b.armR.rotation.set(mix(b.armR.rotation.x, -1.35), mix(0, -0.55 + k), 0);
      b.armL.rotation.set(mix(b.armL.rotation.x, -1.35), mix(0, 0.55 - k), 0);
    } else if (kind === "dance") {
      const s = Math.sin(t * 7), h = Math.abs(Math.sin(t * 7));
      b.root.position.y += h * 0.09 * e;
      b.torso.rotation.set(0, s * 0.25 * e, s * 0.1 * e);
      b.head.rotation.z = -s * 0.16 * e;
      b.armR.rotation.set(mix(0, -1.5 - s * 0.8), 0, mix(0, -0.35));
      b.armL.rotation.set(mix(0, -1.5 + s * 0.8), 0, mix(0, 0.35));
      b.legR.rotation.set(s * 0.4 * e, 0, -0.06);
      b.legL.rotation.set(-s * 0.4 * e, 0, 0.06);
    } else if (kind === "sit") {
      b.root.position.y -= 10 * SCALE * e;
      b.legR.rotation.set(-1.45 * e, 0.22 * e, 0);
      b.legL.rotation.set(-1.45 * e, -0.22 * e, 0);
      b.armR.rotation.set(mix(b.armR.rotation.x, 0.35), 0, mix(0, -0.22));
      b.armL.rotation.set(mix(b.armL.rotation.x, 0.35), 0, mix(0, 0.22));
    }
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.frame = -1;
    this.off.forEach((f) => f());
    this.clear();
    this.guests.forEach((g) => g.dispose());
    this.shade?.dispose();
    this.bits.dispose();
    this.body?.dispose();
    this.renderer.dispose();
  }
}
