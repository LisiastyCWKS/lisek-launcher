import { motion, useScroll, useTransform } from "framer-motion";

/** Duże, miękkie światła za całą stroną. Przesuwają się wolniej niż treść. */
export function Backdrop() {
  const { scrollYProgress: p } = useScroll();
  const a = useTransform(p, [0, 1], ["-10%", "55%"]), b = useTransform(p, [0, 1], ["50%", "-15%"]), c = useTransform(p, [0, 1], ["85%", "20%"]);
  const base = "absolute h-[90vh] w-[75vw] rounded-full";
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <motion.div style={{ y: a }} className={`${base} -left-[25vw] bg-[radial-gradient(closest-side,rgba(38,72,130,.42),transparent)]`} />
      <motion.div style={{ y: b }} className={`${base} -right-[28vw] bg-[radial-gradient(closest-side,rgba(38,72,130,.5),transparent)]`} />
      <motion.div style={{ y: c }} className={`${base} left-[10vw] bg-[radial-gradient(closest-side,rgba(240,123,46,.1),transparent)]`} />
    </div>
  );
}
