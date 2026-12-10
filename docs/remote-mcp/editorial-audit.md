# Editorial audit of the portfolio MCP (#947)

What the MCP can edit today, where the boundaries are, and which gap belongs to
which issue under #946. Audited 2026-12-10.

## Where it lives

All in this repository. There is no separate MCP service or store.

| Piece | Path |
|---|---|
| Tool definitions (canonical) | `mcp/src/tools.ts`, copied to `backend/src/mcp/shared/` by `mcp/scripts/sync-shared.mjs` |
| Remote transport (`/mcp`, `/mcp/public`) | `backend/src/mcp/router.ts`, inside the API process, behind `MCP_REMOTE=on` |
| Local transport | `mcp/` (stdio) |
| Writes | the admin API, `backend/src/routes/admin*.ts`; no tool touches CouchDB |
| Glossary | `backend/src/i18n/glossary.json`, served as the resource `glossary://he` |

## Auth and boundaries

- Remote: OAuth 2.1 with GitHub sign-in, owner only. The consent page grants
  `mcp:read`, optionally `mcp:write`. A read grant gets no write tool, and the
  API refuses its non-GET requests as well.
- Local: `ptk_` tokens, `read` or `write`, off unless `ADMIN_API_TOKENS` is set.
- Audience, campaigns and announce settings answer only to the signed-in
  browser session.
- Every admin write is in the audit log, as hashes, not content.
- The tools reach the admin API and GitHub (area sync). No shell, host or
  cluster access.

## What can be edited

| Content | Read | Write | Draft before live | Earlier versions kept |
|---|---|---|---|---|
| Posts | `admin_list_posts`, `admin_get_post` | `save_post_draft`, `publish_post`, `unpublish_post`, `delete_post` (archive) | yes | no |
| `projects`, `story`, `site-copy` | `list_content`, `get_content` | `save_content_draft`, `publish_content`, `discard_content_draft` | yes | no |
| Areas | `admin_list_areas` | `save_area`, `delete_area` (hide), `sync_area` | no, live at once | no |
| Settings | `get_settings` | `save_settings`, `revert_settings` | no, live at once | yes |
| Media words | `list_media` | `update_media`, `delete_media` (permanent) | no, live at once | no |
| Hebrew | `list_translations`, `get_translation` | `put_translation`, `ack_translation` | posts and content documents; areas and media are live | no |

## Gaps

| Gap | Issue |
|---|---|
| A project is addressed only by list position inside the whole `projects` document; no typed read or patch by slug | #948 |
| No write takes the revision the dry run was made against. Each apply re-reads, so a change in between is overwritten, and `publish_content` / `publish_post` can put live a draft nobody previewed | #948 (project tools), #949 (the rest) |
| `save_content_draft` has no server-side dry run: a misspelled key shows as a change, and the schema then drops it silently | #949 |
| Content documents and posts keep no published history, so a publish cannot be rolled back | #949 |
| The glossary is a resource only; clients that do not read MCP resources never see it | #950 |
| Wrong-language text is not detected | #950 |
| One `description` / `problem` / `role` / `outcome` per project; no vision, differentiation, evolution or release-note fields | #951 |
| Nothing records the source or date of a claim, or checks links and rendered pages after a publish | #952 |
| No scheduled freshness audit | #953 |

## Fixed while auditing

- `save_post_draft` wrote the live fields of a published post (#955).
- The `get_content` and `save_content_draft` examples named paths that do not
  exist (`projects.0.title`, `story.beats.2`). A test now resolves every example
  against the seed documents.
