import { PerspectiveCamera, Scene, WebGLRenderer } from "three";
import { hash, rng } from "./biomes";
import { buildTerrain, SUN } from "./terrain";
import type { Textures } from "./textures";

let renderer: WebGLRenderer | undefined;

/** Jedno zdjęcie świata profilu z miejsca, z którego widać okolicę. */
export function snapshot(seed: string, night: boolean, tex: Textures, w: number, h: number): HTMLCanvasElement {
  renderer ??= new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: "low-power" });
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  renderer.shadowMap.enabled = true;
  const land = buildTerrain(seed, night ? "night" : "day", tex, 56), scene = new Scene(), r = rng(hash(seed + "zdjęcie")), wide = w / h > 3;
  scene.fog = land.fog;
  scene.add(land.group);
  const { sun } = land;
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 100 });
  sun.shadow.normalBias = 0.05;
  sun.position.set(SUN[0] * 1.6, 12 + SUN[1] * 1.6, SUN[2] * 1.6);
  sun.target.position.set(0, 12, 0);
  // Z kilku miejsc wybieramy pierwsze, z którego nic nie zasłania widoku.
  const camera = new PerspectiveCamera(wide ? 30 : 48, w / h, 0.1, 700);
  for (let i = 0; i < 24; i++) {
    const a = (r() - 0.5) * 1.5, d = 13, x = Math.sin(a) * d, z = Math.cos(a) * d, y = Math.max(land.ground(x, z), land.ground(0, 0)) + 3.5 + (i > 12 ? 4 : 0);
    camera.position.set(x, y, z);
    camera.lookAt(0, y - (wide ? 0.4 : 1.6), 0);
    let clear = true;
    for (let q = 0; q < 9 && clear; q += 0.5) for (const s of [-0.3, 0, 0.3]) if (land.solid(x - Math.sin(a + s) * q, y - q * 0.1, z - Math.cos(a + s) * q)) clear = false;
    if (clear) break;
  }
  land.dome.position.set(camera.position.x, 0, camera.position.z);
  renderer.render(scene, camera);
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  c.getContext("2d")!.drawImage(renderer.domElement, 0, 0);
  land.dispose();
  return c;
}
