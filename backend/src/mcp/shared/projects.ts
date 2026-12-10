// GENERATED from mcp/src/projects.ts by mcp/scripts/sync-shared.mjs. Edit that file and rerun the script.
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { PortfolioApi } from "./api.js";
import { diffFields } from "./diff.js";
import { englishWarnings, untranslated } from "./language.js";
import { dryRun, fail, json, previewRev, revOf, safe, stale, type ToolAccess } from "./tools.js";

/*
 * One project at a time (#948), by its slug, inside the `projects` content
 * document. Writes are English and go to the document's draft; Hebrew is
 * put_translation's. The limits mirror ProjectSchema in
 * backend/src/schemas/site-content.ts, so a dry run refuses what the server
 * would.
 */

type Text = { en: string; he?: string; heSrc?: string };
type Link = { label: Text | string; url: string };
type Decision = { title: Text; body: Text; kind?: "product" | "engineering" };
type Step = { when: string; what: Text };
type Claim = { text: string; status: "validated" | "hypothesis"; about: string; source: string | null; checkedAt: string | null };
type Project = Record<string, unknown> & { slug: string; highlights?: Text[]; links?: Link[]; decisions?: Decision[]; evolution?: Step[]; claims?: Claim[] };
type ProjectsView = { _rev: string | null; published: { items: Project[] }; draft: { items: Project[] } | null };

const TEXT_FIELDS = ["fact", "description", "status", "problem", "solution", "differentiation", "role", "outcome", "storyLine"] as const;
const FIELDS = [...TEXT_FIELDS, "highlights", "evolution", "decisions", "links", "claims"] as const;
/* A claim older than this wants checking again. */
const STALE_AFTER_DAYS = 180;
const url = z.string().url().max(500).regex(/^(https?:\/\/|mailto:)/i);

const english = (max: number) => z.string().trim().min(1).max(max);

const asText = (v: Text | string): Text => (typeof v === "string" ? { en: v } : v);
const withEnglish = (was: Text | null | undefined, en: string): Text => (was ? { ...was, en } : { en });

/*
 * The Text for each new English string in a list. The same English keeps its
 * Hebrew wherever it moved. An English edited in place (same length, and the
 * old line is nowhere in the new list) keeps it too, to be reported stale.
 */
function carry(was: Text[], next: string[]): Text[] {
  return next.map((en, i) => {
    const same = was.find((t) => t.en === en);
    if (same) return same;
    const edited = was.length === next.length && was[i] && !next.includes(was[i].en);
    return edited ? { ...was[i], en } : { en };
  });
}

function hebrewIn(value: unknown, out: string[] = []): string[] {
  if (Array.isArray(value)) value.forEach((v) => hebrewIn(v, out));
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      if (k === "he" && typeof v === "string") out.push(v);
      else hebrewIn(v, out);
    }
  }
  return out;
}

type Patch = Partial<Record<(typeof TEXT_FIELDS)[number], string | null>> & {
  highlights?: string[];
  decisions?: { title: string; body: string; kind?: Decision["kind"] }[];
  links?: { label: string; url: string }[];
  evolution?: { when: string; what: string }[];
  claims?: (Pick<Claim, "text" | "status"> & Partial<Claim>)[];
};

function patched(project: Project, patch: Patch): Project {
  const out: Project = { ...project };
  for (const f of TEXT_FIELDS) {
    const en = patch[f];
    if (en !== undefined) out[f] = en === null ? null : withEnglish(project[f] as Text | null, en);
  }
  if (patch.highlights) out.highlights = carry(project.highlights ?? [], patch.highlights);
  if (patch.decisions) {
    const was = project.decisions ?? [];
    const titles = carry(was.map((d) => d.title), patch.decisions.map((d) => d.title));
    const bodies = carry(was.map((d) => d.body), patch.decisions.map((d) => d.body));
    out.decisions = titles.map((title, i) => {
      const kind = patch.decisions![i].kind ?? was.find((d) => d.title.en === title.en)?.kind;
      return { title, body: bodies[i], ...(kind ? { kind } : {}) };
    });
  }
  if (patch.evolution) {
    const whats = carry((project.evolution ?? []).map((s) => s.what), patch.evolution.map((s) => s.what));
    out.evolution = patch.evolution.map((s, i) => ({ when: s.when, what: whats[i] }));
  }
  if (patch.claims) out.claims = patch.claims.map((c) => ({ about: "other", source: null, checkedAt: null, ...c }));
  if (patch.links) {
    const labels = carry((project.links ?? []).map((l) => asText(l.label)), patch.links.map((l) => l.label));
    out.links = patch.links.map((l, i) => ({ label: labels[i], url: l.url }));
  }
  return out;
}

export function registerProjectTools(server: McpServer, api: PortfolioApi, access: ToolAccess) {
  const load = () => api.adminGet<ProjectsView>("/api/admin/content/projects");

  /* The project as the next publish would have it, or why there is none. */
  const find = (v: ProjectsView, slug: string) => {
    const items = (v.draft ?? v.published).items;
    const index = items.findIndex((p) => p.slug === slug);
    return { items, index, missing: index < 0 ? fail(`No project "${slug}". There are: ${items.map((p) => p.slug).join(", ")}.`) : null };
  };

  server.registerTool(
    "get_project",
    {
      title: "Read one project",
      description:
        "One project by slug, English and Hebrew, from the draft if there is one, else the published version. " +
        "Also the document's `rev`, which patch_project takes.",
      inputSchema: z.strictObject({ slug: z.string().min(1).max(120) }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    safe(async ({ slug }: { slug: string }) => {
      const v = await load();
      const { items, index, missing } = find(v, slug);
      return missing ?? json({ slug, rev: revOf(v), which: v.draft ? "draft" : "published", project: items[index] });
    }),
  );

  server.registerTool(
    "check_project",
    {
      title: "Check one project before or after publishing",
      description:
        "For one project: the fields still unpublished (or, after a publish, not yet served), the text with no Hebrew, and the " +
        "claims that are unverified, without a source, or not checked for six months. Reads only.",
      inputSchema: z.strictObject({ slug: z.string().min(1).max(120) }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    safe(async ({ slug }: { slug: string }) => {
      const v = await load();
      const { items, index, missing } = find(v, slug);
      if (missing) return missing;
      const project = items[index];
      const served = (await api.get<{ content: { items: Project[] } }>("/api/content/projects")).content.items.find((p) => p.slug === slug);
      const live = v.published.items.find((p) => p.slug === slug);
      /* What the public API serves carries no claims and no fingerprints. */
      const plain = (value: unknown) => JSON.stringify(value ?? null, (k, x) => (k === "heSrc" ? undefined : x));
      const empty = (value: unknown) => plain(Array.isArray(value) && !value.length ? null : value);
      const unpublished = FIELDS.filter((f) => empty(project[f]) !== empty(live?.[f]));
      const notServed = FIELDS.filter((f) => f !== "claims" && empty(live?.[f]) !== empty(served?.[f]));
      const claims = project.claims ?? [];
      const before = new Date(Date.now() - STALE_AFTER_DAYS * 86_400_000).toISOString().slice(0, 10);
      const names = (keep: (c: Claim) => boolean) => claims.filter(keep).map((c) => c.text);
      return json({
        slug,
        unpublished,
        notServed,
        missingHebrew: untranslated(project, "").map((p) => p.slice(1)),
        claims: {
          unverified: names((c) => c.status === "hypothesis"),
          withoutSource: names((c) => c.status === "validated" && !c.source),
          stale: names((c) => c.status === "validated" && (!c.checkedAt || c.checkedAt < before)),
        },
      });
    }),
  );

  if (access !== "write") return;

  server.registerTool(
    "patch_project",
    {
      title: "Edit one project's English (draft)",
      description:
        "Changes the named English fields of one project and leaves the rest. Saved as a DRAFT of the projects document: " +
        "publish_content (key projects) makes it live. highlights, evolution, decisions, links and claims replace their whole list; Hebrew stays " +
        "with an English line that is kept or edited in place, and `droppedHebrew` names what would be lost. Write Hebrew with " +
        "put_translation. dryRun defaults to true and returns the diff and `rev`; applying needs that `rev`.",
      inputSchema: z.strictObject({
        slug: z.string().min(1).max(120),
        fact: english(160).optional(),
        description: english(600).optional(),
        status: english(120).optional().describe("The long status line on the project page"),
        problem: english(1500).nullable().optional(),
        role: english(1500).nullable().optional(),
        outcome: english(1500).nullable().optional(),
        storyLine: english(240).optional(),
        solution: english(1500).nullable().optional(),
        differentiation: english(1500).nullable().optional().describe("What sets it apart"),
        highlights: z.array(english(240)).max(8).optional(),
        evolution: z.array(z.strictObject({ when: english(24), what: english(240) })).max(8).optional().describe("How it grew, oldest first"),
        decisions: z.array(z.strictObject({ title: english(240), body: english(2000), kind: z.enum(["product", "engineering"]).optional() })).max(8).optional(),
        claims: z
          .array(
            z.strictObject({
              text: english(240),
              status: z.enum(["validated", "hypothesis"]),
              about: z.enum(["release", "store", "installs", "adoption", "other"]).optional(),
              source: url.nullable().optional(),
              checkedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
            }),
          )
          .max(20)
          .optional()
          .describe("The owner's evidence notes, never public"),
        links: z
          .array(z.strictObject({ label: english(60), url }))
          .max(8)
          .optional(),
        rev: previewRev,
        dryRun,
      }),
      annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    safe(async ({ slug, rev, dryRun: dry, ...patch }: Patch & { slug: string; rev?: string; dryRun: boolean }) => {
      const v = await load();
      const current = revOf(v);
      const refused = dry ? null : stale(rev, current);
      if (refused) return refused;
      const { items, index, missing } = find(v, slug);
      if (missing) return missing;

      const before = items[index];
      const after = patched(before, patch);
      const changes = diffFields(before, after, FIELDS);
      const kept = new Set(hebrewIn(after));
      const droppedHebrew = hebrewIn(before).filter((he) => !kept.has(he));
      const warnings = Object.entries(patch).flatMap(([k, v]) => englishWarnings(v, k));
      const out = { ...(warnings.length ? { warnings } : {}), dryRun: dry, action: "patch_project", target: `project:${slug}`, rev: current, changes, ...(droppedHebrew.length ? { droppedHebrew } : {}) };
      if (dry) return json({ ...out, note: changes.length ? "Dry run: nothing was written. Call again with this rev and dryRun: false." : "Dry run: nothing would change." });
      if (!changes.length) return json({ ...out, note: "No change; nothing written." });

      const data = { ...(v.draft ?? v.published), items: items.map((p, i) => (i === index ? after : p)) };
      await api.adminSend("PUT", "/api/admin/content/projects/draft", { data, ...(v._rev ? { _rev: v._rev } : {}) });
      return json({ ...out, rev: (await load())._rev, note: "Saved as a draft. publish_content (key projects) makes it live." });
    }),
  );
}
