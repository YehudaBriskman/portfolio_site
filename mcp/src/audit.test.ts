import { audit, report, untranslated } from "./audit.js";

const SITE = "https://site.test";
const project = {
  slug: "windom",
  title: "WindoM",
  state: "in-use",
  link: "https://windom.test",
  github: "https://github.com/o/windom",
  links: [{ url: "https://store.test/x" }],
  status: { en: "Live", he: "פעיל" },
  highlights: [{ en: "Published, v1.5.1", he: "פורסם, v1.5.1" }],
};
const bundle = { projects: { items: [project] }, story: {}, siteCopy: {} };

function web(over: Record<string, [number, unknown]> = {}) {
  const ok: Record<string, [number, unknown]> = {
    [`${SITE}/api/content`]: [200, bundle],
    [`${SITE}/projects/windom`]: [200, "<title>WindoM · Y</title>"],
    [`${SITE}/he/projects/windom`]: [200, "<title>WindoM · י</title>"],
    "https://windom.test": [200, ""],
    "https://store.test/x": [200, ""],
    "https://github.com/o/windom": [200, ""],
    "https://api.github.com/repos/o/windom": [200, { archived: false }],
    "https://api.github.com/repos/o/windom/releases/latest": [200, { tag_name: "v1.5.1" }],
    ...over,
  };
  return async (url: string) => {
    const [status, body] = ok[url] ?? [404, ""];
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  };
}

describe("freshness audit (#953)", () => {
  it("finds nothing on a site in order", async () => {
    expect(await audit(SITE, web())).toEqual([]);
    expect(report([])).toBe("");
  });

  it("reports a gone link and a missing Hebrew page, not a bot wall", async () => {
    const found = await audit(SITE, web({ "https://windom.test": [404, ""], "https://store.test/x": [403, ""], [`${SITE}/he/projects/windom`]: [404, ""] }));
    expect(found.map((f) => f.id)).toEqual(["link:windom:https://windom.test", `page:${SITE}/he/projects/windom`]);
    expect(report(found)).toContain("## high");
  });

  it("reports metadata drift: an archived repository and an older version named", async () => {
    const found = await audit(
      SITE,
      web({
        "https://api.github.com/repos/o/windom": [200, { archived: true }],
        "https://api.github.com/repos/o/windom/releases/latest": [200, { tag_name: "v2.0.0" }],
      }),
    );
    expect(found.map((f) => f.id)).toEqual(["archived:windom", "release:windom:1.5.1"]);
  });

  it("says when the content itself does not load", async () => {
    const found = await audit(SITE, web({ [`${SITE}/api/content`]: [502, ""] }));
    expect(found).toHaveLength(1);
    expect(found[0].severity).toBe("high");
  });

  it("names untranslated text by slug", () => {
    expect(untranslated([{ slug: "a", fact: { en: "x" }, status: { en: "y", he: "ז" } }], "projects")).toEqual(["projects.a.fact"]);
  });
});
