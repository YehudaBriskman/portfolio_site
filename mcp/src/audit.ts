/*
 * The freshness audit (#953): what a visitor can see that has gone stale or
 * broken. It reads the public site and GitHub, and writes nothing there. The
 * weekly workflow puts the report in one issue; fixing is the owner's, with
 * the MCP write tools.
 *
 *   node dist/audit.js [https://yehudabriskman.com]
 *
 * It cannot see what only the admin can: stale Hebrew (list_translations) and
 * unpublished drafts.
 */

export type Severity = "high" | "medium" | "low";
export type Finding = { id: string; severity: Severity; source: string; message: string };

type Text = { en?: string; he?: string };
type Project = {
  slug: string;
  title: string;
  state: string;
  link: string | null;
  github: string | null;
  links: { url: string }[];
  status?: Text;
  highlights?: Text[];
};
type Bundle = { projects: { items: Project[] }; story: unknown; siteCopy: unknown };

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/* Gone for sure. Any other refusal (a bot wall, a rate limit, a blip) proves nothing. */
const GONE = new Set([404, 410]);
const USER_AGENT = "portfolio-freshness-audit";

/* Every `{ en }` without Hebrew, by its path; a list item by its slug or id. */
export function untranslated(value: unknown, path: string): string[] {
  if (!value || typeof value !== "object") return [];
  const o = value as Record<string, unknown>;
  if (typeof o.en === "string") return typeof o.he === "string" && o.he.trim() ? [] : [path];
  return Object.entries(o).flatMap(([k, v]) => {
    const name = Array.isArray(value) ? ((v as { slug?: string; id?: string })?.slug ?? (v as { id?: string })?.id ?? k) : k;
    return untranslated(v, `${path}.${name}`);
  });
}

const repoOf = (url: string) => /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(url)?.[1];
const version = (s: string) => /\bv?(\d+\.\d+(?:\.\d+)?)\b/.exec(s)?.[1];

export async function audit(site: string, fetchImpl: Fetch = fetch, githubToken?: string): Promise<Finding[]> {
  const findings: Finding[] = [];
  const add = (severity: Severity, id: string, source: string, message: string) => findings.push({ id, severity, source, message });

  const request = async (url: string, headers: Record<string, string> = {}) => {
    try {
      return await fetchImpl(url, { headers: { "User-Agent": USER_AGENT, ...headers }, signal: AbortSignal.timeout(20_000) });
    } catch {
      return null;
    }
  };

  const content = await request(`${site}/api/content`);
  if (!content?.ok) {
    add("high", "content:unreachable", `${site}/api/content`, `The public content did not load (${content?.status ?? "no answer"}).`);
    return findings;
  }
  const bundle = (await content.json()) as Bundle;

  for (const path of [
    ...untranslated(bundle.projects.items, "projects"),
    ...untranslated(bundle.story, "story"),
    ...untranslated(bundle.siteCopy, "site-copy"),
  ]) {
    add("medium", `hebrew:${path}`, path, "No Hebrew: the Hebrew pages show English here.");
  }

  for (const p of bundle.projects.items) {
    const source = `project ${p.slug}`;

    for (const url of new Set([p.link, p.github, ...p.links.map((l) => l.url)])) {
      if (!url || !/^https?:/i.test(url)) continue;
      const res = await request(url);
      if (!res) add("high", `link:${p.slug}:${url}`, source, `${url} did not answer.`);
      else if (GONE.has(res.status)) add("high", `link:${p.slug}:${url}`, source, `${url} answers ${res.status}.`);
    }

    for (const prefix of ["", "/he"]) {
      const url = `${site}${prefix}/projects/${p.slug}`;
      const res = await request(url);
      const html = res?.ok ? await res.text() : "";
      const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? "";
      if (!res?.ok) add("high", `page:${url}`, source, `${url} answers ${res?.status ?? "nothing"}.`);
      else if (!title.includes(p.title)) add("medium", `title:${url}`, source, `${url} is titled "${title}", without "${p.title}".`);
    }

    const repo = p.github ? repoOf(p.github) : undefined;
    if (!repo) continue;
    const auth: Record<string, string> = githubToken ? { Authorization: `Bearer ${githubToken}` } : {};
    const info = await request(`https://api.github.com/repos/${repo}`, auth);
    if (!info?.ok) continue; // A missing repository is already a broken link above.
    const { archived } = (await info.json()) as { archived?: boolean };
    if (archived && p.state !== "archive") {
      add("medium", `archived:${p.slug}`, source, `${repo} is archived on GitHub; the site says "${p.state}".`);
    }

    const latest = await request(`https://api.github.com/repos/${repo}/releases/latest`, auth);
    if (!latest?.ok) continue;
    const tag = version(((await latest.json()) as { tag_name?: string }).tag_name ?? "");
    if (!tag) continue;
    const claims = [p.state, p.status?.en, ...(p.highlights ?? []).map((h) => h.en)];
    for (const claim of claims) {
      const said = claim ? version(claim) : undefined;
      if (said && /\bv\d/i.test(claim!) && said !== tag) {
        add("low", `release:${p.slug}:${said}`, source, `"${claim}" names ${said}; the latest release of ${repo} is ${tag}.`);
      }
    }
  }

  return findings;
}

const ORDER: Severity[] = ["high", "medium", "low"];

export function report(findings: Finding[]): string {
  if (findings.length === 0) return "";
  const sections = ORDER.map((s) => {
    const rows = findings.filter((f) => f.severity === s).sort((a, b) => (a.id < b.id ? -1 : 1));
    return rows.length ? `## ${s}\n\n${rows.map((f) => `- **${f.source}**: ${f.message}`).join("\n")}` : "";
  }).filter(Boolean);
  return [
    "What a visitor can see that is stale or broken, from the weekly read-only audit. This issue is rewritten each run and closed when nothing is left.",
    ...sections,
    "Fix with `patch_project`, `put_translation` or `save_content_draft`, then review and publish. Stale Hebrew is not visible from outside: `list_translations` shows it.",
  ].join("\n\n");
}

/* Run as a script; imported by the tests. */
if (process.argv[1]?.endsWith("audit.js")) {
  const findings = await audit((process.argv[2] ?? "https://yehudabriskman.com").replace(/\/$/, ""), fetch, process.env.GITHUB_TOKEN);
  process.stdout.write(report(findings));
}
