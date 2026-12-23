import { useRef, useState } from "react";
import { PLANETS, SECTIONS, sectionIndexOf, toHex, type SectionKey } from "@/data/planets";
import { PROJECTS, SORTED_PROJECTS, type ProjectFilter, matchesFilter } from "@/data/projects";
import { useProjectDetail } from "@/components/projects/ProjectDetailContext";
import { ProjectCard, ProjectFilters } from "@/components/sections/ProjectsHub";
import { SectionContent } from "@/components/sections/SectionContent";
import type { PhonePageKey } from "@/hooks/use-phone-page";
import { PhonePage } from "./PhonePage";

/** The title and the one line under each section's planet. */
const INTROS: Record<Exclude<SectionKey, "featured-morphos" | "featured-raytracer">, [string, string]> = {
  about: ["About me", "CS undergrad and full-stack developer"],
  skills: ["Skills", "The languages and tools I build with"],
  experience: ["Experience", "Full-stack developer at Kalvium"],
  projects: ["Projects", `All ${PROJECTS.length} builds in one list`],
  achievements: ["Achievements", "Hackathons and competitions"],
  contact: ["Let's connect", "Open to internships"],
};

interface StopProps {
  id: string;
  title: string;
  line: string;
  color: string;
  section: number;
  planet?: string;
  onOpen: (trigger: HTMLElement) => void;
}

/** One screen of the phone scroll: a planet, what it is, and a tap to open it. */
function PlanetStop({ id, title, line, color, section, planet, onOpen }: StopProps) {
  return (
    <section
      id={id}
      className="scroll-section planet-stop"
      style={{ "--accent": color } as React.CSSProperties}
      data-stop
      data-section={section}
      data-planet={planet}
    >
      <button type="button" className="planet-open" onClick={e => onOpen(e.currentTarget)}>
        <span className="planet-hit" aria-hidden="true" />
        <span className="planet-caption">
          <span className="planet-title">{title}</span>
          <span className="planet-line">{line}</span>
          <span className="planet-cta">Tap to open</span>
        </span>
      </button>
    </section>
  );
}

/** The phone scroll: sections, then the featured projects, one planet each. */
export function PlanetStops({ onOpenPage }: { onOpenPage: (key: PhonePageKey) => void }) {
  const { open } = useProjectDetail();
  const featured = SORTED_PROJECTS.filter(p => p.featured);

  return SECTIONS.map((def, i) => {
    // Featured sections are covered by the projects below.
    if (def.projectSlug) return null;
    const key = def.section as keyof typeof INTROS;
    const [title, line] = INTROS[key];
    const stop = (
      <PlanetStop
        key={key}
        id={key}
        title={title}
        line={line}
        color={toHex(def.color)}
        section={i + 1}
        onOpen={() => onOpenPage(key === "projects" ? "all-projects" : key)}
      />
    );
    if (key !== "projects") return stop;
    return [
      stop,
      ...featured.map(p => (
        <PlanetStop
          key={p.slug}
          id={SECTIONS.find(s => s.projectSlug === p.slug)?.section ?? `planet-${p.slug}`}
          title={p.title}
          line={p.tagline}
          color={toHex(PLANETS.find(planet => planet.slug === p.slug)?.color ?? def.color)}
          section={sectionIndexOf("projects")}
          planet={p.slug}
          onOpen={trigger => open(p.slug, trigger)}
        />
      )),
    ];
  });
}

/** Every project, filterable. */
function AllProjects({ onBack }: { onBack: () => void }) {
  const [filter, setFilter] = useState<ProjectFilter>("All");
  const pageRef = useRef<HTMLDivElement>(null);
  const selectFilter = (f: ProjectFilter) => {
    setFilter(f);
    pageRef.current?.scrollTo({ top: 0 });
  };

  return (
    <PhonePage
      pageRef={pageRef}
      label="All projects"
      note={`${PROJECTS.length} projects`}
      bar={<ProjectFilters filter={filter} onSelect={selectFilter} />}
      onBack={onBack}
    >
      <h2 className="phone-page-title">All projects</h2>
      <div className="all-projects-list">
        {SORTED_PROJECTS.filter(p => matchesFilter(p, filter)).map(p => <ProjectCard key={p.slug} project={p} />)}
      </div>
    </PhonePage>
  );
}

/** Whatever the visitor has opened: a section in full, or the project list. */
export function OpenedPage({ page, onBack }: { page: PhonePageKey; onBack: () => void }) {
  if (page === "all-projects") return <AllProjects onBack={onBack} />;
  const def = SECTIONS.find(s => s.section === page)!;
  return (
    <PhonePage key={page} label={def.name} onBack={onBack} style={{ "--accent": toHex(def.color) } as React.CSSProperties}>
      <div className="phone-page-body">
        <div className="flow-card"><SectionContent section={page} /></div>
      </div>
    </PhonePage>
  );
}
