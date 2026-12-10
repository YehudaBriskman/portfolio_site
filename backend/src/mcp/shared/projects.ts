// GENERATED from mcp/src/projects.ts by mcp/scripts/sync-shared.mjs. Edit that file and rerun the script.
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { PortfolioApi } from "./api.js";
import { diffFields } from "./diff.js";
import { dryRun, fail, json, safe, type ToolAccess } from "./tools.js";

/*
 * One project at a time (#948), by its slug, inside the `projects` content
 * document. Writes are English and go to the document's draft; Hebrew is
 * put_translation's. The limits mirror ProjectSchema in
 * backend/src/schemas/site-content.ts, so a dry run refuses what the server
 * would.
 */

type Text = { en: string; he?: string; heSrc?: string };
type Link = { label: Text | string; url: string };
type Decision = { title: Text; body: Text };
type Project = Record<string, unknown> & { slug: string; highlights?: Text[]; links?: Link[]; decisions?: Decision[] };
type ProjectsView = { _rev: string | null; published: { items: Project[] }; draft: { items: Project[] } | null };

/* A document never saved has no revision; the caller still has one to name. */
const UNSAVED = "unsaved";

const TEXT_FIELDS = ["fact", "description", "status", "problem", "role", "outcome", "storyLine"] as const;
const FIELDS = [...TEXT_FIELDS, "highlights", "decisions", "links"] as const;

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
  decisions?: { title: string; body: string }[];
  links?: { label: string; url: string }[];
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
    out.decisions = titles.map((title, i) => ({ title, body: bodies[i] }));
  }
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
      return missing ?? json({ slug, rev: v._rev ?? UNSAVED, which: v.draft ? "draft" : "published", project: items[index] });
    }),
  );

  if (access !== "write") return;

  server.registerTool(
    "patch_project",
    {
      title: "Edit one project's English (draft)",
      description:
        "Changes the named English fields of one project and leaves the rest. Saved as a DRAFT of the projects document: " +
        "publish_content (key projects) makes it live. highlights, decisions and links replace their whole list; Hebrew stays " +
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
        highlights: z.array(english(240)).max(8).optional(),
        decisions: z.array(z.strictObject({ title: english(240), body: english(2000) })).max(8).optional(),
        links: z
          .array(z.strictObject({ label: english(60), url: z.string().url().max(500).regex(/^(https?:\/\/|mailto:)/i) }))
          .max(8)
          .optional(),
        rev: z.string().max(80).optional().describe("The `rev` of the dry run; required to apply"),
        dryRun,
      }),
      annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    safe(async ({ slug, rev, dryRun: dry, ...patch }: Patch & { slug: string; rev?: string; dryRun: boolean }) => {
      if (!dry && !rev) return fail("Applying needs `rev`: run the dry run first and pass the `rev` it returns.");
      const v = await load();
      const current = v._rev ?? UNSAVED;
      if (!dry && rev !== current) return fail("The projects document changed since the preview. Run the dry run again.");
      const { items, index, missing } = find(v, slug);
      if (missing) return missing;

      const before = items[index];
      const after = patched(before, patch);
      const changes = diffFields(before, after, FIELDS);
      const kept = new Set(hebrewIn(after));
      const droppedHebrew = hebrewIn(before).filter((he) => !kept.has(he));
      const out = { dryRun: dry, action: "patch_project", target: `project:${slug}`, rev: current, changes, ...(droppedHebrew.length ? { droppedHebrew } : {}) };
      if (dry) return json({ ...out, note: changes.length ? "Dry run: nothing was written. Call again with this rev and dryRun: false." : "Dry run: nothing would change." });
      if (!changes.length) return json({ ...out, note: "No change; nothing written." });

      const data = { ...(v.draft ?? v.published), items: items.map((p, i) => (i === index ? after : p)) };
      await api.adminSend("PUT", "/api/admin/content/projects/draft", { data, ...(v._rev ? { _rev: v._rev } : {}) });
      return json({ ...out, rev: (await load())._rev, note: "Saved as a draft. publish_content (key projects) makes it live." });
    }),
  );
}
