# Blog agent runbook

The scheduled blog agent follows these steps. Read [strategy.md](strategy.md),
[voice.md](voice.md), [villa-facts.md](villa-facts.md) and [backlog.md](backlog.md) first, every
run. The run is told which mode to use: **publish** (twice a month) or **refresh** (once a month).

Tools (Node 24, run from the repo root; see the header of each file for details):

| Command | What it gives |
|---|---|
| `node tools/blog/keywords.mjs gsc` | Search Console: top queries, near-page-one queries, low-CTR pages, queries with no post |
| `node tools/blog/keywords.mjs bing --lang en\|es "kw" …` | Bing monthly search volume, to compare keywords |
| `node tools/blog/keywords.mjs suggest --lang en\|es [--expand] "seed" …` | Google autocomplete phrasing |
| `node tools/blog/images.mjs search "…"` / `download "File:…" <dir> --name cover` | Freely licensed Wikimedia photos with credit lines |
| `node tools/blog/check-posts.mjs --dist apps/web/dist [--external]` | Rule check for every post (CI runs it too) |
| `pnpm --filter @miraflores/web build` | Builds the site; fails on bad front matter or missing images |

If `GSC_CREDENTIALS` or `BING_API_KEY` isn't set, carry on without that source and say so in the PR.

Bing only reports volume above a threshold, so long specific phrases usually come back as 0. A 0
means "too small for Bing to report", not "nobody searches this". Compare topics using the
`monthlyBroad` figure for their main place or subject (e.g. "salobreña", "alpujarra", "nerja"),
and use autocomplete to choose the exact phrasing.

## Publish run

1. **Pick the topic.**
   - Take the first `todo` row in the backlog's "Next up" table.
   - Run `keywords.mjs gsc`. If a query in `queriesWithoutPost` with real impressions beats it, use
     that instead. Score it using the formula in strategy.md and add it to the backlog.
   - Check `bing` volume and `suggest` for the English and the Spanish keyword. If a clearly
     better phrasing of the same topic shows up, use it.
   - Search the keyword on the web and look at page 1. If it's all OTAs, big publishers and tour
     operators, mark the row `skipped (reason)` and take the next one.
   - Make sure no existing post already targets the keyword (titles and descriptions in
     `apps/web/src/content/blog`). If one does, improve that post instead.
2. **Research.**
   - Use `villa-facts.md` for anything about the villas and drive times.
   - Check every other fact (opening hours, prices, rules, dates, closures) on an official or
     recent source. Keep a list of the sources.
   - Collect 3–5 FAQ questions from "People also ask" and `suggest`.
   - If you can't check a fact, leave it out.
3. **Write the English post**, following voice.md. Create a branch
   `blog/<english-slug>` and save the post to `apps/web/src/content/blog/<slug>/index.md`.
4. **Write the Spanish post** for its own Spanish keyword, not as a translation. Save it to
   `apps/web/src/content/blog/es/<slug-es>/index.md` with `translationOf: "<english-slug>"`.
5. **Images.**
   - Prefer photos already in `apps/web/src/assets/` (copy them into the post folder) when they
     really show the topic.
   - Otherwise use `images.mjs`: check the description and the preview to make sure the photo
     shows the right place.
   - Put the cover's credit in `coverCredit`. Put body image credits on the line under the image.
   - The Spanish post may reuse the English post's images through `../../<english-slug>/file.jpg`.
6. **Link both ways.** Add 2–4 links from the new posts to other pages and posts on the site, in
   the same language. Add a link to the new post from 1–2 related older posts in the same
   language, and set `updatedDate` on those older posts.
7. **Check.**
   - Build the site, then run `check-posts.mjs --dist apps/web/dist --external`.
   - Fix every error, and every warning on the new posts.
8. **Review.** Give both posts, villa-facts.md, voice.md and your list of sources to a separate
   reviewer subagent. Ask it to flag:
   - any factual claim without a source or not in villa-facts
   - anything misleading or invented
   - tone problems
   - Spanish that reads like a translation

   Fix what it finds. If it finds a problem you can't resolve, drop that part of the post.
9. **Update the backlog.** Mark the row as published with the PR link, and add any new ideas you
   found to "Later".
10. **Open the PR** with the title `Blog: <English title>`. The description includes:
    - the target keywords and the evidence for them (volume, autocomplete, GSC)
    - the sources list
    - the check results
    - the reviewer's verdict

    Then wait for CI. Checks take up to a minute to appear, and `gh pr checks --watch` exits at once
    with "no checks reported" before that, so first wait until `gh pr checks <number>` lists
    `build-web` (retry every 20 seconds, up to 5 minutes), then run `gh pr checks <number> --watch`.
    Never merge while no checks are listed. When every check passes, merge it with
    `gh pr merge <number> --squash --delete-branch`; Cloudflare deploys `main`. If a check fails,
    fix it on the branch and wait again. Never merge with failing checks. If `gh` isn't available
    or you can't merge, leave the PR open and say why at the top of its description.

## Refresh run

1. Run `keywords.mjs gsc --days 28` and `--days 90`. Add a short entry under "Results" in
   backlog.md: total clicks and impressions, the top 5 blog queries, and the change since last
   month.
2. Pick up to **3 posts** to work on, in this order:
   - the backlog's "Refresh queue"
   - `nearPageOne` posts: expand them and answer the queries they almost rank for
   - `lowCtrPages`: rewrite the title and description
   - posts with errors or warnings in `check-posts.mjs` (old posts are warnings-only)
3. For each post:
   - Update outdated facts and re-check every link with `--external`.
   - Fill in what the checker asks for: FAQ, links to other pages, alt text, title length.
   - Set `updatedDate`.
   - Never change the URL of a published post. If a slug has to change, add a 301 in
     `apps/web/public/_redirects`.
4. Posts with no impressions after 6 months: improve them once. If they're still at zero at the
   next check, merge each into a related post and add a 301.
5. Build, check, review (same as publish steps 7–8), then open a PR titled
   `Blog: monthly refresh <Month YYYY>`, then wait for CI and merge it the same way.

## Hard rules

- At most 2 new topics (4 posts) a month.
- Never publish a fact you couldn't check. Never invent experiences, prices, reviews or quotes.
- No AI-generated images of real places, and no stock photo passed off as the villas.
- English and Spanish only.
- Only free tools and services.
- Touch only `apps/web/src/content/blog/`, `apps/web/public/_redirects` and `docs/blog/`. Template
  or code changes need a person, so describe them in the PR instead.
- If something looks wrong (a build fails for reasons outside the posts, or the data looks broken),
  open the PR but **don't merge it**, explain what happened, and stop.
