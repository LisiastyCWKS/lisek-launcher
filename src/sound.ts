import { hash } from "./biomes";
import type { Light, Mood } from "./mood";

/** Dźwięki świata. Wszystkie tworzy kod, więc nie ma tu żadnych nagrań. */
export class Ambience {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private timer = 0;
  private want = { kind: "off" as Mood["sound"], volume: 50, biome: 0, light: "day" as Light };
  private note = 0;
  private off: () => void;

  constructor() {
    // Przeglądarka pozwala grać dopiero po pierwszym kliknięciu lub klawiszu.
    const go = () => { if (this.want.kind !== "off") this.start(); }, calm = () => this.level();
    addEventListener("pointerdown", go);
    addEventListener("keydown", go);
    addEventListener("blur", calm);
    addEventListener("focus", calm);
    this.off = () => { removeEventListener("pointerdown", go); removeEventListener("keydown", go); removeEventListener("blur", calm); removeEventListener("focus", calm); };
  }
  set(m: Mood, seed: string, light: Light) {
    const biome = hash(seed) % 6, fresh = biome !== this.want.biome || light !== this.want.light;
    this.want = { kind: m.sound, volume: m.volume, biome, light };
    if (m.sound === "off") { this.level(); return; }
    if (fresh) this.stop();
    if (navigator.userActivation?.hasBeenActive) this.start();
  }
  /** Poza oknem i podczas gry jest cicho. */
  private level() {
    if (!this.ctx || !this.out) return;
    const on = this.want.kind !== "off" && document.hasFocus();
    this.out.gain.setTargetAtTime(on ? (this.want.volume / 100) ** 1.6 * 0.8 : 0, this.ctx.currentTime, 0.35);
  }
  private start() {
    if (this.ctx) { this.level(); return; }
    const c = (this.ctx = new AudioContext()), out = (this.out = c.createGain());
    out.gain.value = 0;
    out.connect(c.destination);
    // Wiatr: szum przez filtr, którego wysokość powoli faluje. W Netherze zostaje niski pomruk.
    const { biome } = this.want, len = c.sampleRate * 4, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0, last = 0; i < len; i++) d[i] = (last = last * 0.97 + (Math.random() * 2 - 1) * 0.03) * 7 * Math.min(1, i / 4000, (len - i) / 4000);
    const src = c.createBufferSource(), low = c.createBiquadFilter(), g = c.createGain(), slow = c.createOscillator(), depth = c.createGain();
    src.buffer = buf;
    src.loop = true;
    low.type = "lowpass";
    low.frequency.value = biome === 4 ? 130 : biome === 2 || biome === 1 ? 620 : 420;
    g.gain.value = biome === 4 ? 0.8 : biome === 2 ? 0.34 : 0.2;
    slow.frequency.value = 0.07;
    depth.gain.value = low.frequency.value * 0.45;
    slow.connect(depth).connect(low.frequency);
    src.connect(low).connect(g).connect(out);
    src.start();
    slow.start();
    this.timer = window.setInterval(() => this.beat(), 420);
    this.level();
  }
  private tone(f: number, to: number, at: number, len: number, vol: number, type: OscillatorType = "sine") {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at;
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.02, len / 3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(this.out!);
    o.start(t);
    o.stop(t + len + 0.05);
  }
  private beat() {
    if (!document.hasFocus() || this.want.kind === "off") return;
    const { biome, light, kind } = this.want, r = Math.random;
    if (biome !== 4 && biome !== 2) {
      if (light === "night") { if (r() < 0.6) { const f = 4100 + r() * 500; for (let i = 0; i < 4; i++) this.tone(f, f * 1.01, i * 0.055, 0.035, 0.018); } }
      else if (r() < (biome === 5 ? 0.3 : biome === 1 ? 0.03 : 0.16)) { const f = 2200 + r() * 1700, n = 2 + Math.floor(r() * 4); for (let i = 0; i < n; i++) this.tone(f * (1 + r() * 0.2), f * (0.75 + r() * 0.5), i * 0.12, 0.09, 0.03); }
    }
    // Spokojna melodia z pięciu nut, za każdym razem inna.
    if (kind === "music" && r() < 0.42) {
      const scale = light === "day" ? [0, 2, 4, 7, 9] : [0, 3, 5, 7, 10];
      this.note = Math.max(0, Math.min(9, this.note + Math.round((r() - 0.5) * 5)));
      const f = 220 * 2 ** ((scale[this.note % 5] + 12 * Math.floor(this.note / 5)) / 12);
      this.tone(f, f, 0, 2.6, 0.09, "triangle");
      this.tone(f * 2, f * 2, 0, 1.4, 0.02);
      if (r() < 0.25) this.tone(f / 2, f / 2, 0, 3.6, 0.08);
    }
  }
  private stop() { clearInterval(this.timer); void this.ctx?.close(); this.ctx = this.out = null; }
  dispose() { this.off(); this.stop(); }
}
