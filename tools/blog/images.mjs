#!/usr/bin/env node
// Finds freely licensed photos on Wikimedia Commons for blog posts. No API key needed.
//
//   node tools/blog/images.mjs search "Salobreña castle" [--limit 10]
//       Lists landscape photos at least 1200 px wide with a licence we can use, and the credit line for each.
//
//   node tools/blog/images.mjs download "File:Salobreña castle.jpg" <post folder> [--name cover]
//       Saves a 1600 px JPEG into the post folder and prints the credit line to put in the post.
//
// Licences accepted: public domain, CC0, CC BY, CC BY-SA. Always print the credit under the image
// (or in coverCredit for the cover).
// Search is loose (e.g. "Salobreña castle" can return the Alhambra): always check the description
// and look at the preview to confirm the photo shows the right place before using it.
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const UA = { "user-agent": "blog-image-finder/1.0 (small travel blog; contact via site)" };
const api = "https://commons.wikimedia.org/w/api.php";
const [cmd, ...rest] = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = rest.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const v = rest[i + 1];
  rest.splice(i, 2);
  return v;
};
const die = (msg) => { console.error(msg); process.exit(1); };
const strip = (html = "") => html.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
const okLicence = (l = "") => /^(public domain|pd|cc0|cc by(-sa)? \d)/i.test(l.trim());

function describe(page) {
  const info = page.imageinfo?.[0];
  if (!info) return null;
  const m = info.extmetadata ?? {};
  const licence = strip(m.LicenseShortName?.value);
  const author = strip(m.Artist?.value) || "Unknown";
  return {
    file: page.title,
    width: info.width,
    height: info.height,
    licence,
    usable: okLicence(licence),
    author,
    description: strip(m.ImageDescription?.value).slice(0, 200),
    credit: `Photo: ${author}, ${licence}, Wikimedia Commons`,
    page: info.descriptionurl,
    preview: info.thumburl,
  };
}

async function query(params) {
  const res = await fetch(`${api}?${new URLSearchParams({ action: "query", format: "json", formatversion: "2", origin: "*", ...params })}`, { headers: UA });
  if (!res.ok) die(`Wikimedia error ${res.status}`);
  return res.json();
}

async function search() {
  const limit = Number(flag("limit", 10));
  const q = rest.join(" ") || die("Give a search phrase.");
  const json = await query({
    generator: "search", gsrsearch: `${q} filetype:bitmap`, gsrnamespace: "6", gsrlimit: "40",
    prop: "imageinfo", iiprop: "url|size|extmetadata", iiurlwidth: "800",
  });
  const results = (json.query?.pages ?? [])
    .map(describe)
    .filter((r) => r && r.usable && r.width >= 1200 && r.width > r.height)
    .slice(0, limit);
  console.log(JSON.stringify(results, null, 2));
}

async function download() {
  const name = flag("name", null);
  const [file, dir] = rest;
  if (!file || !dir) die('Usage: download "File:…" <post folder> [--name cover]');
  const json = await query({ titles: file, prop: "imageinfo", iiprop: "url|size|extmetadata", iiurlwidth: "1600" });
  const page = json.query?.pages?.[0];
  const d = page && describe(page);
  if (!d) die(`Not found: ${file}`);
  if (!d.usable) die(`Licence "${d.licence}" is not one we can use.`);
  const res = await fetch(page.imageinfo[0].thumburl, { headers: UA });
  if (!res.ok) die(`Download failed: ${res.status}`);
  const out = `${name ?? file.replace(/^File:/, "").replace(/\.[^.]+$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50)}.jpg`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, out), Buffer.from(await res.arrayBuffer()));
  console.log(JSON.stringify({ saved: join(dir, out), markdown: `./${out}`, credit: d.credit, source: d.page }, null, 2));
}

const commands = { search, download };
if (!commands[cmd]) die("Usage: images.mjs search | download  (see the top of this file)");
await commands[cmd]();
