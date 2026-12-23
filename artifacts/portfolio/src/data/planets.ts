import { PROJECTS } from "./projects";
import { gitLabel } from "./githubProjects";

export type SectionKey =
  | "about"
  | "skills"
  | "experience"
  | "projects"
  | "featured-morphos"
  | "featured-raytracer"
  | "achievements"
  | "contact";

export interface SectionDef {
  name: string;
  color: number;
  section: SectionKey;
  /** Project rendered inline by a featured section; the camera flies to its planet. */
  projectSlug?: string;
}

// The scroll stops; the hero is section 0. Planets are projects only (below).
export const SECTIONS: SectionDef[] = [
  { name: "About",                 color: 0x888780, section: "about" },
  { name: "Skills",                color: 0xEF9F27, section: "skills" },
  { name: "Experience",            color: 0x1D9E75, section: "experience" },
  { name: "Projects",              color: 0xD85A30, section: "projects" },
  { name: "Featured · MorphOS",    color: 0xB46CF0, section: "featured-morphos",   projectSlug: "morphos-media" },
  { name: "Featured · Ray Tracer", color: 0x7F77DD, section: "featured-raytracer", projectSlug: "solar-system-ray-tracer" },
  { name: "Achievements",          color: 0xBA7517, section: "achievements" },
  { name: "Contact",               color: 0x378ADD, section: "contact" },
];

export interface PlanetDef {
  slug: string;
  name: string;
  /** Shown on hover. */
  label: string;
  color: number;
  radius: number;
  size: number;
  speed: number;
  branches: number;
  featured: boolean;
}

const MIN_SIZE = 4;
const MAX_SIZE = 21;
const FIRST_ORBIT = 58;
const MIN_GAP = 14;

const maxCommits = Math.max(1, ...PROJECTS.map(p => p.git?.commits ?? 0));
/** Area grows with commits, so a planet's diameter follows the square root. */
const sizeFor = (commits: number) => MIN_SIZE + (MAX_SIZE - MIN_SIZE) * Math.sqrt(commits / maxCommits);

/** Oldest project orbits closest to the sun. */
const byAge = [...PROJECTS].sort((a, b) => startOf(a.period) - startOf(b.period));

function startOf(period?: string): number {
  const first = period?.match(/([A-Za-z]{3})[a-z]*\s+(20\d{2})/);
  return first ? Date.parse(`1 ${first[1]} ${first[2]}`) : Number.MAX_SAFE_INTEGER;
}

export const PLANETS: PlanetDef[] = [];
byAge.forEach((p, i) => {
  const size = sizeFor(p.git?.commits ?? 0);
  const prev = PLANETS[i - 1];
  const radius = prev ? prev.radius + Math.max(MIN_GAP, (prev.size + size) * 0.85) : FIRST_ORBIT;
  PLANETS.push({
    slug: p.slug,
    name: p.title,
    label: p.git ? `${p.title} · ${gitLabel(p.git)}` : p.title,
    color: parseInt(p.accent.slice(1), 16),
    radius,
    size,
    speed: 0.00045 * Math.sqrt(FIRST_ORBIT / radius),
    branches: p.git?.branches ?? 1,
    featured: !!p.featured,
  });
});

/** Radius of the outermost orbit; the camera frames the system from this. */
export const SYSTEM_RADIUS = PLANETS.at(-1)?.radius ?? FIRST_ORBIT;

export const toHex = (color: number) => `#${color.toString(16).padStart(6, "0")}`;

/** Scroll-section index (hero = 0) of a section. */
export const sectionIndexOf = (key: SectionKey) => SECTIONS.findIndex(s => s.section === key) + 1;
