import { MotionConfig, motion, useReducedMotion, useScroll, useSpring } from "framer-motion";
import Lenis from "lenis";
import { useEffect } from "react";
import { Backdrop } from "./components/Backdrop";
import { Crashes } from "./components/Crashes";
import { Downloads } from "./components/Downloads";
import { Footer } from "./components/Footer";
import { Hero } from "./components/Hero";
import { Mods } from "./components/Mods";
import { Navbar } from "./components/Navbar";
import { Performance } from "./components/Performance";
import { Showcase } from "./components/Showcase";
import { Wardrobe } from "./components/Wardrobe";
import { WorkflowScroll } from "./components/WorkflowScroll";

function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 220, damping: 40, restDelta: 0.001 });
  return <motion.div aria-hidden style={{ scaleX }} className="fixed inset-x-0 top-0 z-[70] h-0.5 origin-left bg-fox" />;
}

export function App() {
  const still = useReducedMotion();
  useEffect(() => {
    if (still) return;
    const lenis = new Lenis({ autoRaf: true, lerp: 0.12, anchors: true });
    return () => lenis.destroy();
  }, [still]);
  return (
    <MotionConfig reducedMotion="user">
      <a href="#tresc" className="fixed top-3 left-3 z-[80] -translate-y-20 rounded-lg bg-snow px-4 py-2 font-medium text-ink focus:translate-y-0">Przejdź do treści</a>
      <ScrollProgress />
      <Backdrop />
      <div className="noise" aria-hidden />
      <Navbar />
      <main id="tresc">
        <Hero />
        <Showcase />
        <Mods />
        <Crashes />
        <WorkflowScroll />
        <Performance />
        <Wardrobe />
        <Downloads />
      </main>
      <Footer />
    </MotionConfig>
  );
}
