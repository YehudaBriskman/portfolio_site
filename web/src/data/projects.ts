import { stateKey } from "@/content/schema";
import type { LabelField } from "@/components/gallery/objectLabel";
import type { Collection } from "@/services/blog";

/*
 * The seed table.
 *
 * The entries below are the fallback behind /projects, not its source of truth:
 * a published `kind: "project"` collection with the same slug wins outright (see
 * `useProjects`). They exist because the collections database can be empty and a
 * portfolio whose Projects page is blank is worse than one that is slightly
 * stale. Anything a seed cannot know — stars, releases, last push, notes, docs —
 * is simply absent until the real collection exists.
 *
 * Every sentence below is taken from a document the author wrote: WindoM's
 * README and CHANGELOG, and Bothy's README. Nothing here is a flourish added to
 * fill a field. The two 2025 projects carry no brief and no decisions
 * because no such document exists for them, and an invented one would be worth
 * less than the blank space it filled.
 *
 * Those two are learning projects, built while learning React and Node, and
 * say so (2026-11-03): state "Archive", status "Learning project", ordered
 * after the work and never pinned. Text Encrypting and Change11, two more of
 * the same kind, were removed outright at the owner's request; their URLs
 * answer 308 to /projects (nginx.conf.template, and App.tsx for a client-side
 * navigation).
 *
 * What the gallery added
 * ----------------------
 * Three fields, all of them the label schema's (see
 * `components/gallery/objectLabel.ts`). `fact` is the old `tagline`, renamed
 * and rewritten where it failed the schema's first rule, fact and not pitch:
 * several old values were not sentences at all but category labels —
 * `Teaching platform`, `Car marketplace` — which tell a reader what shelf the
 * thing is on and nothing about the thing. The rewrite is noted on each entry
 * next to the line it replaced, so the judgement can be argued with rather
 * than only observed.
 *
 * `fields` is the two-or-three-item spec line. `tint` is the colour the work
 * itself is, sampled by hand and marked for the build script; see the note on
 * `ProjectTint`.
 */

/** A claim the project makes, and the reason behind it. The part worth reading. */
export type ProjectStep = { when: string; what: string };

export type ProjectDecision = {
  /** Product or engineering; untagged keeps the general heading. */
  kind?: "product" | "engineering";
  /** The claim, stated flatly. One line. */
  title: string;
  /** Why it was made, and what it cost. Full sentences. */
  body: string;
};

/**
 * The project's own colour, as an unpremultiplied sRGB triple.
 *
 * A tuple rather than the `"r g b"` string the stylesheets actually consume,
 * because a string is three numbers with no type on them: nothing would have
 * caught `"14, 107, 146"` — valid CSS in `rgb()`, invalid inside
 * `rgb(var(--t) / .3)` — until the tint silently stopped painting. The join
 * happens once, at the one place a component writes the custom property.
 *
 * TEMPORARY, AND WRITTEN DOWN AS SUCH. Every value below was sampled by hand
 * from the project's own screenshot — `magick <shot> -colors 16 histogram:` —
 * which means it is a fact today and a stale guess the first time a
 * screenshot is replaced. It belongs in `scripts/build-shots.mjs`, next to
 * the code that already opens every one of these files to resize it, emitted
 * into the same manifest as the srcSet rungs. Until then the number lives
 * here and the sampling command is in the comment on each one so the next
 * person can re-run it rather than re-invent it.
 */
export type ProjectTint = readonly [number, number, number];

/** One picture on the detail page: the caption is read, the alt describes. */
export type ProjectPicture = { src: string; alt: string; caption: string };

export type Project = {
  /** Must match the collection slug, or the CMS entry will not replace it. */
  slug: string;
  title: string;
  /**
   * One line of fact. What the thing is, not why it is good.
   *
   * This field was called `tagline` and carried phrases like `Car
   * marketplace` and `Teaching platform` — category labels, not facts, and in
   * two places an outright pitch. The rename is the point rather than tidying
   * up after it: `tagline` is a word that invites a claim, and the label
   * schema forbids one (see `components/gallery/objectLabel.ts`). The
   * Collection shape the API returns still calls it `tagline`, so
   * `seedToCollection` translates; nothing else reads this directly.
   */
  fact: string;
  /**
   * The label's field line. Two or three, most identifying first.
   *
   * Authored rather than derived, because which fact identifies a project is
   * a judgement: WindoM's is that it is in the Chrome Web Store, Bothy's is
   * that it is open source. `useProjects` derives a line from the state, the
   * stack and the year when a project has no seed to say, which is the
   * fallback and not the rule. Ordering and the cap are applied by
   * `orderFields`, so the array here can be written in any order.
   */
  fields: LabelField[];
  description: string;
  tech: string[];
  /** Optional: not every project is best shown as a screenshot. */
  image?: string;
  /**
   * The colour the work itself is, for the surface that labels it.
   *
   * The page is a gallery — white walls, coloured paintings — so the only
   * colour on it comes from the objects. This is that colour, taken from the
   * object rather than assigned to it, which is the difference between a
   * relationship and a palette rotation: a project cannot be given the wrong
   * tint, because its tint is what it looks like.
   */
  tint: ProjectTint;
  link?: string;
  /** What to call the outbound link. Shown on the primary action pill. */
  linkLabel?: string;
  /** Further outbound links, after the primary one. Rendered as quiet pills. */
  links?: { label: string; url: string }[];
  github?: string;
  year: string;
  /** The long form, for the detail page. A sentence. */
  status: string;
  /** The short form, for a chip on a card. Two or three words, never more. */
  state: string;
  /** Facts that carry weight on their own. Kept short — these are scanned, not read. */
  highlights: string[];
  /*
   * The brief. All three are optional and all three are omitted rather than
   * guessed: a project with no written record renders no brief at all, which
   * is honest, where a heading over an empty paragraph is not.
   */
  /** What was wrong before the thing existed. */
  problem?: string;
  /** What the author actually did on it. */
  role?: string;
  /** What is true now that was not. Only ever facts he can point at. */
  outcome?: string;
  solution?: string;
  differentiation?: string;
  /** How it grew, oldest first. */
  evolution?: ProjectStep[];
  /** Further pictures for the detail page, after the cover. */
  pictures?: ProjectPicture[];
  /** Decisions worth defending, with the reasoning. Shown in full on the detail page. */
  decisions?: ProjectDecision[];
  /** Whether the home page shows it; absent is yes. */
  home?: boolean;
  /** Ascending. Under 20 is featured; everything else is the archive. */
  order: number;
};

export const projects: Project[] = [
  {
    slug: "windom",
    title: "WindoM",
    /* Unchanged. It was already a fact: it says what happens, and a reader
       who installs it can check. */
    fact: "Every new tab becomes a dashboard",
    fields: [
      { kind: "state", value: "in-use" },
      { kind: "tech", value: "React 19" },
      { kind: "where", value: "Chrome Web Store" },
    ],
    /* #188EA7 — the aurora at the top of the dashboard. Sampled:
       `magick public/projects/windom-800.jpg -resize 160x -colors 16
       -format %c histogram:info:`; the frame's dominant colour is the
       near-black #073050 behind it, which is the ground and not the
       identity. */
    tint: [24, 142, 167],
    description:
      "A Chrome extension that replaces the new-tab page with a personal dashboard: calendar, inbox, tasks, weather, music and markets in one view. Published on the Chrome Web Store and running for real users, with a Fastify and Postgres backend behind it.",
    tech: ["React 19", "TypeScript", "Vite 8", "Manifest V3", "Fastify 5", "Drizzle ORM", "PostgreSQL 17", "Fly.io"],
    image: "/projects/windom.jpg",
    link: "https://windom.app",
    linkLabel: "windom.app",
    links: [
      {
        label: "Chrome Web Store",
        url: "https://chromewebstore.google.com/detail/windom/comcnbccalbfcegbmaemancbhgpijkpb",
      },
    ],
    github: "https://github.com/YehudaBriskman/WindoM",
    year: "2026",
    status: "Live on the Chrome Web Store",
    state: "in-use",
    highlights: [
      "Published on the Chrome Web Store, v1.5.1",
      "Push a version tag and it builds, zips and ships to Google with no manual step",
      "Full stack solo: React front end, Fastify + Postgres back end, Google and Spotify OAuth",
    ],
    problem:
      "The things you check first thing — the time, the weather, today's tasks, what is playing, the pull requests waiting on you, the price of something you hold — each live behind their own tab, and most of the dashboards that gather them want an account or an API key before they show you anything. WindoM puts them on the page the browser already opens, and the whole first list works with no account and no keys at all.",
    role:
      "Solo, across all four trees in the repository: the extension itself, the Fastify API behind it, windom.app, and the CI that releases them.",
    outcome:
      "Published on the Chrome Web Store and shipping — v1.5.1 went out on 26 October 2026. A release now reads the store's answer back before it calls itself done, which is how 1.5.0 was caught sitting in the store as an unsubmitted draft while CI showed green.",
    decisions: [
      {
        title: "The Gmail widget was removed for a licensing reason, not a product one.",
        body:
          "Reading mail needs the gmail.readonly scope, which Google classes as restricted: publishing with it requires a third-party CASA security assessment, priced per tier and recurring every year, because the mail passes through the server rather than staying in the browser. The consent screen now asks only for Calendar and sign-in, which verify for free. Nothing was deleted — the feature sits behind GMAIL_ENABLED, off by default — so it can come back if the reading is ever moved into the extension.",
      },
      {
        title: "The glass is computed optics rather than a stack of CSS tricks.",
        body:
          "The rim of every pane bends the wallpaper behind it through Snell's law, across a quartic squircle profile, with the direction taken from a rounded-rectangle distance field and incidence capped at 65 degrees — past that, Fresnel reflectance means a real surface reflects rather than transmits. Each distinct pane geometry gets its own displacement field, generated once and cached.",
      },
      {
        title: "Signing in logged you straight back out — one fault, several symptoms.",
        body:
          "Calendar, Spotify and Gmail each return 401 when their own provider grant is stale. Every one of those was being read as an expired session and driving a token refresh, and five of them exhausted the refresh endpoint's budget of five per fifteen minutes within seconds. The resulting 429 was then read as a dead session and logged the user out, so the more integrations someone had connected, the faster it happened. A 401 from a provider route is now that provider's to report.",
      },
    ],
    order: 10,
  },
  {
    slug: "bothy",
    title: "Bothy",
    /*
     * Was "A console that discovers itself", which is a claim about the
     * software's character rather than a statement of what it does — and the
     * reflexive verb is doing the persuading. This says the mechanism: one
     * machine, and the list comes from Docker. A reader can disagree with it,
     * which is the test.
     */
    fact: "A console for one machine that asks Docker what is running",
    fields: [
      { kind: "state", value: "source-available" },
      { kind: "tech", value: "Docker Compose" },
      { kind: "when", value: "2026" },
    ],
    /* NOT SAMPLED, because there is no screenshot to sample — Bothy ships no
       cover and renders a type plate instead. This is the green of the
       console's own live dots, which is the one colour the thing has, and it
       should be replaced with a real sample the moment a shot exists. */
    tint: [58, 132, 104],
    description:
      "A self-hosted console for a single machine. It reports containers, ports, routes, metrics and files by asking Docker directly rather than reading a list someone has to remember to update, so what it shows is what is actually running.",
    tech: ["React 19", "TypeScript", "Docker Compose", "Traefik v3.7", "Keycloak", "VictoriaMetrics", "Grafana", "Tailscale"],
    github: "https://github.com/YehudaBriskman/Bothy",
    year: "2026",
    status: "Source available, self-hosted",
    state: "source-available",
    highlights: [
      "Every card is discovered, never configured",
      "Each PR bootstraps the whole stack from empty and runs every suite",
      "Secrets generated at install; names logged, values never",
    ],
    problem:
      "A console for one machine is normally a hand-written list, so it is wrong from the first container that moves and nobody notices until it matters. And every project on the same box ends up re-solving the pieces it does not ship: an edge, identity, observability, a shared database, backups.",
    role:
      "One person's reproducible development box, in git: the console, the compose stacks beneath it, and the CI that clones the repository into an empty directory on every pull request and runs every suite in the tree against whatever came up.",
    outcome:
      "Start any container and it appears in the console within ten seconds with no edit to Bothy; stop it and its dot goes red just as fast. Fifty routers require a role across five files, and the tables that say so are asserted against the YAML row by row rather than written by hand — the README once enumerated fourteen routers when the tree held forty-eight.",
    decisions: [
      {
        title: "The security boundary is the Traefik rule, not the socket proxy's configuration.",
        body:
          "docker-socket-proxy gates by endpoint family, so CONTAINERS=1 also permits /containers/{id}/json — whose body contains every container's environment, which is to say real passwords. What actually prevents that is the router, where every rule is an exact Path() and exactly two Docker endpoints are routed. Widening it to a prefix would open the rest silently.",
      },
      {
        title: "There is no exec, and that is a deliberate regression.",
        body:
          "No shell in the browser, no kill, no create, no image or volume management. docker exec is root on the box, so EXEC: 0 is written out explicitly on all three socket proxies rather than left to a default, the verb list is a literal three-element tuple that is never derived from the handlers, and a check asserts both. Portainer did offer it, and was deleted; the replacement is docker exec over Tailscale SSH.",
      },
      {
        title: "One function owns the walk, so the security check is not something a caller has to remember.",
        body:
          "The file API's safepath.collect() is the only way the application can learn a set of paths, so a new endpoint inherits the deny rules by calling it rather than by its author remembering them. That was learned twice: a listing doing its own walk paid for 30,093 refused files to serve 3,474, and when full-text search arrived the same shortcut would have returned a matching line out of .env with the deny-list still technically correct.",
      },
    ],
    order: 11,
  },
  {
    /*
     * The game (2026-12-30), from its public repository's README, its
     * architecture and terrain notes and its merged pull requests. Every
     * picture is a frame of the game itself, rendered by the repository's own
     * tools/screenshot. The design repository is private and is not quoted.
     */
    slug: "mao",
    title: "MAO: Magic Art Online",
    fact: "A game about researching and inventing magic in a persistent world",
    fields: [
      { kind: "state", value: "in-progress" },
      { kind: "tech", value: "Godot + C#" },
      { kind: "when", value: "2026" },
    ],
    /* #2A6470 — the traveller's coat in the cover, the one cool colour in a
       warm evening. */
    tint: [42, 100, 112],
    description:
      "A game in early development where magic is something you research and invent. The rules of magic, the terrain and the world generator are a C# core that knows nothing about the engine, and Godot draws them and plays them.",
    tech: ["C#", ".NET 10", "Godot 4.8", "GDScript", "Python", "GitHub Actions"],
    image: "/projects/mao.jpg",
    github: "https://github.com/MagicArtOnline/mao",
    year: "2026",
    status: "In progress, not released",
    state: "in-progress",
    highlights: [
      "The magic, the terrain rules and the world generator are plain C#, with no engine in them",
      "A spell is a graph, put together in a workbench inside the game",
      "Dig the ground and put it back: a save keeps the list of changes",
      "The land is generated and streams in around the player",
    ],
    problem:
      "In most games magic is a fixed list of spells. The question here is what happens when it has rules a player can study, test and build on, in a world that keeps what they changed.",
    role:
      "Solo, working alongside AI coding agents: the design, the architecture, the C# core, the Godot client, and the checks every change has to pass.",
    outcome:
      "A character who walks, runs, gathers, digs and casts in an open land, exported for Windows by CI. It is still a set of technical experiments, and there is no public release.",
    pictures: [
      {
        src: "/projects/mao_lantern.jpg",
        alt: "The traveller stands in a meadow at dusk holding a lit lantern. Behind him are a great tree, a pine wood and a fence; a mana bar and a row of spells sit along the bottom of the screen.",
        caption: "The traveller, with the lantern out.",
      },
      {
        src: "/projects/mao_dig.jpg",
        alt: "The traveller in a teal coat, seen from the side in the morning, lifting a spade loaded with dark earth out of the grass. Behind him are a fence, a barrel, a crate and pine trees.",
        caption: "Digging: the ground changes, and a save keeps it.",
      },
      {
        src: "/projects/mao_swamp.jpg",
        alt: "The traveller stands in a wide wetland of tall grass and bare dead trees, with the low sun shining on the water behind him through haze.",
        caption: "The swamp, one of the generated lands.",
      },
    ],
    decisions: [
      {
        title: "The magic does not know the engine.",
        body:
          "The magic model, the terrain rules and the world generator are plain C# with no Godot in them, so they run and are tested without opening a game. CI checks the direction of every dependency, and that check has a test of its own that plants violations and requires each one to be caught.",
      },
      {
        title: "The saved world is a list of changes.",
        body:
          "One list of digs and fills is the only truth about the ground. What is drawn and what the player stands on are caches rebuilt from it, so the terrain renderer can be swapped without touching a save, and an edit that breaks a rule is refused before anything on the screen moves.",
      },
    ],
    order: 20,
  },
  {
    /*
     * This site (2026-11-04). Every sentence is from the repository's README,
     * its release tags and its merged pull requests; the count is
     * `gh pr list --state merged` on the day it was written.
     */
    slug: "portfolio-site",
    title: "Portfolio site",
    fact: "This site: a portfolio and notes in English and Hebrew, with its own admin",
    fields: [
      { kind: "state", value: "live" },
      { kind: "tech", value: "React 19" },
      { kind: "when", value: "2026" },
    ],
    /* #23406B — the site's one accent (`--signal` in index.css). Its cover
       (`public/projects/portfolio_site.jpg`, the live home page) is paper,
       ink and a warm-toned portrait; the only blue in it is the accent's dot
       beside the hero's phrase, and that blue is what the site is. */
    tint: [35, 64, 107],
    description:
      "The site you are reading: a React single-page app in front of an Express API, with the content in CouchDB and an admin for writing it. Every page is in English and Hebrew, and every release is a tag that promotes images CI already built, tested and scanned.",
    tech: ["React 19", "TypeScript", "Vite", "Express", "CouchDB", "nginx", "Docker", "Kubernetes", "GitHub Actions"],
    image: "/projects/portfolio_site.jpg",
    link: "https://yehudabriskman.com",
    linkLabel: "yehudabriskman.com",
    github: "https://github.com/YehudaBriskman/portfolio_site",
    year: "2026",
    status: "Live, released by tag",
    state: "live",
    highlights: [
      "Every page in English and Hebrew, the Hebrew right to left",
      "A tag promotes the images main already built, tested and scanned; it builds nothing",
      "Content, pictures and notes are edited in its own admin, as drafts that are then published",
      "170 merged pull requests",
    ],
    problem:
      "Every word on the home page, the story and the projects used to be a constant in the code, so changing a sentence was a deploy. And a single-page app returns the same empty shell for every address, which is what a crawler or a link preview sees.",
    role:
      "Solo: the React front end, the Express API and its content store, the admin and the MCP server used to write in it, and the CI that builds, tests and releases it.",
    outcome:
      "Live at yehudabriskman.com, with v1.0.0, v1.1.0 and v1.2.0 tagged between 2 and 4 November 2026. Every push to main runs on a preprod copy first, and nothing reaches this site until somebody tags it.",
    decisions: [
      {
        title: "Merging does not ship. A tag does.",
        body:
          "A push to main is built, tested, scanned and published, and CI records a release manifest for that commit: the source commit, both images by digest, their build inputs and the scan result. It then rolls out to preprod. Nothing reaches the live site until somebody tags a commit, so a rollback has a name — v1.2.0 is something you can redeploy.",
      },
      {
        title: "A tag builds nothing.",
        body:
          "It promotes the digests main's CI already built, tested, scanned and recorded for that commit. A tag on a commit main never recorded fails, saying so, and a release older than the one in production is refused unless the run says it is a rollback. A digest cannot move, and it is the exact image that was scanned.",
      },
      {
        title: "The page never waits for the API to paint.",
        body:
          "The site renders from the data files in the repository from the first frame, and swaps in what the content store serves once it answers. A dead API, a body that fails the schema, or a store that was never seeded all leave the files in place, so the page is never blank.",
      },
    ],
    /* 20 and up: listed, not pinned. Pinning is the owner's call. */
    order: 21,
  },
  {
    /*
     * The infrastructure under this site (2026-11-04), from oci-free's README,
     * its manifests and its merged pull requests. Public facts only: no
     * address, host, node name, account or secret is named here, and the
     * cover is a diagram drawn from the same facts with generic names.
     */
    slug: "oci-free",
    title: "oci-free",
    fact: "The one free-tier ARM node this site runs on, written as code",
    fields: [
      { kind: "state", value: "open-source" },
      { kind: "tech", value: "Terraform" },
      { kind: "where", value: "Oracle Cloud" },
    ],
    /* #1F8A5B — the k3s cluster's outline in its own cover
       (`public/projects/oci_free.jpg`, scripts/covers/oci-free.svg), the one
       chromatic colour in a diagram drawn in the site's paper and ink. */
    tint: [31, 138, 91],
    description:
      "The infrastructure behind this site: Terraform (run with OpenTofu) for an Oracle Cloud Always Free network and its one Ampere ARM instance, and the k3s manifests, pinned Helm releases and scripts that run the site, its preprod copy and their monitoring on it.",
    tech: ["Terraform", "OpenTofu", "Oracle Cloud", "k3s", "Kubernetes", "Helm", "Traefik", "cert-manager", "cloud-init", "Prometheus"],
    image: "/projects/oci_free.jpg",
    github: "https://github.com/YehudaBriskman/oci-free",
    year: "2026",
    status: "Open source, running this site",
    state: "open-source",
    highlights: [
      "Fits Oracle's Always Free limits: one ARM instance, 2 OCPU and 12 GB",
      "Every Helm release installed at a version written in the repository, and CI renders each values file against it",
      "Each environment's deploy credential can roll out only its own namespace",
      "Two replicas and a disruption budget for the site's web and API, for rollouts with zero downtime",
    ],
    problem:
      "A server set up by hand cannot be built again the same way. Until the chart versions were written down, a rebuild would have installed whatever each chart was on the day, and the site's images used to be built on the node from a copy of a working directory rather than from what was committed.",
    role:
      "Solo: the Terraform for the network and the instance, the cluster's manifests and Helm values, the scripts around them, and the CI that checks every one of them.",
    outcome:
      "This site and its preprod copy run here as two namespaces, rolled out by the site's CI by digest and never built on the node. A rebuild is written down: apply the Terraform, apply the manifests, then each Helm release at its recorded version.",
    decisions: [
      {
        title: "Traefik on the node, not Oracle's load balancer.",
        body:
          "k3s already ships Traefik, so the node takes its own traffic and the free tier's one 10 Mbps load balancer stays unused. Any allowlist by source address needs externalTrafficPolicy: Local on it, because the default rewrites every client's address into an internal one and the allowlist then refuses everybody.",
      },
      {
        title: "The manifests name no image for the site.",
        body:
          "CI owns that field. The site's two Deployments carry no image, so applying the manifests updates everything else and leaves the running digest alone. A manifest that said :latest would put the last release back over whatever CI had rolled out to preprod.",
      },
      {
        title: "A deploy credential per environment.",
        body:
          "RBAC grants verbs on objects, not on fields, so permission to patch a Deployment is permission to rewrite its whole pod template: a deploy token is worth everything in its namespace. So preprod and production each have their own account, able to roll out only its own namespace, and the production one can be read only by a release tag.",
      },
    ],
    order: 22,
  },
  {
    slug: "programming-with-yehuda",
    title: "Programming with Yehuda",
    /* A learning project, and labelled as one (2026-11-03, at the owner's
       request). The line read "Programming lessons, grouped by concept and by
       language" over a "Live" chip, which presented an exercise as a product.
       "Archive" is the state the table already has for earlier work. */
    fact: "Lesson pages built while learning React and Node",
    fields: [
      { kind: "state", value: "archive" },
      { kind: "tech", value: "React" },
      { kind: "when", value: "2025" },
    ],
    /* #8C5734 — the warm brown of the lesson pages. Same sampling command as
       WindoM's; this frame is almost entirely neutral greys, so the one
       chromatic colour in it is the identity by elimination. */
    tint: [140, 87, 52],
    description:
      "A learning project: a small site of programming lesson pages, built while learning React and Node.js.",
    tech: ["React", "Node.js", "MongoDB", "Vite"],
    image: "/projects/programing_with_yehuda.jpg",
    link: "https://programing-with-yehuda.netlify.app/",
    year: "2025",
    status: "Learning project",
    state: "archive",
    highlights: [],
    home: false,
    order: 50,
  },
  {
    slug: "icaros",
    title: "Icaros",
    /* A learning project, and labelled as one (2026-11-03, at the owner's
       request). It read "A car marketplace that loads on a phone signal" over
       a "Live" chip: a product claim for something built to learn the stack. */
    fact: "A car-listing web app, built while learning React and Node",
    fields: [
      { kind: "state", value: "archive" },
      { kind: "tech", value: "React" },
      { kind: "when", value: "2025" },
    ],
    /* #B04E2E — the rust of the hero car. A small share of the frame and the
       only saturated colour in it. */
    tint: [176, 78, 46],
    description:
      "A learning project: a car-listing web app with a React front end and a Node.js and MongoDB back end, built while learning the stack.",
    tech: ["React", "Node.js", "MongoDB", "Vite"],
    image: "/projects/icaros.jpg",
    link: "https://icaros.netlify.app/",
    year: "2025",
    status: "Learning project",
    state: "archive",
    highlights: [],
    home: false,
    order: 51,
  },
];

/*
 * Projected into the shape the API returns, so every consumer downstream reads
 * one type and never branches on where an entry came from. `stats` stays null
 * on purpose: a seed has no repository facts, and inventing a star count would
 * undo the only thing that makes those numbers worth printing.
 */
export function seedToCollection(p: Project): Collection {
  const primary = p.link && p.link !== p.github ? [{ label: p.linkLabel ?? "Visit", url: p.link }] : [];
  return {
    slug: p.slug,
    title: p.title,
    /* The one place the rename is translated back. `Collection` is the shape
       the API returns and zod validates, so its field keeps the old name
       until the backend's own schema moves; the seed table is the side of the
       boundary that gets to say what the line actually is. */
    tagline: p.fact,
    description: p.description,
    coverImage: p.image ?? null,
    links: [...primary, ...(p.links ?? [])],
    order: p.order,
    kind: "project",
    repoUrl: p.github ?? null,
    stats: null,
  };
}

export const seedProjects: Project[] = projects;

/**
 * Whether a project counts as live: a product a stranger can open right now.
 *
 * A `link` alone used to be the test, which made every learning project with
 * a Netlify page "live" and put "5 LIVE" on the hero. An archived entry keeps
 * its link (the page still loads, and hiding it would be its own small lie)
 * but is not counted. The specs plate reads this; the hero no longer prints
 * a live count at all (2026-11-03).
 */
export function isLive(p: Project): boolean {
  return typeof p.link === "string" && p.link.length > 0 && stateKey(p.state) !== "archive";
}
