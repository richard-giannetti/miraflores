# Blog voice and format

## Voice

- **A local family giving honest advice to a friend.** Warm and practical. Use "we" for the family
  and "you" for the reader.
- Specific over superlative: "the water is clear enough to see the seabed at 5 m" beats "stunning
  crystal waters". Avoid "hidden gem", "nestled", "paradise", "unforgettable", "breathtaking" and
  exclamation marks.
- Be honest about downsides (shingle beaches, steep parking, summer crowds). That builds trust and
  sets the post apart from generic travel content.
- Short paragraphs, plain words. British spelling in English; Spain Spanish (tú, not usted;
  "coche", not "carro").

## English and Spanish are written separately

Each post exists in both languages, linked by `translationOf`. The Spanish post targets its **own
Spanish keyword** (see the backlog), so its title, headings and angle can differ. Spanish readers
are mostly domestic (Granada, Madrid, Andalusia): long weekends, families, groups and
celebrations. English readers are mostly UK, Irish and northern European: winter sun, longer stays,
flights into Málaga or Granada.

## Post structure

1. **Title** ≤ 60 characters, containing the target keyword naturally.
2. **Description** 140–160 characters: what the reader gets, plus the place name.
3. **Opening paragraph** (2–3 sentences) that answers the search straight away.
4. Body with `##` / `###` headings that match related searches ("How to get there", "Best time
   to go", "Where to eat").
5. A practical box or list: distances from each villa (from `villa-facts.md`), parking, cost,
   best season.
6. **FAQ** section with 3–5 questions taken from "People also ask" and autocomplete.
7. Closing paragraph linking to the villa that fits best, plus the contact page. One soft call
   to action, not a sales pitch.

Length: 900–1,600 words. Match the length to the topic; don't pad.

## Links

- 2–4 links to other posts or pages on the site (things-to-do page, villa pages, related posts).
- 1–3 links to official sources (town hall, attraction websites, tickets). No affiliate links.
- A local partner from `apps/web/src/data/partners.ts` may get a link when the post is genuinely about
  what they do and the reader would want it. At most one partner link per post; never force one in.
- When a new post fits an older one, add a link from the older post back to the new one too.

## Images

- 1 cover and 2–5 images in the body, each with descriptive alt text in the post's language.
- Order of preference: villa and area photos already in the repo → Wikimedia Commons (free
  licence, credited in the caption) → Unsplash (credited).
- No AI-generated images of real places, and never present a stock photo as one of the villas.

## Front matter

```yaml
title: "…"
description: "…"
pubDate: "YYYY-MM-DD"
updatedDate: "YYYY-MM-DD"   # only when refreshed
categories: ["day-trips"]   # keys from apps/web/src/i18n/index.ts `categories`
cover: "./cover.jpg"
coverCredit: "Photo: Name, CC BY-SA 4.0, Wikimedia Commons"   # only if the photo isn't ours
translationOf: "english-slug"   # Spanish posts only
faq:                            # 3–5 items; rendered at the end and sent as FAQPage data
  - q: "Question as people search it?"
    a: "Plain-text answer, 1–3 sentences."
```

Put the FAQ in front matter, not in the body. The template renders it and adds the structured
data. Credit body images in the alt text's caption line, e.g. `*Photo: Name, CC BY 4.0*`
directly under the image. Categories with no posts are hidden automatically.

English path: `apps/web/src/content/blog/<slug>/index.md`. Spanish path:
`apps/web/src/content/blog/es/<slug-es>/index.md`. Slugs: lower case, 3–6 words, keyword first,
no dates.
