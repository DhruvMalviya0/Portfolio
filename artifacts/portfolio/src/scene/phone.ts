/*
 * The phone layout scrolls like an ordinary page: sections are as tall as their
 * content, and each project is its own stop. These helpers turn the scroll
 * position into a place for the camera.
 */
import * as THREE from "three";

export interface Stop {
  /** Scroll position at which the camera has arrived. */
  anchor: number;
  /** Scroll-section index, hero = 0. */
  section: number;
  /** Slug of the planet to fly to, if this stop has one. */
  planet?: string;
  el: HTMLElement;
}

/** Keeps track of the [data-stop] blocks inside `root`, however they reflow. */
export function watchStops(root: HTMLElement) {
  let stops: Stop[] = [];
  let dirty = true;
  const mark = () => { dirty = true; };
  const sizes = new ResizeObserver(mark);
  sizes.observe(root);
  const content = new MutationObserver(mark); // filtering swaps project stops
  content.observe(root, { childList: true, subtree: true });
  window.addEventListener("resize", mark);

  const measure = () => {
    dirty = false;
    // The end of the page can't scroll any higher, so the last stop arrives there.
    const end = document.documentElement.scrollHeight - window.innerHeight;
    stops = Array.from(root.querySelectorAll<HTMLElement>("[data-stop]"), el => {
      const section = Number(el.dataset.section);
      const top = el.getBoundingClientRect().top + window.scrollY;
      const anchor = section === 0 ? 0 : Math.min(top, end);
      return { anchor, section, planet: el.dataset.planet, el };
    });
  };

  return {
    /**
     * `position` is a stop index for the camera, holding on each stop before it
     * flies on. `travel` moves evenly with the finger, for the cards.
     */
    at(scrollY: number) {
      if (dirty) measure();
      let position = Math.max(stops.length - 1, 0);
      let travel = position;
      for (let k = 0; k < stops.length - 1; k++) {
        const next = stops[k + 1].anchor;
        if (scrollY >= next) continue;
        // Hold on this stop while it is being read, then fly as the next one nears.
        const here = stops[k].anchor;
        const start = Math.max(here + (next - here) * 0.35, next - window.innerHeight * 0.4);
        position = k + Math.min(Math.max((scrollY - start) / Math.max(next - start, 1), 0), 1);
        travel = k + Math.min(Math.max((scrollY - here) / Math.max(next - here, 1), 0), 1);
        break;
      }
      return { stops, position, travel };
    },
    dispose() {
      sizes.disconnect();
      content.disconnect();
      window.removeEventListener("resize", mark);
    },
  };
}

const UP = new THREE.Vector3(0, 1, 0);

/**
 * A view of `target` from `distance` along `direction`, turned by `yaw`, with
 * the subject moved clear of the text: into the upper part of an upright
 * screen, or the left of a sideways one.
 */
export function phoneView(
  target: THREE.Vector3, direction: THREE.Vector3, distance: number,
  yaw: number, aspect: number, halfFov: number, raise = 0.64,
) {
  const offset = direction.clone().normalize().multiplyScalar(distance).applyAxisAngle(UP, yaw);
  const forward = offset.clone().negate().normalize();
  const right = forward.clone().cross(UP).normalize();
  const up = right.clone().cross(forward);
  const half = distance * Math.tan(halfFov);
  // Looking below (or right of) the subject puts it higher (or further left).
  const shift = aspect < 1
    ? up.multiplyScalar(-half * raise)
    : right.multiplyScalar(half * aspect * Math.max(raise, 0));
  const look = target.clone().add(shift);
  return { pos: look.clone().add(offset), target: look };
}
