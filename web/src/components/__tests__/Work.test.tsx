import { describe, expect, it } from "vitest";
import { homeProjects, merge } from "@/hooks/useProjects";
import { seedProjects } from "@/data/projects";

/*
 * The home page's run shows the projects the owner picked (2026-12-30), in the
 * catalogue's order: as many as are picked, not a fixed number.
 */
const shown = (home: (slug: string) => boolean) =>
  homeProjects(merge([], seedProjects.map((p) => ({ ...p, home: home(p.slug) })))).map((p) => p.collection.slug);

describe("the projects on the home page", () => {
  it("are the picked ones, however many", () => {
    expect(shown(() => true)).toHaveLength(seedProjects.length);
    expect(shown((s) => s === "icaros" || s === "mao")).toEqual(["mao", "icaros"]);
    expect(shown(() => false)).toEqual([]);
  });

  it("include one saved before the choice existed", () => {
    const old = seedProjects.map(({ home: _home, ...p }) => p);
    expect(homeProjects(merge([], old))).toHaveLength(seedProjects.length);
  });

  it("start as everything but the two learning projects", () => {
    expect(homeProjects(merge([], seedProjects)).map((p) => p.collection.slug)).toEqual(["windom", "bothy", "mao", "portfolio-site", "oci-free"]);
  });
});
