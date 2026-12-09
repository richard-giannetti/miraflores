# Blog content strategy

**Goal:** more direct bookings for Villa Los Olivos and Villa La Playa, through people who find the
site while planning a trip to the Costa Tropical.

**How:** the blog is written, published and kept up to date by a scheduled Claude agent, with no
work needed from the owners. Everything uses free tools only. Files the agent works from:

| File | Purpose |
|---|---|
| [strategy.md](strategy.md) | This page: who we write for, what we target, the rules |
| [backlog.md](backlog.md) | Ranked list of topics to write next, and their status |
| [villa-facts.md](villa-facts.md) | The only facts the agent may state about the villas and distances |
| [voice.md](voice.md) | Tone, structure, links, images, front matter |
| [runbook.md](runbook.md) | Step-by-step instructions for each publish and refresh run |
| [setup.md](setup.md) | One-time Search Console and Bing setup (owner) |
| `tools/blog/` | Keyword data, image search and the post checker |

## Who we write for

1. **Northern European winter-sun seekers and long-stayers** (UK, Ireland, NL, DE, Nordics),
   October–April, in English. They search "winter sun southern Spain" and "Costa Tropical weather
   in November".
2. **Large families and friend groups** (8–15 people) planning a summer week or a celebration,
   in English and Spanish. They search "large villa Spain with private pool" and "casa con
   jacuzzi privado Granada".
3. **Spanish domestic weekenders** from Granada, Madrid and the rest of Andalusia, in Spanish:
   long weekends, Semana Santa, August. They search "qué ver en Salobreña" and "playas de Granada
   de arena fina".
4. **People already coming to the area** (Granada city-breakers, Alhambra visitors, cruise
   passengers in Motril). They bring traffic and brand awareness more than bookings.

## Where we can win

Broad "south of Spain" and "Costa del Sol" searches are owned by Airbnb, Booking, Jet2 and TUI;
we don't compete there. We target **local, specific, long-tail searches** where an honest
local-family post can reach page one:

- **Costa Tropical as a destination:** weather by month, best beaches, coves, where to stay.
- **Towns:** Motril, Salobreña, Almuñécar, Calahonda (Granada), Castell de Ferro, La Herradura.
- **Day trips from the coast:** Alpujarra, Granada, Sierra Nevada, Nerja/Frigiliana, canyoning.
- **Trip logistics:** which airport, getting from Granada or Málaga, no train to the coast, car hire.
- **Stays (closest to a booking):** large group villas, private pool or jacuzzi, celebrations.

**Avoid:**
- generic "Calahonda" (that means Mijas, Costa del Sol)
- "La Herradura" alone (results are full of Mexican restaurants)
- "Grenada" (the Caribbean island)
- anything with "property for sale"
- Costa del Sol keywords

## Keyword research (free sources only)

Each run, in this order:

1. **Google Search Console API**: queries the site already appears for. Watch for:
   - pages in positions 5–20 (refresh candidates)
   - queries with no matching post (new topics)
   - high impressions with low CTR (rewrite the title)
2. **Bing Webmaster Tools keyword API**: monthly search volume estimates. Use them to rank
   keywords against each other, not as absolute numbers.
3. **Google autocomplete**, in English (gl=gb) and Spanish (gl=es), plus "People also ask":
   phrasing and FAQ questions.
4. **Google Trends** (as a hint only): seasonality.
5. **Look at the live results** for the keyword. If page 1 is only OTAs, big publishers and tour
   operators, skip it or narrow it down.

**Score** = demand (1–3) × chance of ranking (1–3) × how close it is to a booking (1–3). Ties go
to the topic that's in season next (publish 6–10 weeks before the season).

## Cadence and limits

- **2 new topics a month**, each written in English and Spanish (4 posts a month).
- **1 refresh run a month**: improve existing posts using Search Console data.
- At most 2 new topics a month and 30 in a year. Google penalises scaled, low-value AI content;
  being useful matters more than publishing a lot.
- One target keyword per post. Before writing, check that no existing post already targets it. If
  one does, improve that post instead.

## Quality gates (all must pass before merge)

1. `pnpm --filter @miraflores/web build` succeeds (this validates the content schema and images).
2. Every fact about the villas or distances matches `villa-facts.md`.
3. Every other fact (opening hours, prices, rules) was checked on an official or recent source
   during the run, and the source is listed in the PR description.
4. A second agent reviews the draft for accuracy, tone (`voice.md`) and anything misleading.
5. Title ≤ 60 characters, description 140–160 characters, 900–1,600 words, FAQ present, 2–4 links
   to other pages on the site, all links work.
6. Images are licensed and credited; no AI images of real places.

## Publishing

The agent opens a PR from a `blog/<slug>` branch, with the keyword, sources and checks in the
description. The agent merges it once CI passes. Cloudflare deploys `main` automatically.
Removing a post means reverting its PR.

## Refresh run (monthly)

- **Positions 5–20:** expand the post, answer more related questions, add links from other posts,
  and set `updatedDate`.
- **High impressions, CTR under 1.5%:** rewrite the title and description.
- **Outdated facts** (prices, opening hours, events): fix them.
- **No impressions after 6 months:** improve the post once. If it still gets none, merge it into a
  related post and add a 301 in `apps/web/public/_redirects`.
- Add the month's results to `backlog.md` under "Results".

## Measuring

Search Console: clicks, impressions and average position for `/blog/` and `/es/blog/`, month on
month. Bookings that mention the website (from the contact form and PMS) are the real goal.
Expect 3–6 months before results show.
