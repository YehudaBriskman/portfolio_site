/* Replaces paragraphs.ts. Every sentence here should survive a hiring manager
   asking "prove it". No adjectives that can't be checked. */

import type { LineMove } from "@/components/motion/lineMoves";

export const contact = {
  email: "yehuda@yehudabriskman.com",
  location: "Tel Aviv, Israel",
  availability: "Open to interesting conversations",
  /* A duration, so it lives here rather than in the markup — the label schema
     forbids a count or a duration being typed into a component. It is also a
     promise, which is the other reason it belongs in one place: it has to be
     changed in one place when it stops being true. */
  replyWithin: "Usually within a day",
};

/*
 * Object zero: the collection names itself.
 *
 * The title plate carries the same three-part label as every project and every
 * note — name, one line of fact, a mono field line — and the rules about what
 * may go in it are on the type in `components/gallery/objectLabel.ts`. The one
 * that bit hardest here: fact, not pitch. This used to open with "Built to be
 * used.", which is a claim, and a claim on the first screen of a gallery is the
 * single thing that breaks the grammar — every other label on the page states
 * what a thing is and refuses to argue for it, so this one does too.
 *
 * Only the parts that cannot be counted live here. Any count the site prints
 * is derived from `data/projects.ts` (see `data/specs.ts`), because a count
 * typed into content is a count that is wrong the first time the table
 * changes and nobody notices.
 */
export const plate = {
  /**
   * The owner's name, written once. It is the plate's `h1` (`plateTitle`
   * below takes it from here), and the string every other place on the site
   * that names him is checked against.
   */
  name: "Yehuda Briskman",
  /**
   * Where the work is done, and the country rather than the city on purpose:
   * `contact.location` already says Tel Aviv for anyone who needs it, and a
   * field line is read cropped, so the first field has to be the one that
   * still means something on its own.
   */
  where: "Israel",
  /**
   * The first year there was shipped work to point at.
   *
   * Stated rather than derived, and the only number on the plate that is.
   * `data/projects.ts` starts in 2024 because that is as far back as its six
   * entries go, not because nothing shipped before them — deriving this from
   * the table would print a career that began two years after it did.
   *
   * Confirmed by the author, which is the only way this one can be checked.
   * Every other figure on the plate recomputes itself when the table changes;
   * this one does not, so it is the one to re-ask about rather than trust.
   */
  shippingSince: 2021,
};

/*
 * What the plate's `h1` says: the owner's name, set large (#347). It said
 * PORTFOLIO from issue #100 until then.
 *
 * WHAT CHANGED, AND WHAT IT COSTS
 * -------------------------------
 * #100 traded the name for the category: PORTFOLIO at 158px in the `h1`, the
 * name demoted to an 18px fact line, on the argument that a stranger learns
 * what the site is before whose it is. #347 reverses that. The owner's
 * decision: the name leads and "Portfolio" is secondary. The reasons are the
 * ones #100 itself listed as its cost — the `h1` is the page's accessible
 * name and its strongest on-page signal, and "Portfolio" names nothing a
 * search or a screen reader can tell apart from any other portfolio.
 *
 * The cost, stated rather than hidden: the name cannot be as big as the word
 * was. It is two words and fifteen characters — 10.90em in Audiowide at the
 * display tracking, against PORTFOLIO's 6.41em — so at the one-line widths
 * the display size drops from 158px to 92px at 1440x900. Below 700px it does
 * the other thing: it breaks by word onto two lines (BRISKMAN, the longer
 * word, is 5.91em), and each line is a little larger than PORTFOLIO was.
 * The rungs and their arithmetic are in `Hero.module.css`; the `.composition`
 * height at the five measured sizes is in the PR for #347.
 *
 * "Portfolio" did not leave the page. It is the first word of the fact line,
 * the slot the label schema reserves for "what the thing is", which is what
 * the word always was. The wording after it is unchanged.
 *
 * `name`: `plate.name`, so the name is still written in this file once. Cased
 * here and uppercased by the plate scale, so a screen reader announces a name
 * rather than a shout. On /he it stays the Latin spelling in the Latin
 * display face, as the brand word did; the Hebrew spelling (`NAME_HE`) still
 * leads the Hebrew `<title>` and is in the JSON-LD, but no longer sits in the
 * Hebrew fact line, which no longer names him — `withHebrewName` is a no-op
 * on it and applies again if the copy is edited to name him.
 *
 * Content store: the hero's title and fact are seeded once (see
 * `heroHebrew`), so a running site keeps its stored "Portfolio" title until
 * it is changed in Admin > Site copy. This file is the seed, not the live
 * value.
 */
export const plateTitle = {
  name: plate.name,
  fact: "Portfolio — AI R&D team lead",
} as const;

/*
 * What the light in the hero's end corner says, one phrase at a time.
 *
 * The owner's brief for that corner: "a modern light circle or something like
 * that, maybe some nice comments like 'Technology'", in the voice of his
 * GitHub profile README — "Full-Stack Engineer · Technical Lead · Product
 * Builder", and its motto, "Build boldly. Question assumptions. Keep
 * improving." These are that voice, cut to what fits beside a light.
 *
 * NOT A DATASHEET
 * ---------------
 * The corner used to carry a fact with a label over it. These are not facts
 * and do not pretend to be: they are the README's asides, which is why they
 * are set in the text face and the soft ink rather than in the field line's
 * voice — a phrase dressed as a spec would be a sixth fact on a screen whose
 * field line is capped at three.
 *
 * THE EMPLOYER IS NEVER NAMED ON THIS SITE. The owner's current employer is
 * not public information — not here, not in `about.intro`, not in the
 * crawlable echo in `backend/src/routes/seo.route.ts`, not in a render under
 * `docs/`. Say what the work is, never whose it is. The corner these phrases
 * replace once named it, which is how that rule came to be written.
 *
 * WHY THEY ARE SHORT
 * ------------------
 * At 320px the corner frame is 278px and the ask in the other corner needs
 * 104px of it, so the longest phrase here sets the end block's width and has
 * to leave the ask room: "Product builder" is about 115px in the text face at
 * 0.875rem, and every phrase is held to roughly that. A longer one would not
 * wrap — the phrases are `nowrap`, because a phrase that breaks while it
 * fades reads as two — it would squeeze the ask instead. Re-shoot at 320
 * after changing this list.
 *
 * The first phrase is the one shown when motion is off and before the hero
 * has finished arriving, so it is the one that has to stand on its own.
 */
export const heroPhrases = [
  "Integrations",
  "Product builder",
  "Build boldly",
  "Applied AI",
  "Keep improving",
] as const;

/*
 * The hero's Hebrew, from the owner's approved copy review (#248). It is the
 * store's first state only: the seed writes a document once, so on a running
 * site these are entered in Admin > Site copy, under each field's Hebrew.
 *
 * Left out on purpose, so they stay English and are marked as such:
 * "Portfolio" (the brand word, now the first word of the fact line, kept Latin in both
 * languages), and the mottos "Build boldly" and "Keep improving", which have
 * no Hebrew the owner has approved.
 */
export const heroHebrew: {
  where: string;
  fact: string;
  phrases: Partial<Record<(typeof heroPhrases)[number], string>>;
  replyWithin: string;
  aboutHeading: string;
} = {
  where: "ישראל",
  fact: "Portfolio — ראש צוות מו״פ AI",
  phrases: { Integrations: "אינטגרציות", "Product builder": "בונה מוצרים", "Applied AI": "בינה מלאכותית יישומית" },
  replyWithin: "בדרך כלל תוך יום",
  aboutHeading: "איך אני עובד",
};

/*
 * "How I work", as short sections read the way /story is read (#157).
 *
 * Every `lines` entry is one paragraph, written by the pen on its own clock,
 * so a line is kept to a sentence or two: a short paragraph gets more scroll
 * per word, and the section reads as a run of beats rather than as a wall.
 * The words are the ones the section has always carried, cut at sentence
 * boundaries and not rewritten, so the crawlable echo in
 * `backend/src/routes/seo.route.ts` still says the same thing.
 *
 * The role is "AI R&D team lead" and nothing more specific — see the
 * employer rule above `heroPhrases`.
 */
/*
 * Each section and principle may carry its own `line` — the living line's
 * moves there (#191, vocabulary in `motion/lineMoves.ts`). Without one it
 * takes `approachLine`'s default below, so a section added later, by hand
 * or from the admin panel (#163), still draws a line.
 */
export type ApproachSection = { label: string; lines: string[]; line?: LineMove[] };
export type ApproachPrinciple = { claim: string; lines: string[]; line?: LineMove[] };

/**
 * The living line through "How I work" (#191), as data.
 *
 * It comes in from the left edge of the page (the start edge; owner,
 * 2026-11-03): a full-bleed marker in the section's top padding
 * (`data-line-origin="approach-enter"`) is where its `enter` move starts,
 * off the edge; it runs in above the head, turns down into the head's
 * lane and comes down beside the head, then back under it — round the
 * heading and its role line; then lane to lane through the short
 * sections; then once round each principle's figure. (It started behind
 * the work run's centre until #276, and on a full-width strand of its own
 * across the head in #276, which the owner had removed.)
 *
 * The lanes alternate counted back from the last short section, so that one
 * is always on the start side — the rail's side — and the line reaches the
 * first figure from outside the rail. From the end lane it would meet the
 * circle on its inner side and run down the gutter beside the claim.
 */
const approachLane = (k: number, last: number) => ((last - k) % 2 === 0 ? "start" : "end");

export const approachLine = {
  /** In from the start edge, turning down into the head's own lane. */
  from: (last: number) => ({
    selector: "[data-line-origin='approach-enter']",
    moves: [{ move: "enter", side: "start", lane: approachLane(0, last), overhang: 96, r: 28 }] as LineMove[],
  }),
  /** The head is k = 0, the short sections 1…last. */
  section: (k: number, last: number): LineMove[] => [{ move: "line-to", lane: approachLane(k, last) }],
  principle: [{ move: "circle-around", pad: 12 }] as LineMove[],
};

export const about: {
  heading: string;
  intro: ApproachSection[];
  principles: ApproachPrinciple[];
} = {
  heading: "How I work",
  intro: [
    {
      label: "Now",
      lines: [
        "I'm an AI R&D team lead and a software engineer in Tel Aviv.",
        "I lead an AI research and development team, and I still write and review code every day. I never wanted the version of the job where you stop.",
        "Most of my work is where systems meet: integrations, architecture, and turning AI research into software people use.",
      ],
    },
    {
      label: "Before",
      lines: ["Before that I led a software team that built end-to-end systems and AI-integrated applications, and I was a full-stack engineer at Momentum Tailored Solutions."],
    },
    {
      label: "Outside work",
      lines: [
        "Outside work I ship my own products end to end: WindoM, a Chrome extension published in the Web Store, and Bothy, a console that reports what's running by asking Docker rather than by reading a list someone has to remember to update.",
        "The newest one is MAO, a game about researching and inventing magic.",
      ],
    },
  ],
  /* Three claims, each defensible in an interview because each is a thing that
     actually exists in a repository. */
  principles: [
    {
      claim: "Install from empty, every time",
      lines: [
        "Every pull request on Bothy clones the repository into an empty directory, runs the three-line install and nothing else, then runs every test in the tree against whatever came up.",
        "A nightly job repeats it at a path with a space in it and at a six-level-deep path, because every portability bug that repo has had looked fine at exactly one path.",
      ],
    },
    {
      claim: "A check that cannot fail is not a check",
      lines: [
        "One CI job exists only to plant a mutation and require another job to catch it.",
        "A green suite and a suite that is incapable of going red look identical from the outside, so I make the difference explicit.",
      ],
    },
    {
      claim: "Generated, never committed",
      lines: [
        "Credentials are generated at install time rather than shipped as placeholders to fill in.",
        "The bootstrap prints which keys it wrote and never their values, so there is no default password to forget about.",
      ],
    },
  ],
};

/*
 * The footer's own copy (#163), moved out of `SiteFooter.tsx` so the admin
 * can edit it. The "Pages" column is navigation, not copy, and stays in the
 * component; the "Elsewhere" column is `data/links.ts`.
 */
export const footer = {
  work: [
    { label: "WindoM", url: "https://windom.app", note: "Chrome Web Store" },
    { label: "Bothy", url: "https://github.com/YehudaBriskman/Bothy", note: "Self-hosted" },
  ],
  /* Every claim here is checkable, which is the point of the page. */
  colophon:
    "Built with React and TypeScript. Runs on a single Arm machine I administer myself, behind Traefik and cert-manager, with the content in CouchDB.",
  colophonNote: "No trackers. No cookie banner, because there are no cookies.",
  place: "Tel Aviv, Israel",
};
