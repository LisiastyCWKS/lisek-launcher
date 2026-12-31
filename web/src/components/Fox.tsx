import { motion, type MotionValue, useAnimationControls, useMotionValue, useReducedMotion, useSpring, useTransform } from "framer-motion";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { type Box, faces, foxSkin } from "../lib/pixels";

const u = (n: number) => `calc(var(--u) * ${n})`;
const SIDES = ["rotateY(90deg)", "rotateY(-90deg)", "rotateX(90deg)", "rotateX(-90deg)", "", "rotateY(180deg)"];
/** Cień ścian: światło pada z przodu, z lewej i z góry. */
const SHADE = [0.38, 0.12, 0, 0.5, 0.04, 0.45];

function Cuboid({ box, uv, color, at, skin }: { box: Box; uv?: [number, number]; color?: string; at: [number, number, number]; skin: string }) {
  const [w, h, d] = box;
  return (
    <div className="absolute" style={{ transform: `translate3d(${at.map(u).join(",")})` }}>
      {faces(uv?.[0] ?? 0, uv?.[1] ?? 0, box).map(([x, y, fw, fh], i) => {
        const out = (i < 2 ? w : i < 4 ? h : d) / 2, shade = `linear-gradient(rgba(9,9,20,${SHADE[i]}),rgba(9,9,20,${SHADE[i]}))`;
        const s: CSSProperties = {
          width: u(fw), height: u(fh), left: u(-fw / 2), top: u(-fh / 2), transform: `${SIDES[i]} translateZ(${u(out)})`, backfaceVisibility: "hidden", backgroundColor: color,
          backgroundImage: color ? shade : `${shade}, url(${skin})`, backgroundSize: color ? undefined : `auto, ${u(64)} ${u(64)}`, backgroundPosition: color ? undefined : `0 0, ${u(-x)} ${u(-y)}`,
        };
        return <div key={i} className="pixelated absolute" style={s} />;
      })}
    </div>
  );
}

/** Postać z ekranu startowego launchera. Głowa patrzy za kursorem, a `jump` ją podrzuca. */
export type Hat = "none" | "fox_ears" | "crown" | "halo";
/** Obręcz z czterech klocków, wspólna dla korony i aureoli. */
const ring = (r: number, h: number, y: number): [Box, [number, number, number]][] => [[[r * 2, h, 1], [0, y, r - 0.5]], [[r * 2, h, 1], [0, y, 0.5 - r]], [[1, h, r * 2 - 2], [r - 0.5, y, 0]], [[1, h, r * 2 - 2], [0.5 - r, y, 0]]];

export function Fox({ jump, hat = "fox_ears", className = "" }: { jump: unknown; hat?: Hat; className?: string }) {
  const [skin] = useState(foxSkin);
  const still = useReducedMotion(), ref = useRef<HTMLDivElement>(null), hop = useAnimationControls(), first = useRef(true);
  const px = useMotionValue(0.28), py = useMotionValue(0);
  const spring = { stiffness: 170, damping: 20, mass: 0.6 };
  const x = useSpring(px, spring), y = useSpring(py, spring);
  const yaw = useTransform(x, (v) => v * 58), pitch = useTransform(y, (v) => v * -34), body: MotionValue<number> = useTransform(x, (v) => v * 20);
  useEffect(() => {
    if (still) return;
    const f = (e: globalThis.PointerEvent) => {
      const r = ref.current?.getBoundingClientRect();
      if (!r || r.bottom < 0) return;
      px.set(Math.atan((e.clientX - r.left - r.width / 2) / 380) / 1.57);
      py.set(Math.atan((e.clientY - r.top - r.height * 0.15) / 380) / 1.57);
    };
    addEventListener("pointermove", f, { passive: true });
    return () => removeEventListener("pointermove", f);
  }, [still, px, py]);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (!still) void hop.start({ y: ["0%", "-9%", "0%"], transition: { duration: 0.5, times: [0, 0.42, 1], ease: ["easeOut", "easeIn"] } });
  }, [jump, still, hop]);
  const c = { skin };
  return (
    <motion.div ref={ref} aria-hidden animate={hop} className={`relative h-[calc(var(--u)*34)] w-[calc(var(--u)*17)] ${className}`} style={{ perspective: "900px" }}>
      <motion.div className="space-3d absolute bottom-0 left-1/2" style={{ rotateY: body }}>
        <Cuboid {...c} box={[4, 12, 4]} uv={[0, 16]} at={[-2, -6, 0]} /><Cuboid {...c} box={[4, 12, 4]} uv={[16, 48]} at={[2, -6, 0]} />
        <Cuboid {...c} box={[8, 12, 4]} uv={[16, 16]} at={[0, -18, 0]} />
        <Cuboid {...c} box={[4, 12, 4]} uv={[40, 16]} at={[-6.02, -18, 0]} /><Cuboid {...c} box={[4, 12, 4]} uv={[32, 48]} at={[6.02, -18, 0]} />
        <motion.div className="absolute" style={{ y: u(-24), rotateY: yaw, rotateX: pitch }}>
          <Cuboid {...c} box={[8, 8, 8]} at={[0, -4, 0]} />
          {hat === "crown" && [...ring(4.4, 1.6, -8.6), ...[-3.9, 0, 3.9].map((x): [Box, [number, number, number]] => [[1.2, 1.4, 1], [x, -10, 3.9]])].map(([b, at], i) => <Cuboid key={i} {...c} box={b} color="#f2c14b" at={at} />)}
          {hat === "halo" && ring(3.6, 0.8, -11.4).map(([b, at], i) => <Cuboid key={i} {...c} box={b} color="#ffe9a8" at={at} />)}
          {hat === "fox_ears" && [-2.7, 2.7].map((x) => <div key={x} className="absolute"><Cuboid {...c} box={[2.6, 2.4, 1.4]} color="#e0762d" at={[x, -9.2, 2.6]} /><Cuboid {...c} box={[1.2, 1.4, 0.2]} color="#2b2226" at={[x, -8.9, 3.35]} /></div>)}
        </motion.div>
      </motion.div>
    </motion.div>
  );
}
