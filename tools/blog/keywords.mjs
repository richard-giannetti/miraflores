#!/usr/bin/env node
// Free keyword data for the blog agent. No dependencies, Node 24+.
//
//   node tools/blog/keywords.mjs gsc [--days 90]
//       Search Console report: top queries, near-page-one queries, low-CTR pages, queries with no post.
//       Needs GSC_CREDENTIALS (service-account JSON, raw or base64) and optionally
//       GSC_SITE (default "sc-domain:miraflorescostatropical.com").
//
//   node tools/blog/keywords.mjs bing --lang en|es "keyword one" "keyword two" ...
//       Bing search volume (impressions per month, average of the last 6 months). Needs BING_API_KEY.
//
//   node tools/blog/keywords.mjs suggest --lang en|es [--expand] "seed one" "seed two" ...
//       Google autocomplete. --expand also tries "seed a" … "seed z".
//
// Every command prints JSON to stdout, so the agent can save or read it.
import { createSign } from "node:crypto";

const [cmd, ...rest] = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = rest.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const v = rest[i + 1];
  rest.splice(i, 2);
  return v;
};
const bool = (name) => {
  const i = rest.indexOf(`--${name}`);
  if (i === -1) return false;
  rest.splice(i, 1);
  return true;
};
const markets = { en: { gl: "gb", country: "gb", language: "en-GB" }, es: { gl: "es", country: "es", language: "es-ES" } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const die = (msg) => { console.error(msg); process.exit(1); };

// --- Search Console ----------------------------------------------------------
async function googleToken(credentials, scope) {
  const sa = JSON.parse(credentials.trim().startsWith("{") ? credentials : Buffer.from(credentials, "base64").toString());
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iss: sa.client_email, scope, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(sa.private_key, "base64url");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${signature}` }),
  });
  const json = await res.json();
  if (!json.access_token) die(`Google sign-in failed: ${JSON.stringify(json)}`);
  return json.access_token;
}

async function gsc() {
  const creds = process.env.GSC_CREDENTIALS ?? die("Set GSC_CREDENTIALS (see docs/blog/setup.md).");
  const siteUrl = process.env.GSC_SITE ?? "sc-domain:miraflorescostatropical.com";
  const days = Number(flag("days", 90));
  const token = await googleToken(creds, "https://www.googleapis.com/auth/webmasters.readonly");
  const day = (offset) => new Date(Date.now() - offset * 864e5).toISOString().slice(0, 10);
  const query = async (dimensions) => {
    const res = await fetch(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      // Search Console data lags ~3 days.
      body: JSON.stringify({ startDate: day(days + 3), endDate: day(3), dimensions, rowLimit: 5000 }),
    });
    const json = await res.json();
    if (!res.ok) die(`Search Console error: ${JSON.stringify(json)}`);
    return (json.rows ?? []).map((r) => ({ ...Object.fromEntries(dimensions.map((d, i) => [d, r.keys[i]])), clicks: r.clicks, impressions: r.impressions, ctr: +(r.ctr * 100).toFixed(2), position: +r.position.toFixed(1) }));
  };
  const byQueryPage = await query(["query", "page"]);
  const byPage = await query(["page"]);
  const isBlog = (url) => /\/(es\/)?blog\/[^/]+\/$/.test(new URL(url).pathname) && !/\/(category|categoria)\//.test(url);

  // A query "has a post" if a blog post already gets impressions for it.
  const queries = new Map();
  for (const r of byQueryPage) {
    const q = queries.get(r.query) ?? { query: r.query, clicks: 0, impressions: 0, bestPosition: 999, pages: [] };
    q.clicks += r.clicks; q.impressions += r.impressions;
    q.bestPosition = Math.min(q.bestPosition, r.position);
    q.pages.push(new URL(r.page).pathname);
    queries.set(r.query, q);
  }
  const all = [...queries.values()].sort((a, b) => b.impressions - a.impressions);
  console.log(JSON.stringify({
    site: siteUrl,
    period: `${day(days + 3)} to ${day(3)}`,
    totals: { clicks: byPage.reduce((s, r) => s + r.clicks, 0), impressions: byPage.reduce((s, r) => s + r.impressions, 0) },
    blogPages: byPage.filter((r) => isBlog(r.page)).map((r) => ({ ...r, page: new URL(r.page).pathname })),
    // Refresh candidates: blog pages close to page one.
    nearPageOne: byQueryPage.filter((r) => isBlog(r.page) && r.position >= 5 && r.position <= 20 && r.impressions >= 10)
      .map((r) => ({ ...r, page: new URL(r.page).pathname })).sort((a, b) => b.impressions - a.impressions).slice(0, 50),
    // Title/description rewrite candidates.
    lowCtrPages: byPage.filter((r) => r.impressions >= 100 && r.ctr < 1.5).map((r) => ({ ...r, page: new URL(r.page).pathname })),
    // New-topic candidates: people find us for these, but no blog post shows up.
    queriesWithoutPost: all.filter((q) => !q.pages.some((p) => isBlog(site(p)))).slice(0, 100),
    topQueries: all.slice(0, 100),
  }, null, 2));
}
const site = (path) => `https://miraflorescostatropical.com${path}`;

// --- Bing keyword volume -----------------------------------------------------
async function bing() {
  const key = process.env.BING_API_KEY ?? die("Set BING_API_KEY (see docs/blog/setup.md).");
  const { country, language } = markets[flag("lang", "en")] ?? die("--lang must be en or es");
  if (rest.length === 0) die("Give one or more keywords.");
  const out = [];
  for (const q of rest) {
    const url = `https://ssl.bing.com/webmaster/api.svc/json/GetKeywordStats?${new URLSearchParams({ q, country, language, apikey: key })}`;
    const res = await fetch(url);
    const json = await res.json().catch(() => null);
    const rows = json?.d;
    if (!res.ok || !Array.isArray(rows)) { out.push({ keyword: q, error: `HTTP ${res.status}`, raw: json }); continue; }
    // Rows are weekly; average the last ~26 weeks and scale to a month.
    const recent = rows.slice(-26);
    const avgWeek = recent.reduce((s, r) => s + (r.Impressions ?? 0), 0) / Math.max(recent.length, 1);
    const avgWeekBroad = recent.reduce((s, r) => s + (r.BroadImpressions ?? 0), 0) / Math.max(recent.length, 1);
    out.push({ keyword: q, country, monthlyExact: Math.round(avgWeek * 4.33), monthlyBroad: Math.round(avgWeekBroad * 4.33), weeks: recent.length });
    await sleep(300);
  }
  console.log(JSON.stringify(out, null, 2));
}

// --- Google autocomplete -----------------------------------------------------
async function suggest() {
  const lang = flag("lang", "en");
  const { gl } = markets[lang] ?? die("--lang must be en or es");
  const expand = bool("expand");
  if (rest.length === 0) die("Give one or more seed keywords.");
  const out = {};
  for (const seed of rest) {
    const variants = [seed, ...(expand ? [..."abcdefghijklmnopqrstuvwxyz"].map((c) => `${seed} ${c}`) : [])];
    const found = new Set();
    for (const v of variants) {
      const res = await fetch(`https://suggestqueries.google.com/complete/search?${new URLSearchParams({ client: "firefox", hl: lang, gl, q: v })}`);
      const json = await res.json().catch(() => [null, []]);
      for (const s of json[1] ?? []) found.add(s);
      await sleep(250);
    }
    out[seed] = [...found];
  }
  console.log(JSON.stringify(out, null, 2));
}

const commands = { gsc, bing, suggest };
if (!commands[cmd]) die("Usage: keywords.mjs gsc | bing | suggest  (see the top of this file)");
await commands[cmd]();
