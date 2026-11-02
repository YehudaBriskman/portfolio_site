import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import ContributionCity from "@/components/city/ContributionCity";
import { contributionYear, type ContributionYear } from "@/services/contributions";

/*
 * jsdom has no layout, no 3D and no scroll-driven animation, so the city
 * itself is verified in a browser and photographed in `docs/`. Three things
 * can be checked here, and all three are the ones that break silently.
 *
 * That the chart has a text equivalent at all, and that it stays attached to
 * the same numbers the scene is drawn from. A `aria-hidden` scene with a
 * caption that has drifted is a chart with no accessible content, and nothing
 * on screen would show it.
 *
 * That an unavailable year draws the empty lattice and says why, rather than
 * drawing nothing or drawing a year of noughts.
 *
 * And the three off-switches, asserted against the stylesheet text for the
 * reason the pile's suite gives at length: every one of them is an at-rule,
 * jsdom resolves none of them, and the failure they exist to prevent — a city
 * welded to a scroll position that will never tick — is invisible to a DOM
 * query.
 */

vi.mock("@/services/contributions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/contributions")>();
  return { ...actual, contributionYear: vi.fn() };
});

const fetchYear = vi.mocked(contributionYear);

const SOURCE = readFileSync(
  resolve(process.cwd(), "src/components/city/ContributionCity.module.css"),
  "utf8",
);

/* Comments out. This stylesheet argues at length about what it does not do,
   so a check for a declaration has to be a check on the declarations and not
   on the prose beside them. */
const CSS = SOURCE.replace(/\/\*[\s\S]*?\*\//g, "");

function days(counts: number[], start = "2026-01-04") {
  const t0 = Date.parse(`${start}T00:00:00Z`);
  return counts.map((count, i) => ({
    date: new Date(t0 + i * 86400000).toISOString().slice(0, 10),
    count,
  }));
}

const YEAR: ContributionYear = {
  from: "2026-01-04",
  to: "2026-01-10",
  total: 21,
  days: days([0, 1, 2, 3, 4, 5, 6]),
  fetchedAt: "2026-11-01T00:00:00.000Z",
  error: null,
};

const UNAVAILABLE: ContributionYear = {
  from: null,
  to: null,
  total: null,
  days: [],
  fetchedAt: "2026-11-01T00:00:00.000Z",
  error: "The contribution year could not be read from GitHub.",
};

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ContributionCity />
    </QueryClientProvider>,
  );
}

describe("ContributionCity", () => {
  it("draws one cell per real day and invents none", async () => {
    fetchYear.mockResolvedValue(YEAR);
    const { container } = mount();
    await waitFor(() => expect(container.querySelectorAll("[data-step]")).toHaveLength(7));
  });

  it("keeps the scene out of the accessibility tree and the numbers in it", async () => {
    fetchYear.mockResolvedValue(YEAR);
    const { container } = mount();

    await screen.findByText(/21 contributions over 7 days/);
    /* Every cell is inside the hidden scene: 365 unlabelled divs are not a
       chart's accessible content and must not pretend to be. */
    /* Through the frame, because the section head's hairline is aria-hidden
       too and is the first match in document order. */
    const scene = container.querySelector('[data-city] > [aria-hidden="true"]');
    expect(scene).not.toBeNull();
    for (const cell of container.querySelectorAll("[data-step]")) {
      expect(scene?.contains(cell)).toBe(true);
    }
  });

  it("names the window and the busiest day in the caption", async () => {
    fetchYear.mockResolvedValue(YEAR);
    mount();
    /* 10 January is the last day of the fixture and its busiest, at 6. */
    await screen.findByText(/4 January 2026 to 10 January 2026/);
    await screen.findByText(/busiest is 10 January 2026, at 6/);
  });

  it("offers the year as a table, open to anyone rather than hidden from sight", async () => {
    fetchYear.mockResolvedValue(YEAR);
    mount();
    await screen.findByText("The year as a table");
    const row = (await screen.findByRole("rowheader", { name: "January 2026" })).closest("tr");
    expect(row?.textContent).toContain("21");
  });

  it("draws the empty lattice and the server's own sentence when the year is absent", async () => {
    fetchYear.mockResolvedValue(UNAVAILABLE);
    const { container } = mount();

    await screen.findByText("The contribution year could not be read from GitHub.");
    /* 53 weeks of paving, because the empty state is this chart with no data
       in it and not a missing chart. */
    await waitFor(() => expect(container.querySelectorAll("[data-step]")).toHaveLength(53 * 7));
    expect(container.querySelectorAll('[data-step]:not([data-step="0"])')).toHaveLength(0);
    /* And the act is switched off from the data side: there is nothing to
       raise, so a camera move over an empty plane would be the chart
       performing the absence of its own data. */
    expect(container.querySelector('[data-city="empty"]')).not.toBeNull();
  });

  it("offers no table when there is no year to tabulate", async () => {
    fetchYear.mockResolvedValue(UNAVAILABLE);
    mount();
    await screen.findByText("The contribution year could not be read from GitHub.");
    expect(screen.queryByText("The year as a table")).toBeNull();
  });

  it("carries BOTH halves of a dark act, because one without the other is silent", async () => {
    /*
     * The year is the page's second dark act, and the two classes that make
     * one are not interchangeable.
     *
     * `.on-panel` re-points the palette AND restates `color`, which is the
     * half that matters: `color` inherits as a computed value, so redefining
     * `--ink` on a subtree does not re-ink text that already resolved on
     * `<body>`. Without it the act is near-black type on a near-black ground.
     *
     * `data-chrome="dark"` is the hook `nav/useDarkChrome.ts` observes to
     * switch the nav island's material as the section passes under it.
     * Without it the bar stays in its paper material over the dark act.
     *
     * Neither failure throws, and the first one is invisible in jsdom, which
     * is the whole reason this assertion is on the markup.
     */
    fetchYear.mockResolvedValue(YEAR);
    const { container } = mount();
    await waitFor(() => expect(container.querySelectorAll("[data-step]")).toHaveLength(7));

    const section = container.querySelector("section#year");
    expect(section).not.toBeNull();
    expect(section).toHaveClass("on-panel");
    expect(section).toHaveAttribute("data-chrome", "dark");

    /* And the measure is one level in, not on the section itself. With
       `.on-panel` and `.wrap` on one element the dark ground would be a
       1152px rectangle standing on paper instead of dropping out from under
       the act edge to edge — the argument is in `Work.tsx`. */
    expect(section).not.toHaveClass("wrap");
    expect(section?.querySelector(":scope > .wrap")).not.toBeNull();
  });

  it("puts no focus stop in the scene", async () => {
    fetchYear.mockResolvedValue(YEAR);
    const { container } = mount();
    await waitFor(() => expect(container.querySelectorAll("[data-step]")).toHaveLength(7));
    /* The only thing a reader can tab to in this section is the table's own
       control. 365 tab stops is not access to a chart. */
    expect(container.querySelectorAll("a, button, [tabindex]")).toHaveLength(0);
    expect(container.querySelectorAll("summary")).toHaveLength(1);
  });
});

describe("the stylesheet's three off-switches", () => {
  /*
   * Each has to cancel the animation outright AND take the storey to zero. The
   * second half is the one that is easy to lose: cancelling the animation
   * flattens the scene's own turn and does nothing to 365 children each
   * carrying a static `translateZ`, which with the perspective still in place
   * would stand them out of the page toward the reader.
   */
  const switches: [string, RegExp][] = [
    ["@supports not (animation-timeline: view())", /@supports not \(animation-timeline: view\(\)\)/],
    ["prefers-reduced-motion", /@media \(prefers-reduced-motion: reduce\)/],
    ["body.motion-paused", /body\.motion-paused/],
  ];

  for (const [name, re] of switches) {
    it(`${name} exists`, () => {
      expect(CSS).toMatch(re);
    });
  }

  it("every block that cancels the animation also flattens the storey", () => {
    const cancels = CSS.split(/\banimation-name:\s*none\b/).length - 1;
    const flattens = CSS.split(/--city-storey:\s*0px/).length - 1;
    /* Four of each: the three switches plus the data-side exit for an
       unavailable year, and the forced-colors block makes five. They are
       counted together rather than parsed into rules because the failure
       being guarded is one of them being added without the other. */
    expect(cancels).toBeGreaterThanOrEqual(3);
    expect(cancels).toBe(flattens);
  });

  it("names its keyframes in a literal animation-name and never through a var()", () => {
    /* CSS Modules scopes `@keyframes` identifiers and rewrites the bare
       `animation-name` declarations it can see. A name written inside `var()`
       survives that rewrite verbatim and then points at a keyframe that no
       longer exists — silently, with the timeline and the range both correct
       and the transform `none` at every point. */
    expect(CSS).toMatch(/animation-name:\s*city-raise/);
    expect(CSS).not.toMatch(/animation-name:\s*var\(/);
  });

  it("carries a second measured ramp for the dark ground it now stands on", () => {
    /*
     * The grid's cells are ink over the ground, so the ramp inverts when the
     * ground does — and two things do not invert with it. The empty day is a
     * literal recess, and the wall composites a fixed overlay over the band.
     * Both are checked here because both fail as a DRAWING rather than as an
     * error: an empty day lighter than its first band reverses the first step
     * of a five-swatch scale, and a wall lighter than its own roof draws lit
     * sides under dark tops.
     */
    expect(CSS).toMatch(/background:\s*rgb\(var\(--canvas-3\)\)/);
    expect(CSS).not.toMatch(/var\(--paper-3\)/);

    /* The wall, on paper: the band with 0.45 of the INK over it. On the dark
       act: the band with 0.45 of the GROUND over it, written as the same
       0.45 read the other way. */
    expect(CSS).toMatch(/--city-shade:\s*calc\(var\(--city-a\) \+ 0\.45/);
    expect(CSS).toMatch(/--city-shade:\s*calc\(var\(--city-a\) \* 0\.55\)/);

    /* Four bands on each ground, and the dark ramp is keyed on the ground
       rather than on an attribute of this component's own. */
    const paper = CSS.match(/^\.cell\[data-step="\d"\] \{ --city-a: [\d.]+; \}$/gm) ?? [];
    const panel = CSS.match(/^:global\(\.on-panel\) \.cell\[data-step="\d"\] \{ --city-a: [\d.]+; \}$/gm) ?? [];
    expect(paper).toHaveLength(4);
    expect(panel).toHaveLength(4);

    /* Monotonic on both, which is what makes a taller column always a busier
       day on either ground. */
    for (const set of [paper, panel]) {
      const alphas = set.map((rule) => Number(rule.match(/--city-a: ([\d.]+)/)![1]));
      expect(alphas).toEqual([...alphas].sort((a, b) => a - b));
    }
  });

  it("has no duration and no delay on a progress-driven animation", () => {
    /* Both are ignored outright under a view timeline — the range is the
       clock — so either one appearing here is a line someone wrote believing
       it did something. */
    expect(CSS).not.toMatch(/animation-duration:/);
    expect(CSS).not.toMatch(/animation-delay:/);
  });

  it("flattens with a scale that is small rather than one that is singular", () => {
    /* `scaleZ(0)` has no inverse, and a singular matrix on a `preserve-3d`
       subtree leaves everything below it undefined rather than flat. */
    expect(CSS).toMatch(/--city-flat:\s*0\.001/);
    expect(CSS).not.toMatch(/scaleZ\(0\)/);
  });
});
