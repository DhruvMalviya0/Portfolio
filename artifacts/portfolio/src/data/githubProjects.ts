import github from "./github.json";
import type { Project } from "./projects";

/** One entry of github.json, written by scripts/sync-github.mjs. */
interface Repo {
  name: string;
  url: string;
  description: string;
  language: string;
  homepage: string;
  combines?: string[];
  commits: number;
  branches: string[];
  firstCommit: string;
  lastCommit: string;
}

const REPOS: Repo[] = github.repos;
const HIDDEN = new Set((github.hidden as string[]).map(n => n.toLowerCase()));

const ACCENTS = ["#4CC3D9", "#F2A65A", "#E5737B", "#9BD672", "#C792EA", "#F6D365", "#6FA8FF", "#FF8FB1"];
const ACRONYMS = new Set(["ai", "api", "aws", "dg", "mern", "sih", "ui"]);

const repoNames = (p: Project): string[] =>
  [p.links.github, ...(p.links.moreGithub ?? []).map(r => r.url), ...(p.repos ?? [])]
    .filter((v): v is string => !!v)
    .map(v => v.replace(/\/+$/, "").split("/").pop()!.toLowerCase());

const titleFrom = (name: string) =>
  name
    .replace(/[-_]showcase$/i, "")
    .split(/[-_]+/)
    .filter(Boolean)
    .map(w => (ACRONYMS.has(w.toLowerCase()) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
    .join(" ");

const monthOf = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

const periodOf = (r: Repo) => {
  const from = monthOf(r.firstCommit);
  const to = monthOf(r.lastCommit);
  return from === to ? from : `${from} – ${to}`;
};

const accentFor = (name: string) =>
  ACCENTS[[...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % ACCENTS.length];

/** A repo with no hand-written entry: show only what GitHub itself says about it. */
const fromRepo = (r: Repo): Project => ({
  slug: r.name.toLowerCase(),
  title: titleFrom(r.name),
  tagline: r.description,
  category: "Other",
  period: periodOf(r),
  problem: "",
  highlights: [],
  stack: r.language ? [{ group: "Language", items: [r.language] }] : [],
  links: { github: r.url, live: r.homepage || undefined },
  accent: accentFor(r.name),
  git: { commits: r.commits, branches: r.branches.length },
});

/**
 * Merges the hand-written projects with the synced repos: curated entries get
 * commit and branch counts, and every other synced repo becomes a project.
 */
export function withGitHub(curated: Project[]): Project[] {
  const used = new Set<Repo>();
  const enriched = curated
    .filter(p => !repoNames(p).some(n => HIDDEN.has(n)))
    .map(p => {
      const names = new Set(repoNames(p));
      const matched = REPOS.filter(r => [r.name, ...(r.combines ?? [])].some(n => names.has(n.toLowerCase())));
      if (matched.length === 0) return p;
      matched.forEach(r => used.add(r));
      return {
        ...p,
        git: {
          commits: matched.reduce((sum, r) => sum + r.commits, 0),
          branches: matched.reduce((sum, r) => sum + r.branches.length, 0),
        },
      };
    });
  return [...enriched, ...REPOS.filter(r => !used.has(r)).map(fromRepo)];
}

/** "45 commits · 11 branches" */
export function gitLabel(git: NonNullable<Project["git"]>): string {
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  return `${count(git.commits, "commit", "commits")} · ${count(git.branches, "branch", "branches")}`;
}
