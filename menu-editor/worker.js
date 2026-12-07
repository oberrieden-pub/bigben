/**
 * Big Ben Menu: the landlord's menu editing page, as a Cloudflare Worker on
 * edit.oberrieden.pub. menu-editor/README.md has the setup and the reasons.
 *
 * Cloudflare Access stands in front of it and does the sign-in, with Google.
 * The list of people allowed in is the Access policy, and nowhere else. This
 * Worker still checks Access's signed token on every request, so a request
 * that somehow reached it without passing Access gets nothing.
 *
 * It serves menu-editor/Editor.html from the repository's main branch, reads
 * the menu from src/data/menu.json, and publishes by starting the "Update the
 * menu" workflow with the whole menu, which checks it, commits it and deploys
 * the site. No copy of the menu is kept here.
 *
 * Settings > Variables and Secrets:
 *   GITHUB_TOKEN  Secret. Fine-grained key, this repository only,
 *                 Actions: read and write.
 *   ACCESS_TEAM   Text. The Zero Trust team domain, e.g. bigben.cloudflareaccess.com
 *   ACCESS_AUD    Text. The Access application's "Application Audience (AUD) Tag".
 *
 * Pasted into the Cloudflare dashboard as it is: no build step, no imports.
 */
const REPO = "oberrieden-pub/bigben";
const MENU_PATH = "src/data/menu.json";
const ICONS_PATH = "src/data/menu-icons.json"; // the section icons the editor offers
const EDITOR_PATH = "menu-editor/Editor.html";
const WORKFLOW = "menu.yml";
const MAX_BYTES = 60000; // as scripts/menu-apply.mjs; GitHub's limit for a workflow's inputs is 65,535

// The editing page needs nothing from anywhere else.
const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; " +
  "img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

class Refusal extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export default {
  async fetch(request, env) {
    const api = new URL(request.url).pathname.startsWith("/api/");
    try {
      return await handle(request, env);
    } catch (e) {
      const status = e instanceof Refusal ? e.status : 500;
      const message = e instanceof Refusal ? e.message
        : "Something went wrong on the editing page. Try again in a minute; if it keeps happening, tell Dan.";
      if (!(e instanceof Refusal)) console.error(String(e && e.stack || e));
      return api ? json({ error: message }, status)
        : new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
    }
  },
};

async function handle(request, env) {
  if (!env.GITHUB_TOKEN || !env.ACCESS_TEAM || !env.ACCESS_AUD) {
    throw new Refusal(500, "The editing page is not set up yet. Please tell Dan.");
  }
  const user = await signedIn(request, env);
  if (!user) throw new Refusal(401, "Not signed in. Reload the page to sign in.");
  const url = new URL(request.url);
  switch (request.method + " " + url.pathname) {
    case "GET /": return editor(env);
    case "GET /api/menu": return json(await loadMenu(env));
    case "GET /api/icons": return json(await loadIcons(env));
    case "POST /api/save": return json(await saveMenu(request, env, user));
    case "GET /api/status": return json({ status: await publishStatus(env, url.searchParams.get("since")) });
    case "GET /api/check": return json(await check(env, user));
  }
  throw new Refusal(404, "Not found.");
}

// ---- sign-in: Cloudflare Access's token --------------------------------------

/** The signed-in Google address, or null. Checks the token Access adds to
 *  every request it lets through: its signature against Access's published
 *  keys, who issued it, which application it is for, and that it is current. */
async function signedIn(request, env) {
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  const parts = (token || "").split(".");
  if (parts.length !== 3) return null;
  let header, claims;
  try {
    header = JSON.parse(text64(parts[0]));
    claims = JSON.parse(text64(parts[1]));
  } catch {
    return null;
  }
  const team = "https://" + env.ACCESS_TEAM.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  const now = Date.now() / 1000;
  if (header.alg !== "RS256" || claims.iss !== team || ![].concat(claims.aud).includes(env.ACCESS_AUD.trim())) return null;
  if (!(claims.exp > now) || (claims.nbf || 0) > now + 60) return null;
  const key = await signingKey(team, header.kid);
  if (!key) return null;
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, bytes64(parts[2]),
    new TextEncoder().encode(parts[0] + "." + parts[1]));
  return ok && typeof claims.email === "string" && claims.email ? claims.email : null;
}

const certs = { team: "", at: 0, keys: [] };
async function signingKey(team, kid) {
  for (const refetch of [false, true]) {
    // Access rotates its keys; an unknown key id means fetch them again.
    if (refetch || certs.team !== team || Date.now() - certs.at > 3600e3) {
      const res = await fetch(team + "/cdn-cgi/access/certs");
      if (!res.ok) throw new Error("Access certs: " + res.status);
      certs.keys = (await res.json()).keys || [];
      certs.team = team;
      certs.at = Date.now();
    }
    const jwk = certs.keys.find((k) => k.kid === kid);
    if (jwk) return crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  }
  return null;
}

// ---- the editing page --------------------------------------------------------

/** Editor.html from main, switched from preview mode to talking to /api. */
async function editor(env) {
  const res = await gh(env, "GET", `/repos/${REPO}/contents/${EDITOR_PATH}?ref=main`, null, "application/vnd.github.raw+json");
  if (!res.ok) throw new Refusal(502, `Could not load the editing page from the website (${res.status}). Try again in a minute.`);
  const html = await res.text();
  if (!html.includes('data-api=""')) throw new Refusal(500, "The editing page and this Worker do not match. Please tell Dan.");
  return new Response(html.replace('data-api=""', 'data-api="/api"'), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": CSP,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}

// ---- the menu ----------------------------------------------------------------

async function menuFile(env) {
  const res = await gh(env, "GET", `/repos/${REPO}/contents/${MENU_PATH}?ref=main`);
  if (!res.ok) throw new Refusal(502, `Could not read the menu from the website (${res.status}). Try again in a minute.`);
  return res.json();
}

/** The menu as it is on the site now, and its version. */
async function loadMenu(env) {
  const meta = await menuFile(env);
  const text = new TextDecoder().decode(bytes64(meta.content.replace(/\s/g, "")));
  return { menu: JSON.parse(text), version: meta.sha };
}

/** The section icons, as on the site now: the list the page draws from and
 *  the website's checker accepts, so the editor offers exactly those. */
async function loadIcons(env) {
  const res = await gh(env, "GET", `/repos/${REPO}/contents/${ICONS_PATH}?ref=main`, null, "application/vnd.github.raw+json");
  if (!res.ok) throw new Refusal(502, `Could not read the icons from the website (${res.status}). Try again in a minute.`);
  return res.json();
}

/** Starts publishing; returns the time it was sent, for publishStatus.
 *  `version` is what loadMenu gave the page: if the menu has changed on the
 *  site since (another phone, or a change made in the repository), this
 *  refuses rather than silently overwriting it. */
async function saveMenu(request, env, user) {
  // Only the editing page itself may save: a JSON request from its own address.
  const sameOrigin = request.headers.get("Origin") === new URL(request.url).origin;
  const isJson = (request.headers.get("Content-Type") || "").startsWith("application/json");
  if (!sameOrigin || !isJson) throw new Refusal(403, "Refused: this did not come from the editing page.");

  const raw = await request.text();
  if (raw.length > 2 * MAX_BYTES) throw new Refusal(413, "The menu is too long to publish. Remove a few items.");
  let body;
  try { body = JSON.parse(raw); } catch { body = null; }
  if (!body || !body.menu || !Array.isArray(body.menu.sections) || typeof body.version !== "string") {
    throw new Refusal(400, "The page sent something that is not a menu. Reload it and try again.");
  }
  if ((await menuFile(env)).sha !== body.version) {
    throw new Refusal(409, "The menu was changed somewhere else since you opened this page. Note your changes, then reload the page and make them again.");
  }
  const text = JSON.stringify(body.menu);
  // Counted in bytes, as the workflow's checker counts it: ä and é are two.
  if (new TextEncoder().encode(text).length > MAX_BYTES) throw new Refusal(413, "The menu is too long to publish. Remove a few items.");

  const since = new Date(Date.now() - 5000).toISOString(); // a little slack for clock drift
  const res = await gh(env, "POST", `/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`, { ref: "main", inputs: { menu: text } });
  if (res.status !== 204 && res.status !== 200) throw new Refusal(502, `Not published: the website answered ${res.status}. Try again in a minute.`);
  // Who saved, for the Worker's own logs; never sent to the public repository.
  console.log(JSON.stringify({ saved_by: user, from_version: body.version }));
  return { since };
}

/** How the publish started at `since` is going: waiting, running, done or refused. */
async function publishStatus(env, since) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(since || "")) throw new Refusal(400, "Bad request.");
  const q = "event=workflow_dispatch&per_page=1&created=" + encodeURIComponent(">=" + since);
  const res = await gh(env, "GET", `/repos/${REPO}/actions/workflows/${WORKFLOW}/runs?${q}`);
  if (!res.ok) return "waiting";
  const run = ((await res.json()).workflow_runs || [])[0];
  if (!run) return "waiting";
  if (run.status !== "completed") return "running";
  return run.conclusion === "success" ? "done" : "refused";
}

/** For the setup: open edit.oberrieden.pub/api/check once signed in. */
async function check(env, user) {
  const wf = await gh(env, "GET", `/repos/${REPO}/actions/workflows/${WORKFLOW}`);
  if (!wf.ok) throw new Refusal(502, `The key works, but GitHub cannot find the "${WORKFLOW}" workflow (${wf.status}). Is it on main?`);
  const { menu } = await loadMenu(env);
  return { result: "All good", signed_in_as: user, menu_sections: menu.sections.length };
}

// ---- helpers -----------------------------------------------------------------

async function gh(env, method, path, body, accept) {
  const headers = {
    Authorization: "Bearer " + env.GITHUB_TOKEN.trim(),
    Accept: accept || "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "bigben-menu-editor", // GitHub refuses requests without one
  };
  if (body) headers["Content-Type"] = "application/json";
  const res = await fetch("https://api.github.com" + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  if (res.status === 401 || res.status === 403) {
    throw new Refusal(502, `The website refused the publishing key (${res.status}). Please tell Dan.`);
  }
  return res;
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

function bytes64(s) {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}
function text64(s) { return new TextDecoder().decode(bytes64(s)); }
