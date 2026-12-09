#!/usr/bin/env node
// Checks blog posts against the rules in docs/blog/voice.md and docs/blog/strategy.md.
//
//   node tools/blog/check-posts.mjs                 check every post
//   node tools/blog/check-posts.mjs --dist <dir>    also check internal links against a built site
//   node tools/blog/check-posts.mjs --external      also check that external links respond (slow)
//
// Posts published on or after STRICT_FROM must pass every rule (errors fail the run).
// Older posts only get warnings, which the monthly refresh run works through.
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const STRICT_FROM = new Date("2026-12-09");
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const blogDir = join(root, "apps/web/src/content/blog");
const site = "https://miraflorescostatropical.com";
const args = process.argv.slice(2);
const distDir = args.includes("--dist") ? resolve(args[args.indexOf("--dist") + 1]) : null;
const checkExternal = args.includes("--external");

const categoryKeys = [...readFileSync(join(root, "apps/web/src/i18n/index.ts"), "utf8")
  .split("export const categories")[1].split("};")[0]
  .matchAll(/^\s+"?([\w-]+)"?: \{ slug:/gm)].map((m) => m[1]);

const banned = {
  en: ["hidden gem", "nestled", "paradise", "unforgettable", "breathtaking", "must-visit", "look no further", "in conclusion"],
  es: ["joya escondida", "paraíso", "inolvidable", "impresionante", "no te lo puedes perder", "en conclusión"],
};

// --- load posts -------------------------------------------------------------
function loadPost(dir, lang) {
  const file = join(dir, "index.md");
  const raw = readFileSync(file, "utf8");
  const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) return { file, lang, slug: dir.split("/").pop(), error: "no front matter" };
  return { file, dir, lang, slug: dir.split("/").pop(), data: parse(m[1]) ?? {}, body: m[2] };
}
const subdirs = (d) => readdirSync(d).filter((n) => statSync(join(d, n)).isDirectory());
const posts = [
  ...subdirs(blogDir).filter((n) => n !== "es").map((n) => loadPost(join(blogDir, n), "en")),
  ...subdirs(join(blogDir, "es")).map((n) => loadPost(join(blogDir, "es", n), "es")),
];
const enSlugs = new Set(posts.filter((p) => p.lang === "en").map((p) => p.slug));
const translated = new Set(posts.filter((p) => p.lang === "es").map((p) => p.data?.translationOf));

// --- rules ------------------------------------------------------------------
const words = (md) => md
  .replace(/```[\s\S]*?```/g, "")
  .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
  .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
  .replace(/[#>*_`|-]/g, " ")
  .split(/\s+/).filter(Boolean).length;
const links = (md) => [...md.matchAll(/(?<!!)\[[^\]]*\]\(([^)\s]+)[^)]*\)/g)].map((m) => m[1]);
const isInternal = (href) => href.startsWith("/") || href.startsWith(site);
const toPath = (href) => (href.startsWith(site) ? href.slice(site.length) || "/" : href).split("#")[0];

let errors = 0, warnings = 0;
const report = [];

for (const p of posts) {
  const out = [];
  const err = (msg) => out.push(["error", msg]);
  const warn = (msg) => out.push(["warn", msg]);
  if (p.error) { err(p.error); report.push([p, out, true]); continue; }
  const d = p.data;
  const strict = d.pubDate && new Date(d.pubDate) >= STRICT_FROM;
  const rule = strict ? err : warn;

  for (const f of ["title", "description", "pubDate"]) if (!d[f]) err(`missing ${f}`);
  if (d.title?.length > 60) rule(`title is ${d.title.length} characters (max 60)`);
  const dl = d.description?.length ?? 0;
  if (dl && (dl < 120 || dl > 160)) rule(`description is ${dl} characters (aim for 140–160)`);
  else if (dl && dl < 140) warn(`description is ${dl} characters (aim for 140–160)`);

  const n = words(p.body);
  if (n < 700 || n > 2000) rule(`${n} words (aim for 900–1,600)`);
  else if (n < 900 || n > 1600) warn(`${n} words (aim for 900–1,600)`);

  const faq = d.faq ?? [];
  if (faq.length < 3 || faq.length > 5) rule(`${faq.length} FAQ items (want 3–5)`);
  for (const [i, f] of faq.entries()) if (!f?.q || !f?.a) err(`FAQ item ${i + 1} needs both q and a`);

  const cats = d.categories ?? [];
  if (cats.length === 0) rule("no categories");
  for (const c of cats) if (!categoryKeys.includes(c)) err(`unknown category "${c}" (known: ${categoryKeys.join(", ")})`);

  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.slug)) err(`slug "${p.slug}" must be lower case words joined by hyphens`);
  else if (p.slug.split("-").length > 8) warn(`slug has ${p.slug.split("-").length} words (aim for 3–6)`);

  if (p.lang === "es") {
    if (!d.translationOf) err("Spanish post needs translationOf");
    else if (!enSlugs.has(d.translationOf)) err(`translationOf "${d.translationOf}" is not an English post`);
  } else if (!translated.has(p.slug)) rule("no Spanish version (add one with translationOf)");

  const all = links(p.body);
  const internal = all.filter(isInternal);
  if (internal.length < 2) rule(`${internal.length} links to other pages on the site (want 2–4)`);
  if (!d.cover) rule("no cover image");

  for (const m of p.body.matchAll(/!\[([^\]]*)\]\(([^)]+)\)/g)) {
    if (!m[1].trim()) rule(`image without alt text: ${m[2]}`);
  }

  const text = `${d.title} ${d.description} ${p.body}`.toLowerCase();
  for (const b of banned[p.lang]) if (text.includes(b)) warn(`uses "${b}" (see voice.md)`);

  if (distDir) {
    for (const href of internal) {
      const path = toPath(href);
      const candidates = [join(distDir, path), join(distDir, path, "index.html"), join(distDir, `${path.replace(/\/$/, "")}.html`)];
      if (!candidates.some((c) => existsSync(c) && (statSync(c).isFile() || existsSync(join(c, "index.html"))))) {
        err(`broken internal link: ${href}`);
      }
    }
  }
  if (checkExternal) {
    for (const href of all.filter((h) => /^https?:/.test(h) && !isInternal(h))) {
      try {
        const res = await fetch(href, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(15000), headers: { "user-agent": "Mozilla/5.0 (link check)" } });
        if (res.status >= 400) warn(`external link returns ${res.status}: ${href}`);
      } catch (e) { warn(`external link failed (${e.name}): ${href}`); }
    }
  }
  report.push([p, out, strict]);
}

// --- output -----------------------------------------------------------------
for (const [p, out, strict] of report) {
  if (out.length === 0) continue;
  console.log(`\n${p.lang}/${p.slug}${strict ? "" : "  (published before the rules; warnings only)"}`);
  for (const [level, msg] of out) {
    console.log(`  ${level === "error" ? "✗" : "·"} ${msg}`);
    level === "error" ? errors++ : warnings++;
  }
}
console.log(`\n${posts.length} posts checked: ${errors} errors, ${warnings} warnings.`);
process.exit(errors ? 1 : 0);
