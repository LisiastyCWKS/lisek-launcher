import { BoxGeometry, CanvasTexture, Color, Group, InstancedMesh, MathUtils, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, type PerspectiveCamera, Quaternion, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from "three";
import { buildHat, dropHat } from "./hats";
import { type Body, buildBody } from "./skin";
import type { Terrain } from "./terrain";

const damp = MathUtils.damp, PI = Math.PI, SCALE = 0.94 / 16;
const near = (a: number, b: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a));
type Part = [color: string, x: number, y: number, z: number, w: number, h: number, d: number];

/** Lisek z kilku klocków. Chodzi za graczem, siada i cieszy się z głaskania. */
export class Fox {
  root = new Group();
  private body = new Group();
  private head = new Group();
  private tail = new Group();
  private legs: Group[] = [];
  private geo = new BoxGeometry(1, 1, 1);
  private mats = new Map<string, MeshLambertMaterial>();
  private yaw = Math.random() * 6;
  private goal: Vector3 | null = null;
  private wait = 1 + Math.random() * 2;
  private sit = 0;
  private sitting = true;
  private stride = 0;
  private lift = 0;
  private up = 0;
  private t = Math.random() * 9;
  pos = new Vector3();

  constructor(snowy: boolean, size: number) {
    const fur = snowy ? "#eef1f4" : "#dd7429", dark = snowy ? "#8b95a1" : "#3b2a25", white = "#fbf1e4";
    this.fill(this.body, [[fur, 0, 0, 0, 5, 5, 10], [white, 0, -2.3, 1, 4, 1, 7]]);
    this.fill(this.head, [[fur, 0, 1, 2, 7, 6, 5], [white, 0, -0.8, 5.5, 3, 2, 3], [white, -2.6, -0.6, 3, 2, 2.6, 3.2], [white, 2.6, -0.6, 3, 2, 2.6, 3.2], [dark, 0, -0.1, 7.1, 1, 0.8, 0.4], [dark, -2.2, 1.3, 4.6, 1, 1, 0.3], [dark, 2.2, 1.3, 4.6, 1, 1, 0.3], [fur, -2.4, 4.8, 1.6, 2, 2, 1], [fur, 2.4, 4.8, 1.6, 2, 2, 1], [dark, -2.4, 6, 1.6, 1.2, 0.8, 1], [dark, 2.4, 6, 1.6, 1.2, 0.8, 1]]);
    this.fill(this.tail, [[fur, 0, 0, -4, 3.6, 3.6, 7], [white, 0, 0, -8.5, 3, 3, 2.4]]);
    this.head.position.set(0, 2.2, 5);
    this.tail.position.set(0, 1, -5);
    this.body.add(this.head, this.tail);
    for (const [x, z] of [[-1.6, 3.6], [1.6, 3.6], [-1.6, -3.6], [1.6, -3.6]]) {
      const leg = new Group();
      this.fill(leg, [[dark, 0, -2.5, 0, 1.6, 5, 1.6]]);
      leg.position.set(x, -2, z);
      this.legs.push(leg);
      this.body.add(leg);
    }
    this.root.add(this.body);
    this.root.scale.setScalar(size * SCALE);
  }
  private fill(g: Group, parts: Part[]) {
    for (const [c, x, y, z, w, h, d] of parts) {
      let m = this.mats.get(c);
      if (!m) this.mats.set(c, (m = new MeshLambertMaterial({ color: c })));
      const b = new Mesh(this.geo, m);
      b.position.set(x, y, z);
      b.scale.set(w, h, d);
      b.castShadow = b.receiveShadow = true;
      g.add(b);
    }
  }

  place(land: Terrain, x: number, z: number) { this.pos.set(x, land.ground(x, z), z); }
  /** Głaskanie: podskok, a potem siad przodem do gracza. */
  pet() { this.up = 4.2; this.lift = Math.max(this.lift, 0.01); this.goal = null; this.sitting = true; this.wait = 3; }

  private free(land: Terrain, x: number, z: number, y: number) {
    const g = land.ground(x, z);
    return Math.abs(g - y) <= 1 && !land.solid(x, g + 0.3, z) && Math.hypot(x, z) < land.limit;
  }

  update(dt: number, land: Terrain, lead: Vector3, yaw: number, moving: boolean) {
    const p = this.pos, far = Math.hypot(lead.x - p.x, lead.z - p.z), stray = far > 5.5;
    // Zgubiony lisek wraca do gracza, a zupełnie zgubiony pojawia się za jego plecami.
    if (far > 15) this.place(land, lead.x + Math.sin(yaw + PI) * 3, lead.z + Math.cos(yaw + PI) * 3);
    this.wait -= dt;
    if (this.wait <= 0 || (stray && this.sitting)) {
      this.goal = null;
      this.sitting = !stray && !moving && Math.random() < 0.45;
      this.wait = this.sitting ? 2 + Math.random() * 4 : 2.5;
      if (!this.sitting) for (let i = 0; i < 12 && !this.goal; i++) {
        // Zwykle wybiera miejsce przy graczu, po tej stronie, którą widać.
        const back = Math.random() < 0.5, a = yaw + (Math.random() - 0.35) * 2.6 + (back ? PI : 0), d = 1.2 + Math.random() * (back ? 2.3 : 0.7), x = lead.x + Math.sin(a) * d, z = lead.z + Math.cos(a) * d;
        if (!land.solid(x, land.ground(x, z) + 0.3, z)) this.goal = new Vector3(x, 0, z);
      }
    }
    let pace = 0;
    if (this.goal) {
      const dx = this.goal.x - p.x, dz = this.goal.z - p.z, d = Math.hypot(dx, dz), v = stray || moving ? 4.9 : 1.7;
      if (d < 0.15) { this.goal = null; this.wait = Math.min(this.wait, 0.4 + Math.random()); }
      else {
        const x = p.x + (dx / d) * v * dt, z = p.z + (dz / d) * v * dt, ahead = 0.35;
        if (this.free(land, x + (dx / d) * ahead, z + (dz / d) * ahead, land.ground(p.x, p.z))) { p.x = x; p.z = z; pace = v; } else { this.goal = null; this.wait = 0.1; }
        this.yaw = damp(this.yaw, near(this.yaw, Math.atan2(dx, dz)), 9, dt);
      }
    } else if (this.sitting) this.yaw = damp(this.yaw, near(this.yaw, yaw + Math.sin(this.t * 0.2) * 0.5), 2.5, dt);
    const g = land.ground(p.x, p.z);
    if (g > p.y + 0.3 && this.lift === 0) this.up = 5.4;
    p.y = damp(p.y, g, 13, dt);
    if (this.up || this.lift > 0) { this.lift += this.up * dt; this.up -= 26 * dt; if (this.lift <= 0) { this.lift = 0; this.up = 0; } }
    this.t += dt;
    this.stride += pace * dt * 7;
    this.pose(dt, pace, lead);
  }

  private pose(dt: number, pace: number, lead: Vector3) {
    const s = (this.sit = damp(this.sit, this.sitting ? 1 : 0, 8, dt)), amp = Math.min(1, pace / 2) * 0.75, p = this.pos;
    this.root.position.set(p.x, p.y + this.lift, p.z);
    this.root.rotation.y = this.yaw;
    this.body.position.y = 7 - s * 0.9 + Math.abs(Math.sin(this.stride)) * amp * 0.9;
    this.body.rotation.x = -s * 0.62;
    // W siadzie przednie łapy stoją prosto, a tylne są podwinięte.
    this.legs.forEach((l, i) => { const back = i > 1; l.rotation.x = Math.sin(this.stride + (i === 0 || i === 3 ? 0 : PI)) * amp + s * (back ? -0.9 : 0.62); });
    const look = MathUtils.clamp(Math.atan2(Math.sin(Math.atan2(lead.x - p.x, lead.z - p.z) - this.yaw), Math.cos(Math.atan2(lead.x - p.x, lead.z - p.z) - this.yaw)), -0.8, 0.8);
    this.head.rotation.y = damp(this.head.rotation.y, this.sitting ? look * 0.6 : 0, 4, dt);
    this.head.rotation.x = s * 0.55 + Math.sin(this.t * 1.7) * 0.04;
    this.tail.rotation.set(s * 0.75 - 0.25 - amp * 0.2, Math.sin(this.t * (this.up ? 12 : 2.2)) * (0.25 + s * 0.25), 0);
  }
  dispose() { this.root.removeFromParent(); this.geo.dispose(); this.mats.forEach((m) => m.dispose()); }
}

export interface Visitor { name: string; skin: HTMLCanvasElement; slim: boolean; hat: string }

/** Nick nad głową, narysowany na płótnie. */
function label(text: string) {
  const c = document.createElement("canvas"), g = c.getContext("2d")!, font = '600 34px "Onest Variable", system-ui, sans-serif';
  g.font = font;
  c.width = Math.ceil(g.measureText(text).width) + 32;
  c.height = 54;
  g.fillStyle = "rgba(11,20,43,.6)";
  g.fillRect(0, 0, c.width, c.height);
  g.font = font;
  g.fillStyle = "#fff";
  g.textBaseline = "middle";
  g.fillText(text, 16, 28);
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  const s = new Sprite(new SpriteMaterial({ map, depthWrite: false, fog: false }));
  s.scale.set(c.width * 0.0042, c.height * 0.0042, 1);
  return s;
}

/** Znajomy, który stoi obok. Rozgląda się, patrzy na kursor i macha po kliknięciu. */
export class Guest {
  private body: Body;
  private tag: Sprite | null;
  private hat: Group | null;
  private t = Math.random() * 20;
  private look = 0;
  wave = 1.6;
  constructor(v: Visitor, private scene: { add: (o: Group | Sprite) => unknown }, public pos: Vector3, private yaw: number, glow = false) {
    this.body = buildBody(v.skin, v.slim);
    this.body.root.scale.setScalar(SCALE);
    this.body.root.position.copy(pos);
    this.hat = buildHat(v.hat);
    if (this.hat) this.body.head.add(this.hat);
    this.tag = glow ? null : label(v.name);
    this.tag?.position.set(pos.x, pos.y + 2.25, pos.z);
    this.scene.add(this.body.root);
    if (this.tag) this.scene.add(this.tag);
  }
  turn(yaw: number) { this.yaw = yaw; }
  update(dt: number, glance: number) {
    const b = this.body, br = Math.sin((this.t += dt) * 1.8);
    this.wave = Math.max(0, this.wave - dt);
    // Raz patrzy na kursor, a raz przed siebie.
    this.look = damp(this.look, Math.sin(this.t * 0.35) > -0.2 ? glance : Math.sin(this.t * 0.5) * 0.5, 4, dt);
    const up = Math.min(1, this.wave * 4) * Math.min(1, (1.6 - this.wave) * 6 + 0.01);
    b.root.rotation.y = this.yaw + this.look * 0.25;
    b.head.rotation.set(br * 0.03, this.look * 0.75, 0);
    b.armL.rotation.set(br * 0.04, 0, 0.06 + br * 0.02);
    b.armR.rotation.set(-br * 0.04 * (1 - up), 0, -0.06 - br * 0.02 - up * (2.5 + Math.sin(this.t * 13) * 0.28));
  }
  dispose() { if (this.hat) dropHat(this.hat); this.body.root.removeFromParent(); this.body.dispose(); if (this.tag) { this.tag.removeFromParent(); this.tag.material.map?.dispose(); this.tag.material.dispose(); } }
}

/** Ciemna postać z białymi oczami, którą czasem widać w oddali. Skin rysuje kod. */
export function shadeSkin() {
  const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true })!;
  c.width = c.height = 64;
  g.fillStyle = "#15171d";
  for (const [x, y, w, h] of [[0, 0, 32, 16], [0, 16, 56, 16], [16, 48, 32, 16]]) g.fillRect(x, y, w, h);
  g.fillStyle = "#ffffff";
  g.fillRect(9, 11, 2, 1);
  g.fillRect(13, 11, 2, 1);
  return c;
}

/** Krótkie drobinki: kurz spod nóg i serduszka. */
export class Bits {
  private list: { p: Vector3; v: Vector3; life: number; size: number; c: Color; heart: boolean }[] = [];
  mesh: InstancedMesh;
  constructor() {
    this.mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial(), 160);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }
  puff(at: Vector3, color: string, n: number) {
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.3, s = 0.8 + Math.random() * 1.7; this.list.push({ p: at.clone(), v: new Vector3(Math.cos(a) * s, 1 + Math.random() * 1.8, Math.sin(a) * s), life: 0.5 + Math.random() * 0.3, size: 0.05 + Math.random() * 0.05, c: new Color(color).multiplyScalar(0.8 + Math.random() * 0.4), heart: false }); }
    this.list = this.list.slice(-20);
  }
  hearts(at: Vector3) { for (let i = 0; i < 4; i++) this.list.push({ p: at.clone().add(new Vector3((Math.random() - 0.5) * 0.7, Math.random() * 0.3, (Math.random() - 0.5) * 0.3)), v: new Vector3(0, 0.55 + Math.random() * 0.3, 0), life: 0.9 + Math.random() * 0.4, size: 0.028, c: new Color("#ff4d5e"), heart: true }); this.list = this.list.slice(-20); }
  update(dt: number, camera: PerspectiveCamera) {
    const m = new Matrix4(), q = camera.quaternion, flat = new Quaternion(), s = new Vector3(), o = new Vector3();
    let n = 0;
    const put = (p: Vector3, size: number, c: Color, r: Quaternion) => { if (n >= 160) return; this.mesh.setMatrixAt(n, m.compose(p, r, s.setScalar(size))); this.mesh.setColorAt(n++, c); };
    this.list = this.list.filter((b) => (b.life -= dt) > 0);
    for (const b of this.list) {
      if (!b.heart) b.v.y -= 9 * dt;
      b.p.addScaledVector(b.v, dt);
      if (!b.heart) { put(b.p, b.size * Math.min(1, b.life * 4), b.c, flat); continue; }
      // Serce z ośmiu pikseli zwróconych do kamery.
      for (const [x, y] of [[-1, 1], [1, 1], [-2, 0.2], [0, 0.2], [2, 0.2], [-1, -0.8], [1, -0.8], [0, -1.8]]) put(o.set(x * b.size * 0.75, y * b.size, 0).applyQuaternion(q).add(b.p), b.size * 1.15, b.c, q);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as MeshBasicMaterial).dispose(); this.mesh.dispose(); }
}
