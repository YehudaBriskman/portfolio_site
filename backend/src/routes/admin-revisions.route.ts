import { Router } from "express";
import { asyncHandler } from "../middlewares/asyncHandler.js";
import { getRevision, listRevisions, REVISION_TARGET } from "../services/revisions.js";

/*
 * Reading the published history (#949), under /api/admin/revisions, behind the
 * admin router's gate. Restoring is not a route: a client saves a revision's
 * content as a draft and publishes it like any other edit.
 *
 *   GET /?target=post:<slug>|content:<key>   newest first
 *   GET /:id                                  one, with its content
 */

const router = Router();

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const target = typeof req.query.target === "string" ? req.query.target : "";
    if (!REVISION_TARGET.test(target)) return res.status(400).json({ ok: false, error: "invalid target" });
    const items = (await listRevisions(target, 50)).map((r) => ({
      id: r._id,
      at: r.at,
      ...(target.startsWith("post:") ? { title: (r.content as { title?: string }).title } : {}),
    }));
    res.set("Cache-Control", "no-store").json({ ok: true, items });
  }),
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const revision = await getRevision(req.params.id);
    if (!revision) return res.status(404).json({ ok: false, error: "Not Found" });
    res.set("Cache-Control", "no-store").json({ ok: true, revision });
  }),
);

export default router;
