// GENERATED from mcp/src/revisions.ts by mcp/scripts/sync-shared.mjs. Edit that file and rerun the script.
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ApiError, type PortfolioApi } from "./api.js";
import { diffFields, lineDiff } from "./diff.js";
import { CONTENT_FIELDS, dryRun, fail, json, pending, previewRev, revOf, safe, stale, type AdminPost, type ToolAccess } from "./tools.js";

/*
 * The published history (#949): what a publish replaced, and bringing one
 * back. A restore only ever writes a DRAFT; publishing it is the usual step.
 */

const target = /^revision:(post|content):([a-z0-9-]+):[0-9TZ:.-]+:[0-9a-f]{8}$/;

type ContentView = { _rev: string | null; published: unknown; draft: unknown | null };

export function registerRevisionTools(server: McpServer, api: PortfolioApi, access: ToolAccess) {
  server.registerTool(
    "list_revisions",
    {
      title: "List earlier published versions",
      description:
        "The versions a publish replaced, newest first, for one post (type post, id its slug) or content document " +
        "(type content, id projects, story or site-copy). restore_revision takes an id from here.",
      inputSchema: z.strictObject({ type: z.enum(["post", "content"]), id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(120) }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    safe(async ({ type, id }: { type: "post" | "content"; id: string }) =>
      json(await api.adminGet("/api/admin/revisions", { target: `${type}:${id}` })),
    ),
  );

  if (access !== "write") return;

  server.registerTool(
    "restore_revision",
    {
      title: "Restore an earlier version (draft)",
      description:
        "Saves an earlier published version as the DRAFT of its post or content document, replacing any pending draft. " +
        "Nothing is live until publish_post or publish_content. dryRun defaults to true and returns the diff and `rev`.",
      inputSchema: z.strictObject({ revision: z.string().max(200).regex(target, "an id from list_revisions"), rev: previewRev, dryRun }),
      annotations: { destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    safe(async ({ revision, rev, dryRun: dry }: { revision: string; rev?: string; dryRun: boolean }) => {
      const [, type, id] = target.exec(revision)!;
      const { content } = (await api.adminGet<{ revision: { content: Record<string, unknown> } }>(`/api/admin/revisions/${revision}`)).revision;

      let current: string;
      let changes: unknown[];
      let write: () => Promise<unknown>;
      if (type === "post") {
        const post = await api.adminGet<{ post: AdminPost }>(`/api/admin/posts/${id}`).catch((e) => {
          if (e instanceof ApiError && e.status === 404) return null;
          throw e;
        });
        if (!post) return fail(`No post "${id}".`);
        current = revOf(post.post);
        changes = diffFields(pending(post.post), content, CONTENT_FIELDS);
        write = () => api.adminSend("PUT", `/api/admin/posts/${id}/draft`, { ...content, _rev: post.post._rev });
      } else {
        const v = await api.adminGet<ContentView>(`/api/admin/content/${id}`);
        current = revOf(v);
        const [from, to] = [v.draft ?? v.published, content].map((d) => JSON.stringify(d, null, 2));
        changes = from === to ? [] : [{ field: id, lines: lineDiff(from, to) }];
        write = () => api.adminSend("PUT", `/api/admin/content/${id}/draft`, { data: content, ...(v._rev ? { _rev: v._rev } : {}) });
      }

      const out = { dryRun: dry, action: "restore_revision", target: `${type}:${id}`, rev: current, changes };
      if (dry) return json({ ...out, note: changes.length ? "Dry run: nothing was written." : "Dry run: nothing would change." });
      const refused = stale(rev, current);
      if (refused) return refused;
      if (!changes.length) return json({ ...out, note: "No change; nothing written." });
      await write();
      return json({ ...out, note: `Saved as a draft. ${type === "post" ? "publish_post" : "publish_content"} makes it live.` });
    }),
  );
}
