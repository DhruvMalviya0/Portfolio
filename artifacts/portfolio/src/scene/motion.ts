import { gsap } from "gsap";

/** Frame-rate independent smoothing factor: the same feel at 60 Hz and 144 Hz. */
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/** 0 below `a`, 1 above `b`, eased in between. */
export const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/**
 * Height of one scroll section. Read from the page, not window.innerHeight:
 * phone browsers change innerHeight as their toolbars show and hide.
 */
export const sectionHeight = () => document.getElementById("hero")?.offsetHeight || window.innerHeight;

/** Smoothly scrolls to a section. Touch screens use native scrolling so CSS snapping doesn't fight it. */
export function goToSection(index: number) {
  const top = index * sectionHeight();
  if (window.matchMedia("(pointer: coarse)").matches) window.scrollTo({ top, behavior: "smooth" });
  else gsap.to(window, { scrollTo: top, duration: 1.2, ease: "power2.inOut" });
}

/** How far into a section a scroll must go before it carries on to the next one. */
const COMMIT = 0.08;
/** Quiet time after the last scroll event before settling. */
const IDLE_MS = 140;

/**
 * Settles the page on a whole section once scrolling stops, so one wheel notch or
 * trackpad flick moves one section instead of parking between two.
 * Returns a cleanup function.
 */
export function snapToSections(sectionCount: number, instant: boolean): () => void {
  let timer: number | undefined;
  let last = window.scrollY;
  let direction = 0;

  const settle = () => {
    const height = sectionHeight();
    const at = window.scrollY / height;
    const next = direction > 0 ? Math.ceil(at - COMMIT) : direction < 0 ? Math.floor(at + COMMIT) : Math.round(at);
    const target = Math.min(Math.max(next, 0), sectionCount - 1);
    if (Math.abs(at - target) * height < 2) return;
    gsap.to(window, {
      scrollTo: { y: target * height, autoKill: true },
      duration: instant ? 0 : 0.7,
      ease: "power2.inOut",
      overwrite: true,
    });
  };

  const onScroll = () => {
    const y = window.scrollY;
    if (y !== last) direction = Math.sign(y - last);
    last = y;
    window.clearTimeout(timer);
    timer = window.setTimeout(settle, IDLE_MS);
  };

  window.addEventListener("scroll", onScroll, { passive: true });
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener("scroll", onScroll);
  };
}
