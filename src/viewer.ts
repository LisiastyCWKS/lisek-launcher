import { BoxGeometry, DirectionalLight, Group, HemisphereLight, Mesh, MeshLambertMaterial, PerspectiveCamera, Scene, WebGLRenderer } from "three";
import { type Body, buildBody } from "./skin";

type B = [x: number, y: number, z: number, w: number, h: number, d: number];
const ring = (y: number, r: number, h: number, t = 1): B[] => [[-r, y, -r, 2 * r, h, t], [-r, y, r - t, 2 * r, h, t], [-r, y, -r + t, t, h, 2 * r - 2 * t], [r - t, y, -r + t, t, h, 2 * r - 2 * t]];
/** Te same klocki co w modzie Lisek HUD (HatLayer.java), z osią Y w górę. */
const HATS: Record<string, { color: string; boxes: B[]; glow?: boolean }> = {
  fox_ears: { color: "#e8772e", boxes: [[-4.5, 8, 0, 3, 3, 1], [1.5, 8, 0, 3, 3, 1]] },
  crown: { color: "#f7c842", boxes: [...ring(8, 4.5, 2), ...([[-4, -4], [0, -4], [4, -4], [-4, 4], [0, 4], [4, 4]].map(([x, z]) => [x - 0.5, 10, z - 0.5, 1, 1.5, 1]) as B[])] },
  halo: { color: "#fff4b4", glow: true, boxes: ring(12, 4, 1) },
};
const calm = matchMedia("(prefers-reduced-motion: reduce)");

export class Viewer {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(28, 1, 1, 200);
  private body: Body | null = null;
  private hat: Group | null = null;
  private hatId = "none";
  private yaw = -0.45;
  private spin = 0;
  private drag: number | null = null;
  private frame = 0;
  private t = 0;
  private last = 0;
  private ro: ResizeObserver;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    const sun = new DirectionalLight("#fff2d8", 2.4);
    sun.position.set(-14, 30, 40);
    this.scene.add(sun, new HemisphereLight("#dcecff", "#5a4636", 1.5));
    this.camera.position.set(0, 20, 86);
    this.camera.lookAt(0, 17.5, 0);
    canvas.onpointerdown = (e) => { this.drag = e.clientX; canvas.setPointerCapture(e.pointerId); };
    canvas.onpointermove = (e) => { if (this.drag === null) return; this.spin = (e.clientX - this.drag) * 0.012; this.yaw += this.spin; this.drag = e.clientX; };
    canvas.onpointerup = canvas.onpointercancel = () => { this.drag = null; };
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.resize();
    this.frame = requestAnimationFrame(this.tick);
  }
  private resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
  setSkin(c: HTMLCanvasElement, slim: boolean) {
    if (this.body) { this.scene.remove(this.body.root); this.body.dispose(); }
    this.body = buildBody(c, slim);
    this.scene.add(this.body.root);
    this.hat = null;
    this.setHat(this.hatId);
  }
  setHat(id: string) {
    this.hatId = id;
    if (!this.body) return;
    if (this.hat) { this.hat.removeFromParent(); this.hat.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); (o.material as MeshLambertMaterial).dispose(); } }); this.hat = null; }
    const h = HATS[id];
    if (!h) return;
    const g = (this.hat = new Group()), mat = new MeshLambertMaterial({ color: h.color, emissive: h.glow ? h.color : "#000000", emissiveIntensity: 0.45 });
    for (const [x, y, z, w, hh, d] of h.boxes) { const m = new Mesh(new BoxGeometry(w, hh, d), mat); m.position.set(x + w / 2, y + hh / 2, z + d / 2); g.add(m); }
    // Zewnętrzna warstwa skina wystaje ponad głowę, więc dodatek jest o włos większy.
    g.scale.setScalar(1.03);
    this.body.head.add(g);
  }
  private tick = (now: number) => {
    this.frame = requestAnimationFrame(this.tick);
    if (document.hidden || now - this.last < 15) return;
    const dt = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;
    if (!calm.matches) this.t += dt;
    if (this.drag === null) { this.yaw += this.spin; this.spin *= 0.92; }
    const b = this.body, br = Math.sin(this.t * 1.8);
    if (b) {
      b.root.rotation.y = this.yaw;
      b.armL.rotation.set(br * 0.04, 0, 0.06 + br * 0.02);
      b.armR.rotation.set(-br * 0.04, 0, -0.06 - br * 0.02);
      b.head.rotation.x = br * 0.02;
    }
    this.renderer.render(this.scene, this.camera);
  };
  dispose() {
    cancelAnimationFrame(this.frame);
    this.ro.disconnect();
    this.setHat("none");
    this.body?.dispose();
    this.renderer.dispose();
  }
}
