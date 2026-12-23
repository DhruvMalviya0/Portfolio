#!/usr/bin/env node
/**
 * Reads a GitHub account's public repositories and writes src/data/github.json,
 * which decides the planets in the solar system.
 *
 * Commits are counted once each across every public branch. History comes from a
 * treeless clone (commits only), so no token is needed and branches that share
 * commits are not double counted. GITHUB_TOKEN, if set, only raises the API limit
 * for the repository listing.
 *
 * Which repos show up is set in github.config.json. On GitHub itself, the topic
 * `portfolio` forces a repo in and `portfolio-hide` keeps it out.
 * `combine` merges several repos into one project; shared commits count once.
 */
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const root = path.resolve(import.meta.dirname, "..");
const OUTPUT = path.join(root, "src", "data", "github.json");
const CONCURRENCY = 5;
/** The refresh workflow's own commits; counting them would change the data on every run. */
const SYNC_COMMIT = "^chore(data): sync GitHub";

const config = JSON.parse(await readFile(path.join(root, "github.config.json"), "utf8"));
const lower = list => new Set((list ?? []).map(s => s.toLowerCase()));
const include = lower(config.include);
const includeForks = lower(config.includeForks);
const exclude = lower(config.exclude);
const patterns = (config.excludePatterns ?? []).map(p => new RegExp(p, "i"));
const combine = Object.entries(config.combine ?? {});
/** Repos counted as part of another one, so they get no planet of their own. */
const absorbed = lower(combine.flatMap(([, others]) => others));

async function listRepos(username) {
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "portfolio-sync" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const repos = [];
  for (let page = 1; ; page++) {
    const url = `https://api.github.com/users/${encodeURIComponent(username)}/repos?type=owner&per_page=100&page=${page}`;
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(`GitHub API ${res.status} ${res.statusText} for ${url}`);
    const batch = await res.json();
    repos.push(...batch);
    if (batch.length < 100) return repos;
  }
}

/** Forced in by name or topic, so the pattern and commit-count filters don't apply. */
function isForced(repo) {
  const name = repo.name.toLowerCase();
  return include.has(name) || includeForks.has(name) || repo.topics?.includes("portfolio");
}

function isCandidate(repo) {
  if (repo.private || repo.topics?.includes("portfolio-hide")) return false;
  if (exclude.has(repo.name.toLowerCase())) return false;
  if (isForced(repo)) return true;
  return !repo.fork && !patterns.some(p => p.test(repo.name));
}

async function readHistory(repo, others, workDir) {
  const dir = path.join(workDir, String(repo.id));
  const env = { ...process.env, GIT_TERMINAL_PROMPT: "0" };
  await run("git", ["clone", "--bare", "--filter=tree:0", "--quiet", repo.clone_url, dir], { env });
  const git = async (...args) => (await run("git", ["-C", dir, ...args], { env, maxBuffer: 64 * 1024 * 1024 })).stdout;
  for (const [i, other] of others.entries()) {
    await git("remote", "add", `part${i}`, other.clone_url);
    await git("fetch", "--quiet", "--filter=tree:0", "--no-tags", `part${i}`, `+refs/heads/*:refs/heads/${other.name}/*`);
  }
  const branches = (await git("for-each-ref", "--format=%(refname:short)", "refs/heads")).split("\n").filter(Boolean);
  if (branches.length === 0) return null; // empty repository
  const dates = (await git("log", "--branches", "--invert-grep", `--grep=${SYNC_COMMIT}`, "--format=%cs"))
    .split("\n")
    .filter(Boolean)
    .sort();
  return { commits: dates.length, branches: branches.sort(), firstCommit: dates[0], lastCommit: dates.at(-1) };
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

const listed = await listRepos(config.username);
const candidates = listed.filter(repo => isCandidate(repo) && !absorbed.has(repo.name.toLowerCase()));
console.log(`${listed.length} public repos, reading history for ${candidates.length}…`);

const workDir = await mkdtemp(path.join(tmpdir(), "portfolio-sync-"));
let repos;
try {
  repos = await mapLimit(candidates, CONCURRENCY, async repo => {
    const names = lower(combine.find(([main]) => main.toLowerCase() === repo.name.toLowerCase())?.[1]);
    const others = listed.filter(r => names.has(r.name.toLowerCase()) && !r.private);
    const history = await readHistory(repo, others, workDir);
    if (!history || history.commits === 0) return null;
    if (history.commits < (config.minCommits ?? 1) && !isForced(repo)) return null;
    return {
      name: repo.name,
      url: repo.html_url,
      description: repo.description ?? "",
      language: repo.language ?? "",
      homepage: /^https?:\/\//.test(repo.homepage ?? "") ? repo.homepage : "",
      ...(others.length ? { combines: others.map(r => r.name) } : {}),
      ...history,
    };
  });
} finally {
  await rm(workDir, { recursive: true, force: true });
}

repos = repos.filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
// Any failure above throws before this point, so a bad run never replaces good data.
if (repos.length === 0) throw new Error("No repositories matched; keeping the existing data.");

/** Lets the site also drop hand-written entries for repos tagged portfolio-hide. */
const hidden = listed.filter(r => r.topics?.includes("portfolio-hide")).map(r => r.name).sort();

await writeFile(OUTPUT, `${JSON.stringify({ username: config.username, hidden, repos }, null, 2)}\n`);
console.log(`Wrote ${repos.length} repos to ${path.relative(root, OUTPUT)}`);
for (const r of [...repos].sort((a, b) => b.commits - a.commits)) {
  console.log(`${String(r.commits).padStart(5)} commits  ${String(r.branches.length).padStart(3)} branches  ${r.name}`);
}
