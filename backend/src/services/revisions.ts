import { randomBytes } from "node:crypto";
import { couch, CouchError } from "../db/couch.js";
import { docHash } from "./audit.js";

/*
 * The published versions a publish replaced (#949), so one can be brought
 * back. One document each, appended and never changed, under
 * `revision:<target>:<ISO time>:<random>`: no existing document grows, and no
 * public query, all of which select by type, can reach one.
 *
 * A revision is written before the document it came from is overwritten: a
 * failed write then leaves a spare revision, never a lost version.
 */

export type Revision = { _id: string; type: "revision"; target: string; at: string; content: unknown };

export const REVISION_TARGET = /^(?:post:[a-z0-9]+(?:-[a-z0-9]+)*|content:(?:projects|story|site-copy))$/;
const ID = /^revision:(.+):\d{4}-\d{2}-\d{2}T[\d:.]+Z:[0-9a-f]{8}$/;

/* Keeps `was`, the live content of `target`, when `next` differs from it. */
export async function keepRevision(target: string, was: unknown, next: unknown, now = new Date()): Promise<void> {
  if (docHash(was) === docHash(next)) return;
  const at = now.toISOString();
  const id = `revision:${target}:${at}:${randomBytes(4).toString("hex")}`;
  await couch.append(id, { _id: id, type: "revision", target, at, content: was });
}

/* Newest first. */
export async function listRevisions(target: string, limit: number): Promise<Revision[]> {
  const { docs } = await couch.find<Revision>({
    selector: { _id: { $gt: `revision:${target}:`, $lt: `revision:${target}:￿` } },
    sort: [{ _id: "desc" }],
    limit,
  });
  return docs;
}

export async function getRevision(id: string): Promise<Revision | null> {
  const target = ID.exec(id)?.[1];
  if (!target || !REVISION_TARGET.test(target)) return null;
  try {
    return await couch.get<Revision>(id);
  } catch (e) {
    if (e instanceof CouchError && e.status === 404) return null;
    throw e;
  }
}
