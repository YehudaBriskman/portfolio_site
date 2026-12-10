import { createHash, randomBytes } from "crypto";
import request from "supertest";
import { createApp } from "../app";
import { couch, CouchError } from "../db/couch.js";
import { env } from "../env.js";
import { logger } from "../logger.js";
import { resetSweep } from "./oauth/provider.js";
import { getPath } from "./shared/tools.js";
import { seedFor } from "../services/site-content.js";
import { DEFAULT_SETTINGS } from "../schemas/site-settings.js";

/*
 * The remote MCP server and its OAuth 2.1 authorization server (#263), end
 * to end through the HTTP surface: registration, the browser sign-in with a
 * mocked GitHub, consent, the token endpoint, the MCP endpoint, and the tools
 * reaching the admin API in-process. CouchDB is an in-memory fake that keeps
 * CouchDB's revision rules (409 on a stale _rev), because rotation and
 * single-use codes are built on them.
 */

const SITE = "https://yehudabriskman.com";
const OWNER = { id: 4242, login: env.ADMIN_GITHUB_LOGIN };
const NOW = "2026-10-01T10:00:00.000Z";

/* ------------------------------------------------------------ the store -- */

let store: Map<string, Record<string, unknown>>;
let revs = 0;

function seed() {
  store = new Map();
  const put = (d: Record<string, unknown>) => store.set(d._id as string, { ...d, _rev: `1-${++revs}` });
  put({
    _id: "post:hello",
    type: "post",
    slug: "hello",
    title: "Hello",
    subtitle: null,
    excerpt: "e",
    body: "b",
    bodyFormat: "markdown",
    status: "draft",
    publishedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    tags: ["intro"],
    collection: "site",
    source: "authored",
    coverImage: null,
    links: [],
    readingMinutes: 1,
    featured: null,
    seo: { title: null, description: null, canonical: null, noindex: false },
  });
  put({
    _id: "collection:site",
    type: "collection",
    slug: "site",
    title: "Site",
    description: "",
    coverImage: null,
    links: [],
    order: 0,
    status: "published",
    kind: "site",
    tagline: "",
    repo: null,
    stats: null,
    createdAt: NOW,
    updatedAt: NOW,
  });
}

function matches(doc: Record<string, unknown>, selector: Record<string, unknown>): boolean {
  return Object.entries(selector).every(([k, cond]) => {
    const v = doc[k];
    if (cond && typeof cond === "object" && !Array.isArray(cond)) {
      return Object.entries(cond).every(([op, arg]) => {
        if (op === "$in") return (arg as unknown[]).includes(v);
        if (op === "$eq") return v === arg;
        if (op === "$ne") return v !== arg;
        if (op === "$gt") return String(v) > String(arg);
        if (op === "$lt") return String(v) < String(arg);
        return false;
      });
    }
    return v === cond;
  });
}

function fakeCouch() {
  const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
  vi.spyOn(couch, "get").mockImplementation(async (id: string) => {
    const d = store.get(id);
    if (!d) throw new CouchError(404, "couch 404");
    return clone(d) as never;
  });
  vi.spyOn(couch, "put").mockImplementation(async (id: string, doc: unknown) => {
    const d = doc as Record<string, unknown>;
    const cur = store.get(id);
    if ((cur && cur._rev !== d._rev) || (!cur && d._rev)) throw new CouchError(409, "couch 409");
    const rev = `${++revs}-x`;
    store.set(id, { ...clone(d), _id: id, _rev: rev });
    return { ok: true, id, rev } as never;
  });
  vi.spyOn(couch, "append").mockImplementation(async (id: string, doc: Record<string, unknown>) => {
    if (store.has(id)) throw new CouchError(409, "couch 409");
    const { _rev: _ignored, ...fresh } = doc;
    store.set(id, { ...clone(fresh), _id: id, _rev: `${++revs}-x` });
    return { ok: true } as never;
  });
  vi.spyOn(couch, "del").mockImplementation(async (id: string, rev: string) => {
    const cur = store.get(id);
    if (!cur) throw new CouchError(404, "couch 404");
    if (cur._rev !== rev) throw new CouchError(409, "couch 409");
    store.delete(id);
    return { ok: true };
  });
  vi.spyOn(couch, "find").mockImplementation(async (q: unknown) => {
    const { selector, limit } = q as { selector: Record<string, unknown>; limit?: number };
    const { sort } = q as { sort?: unknown };
    const docs = [...store.values()].filter((d) => matches(d, selector));
    if (sort) docs.sort((x, y) => (String(x._id) < String(y._id) ? 1 : -1));
    return { docs: docs.slice(0, limit ?? 25).map(clone) } as never;
  });
}

const byType = (type: string) => [...store.values()].filter((d) => d.type === type);

/* --------------------------------------------------------------- GitHub -- */

let githubUser = OWNER;
let githubCalls: { url: string; body?: string }[] = [];

function fakeGithub() {
  const real = globalThis.fetch;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("https://github.com/login/oauth/access_token")) {
        githubCalls.push({ url, body: String(init?.body) });
        const body = new URLSearchParams(String(init?.body));
        if (body.get("code") !== "gh-code" || !body.get("code_verifier")) {
          return Response.json({ error: "bad_verification_code" });
        }
        return Response.json({ access_token: "gho_secret_github_token", token_type: "bearer" });
      }
      if (url.startsWith("https://api.github.com/user")) {
        githubCalls.push({ url });
        return Response.json(githubUser);
      }
      return real(input, init);
    }),
  );
}

/* ---------------------------------------------------------------- setup -- */

const saved = { remote: env.MCP_REMOTE, id: env.MCP_GITHUB_CLIENT_ID, secret: env.MCP_GITHUB_CLIENT_SECRET, ghId: env.ADMIN_GITHUB_ID, login: env.ADMIN_GITHUB_LOGIN, pub: env.MCP_PUBLIC_RATE_LIMIT, auth: env.MCP_RATE_LIMIT };
let logged: unknown[] = [];

beforeEach(() => {
  env.MCP_REMOTE = "on";
  env.MCP_GITHUB_CLIENT_ID = "gh-client-id";
  env.MCP_GITHUB_CLIENT_SECRET = "gh-client-secret";
  env.ADMIN_GITHUB_ID = undefined;
  githubUser = OWNER;
  githubCalls = [];
  logged = [];
  resetSweep();
  seed();
  fakeCouch();
  fakeGithub();
  for (const level of ["info", "warn", "error"] as const) {
    vi.spyOn(logger, level).mockImplementation(((...args: unknown[]) => {
      logged.push(args);
    }) as never);
  }
});

afterEach(() => {
  env.MCP_REMOTE = saved.remote;
  env.MCP_GITHUB_CLIENT_ID = saved.id;
  env.MCP_GITHUB_CLIENT_SECRET = saved.secret;
  env.ADMIN_GITHUB_ID = saved.ghId;
  env.ADMIN_GITHUB_LOGIN = saved.login;
  env.MCP_PUBLIC_RATE_LIMIT = saved.pub;
  env.MCP_RATE_LIMIT = saved.auth;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/* -------------------------------------------------------------- helpers -- */

const REDIRECT = "http://localhost:53682/callback";

function pkce() {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

async function register(app: ReturnType<typeof createApp>, extra: Record<string, unknown> = {}) {
  const res = await request(app)
    .post("/mcp/oauth/register")
    .send({ client_name: "Claude Code (test)", redirect_uris: [REDIRECT], token_endpoint_auth_method: "none", ...extra });
  expect(res.status).toBe(201);
  return res.body as { client_id: string; client_secret?: string };
}

const cookieFrom = (res: request.Response) =>
  ([] as string[]).concat(res.headers["set-cookie"] ?? []).map((c) => c.split(";")[0]).find((c) => c.startsWith("mcp_txn="))!;

/** Register, sign in through (fake) GitHub, consent; returns the code and what it takes to spend it. */
async function signIn(app: ReturnType<typeof createApp>, opts: { write?: boolean; scope?: string; client?: { client_id: string }; omitRedirect?: boolean } = {}) {
  const client = opts.client ?? (await register(app));
  const { verifier, challenge } = pkce();
  const auth = await request(app).get("/mcp/oauth/authorize").query({
    response_type: "code",
    client_id: client.client_id,
    ...(opts.omitRedirect ? {} : { redirect_uri: REDIRECT }),
    code_challenge: challenge,
    code_challenge_method: "S256",
    state: "client-state",
    scope: opts.scope ?? "mcp:read",
    resource: `${SITE}/mcp`,
  });
  expect(auth.status).toBe(302);
  const gh = new URL(auth.headers.location);
  expect(gh.origin + gh.pathname).toBe("https://github.com/login/oauth/authorize");
  expect(gh.searchParams.get("code_challenge_method")).toBe("S256");
  expect(gh.searchParams.get("redirect_uri")).toBe(`${SITE}/mcp/oauth/github/callback`);
  const cookie = cookieFrom(auth);

  const cb = await request(app)
    .get("/mcp/oauth/github/callback")
    .query({ code: "gh-code", state: gh.searchParams.get("state")! })
    .set("Cookie", cookie);
  if (cb.status !== 200) return { client, verifier, cookie, callback: cb, code: null as string | null };
  const txn = /name="txn" value="([^"]+)"/.exec(cb.text)![1];
  const csrf = /name="csrf" value="([^"]+)"/.exec(cb.text)![1];

  const form: Record<string, string> = { txn, csrf, decision: "approve" };
  if (opts.write) form.write = "on";
  const consent = await request(app).post("/mcp/oauth/consent").type("form").send(form).set("Cookie", cookie).set("Origin", SITE);
  expect(consent.status).toBe(200);
  const back = new URL(/content="0;url=([^"]+)"/.exec(consent.text)![1].replace(/&amp;/g, "&"));
  expect(back.origin + back.pathname).toBe(REDIRECT);
  expect(back.searchParams.get("state")).toBe("client-state");
  return { client, verifier, cookie, callback: cb, consentPage: cb.text, code: back.searchParams.get("code") };
}

async function exchange(app: ReturnType<typeof createApp>, code: string, clientId: string, verifier: string) {
  return request(app).post("/mcp/oauth/token").type("form").send({
    grant_type: "authorization_code",
    code,
    code_verifier: verifier,
    client_id: clientId,
    redirect_uri: REDIRECT,
    resource: `${SITE}/mcp`,
  });
}

async function tokensFor(app: ReturnType<typeof createApp>, opts: { write?: boolean } = {}) {
  const s = await signIn(app, opts);
  const res = await exchange(app, s.code!, s.client.client_id, s.verifier);
  expect(res.status).toBe(200);
  return { ...(res.body as { access_token: string; refresh_token: string; scope: string; expires_in: number }), client: s.client };
}

let rpcId = 0;
function rpc(app: ReturnType<typeof createApp>, path: string, method: string, params: unknown, token?: string) {
  const req = request(app)
    .post(path)
    .set("Accept", "application/json, text/event-stream")
    .set("Content-Type", "application/json");
  if (token) req.set("Authorization", `Bearer ${token}`);
  return req.send({ jsonrpc: "2.0", id: ++rpcId, method, params });
}

const toolNames = async (app: ReturnType<typeof createApp>, path: string, token?: string) => {
  const res = await rpc(app, path, "tools/list", {}, token);
  expect(res.status).toBe(200);
  return (res.body.result.tools as { name: string }[]).map((t) => t.name).sort();
};

const PUBLIC = ["get_area", "get_post", "list_activity", "list_areas", "list_posts", "list_tags"];
const ADMIN_READ = ["admin_get_post", "admin_list_areas", "admin_list_posts", "check_project", "get_content", "get_glossary", "get_project", "get_settings", "get_translation", "list_content", "list_media", "list_revisions", "list_translations", "read_audit_log"];

/* ---------------------------------------------------------------- tests -- */

describe("MCP_REMOTE switch", () => {
  it("off (the default): every MCP and OAuth path is a 404", async () => {
    env.MCP_REMOTE = "off";
    const app = createApp();
    for (const [method, path] of [
      ["get", "/mcp"],
      ["post", "/mcp"],
      ["post", "/mcp/public"],
      ["get", "/.well-known/oauth-protected-resource"],
      ["get", "/.well-known/oauth-protected-resource/mcp"],
      ["get", "/.well-known/oauth-authorization-server"],
      ["post", "/mcp/oauth/register"],
      ["get", "/mcp/oauth/authorize"],
      ["post", "/mcp/oauth/token"],
      ["get", "/mcp/oauth/github/callback"],
      ["post", "/mcp/oauth/consent"],
    ] as const) {
      const res = await request(app)[method](path);
      expect({ path, status: res.status }).toEqual({ path, status: 404 });
    }
    expect(store.size).toBe(2);
  });

  it("defaults to off", () => {
    expect(saved.remote).toBe("off");
  });
});

describe("discovery", () => {
  it("serves protected-resource metadata (RFC 9728) at both paths, CORS-open", async () => {
    const app = createApp();
    for (const path of ["/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/mcp"]) {
      const res = await request(app).get(path).set("Origin", "http://localhost:6274");
      expect(res.status).toBe(200);
      expect(res.headers["access-control-allow-origin"]).toBe("*");
      expect(res.body).toMatchObject({
        resource: `${SITE}/mcp`,
        authorization_servers: [SITE],
        scopes_supported: ["mcp:read", "mcp:write"],
      });
    }
  });

  it("serves authorization-server metadata (RFC 8414): S256 only, DCR, revocation", async () => {
    const res = await request(createApp()).get("/.well-known/oauth-authorization-server");
    expect(res.body).toMatchObject({
      issuer: SITE,
      authorization_endpoint: `${SITE}/mcp/oauth/authorize`,
      token_endpoint: `${SITE}/mcp/oauth/token`,
      registration_endpoint: `${SITE}/mcp/oauth/register`,
      revocation_endpoint: `${SITE}/mcp/oauth/revoke`,
      code_challenge_methods_supported: ["S256"],
      grant_types_supported: ["authorization_code", "refresh_token"],
    });
  });

  it("answers an unauthenticated /mcp with 401 and a resource_metadata pointer", async () => {
    const res = await rpc(createApp(), "/mcp", "tools/list", {});
    expect(res.status).toBe(401);
    const header = res.headers["www-authenticate"];
    expect(header).toMatch(/^Bearer /);
    expect(header).toContain(`resource_metadata="${SITE}/.well-known/oauth-protected-resource/mcp"`);
    expect(header).toContain('scope="mcp:read"');
  });

  it("CORS on authenticated endpoints: an arbitrary Origin gets no ACAO, the allowlist gets itself", async () => {
    const app = createApp();
    const evil = "https://evil.example";
    for (const res of [
      await rpc(app, "/mcp", "tools/list", {}).set("Origin", evil),
      await request(app).options("/mcp").set("Origin", evil).set("Access-Control-Request-Method", "POST"),
      await request(app).post("/mcp/oauth/token").set("Origin", evil).type("form").send({ grant_type: "refresh_token" }),
      await request(app).options("/mcp/oauth/token").set("Origin", evil).set("Access-Control-Request-Method", "POST"),
      await request(app).post("/mcp/oauth/register").set("Origin", evil).send({ client_name: "x", redirect_uris: [REDIRECT] }),
    ]) {
      expect(res.headers["access-control-allow-origin"]).toBeUndefined();
      expect(res.headers["access-control-allow-credentials"]).toBeUndefined();
    }
    const ok = await rpc(app, "/mcp", "tools/list", {}).set("Origin", "https://claude.ai");
    expect(ok.status).toBe(401);
    expect(ok.headers["access-control-allow-origin"]).toBe("https://claude.ai");
    expect(ok.headers["access-control-allow-credentials"]).toBeUndefined();
    const tok = await request(app).post("/mcp/oauth/token").set("Origin", "https://claude.com").type("form").send({ grant_type: "refresh_token" });
    expect(tok.headers["access-control-allow-origin"]).toBe("https://claude.com");
  });

  it("CORS on the public, read-only endpoints is `*`, without credentials", async () => {
    const app = createApp();
    const res = await rpc(app, "/mcp/public", "tools/list", {}).set("Origin", "https://evil.example");
    expect(res.headers["access-control-allow-origin"]).toBe("*");
    expect(res.headers["access-control-allow-credentials"]).toBeUndefined();
    const pre = await request(app).options("/.well-known/oauth-authorization-server").set("Origin", "https://x.example");
    expect(pre.status).toBe(204);
    expect(pre.headers["access-control-allow-origin"]).toBe("*");
  });

  it("sends a browser on /mcp to the page that explains it", async () => {
    const res = await request(createApp()).get("/mcp").set("Accept", "text/html,application/xhtml+xml");
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe("/developers/mcp");
  });
});

describe("public tools, no sign-in", () => {
  it("/mcp/public lists the six public tools and nothing else", async () => {
    expect(await toolNames(createApp(), "/mcp/public")).toEqual(PUBLIC);
  });

  it("calls one through the API in-process", async () => {
    const res = await rpc(createApp(), "/mcp/public", "tools/call", { name: "list_areas", arguments: {} });
    expect(res.status).toBe(200);
    expect(res.body.result.isError).toBeFalsy();
    expect(res.body.result.content[0].text).toContain('"site"');
  });

  it("a draft is not visible to the public tools", async () => {
    const res = await rpc(createApp(), "/mcp/public", "tools/call", { name: "get_post", arguments: { slug: "hello" } });
    expect(res.body.result.isError).toBe(true);
  });
});

describe("dynamic client registration (RFC 7591)", () => {
  it.each([
    ["a custom scheme", "myapp://callback"],
    ["plain http to a real host", "http://example.com/callback"],
    ["javascript:", "javascript:alert(1)"],
    ["a fragment", "https://example.com/cb#x"],
  ])("refuses %s", async (_label, uri) => {
    const res = await request(createApp()).post("/mcp/oauth/register").send({ client_name: "x", redirect_uris: [uri] });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("invalid_client_metadata");
    expect(byType("mcpclient")).toHaveLength(0);
  });

  it("accepts loopback on any port and https", async () => {
    const app = createApp();
    await register(app, { redirect_uris: ["http://127.0.0.1:9999/cb", "https://claude.ai/api/mcp/auth_callback"] });
  });

  it("stores a confidential client's secret hashed, and checks it", async () => {
    const app = createApp();
    const c = await register(app, { token_endpoint_auth_method: "client_secret_post" });
    expect(c.client_secret).toBeTruthy();
    expect(JSON.stringify([...store.values()])).not.toContain(c.client_secret!);
    const bad = await request(app).post("/mcp/oauth/token").type("form").send({ grant_type: "refresh_token", refresh_token: "x", client_id: c.client_id, client_secret: "wrong" });
    expect(bad.status).toBe(401);
    expect(bad.body.error).toBe("invalid_client");
  });

  it("is rate-limited", async () => {
    const app = createApp();
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) {
      const r = await request(app).post("/mcp/oauth/register").send({ client_name: "x", redirect_uris: [REDIRECT] });
      statuses.push(r.status);
    }
    expect(statuses.slice(0, 10).every((s) => s === 201)).toBe(true);
    expect(statuses.slice(10)).toEqual([429, 429]);
  });

  it("expires a client that never completed a sign-in", async () => {
    const app = createApp();
    const c = await register(app);
    const doc = store.get(`mcpclient:${c.client_id}`)!;
    store.set(doc._id as string, { ...doc, createdAt: new Date(Date.now() - 2 * 3_600_000).toISOString() });
    const res = await request(app).get("/mcp/oauth/authorize").query({
      response_type: "code", client_id: c.client_id, redirect_uri: REDIRECT, code_challenge: pkce().challenge, code_challenge_method: "S256",
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("invalid_client");
  });
});

describe("the sign-in", () => {
  it("issues tokens for the owner: 1 hour access, a refresh token, the scope chosen", async () => {
    const app = createApp();
    const t = await tokensFor(app);
    expect(t.access_token).toMatch(/^mat_[0-9a-f]{16}_/);
    expect(t.refresh_token).toMatch(/^mrt_[0-9a-f]{16}_/);
    expect(t.expires_in).toBe(3600);
    expect(t.scope).toBe("mcp:read");
    // Hashed at rest: no token, code or GitHub token is in the store.
    const dump = JSON.stringify([...store.values()]);
    for (const secret of [t.access_token, t.refresh_token, "gho_secret_github_token"]) expect(dump).not.toContain(secret);
    // GitHub was asked with PKCE, and its token never reached a log.
    expect(githubCalls[0].body).toContain("code_verifier=");
    const logs = JSON.stringify(logged);
    for (const secret of [t.access_token, t.refresh_token, "gho_secret_github_token", "gh-code"]) expect(logs).not.toContain(secret);
  });

  it("refuses anyone but the owner: a page, and no token", async () => {
    githubUser = { id: 999, login: "someone-else" };
    const app = createApp();
    const s = await signIn(app);
    expect(s.callback.status).toBe(403);
    expect(s.callback.text).toContain("Not authorized");
    expect(s.callback.text).toContain("@someone-else");
    expect(byType("mcptxn")).toHaveLength(0);
    expect(byType("mcpcode")).toHaveLength(0);
    expect(byType("mcpgrant")).toHaveLength(0);
  });

  it("holds the owner to the numeric id recorded on first sign-in", async () => {
    const app = createApp();
    await tokensFor(app);
    expect(store.get("mcpowner")).toMatchObject({ githubId: OWNER.id });
    // The login changed hands: same name, another account.
    githubUser = { id: 777, login: OWNER.login };
    const s = await signIn(app);
    expect(s.callback.status).toBe(403);
  });

  it("holds the owner to ADMIN_GITHUB_ID when it is set", async () => {
    env.ADMIN_GITHUB_ID = "1";
    const s = await signIn(createApp());
    expect(s.callback.status).toBe(403);
    expect(store.has("mcpowner")).toBe(false);
  });

  it("refuses a callback whose state is not this browser's", async () => {
    const app = createApp();
    const c = await register(app);
    const auth = await request(app).get("/mcp/oauth/authorize").query({
      response_type: "code", client_id: c.client_id, redirect_uri: REDIRECT, code_challenge: pkce().challenge, code_challenge_method: "S256",
    });
    const cb = await request(app).get("/mcp/oauth/github/callback").query({ code: "gh-code", state: "forged" }).set("Cookie", cookieFrom(auth));
    expect(cb.status).toBe(400);
    const noCookie = await request(app).get("/mcp/oauth/github/callback").query({ code: "gh-code", state: "x" });
    expect(noCookie.status).toBe(400);
    expect(githubCalls).toHaveLength(0);
  });

  it("consent is CSRF-safe: cookie, one-time token and Origin all checked", async () => {
    const app = createApp();
    const c = await register(app);
    const { challenge } = pkce();
    const auth = await request(app).get("/mcp/oauth/authorize").query({
      response_type: "code", client_id: c.client_id, redirect_uri: REDIRECT, code_challenge: challenge, code_challenge_method: "S256",
      scope: "mcp:read mcp:write",
    });
    const cookie = cookieFrom(auth);
    const state = new URL(auth.headers.location).searchParams.get("state")!;
    const cb = await request(app).get("/mcp/oauth/github/callback").query({ code: "gh-code", state }).set("Cookie", cookie);
    // mcp:write is never pre-checked, even though this client asked for it.
    expect(cb.text).toMatch(/<input type="checkbox" name="write" value="on">/);
    expect(cb.text).not.toMatch(/name="write"[^>]*checked/);
    expect(cb.headers["content-security-policy"]).toMatch(/default-src 'none'.*form-action 'self'.*frame-ancestors 'none'/);
    const txn = /name="txn" value="([^"]+)"/.exec(cb.text)![1];
    const csrf = /name="csrf" value="([^"]+)"/.exec(cb.text)![1];
    const post = (form: Record<string, string>, cookieHeader?: string, origin = SITE) => {
      const r = request(app).post("/mcp/oauth/consent").type("form").set("Origin", origin);
      if (cookieHeader) r.set("Cookie", cookieHeader);
      return r.send(form);
    };
    expect((await post({ txn, csrf, decision: "approve" })).status).toBe(403); // no cookie
    expect((await post({ txn, csrf: "wrong", decision: "approve" }, cookie)).status).toBe(403);
    expect((await post({ txn, csrf, decision: "approve" }, cookie, "https://evil.example")).status).toBe(403);
    expect(byType("mcpcode")).toHaveLength(0);
    const ok = await post({ txn, csrf, decision: "approve" }, cookie);
    expect(ok.status).toBe(200);
    // Spent: the same form again is refused.
    expect((await post({ txn, csrf, decision: "approve" }, cookie)).status).toBe(400);
  });

  it("consent says what each scope allows, and shows the redirect host on its own", async () => {
    const { consentPage } = await signIn(createApp(), { scope: "mcp:read mcp:write" });
    const text = (scope: string) =>
      new RegExp(`<b>${scope}</b>([\\s\\S]*?)</label>`).exec(consentPage!)![1].split(/<[^>]*>/).join("");
    for (const words of [/drafts and archived/, /hidden/, /settings/, /media library/, /Hebrew translations/, /audit log/]) {
      expect(text("mcp:read")).toMatch(words);
    }
    // Everything the write tools reach (shared/tools.ts), not only posts and areas.
    for (const words of [
      /publish, unpublish and archive posts/,
      /hide areas/,
      /publish and discard drafts/,
      /change and revert site settings/,
      /delete media files for good/,
      /Hebrew translations/,
      /live at once/,
    ]) {
      expect(text("mcp:write")).toMatch(words);
    }
    expect(consentPage).toContain('<b class="host mono">localhost:53682</b>');
    expect(consentPage).toContain(REDIRECT);
  });

  it("deny sends access_denied back and issues nothing", async () => {
    const app = createApp();
    const c = await register(app);
    const auth = await request(app).get("/mcp/oauth/authorize").query({
      response_type: "code", client_id: c.client_id, redirect_uri: REDIRECT, code_challenge: pkce().challenge, code_challenge_method: "S256", state: "s1",
    });
    const cookie = cookieFrom(auth);
    const cb = await request(app).get("/mcp/oauth/github/callback").query({ code: "gh-code", state: new URL(auth.headers.location).searchParams.get("state")! }).set("Cookie", cookie);
    const txn = /name="txn" value="([^"]+)"/.exec(cb.text)![1];
    const csrf = /name="csrf" value="([^"]+)"/.exec(cb.text)![1];
    const res = await request(app).post("/mcp/oauth/consent").type("form").set("Cookie", cookie).send({ txn, csrf, decision: "deny" });
    expect(res.text).toContain("error=access_denied");
    expect(byType("mcpcode")).toHaveLength(0);
  });
});

describe("PKCE", () => {
  it("is required, and S256 only", async () => {
    const app = createApp();
    const c = await register(app);
    const base = { response_type: "code", client_id: c.client_id, redirect_uri: REDIRECT, state: "s" };
    for (const q of [base, { ...base, code_challenge: "abc", code_challenge_method: "plain" }]) {
      const res = await request(app).get("/mcp/oauth/authorize").query(q);
      expect(res.status).toBe(302);
      expect(new URL(res.headers.location).searchParams.get("error")).toBe("invalid_request");
    }
    expect(byType("mcptxn")).toHaveLength(0);
  });

  it("a wrong code_verifier gets nothing, and the code is single-use", async () => {
    const app = createApp();
    const s = await signIn(app);
    const wrong = await exchange(app, s.code!, s.client.client_id, pkce().verifier);
    expect(wrong.status).toBe(400);
    expect(wrong.body.error).toBe("invalid_grant");
    const right = await exchange(app, s.code!, s.client.client_id, s.verifier);
    expect(right.status).toBe(200);
    // Second use of the same code: refused, and what the first issued is revoked.
    const again = await exchange(app, s.code!, s.client.client_id, s.verifier);
    expect(again.status).toBe(400);
    expect((await rpc(app, "/mcp", "tools/list", {}, right.body.access_token)).status).toBe(401);
  });
});

describe("redirect_uri at the token endpoint (RFC 6749 §4.1.3)", () => {
  const spend = (app: ReturnType<typeof createApp>, code: string, clientId: string, verifier: string, redirect?: string) =>
    request(app)
      .post("/mcp/oauth/token")
      .type("form")
      .send({ grant_type: "authorization_code", code, code_verifier: verifier, client_id: clientId, ...(redirect ? { redirect_uri: redirect } : {}) });

  it("is required when the authorization request named one", async () => {
    const app = createApp();
    const s = await signIn(app);
    const res = await spend(app, s.code!, s.client.client_id, s.verifier);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("invalid_grant");
    // Nothing was spent: the same code still works with it.
    expect((await spend(app, s.code!, s.client.client_id, s.verifier, REDIRECT)).status).toBe(200);
  });

  it("may be left out when the authorization request left it out", async () => {
    const app = createApp();
    const s = await signIn(app, { omitRedirect: true });
    expect((await spend(app, s.code!, s.client.client_id, s.verifier)).status).toBe(200);
  });
});

describe("a code replayed while the first exchange is still writing its grant", () => {
  it("leaves no live grant", async () => {
    const app = createApp();
    const s = await signIn(app);
    const append = vi.mocked(couch.append);
    const real = append.getMockImplementation()!;
    let replay: request.Response | undefined;
    append.mockImplementation(async (id: string, doc: Record<string, unknown>) => {
      if (id.startsWith("mcpgrant:") && !replay) {
        // The code is spent but the grant is not written yet: a second exchange lands here.
        replay = await exchange(app, s.code!, s.client.client_id, s.verifier);
      }
      return real(id, doc);
    });
    const first = await exchange(app, s.code!, s.client.client_id, s.verifier);
    expect(replay?.status).toBe(400);
    expect(first.status).toBe(400);
    expect(byType("mcpgrant")[0]).toMatchObject({ revokedReason: "authorization code reused" });
  });
});

describe("malformed percent-encoding", () => {
  it("in a Basic client id or secret is a 401, not a 500", async () => {
    const app = createApp();
    const basic = Buffer.from("%zz:%zz").toString("base64");
    const res = await request(app).post("/mcp/oauth/token").set("Authorization", `Basic ${basic}`).type("form").send({ grant_type: "refresh_token", refresh_token: "x" });
    expect(res.status).toBe(401);
    expect(res.body.error).toBe("invalid_client");
  });

  it("in the sign-in cookie is a client error, not a 500", async () => {
    const app = createApp();
    const res = await request(app).get("/mcp/oauth/github/callback").set("Cookie", "mcp_txn=%zz").query({ code: "gh-code", state: "s" });
    expect(res.status).toBeLessThan(500);
  });
});

describe("refresh tokens", () => {
  it("rotate, and a reused one revokes the whole grant", async () => {
    const app = createApp();
    const t = await tokensFor(app);
    const refresh = (token: string) =>
      request(app).post("/mcp/oauth/token").type("form").send({ grant_type: "refresh_token", refresh_token: token, client_id: t.client.client_id });

    const r1 = await refresh(t.refresh_token);
    expect(r1.status).toBe(200);
    expect(r1.body.refresh_token).not.toBe(t.refresh_token);
    expect((await rpc(app, "/mcp", "tools/list", {}, r1.body.access_token)).status).toBe(200);

    // The old refresh token again: somebody else has it.
    const reuse = await refresh(t.refresh_token);
    expect(reuse.status).toBe(400);
    expect(reuse.body.error).toBe("invalid_grant");
    expect(byType("mcpgrant")[0]).toMatchObject({ revokedReason: "refresh token reused" });
    expect((await rpc(app, "/mcp", "tools/list", {}, r1.body.access_token)).status).toBe(401);
    expect((await refresh(r1.body.refresh_token)).status).toBe(400);
  });

  it("cannot widen the scope", async () => {
    const app = createApp();
    const t = await tokensFor(app);
    const res = await request(app).post("/mcp/oauth/token").type("form").send({
      grant_type: "refresh_token", refresh_token: t.refresh_token, client_id: t.client.client_id, scope: "mcp:read mcp:write",
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("invalid_scope");
  });
});

describe("scopes on /mcp", () => {
  it("mcp:read: public tools and admin reads, no writes", async () => {
    const app = createApp();
    const t = await tokensFor(app);
    expect(await toolNames(app, "/mcp", t.access_token)).toEqual([...PUBLIC, ...ADMIN_READ].sort());
    const draft = await rpc(app, "/mcp", "tools/call", { name: "admin_get_post", arguments: { slug: "hello" } }, t.access_token);
    expect(draft.body.result.isError).toBeFalsy();
    expect(draft.body.result.content[0].text).toContain('"status": "draft"');
    const write = await rpc(app, "/mcp", "tools/call", { name: "publish_post", arguments: { slug: "hello", dryRun: false } }, t.access_token);
    expect(JSON.stringify(write.body)).toMatch(/not found|Tool publish_post/i);
    expect(store.get("post:hello")!.status).toBe("draft");
  });

  it("mcp:write: dry run by default, then a real write audited as mcp-oauth with the client's name", async () => {
    const app = createApp();
    const t = await tokensFor(app, { write: true });
    expect(t.scope).toBe("mcp:read mcp:write");
    const names = await toolNames(app, "/mcp", t.access_token);
    expect(names).toContain("publish_post");
    expect(names).toContain("delete_post");

    const dry = await rpc(app, "/mcp", "tools/call", { name: "publish_post", arguments: { slug: "hello" } }, t.access_token);
    expect(JSON.parse(dry.body.result.content[0].text)).toMatchObject({ dryRun: true });
    expect(store.get("post:hello")!.status).toBe("draft");

    const del = await rpc(app, "/mcp", "tools/call", { name: "delete_post", arguments: { slug: "hello", dryRun: false } }, t.access_token);
    expect(del.body.result.isError).toBe(true);
    expect(del.body.result.content[0].text).toContain("confirm: true");

    const { rev } = JSON.parse(dry.body.result.content[0].text);
    const real = await rpc(app, "/mcp", "tools/call", { name: "publish_post", arguments: { slug: "hello", dryRun: false, rev } }, t.access_token);
    expect(real.body.result.isError).toBeFalsy();
    expect(store.get("post:hello")!.status).toBe("published");
    await vi.waitFor(() => expect(byType("audit")).toHaveLength(1));
    expect(byType("audit")[0]).toMatchObject({
      method: "POST",
      path: "/api/admin/posts/hello/publish",
      status: 200,
      actor: { via: "mcp-oauth", client: "Claude Code (test)", login: OWNER.login },
    });
  });

  it("refuses a token bound to another resource (RFC 8707 audience)", async () => {
    const app = createApp();
    const t = await tokensFor(app);
    const grant = byType("mcpgrant")[0];
    store.set(grant._id as string, { ...grant, resource: "https://elsewhere.example/mcp" });
    const res = await rpc(app, "/mcp", "tools/list", {}, t.access_token);
    expect(res.status).toBe(401);
    expect(res.headers["www-authenticate"]).toContain("invalid_token");
  });

  it("refuses an expired access token", async () => {
    const app = createApp();
    const t = await tokensFor(app);
    const grant = byType("mcpgrant")[0] as { _id: string; access: { hash: string; expiresAt: string }[] };
    store.set(grant._id, { ...grant, access: grant.access.map((a) => ({ ...a, expiresAt: new Date(Date.now() - 1000).toISOString() })) });
    expect((await rpc(app, "/mcp", "tools/list", {}, t.access_token)).status).toBe(401);
  });

  it("an mcp ticket that is unknown is a 401 on the admin API, never a fall-through", async () => {
    const res = await request(createApp()).get("/api/admin/me").set("X-Mcp-Ticket", "forged");
    expect(res.status).toBe(401);
  });
});

describe("a grant follows the owner identity setting", () => {
  const refreshWith = (app: ReturnType<typeof createApp>, t: Awaited<ReturnType<typeof tokensFor>>) =>
    request(app).post("/mcp/oauth/token").type("form").send({ grant_type: "refresh_token", refresh_token: t.refresh_token, client_id: t.client.client_id });

  it("stops working when ADMIN_GITHUB_ID moves to another account", async () => {
    const app = createApp();
    const t = await tokensFor(app);
    expect((await rpc(app, "/mcp", "tools/list", {}, t.access_token)).status).toBe(200);
    env.ADMIN_GITHUB_ID = "999999";
    expect((await rpc(app, "/mcp", "tools/list", {}, t.access_token)).status).toBe(401);
    expect(byType("mcpgrant")[0]).toMatchObject({ revokedReason: "owner identity changed" });
  });

  it("stops working when ADMIN_GITHUB_LOGIN names someone else", async () => {
    const app = createApp();
    const t = await tokensFor(app);
    env.ADMIN_GITHUB_LOGIN = "a-new-owner";
    expect((await rpc(app, "/mcp", "tools/list", {}, t.access_token)).status).toBe(401);
  });

  it("cannot be refreshed once the owner identity changed", async () => {
    const app = createApp();
    const t = await tokensFor(app);
    env.ADMIN_GITHUB_LOGIN = "a-new-owner";
    const r = await refreshWith(app, t);
    expect(r.status).toBe(400);
    expect(r.body.error).toBe("invalid_grant");
  });

  it("keeps working while the setting is unchanged", async () => {
    const app = createApp();
    const t = await tokensFor(app);
    env.ADMIN_GITHUB_ID = String(OWNER.id);
    expect((await rpc(app, "/mcp", "tools/list", {}, t.access_token)).status).toBe(200);
    expect((await refreshWith(app, t)).status).toBe(200);
  });
});

describe("/mcp/public and /mcp are metered apart", () => {
  const call = (app: ReturnType<typeof createApp>, path: string) =>
    request(app).post(path).send({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} });

  it("have defaults, and each runs out on its own", async () => {
    expect(saved.pub).toBe(60);
    expect(saved.auth).toBe(120);
    env.MCP_PUBLIC_RATE_LIMIT = 3;
    env.MCP_RATE_LIMIT = 5;
    const app = createApp();
    const pub: number[] = [];
    for (let i = 0; i < 4; i++) pub.push((await call(app, "/mcp/public")).status);
    expect(pub[3]).toBe(429);
    expect(pub.slice(0, 3)).not.toContain(429);
    // The public bucket being empty says nothing about /mcp's.
    const auth: number[] = [];
    for (let i = 0; i < 6; i++) auth.push((await call(app, "/mcp")).status);
    expect(auth.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
    expect(auth[5]).toBe(429);
  });
});

describe("revocation", () => {
  const asAdmin = (r: request.Test) =>
    r.set("X-Admin-Proxy-Secret", env.ADMIN_PROXY_SECRET).set("X-Auth-Request-User", env.ADMIN_GITHUB_LOGIN);

  it("Connected apps lists the grant without secrets, and revoke cuts it off", async () => {
    const app = createApp();
    const t = await tokensFor(app);
    const list = await asAdmin(request(app).get("/api/admin/mcp/grants"));
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).toMatchObject({ client: "Claude Code (test)", scopes: ["mcp:read"], status: "active" });
    expect(JSON.stringify(list.body)).not.toMatch(/hash|mat_|mrt_/);

    const id = list.body.items[0].id;
    const del = await asAdmin(request(app).delete(`/api/admin/mcp/grants/${id}`));
    expect(del.body.item.status).toBe("revoked");
    expect((await rpc(app, "/mcp", "tools/list", {}, t.access_token)).status).toBe(401);
  });

  it("an OAuth token cannot reach Connected apps", async () => {
    const app = createApp();
    const t = await tokensFor(app);
    const res = await request(app).get("/api/admin/mcp/grants").set("Authorization", `Bearer ${t.access_token}`);
    expect(res.status).toBe(401);
  });

  it("the client can revoke its own token (RFC 7009)", async () => {
    const app = createApp();
    const t = await tokensFor(app);
    const res = await request(app).post("/mcp/oauth/revoke").type("form").send({ token: t.refresh_token, client_id: t.client.client_id });
    expect(res.status).toBe(200);
    expect((await rpc(app, "/mcp", "tools/list", {}, t.access_token)).status).toBe(401);
  });
});

/* A published note changes for the public only on publish_post (#949). */
describe("post tools on a published note (#949)", () => {
  const HE = { title: "שלום", subtitle: "", excerpt: "", body: "גוף" };

  async function writer() {
    const app = createApp();
    const t = await tokensFor(app, { write: true });
    const call = async (name: string, args: Record<string, unknown>) => {
      const res = await rpc(app, "/mcp", "tools/call", { name, arguments: args }, t.access_token);
      const text = res.body.result.content[0].text as string;
      expect(res.body.result.isError, text).toBeFalsy();
      return JSON.parse(text);
    };
    return call;
  }

  const stored = () => store.get("post:hello") as Record<string, any>;
  const apply = async (call: Awaited<ReturnType<typeof writer>>, name: string, args: Record<string, unknown>) => {
    const { rev } = await call(name, args);
    return call(name, { ...args, dryRun: false, rev });
  };

  beforeEach(() => {
    store.set("post:hello", { ...stored(), status: "published", publishedAt: NOW, he: HE });
  });

  it("save_post_draft holds the change as a draft and leaves the live note alone", async () => {
    const call = await writer();
    const r = await apply(call, "save_post_draft", { slug: "hello", body: "new body" });
    expect(r.note).toMatch(/draft/i);
    expect(stored()).toMatchObject({ status: "published", body: "b", updatedAt: NOW });
    expect(stored().draft).toMatchObject({ title: "Hello", body: "new body", he: { title: HE.title, body: HE.body } });
  });

  it("a second save builds on the draft, not on the live note", async () => {
    const call = await writer();
    await apply(call, "save_post_draft", { slug: "hello", body: "new body" });
    const dry = await call("save_post_draft", { slug: "hello", title: "New title" });
    expect(dry.changes).toEqual([{ field: "title", before: "Hello", after: "New title" }]);
    await apply(call, "save_post_draft", { slug: "hello", title: "New title" });
    expect(stored().draft).toMatchObject({ title: "New title", body: "new body" });
    expect(stored().title).toBe("Hello");
  });

  it("publish_post shows the pending draft, then puts it live with its Hebrew", async () => {
    const call = await writer();
    await apply(call, "save_post_draft", { slug: "hello", body: "new body" });
    const dry = await call("publish_post", { slug: "hello" });
    expect(dry.changes).toEqual([{ field: "body", before: "b", after: "new body" }]);
    expect(stored().body).toBe("b");

    await apply(call, "publish_post", { slug: "hello" });
    expect(stored()).toMatchObject({ status: "published", body: "new body", publishedAt: NOW, draft: null, he: { body: HE.body } });
  });
});

describe("content tool examples (#947)", () => {
  it("every example path names something in a real content document", async () => {
    const app = createApp();
    const t = await tokensFor(app, { write: true });
    const res = await rpc(app, "/mcp", "tools/list", {}, t.access_token);
    const tools = res.body.result.tools as { name: string; description: string }[];
    const described = tools.filter((x) => ["get_content", "save_content_draft", "save_settings"].includes(x.name)).map((x) => x.description);
    const examples = described.flatMap((d) => [...d.matchAll(/`([A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+)`/g)].map((m) => m[1]));
    expect(examples.length).toBeGreaterThan(3);
    const docs = [...(["projects", "story", "site-copy"] as const).map((k) => seedFor(k)), DEFAULT_SETTINGS];
    expect(examples.filter((path) => docs.every((d) => getPath(d, path) === undefined))).toEqual([]);
  });
});

describe("project tools (#948)", () => {
  async function session(write = true) {
    const app = createApp();
    const t = await tokensFor(app, { write });
    const raw = async (name: string, args: Record<string, unknown>) => {
      const res = await rpc(app, "/mcp", "tools/call", { name, arguments: args }, t.access_token);
      return { isError: !!res.body.result?.isError, text: String(res.body.result?.content[0].text ?? JSON.stringify(res.body)) };
    };
    const call = async (name: string, args: Record<string, unknown>) => {
      const r = await raw(name, args);
      expect(r.isError, r.text).toBe(false);
      return JSON.parse(r.text);
    };
    return { app, token: t.access_token, call, raw };
  }
  type Item = Record<string, any>;
  const draftOf = (slug: string) => ((store.get("content:projects") as any)?.draft?.items as Item[] | undefined)?.find((p) => p.slug === slug);

  it("is read-only for a read grant: get_project, no patch_project", async () => {
    const { app, token } = await session(false);
    const names = await toolNames(app, "/mcp", token);
    expect(names).toContain("get_project");
    expect(names).not.toContain("patch_project");
  });

  it.each(["windom", "bothy"])("reads %s by slug and patches only what is named", async (slug) => {
    const { call } = await session();
    const before = (await call("get_project", { slug })).project as Item;
    const dry = await call("patch_project", { slug, fact: "A new fact" });
    expect(dry).toMatchObject({ dryRun: true, target: `project:${slug}` });
    expect(dry.changes).toEqual([{ field: "fact", before: before.fact, after: { ...before.fact, en: "A new fact" } }]);
    expect(store.get("content:projects")).toBeUndefined();

    await call("patch_project", { slug, fact: "A new fact", rev: dry.rev, dryRun: false });
    const after = draftOf(slug)!;
    expect(after.fact).toMatchObject({ en: "A new fact", he: before.fact.he });
    expect(after.description).toMatchObject({ en: before.description.en, he: before.description.he });
    expect(after.title).toBe(before.title);
  });

  it("applies only on the revision the preview read", async () => {
    const { call, raw } = await session();
    const dry = await call("patch_project", { slug: "windom", fact: "One" });
    const missing = await raw("patch_project", { slug: "windom", fact: "One", dryRun: false });
    expect(missing).toMatchObject({ isError: true, text: expect.stringContaining("rev") });

    await call("patch_project", { slug: "bothy", fact: "Someone else", rev: dry.rev, dryRun: false });
    const stale = await raw("patch_project", { slug: "windom", fact: "One", rev: dry.rev, dryRun: false });
    expect(stale).toMatchObject({ isError: true, text: expect.stringContaining("changed since") });
    expect(draftOf("windom")!.fact.en).not.toBe("One");
  });

  it("keeps Hebrew with its English when list items move, and names what is dropped", async () => {
    const { call } = await session();
    const before = (await call("get_project", { slug: "windom" })).project as Item;
    const [first, second] = before.highlights as Item[];
    const label = before.links[0].label.en as string;
    const dry = await call("patch_project", {
      slug: "windom",
      highlights: [second.en, first.en],
      links: [{ label, url: "https://example.com/new" }],
    });
    await call("patch_project", {
      slug: "windom",
      highlights: [second.en, first.en],
      links: [{ label, url: "https://example.com/new" }],
      rev: dry.rev,
      dryRun: false,
    });
    const after = draftOf("windom")!;
    expect(after.highlights.map((h: Item) => h.he)).toEqual([second.he, first.he]);
    expect(after.links).toMatchObject([{ label: { en: label }, url: "https://example.com/new" }]);
    const dropped = (before.highlights as Item[]).slice(2).map((h) => h.he).filter(Boolean);
    expect(dry.droppedHebrew ?? []).toEqual(dropped);
  });

  it("refuses a field it does not know, and a slug that is not a project", async () => {
    const { raw } = await session();
    const typo = await raw("patch_project", { slug: "windom", facts: "x" });
    expect(typo).toMatchObject({ isError: true, text: expect.stringContaining("facts") });
    const unknown = await raw("patch_project", { slug: "nothing-here", fact: "x" });
    expect(unknown).toMatchObject({ isError: true, text: expect.stringContaining("windom") });
  });
});

/* An apply names the revision its preview read (#949). */
describe("writes need the preview's rev (#949)", () => {
  const WRITES: [string, Record<string, unknown>][] = [
    ["save_post_draft", { slug: "hello", title: "New" }],
    ["publish_post", { slug: "hello" }],
    ["delete_post", { slug: "hello", confirm: true }],
    ["save_area", { slug: "site", tagline: "New" }],
    ["save_content_draft", { key: "projects", set: { "items.0.title": "New" } }],
    ["save_settings", { set: { "visuals.theme": "dark" } }],
  ];

  async function session() {
    const app = createApp();
    const t = await tokensFor(app, { write: true });
    return async (name: string, args: Record<string, unknown>) => {
      const res = await rpc(app, "/mcp", "tools/call", { name, arguments: args }, t.access_token);
      return { isError: !!res.body.result?.isError, text: String(res.body.result?.content[0].text ?? JSON.stringify(res.body)) };
    };
  }
  const documents = () => JSON.stringify([...store.values()].filter((d) => !["audit", "mcpgrant", "mcpclient", "mcptxn", "mcpcode"].includes(d.type as string)));

  it.each(WRITES)("%s: refused without it or with an old one, applied with it", async (name, args) => {
    const call = await session();
    const dry = await call(name, args);
    expect(dry.isError, dry.text).toBe(false);
    const { rev } = JSON.parse(dry.text) as { rev: string };
    const before = documents();

    expect(await call(name, { ...args, dryRun: false })).toMatchObject({ isError: true, text: expect.stringContaining("rev") });
    expect(await call(name, { ...args, dryRun: false, rev: "0-old" })).toMatchObject({ isError: true, text: expect.stringContaining("changed since") });
    expect(documents()).toBe(before);

    const real = await call(name, { ...args, dryRun: false, rev });
    expect(real.isError, real.text).toBe(false);
    expect(documents()).not.toBe(before);
  });
});

describe("published history and the content check (#949)", () => {
  async function session() {
    const app = createApp();
    const t = await tokensFor(app, { write: true });
    const raw = async (name: string, args: Record<string, unknown>) => {
      const res = await rpc(app, "/mcp", "tools/call", { name, arguments: args }, t.access_token);
      return { isError: !!res.body.result?.isError, text: String(res.body.result?.content[0].text ?? JSON.stringify(res.body)) };
    };
    const call = async (name: string, args: Record<string, unknown>) => {
      const r = await raw(name, args);
      expect(r.isError, r.text).toBe(false);
      return JSON.parse(r.text);
    };
    const apply = async (name: string, args: Record<string, unknown>) => call(name, { ...args, dryRun: false, rev: (await call(name, args)).rev });
    return { raw, call, apply };
  }
  const doc = (id: string) => store.get(id) as Record<string, any>;

  it("keeps the version a content publish replaces, and restores it as a draft", async () => {
    const { call, apply } = await session();
    await apply("save_content_draft", { key: "projects", set: { "items.0.title": "Second" } });
    await apply("publish_content", { key: "projects" });
    const first = (await call("list_revisions", { type: "content", id: "projects" })).items;
    expect(first).toHaveLength(1);

    const dry = await call("restore_revision", { revision: first[0].id });
    expect(JSON.stringify(dry.changes)).toContain("Second");
    await apply("restore_revision", { revision: first[0].id });
    expect(doc("content:projects").published.items[0].title).toBe("Second");
    expect(doc("content:projects").draft.items[0].title).toBe("WindoM");

    await apply("publish_content", { key: "projects" });
    expect(doc("content:projects").published.items[0].title).toBe("WindoM");
    expect((await call("list_revisions", { type: "content", id: "projects" })).items).toHaveLength(2);
  });

  it("keeps the live note a post publish replaces, and restores it as a draft", async () => {
    const { call, apply } = await session();
    await apply("publish_post", { slug: "hello" });
    expect((await call("list_revisions", { type: "post", id: "hello" })).items).toEqual([]);

    await apply("save_post_draft", { slug: "hello", body: "second" });
    await apply("publish_post", { slug: "hello" });
    const [was] = (await call("list_revisions", { type: "post", id: "hello" })).items;
    await apply("restore_revision", { revision: was.id });
    expect(doc("post:hello")).toMatchObject({ body: "second", draft: { body: "b" } });
  });

  it("refuses a content key the document does not have, before and at apply", async () => {
    const { raw, call } = await session();
    const typo = { key: "projects", set: { "items.0.titel": "x" } };
    expect(await raw("save_content_draft", typo)).toMatchObject({ isError: true, text: expect.stringContaining("items.0.titel") });
    const dry = await call("save_content_draft", { key: "projects", set: { "items.0.title": "ok" } });
    expect(await raw("save_content_draft", { ...typo, dryRun: false, rev: dry.rev })).toMatchObject({ isError: true });
    expect(store.get("content:projects")).toBeUndefined();
  });
});

describe("bilingual checks (#950)", () => {
  async function session() {
    const app = createApp();
    const t = await tokensFor(app, { write: true });
    const call = async (name: string, args: Record<string, unknown>) => {
      const res = await rpc(app, "/mcp", "tools/call", { name, arguments: args }, t.access_token);
      const text = res.body.result.content[0].text as string;
      expect(res.body.result.isError, text).toBeFalsy();
      return JSON.parse(text);
    };
    const apply = async (name: string, args: Record<string, unknown>) => call(name, { ...args, dryRun: false, rev: (await call(name, args)).rev });
    return { call, apply };
  }
  const rules = (r: { warnings?: { rule: string; path: string }[] }) => (r.warnings ?? []).map((w) => `${w.rule}:${w.path}`);

  it("get_glossary reads the glossary for clients without resources", async () => {
    const { call } = await session();
    const r = await call("get_glossary", {});
    expect(r.glossary.terms.length).toBeGreaterThan(5);
  });

  it("put_translation warns of Hebrew that is not Hebrew, and of another version number", async () => {
    const { call } = await session();
    await call("get_project", { slug: "windom" });
    const r = await call("put_translation", { type: "project", id: "windom", units: { fact: "Every new tab is a dashboard", status: "גרסה 9.9" } });
    expect(rules(r)).toContain("not-hebrew:fact");
    expect(rules(r)).toContain("version-mismatch:status");
  });

  it("warns of Hebrew written into an English field", async () => {
    const { call } = await session();
    expect(rules(await call("patch_project", { slug: "windom", fact: "לוח בקרה" }))).toEqual(["hebrew-in-english:fact"]);
    expect(rules(await call("save_post_draft", { slug: "hello", title: "שלום" }))).toEqual(["hebrew-in-english:title"]);
    expect(rules(await call("save_content_draft", { key: "projects", set: { "items.0.fact.en": "לוח" } }))).toEqual(["hebrew-in-english:items.0.fact.en"]);
    expect((await call("patch_project", { slug: "windom", fact: "A fact" })).warnings).toBeUndefined();
  });

  it("keeps a link's Hebrew label with its link when post links move", async () => {
    const links = [
      { label: "One", url: "https://one.example" },
      { label: "Two", url: "https://two.example" },
    ];
    store.set("post:hello", { ...(store.get("post:hello") as object), links, he: { title: "", subtitle: "", excerpt: "", body: "", "links.0.label": "אחת", "links.1.label": "שתיים" } });
    const { apply } = await session();
    await apply("save_post_draft", { slug: "hello", links: [links[1], links[0]] });
    expect((store.get("post:hello") as any).he).toMatchObject({ "links.0.label": "שתיים", "links.1.label": "אחת" });
  });
});

describe("project model (#951, #952)", () => {
  const claim = { text: "1,000 weekly users", status: "hypothesis", about: "adoption" };

  async function session() {
    const app = createApp();
    const t = await tokensFor(app, { write: true });
    const call = async (name: string, args: Record<string, unknown>) => {
      const res = await rpc(app, "/mcp", "tools/call", { name, arguments: args }, t.access_token);
      const text = res.body.result.content[0].text as string;
      expect(res.body.result.isError, text).toBeFalsy();
      return JSON.parse(text);
    };
    const apply = async (name: string, args: Record<string, unknown>) => call(name, { ...args, dryRun: false, rev: (await call(name, args)).rev });
    return { app, call, apply };
  }
  const publicProject = async (app: ReturnType<typeof createApp>, path = "/api/content") =>
    (await request(app).get(path)).body;

  it("writes the new fields, publishes them, and never serves a claim", async () => {
    const { app, call, apply } = await session();
    await apply("patch_project", {
      slug: "windom",
      solution: "One page",
      differentiation: "No account",
      evolution: [{ when: "2025", what: "First release" }],
      claims: [claim],
    });
    await apply("publish_content", { key: "projects" });

    expect((await call("get_project", { slug: "windom" })).project.claims).toMatchObject([claim]);
    for (const path of ["/api/content", "/api/content/projects"]) {
      const body = JSON.stringify(await publicProject(app, path));
      expect(body).toContain("No account");
      expect(body).toContain("First release");
      expect(body).not.toContain("weekly users");
    }
  });

  it("tags a decision's kind and keeps its Hebrew", async () => {
    const { call, apply } = await session();
    const before = (await call("get_project", { slug: "windom" })).project;
    const decisions = before.decisions.map((d: any) => ({ title: d.title.en, body: d.body.en, kind: "engineering" }));
    await apply("patch_project", { slug: "windom", decisions });
    const after = (await call("get_project", { slug: "windom" })).project.decisions;
    expect(after[0]).toMatchObject({ kind: "engineering", title: before.decisions[0].title, body: before.decisions[0].body });
  });

  it("check_project says what is unpublished, untranslated and unsupported", async () => {
    const { call, apply } = await session();
    await apply("patch_project", {
      slug: "windom",
      solution: "One page",
      claims: [claim, { text: "On the store", status: "validated", about: "store", checkedAt: "2020-01-01" }],
    });
    const r = await call("check_project", { slug: "windom" });
    expect(r.unpublished).toEqual(["solution", "claims"]);
    expect(r.missingHebrew).toContain("solution");
    expect(r.claims).toEqual({
      unverified: ["1,000 weekly users"],
      withoutSource: ["On the store"],
      stale: ["On the store"],
    });
  });
});
