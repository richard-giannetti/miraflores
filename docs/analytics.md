# Website analytics

Two sources, both free, without cookies or personal data.

| What | Where |
|---|---|
| Visits, page views, countries, referrers, speed | Cloudflare dashboard > Web Analytics (beacon in `apps/web/src/layouts/Base.astro`) |
| Clicks to Airbnb, email clicks, contact form, chat | Analytics Engine dataset `miraflores_events`, written by `/api/event` |

The "unique visitors" on Cloudflare's zone overview include bots and the PMS, so don't use them for the website.

## Click events

Counting starts 2026-12-24. Cloudflare deletes the data after 3 months. Sent by `apps/web/src/lib/track.ts`, stored by
`apps/web/chat/worker.ts`. Only clicks on the live domain count (not previews or local).

| `blob1` event | Counted when | `blob3` place |
|---|---|---|
| `airbnb` | A link to Airbnb is clicked, or "Check dates and prices" is sent | `dates_form`, `listing_card`, `footer`, `chat`, `page` |
| `email` | An email link is clicked (it may not lead to an email) | `footer`, `chat`, `page` |
| `contact_sent` | The contact form was sent successfully | |
| `chat_open` | The visitor opens the chat (once per page) | `launcher`, `bubble`, `link` |
| `chat_question` | A question is sent to the chat | `first`, `follow_up` |
| `chat_handoff` | A question was emailed to the family | |

Other columns: `blob2` page, `blob4` Airbnb path, `blob5` language, `blob6` country, `blob7` device.
Airbnb paths: Los Olivos is `/h/losolivosmiraflores` or `/rooms/1055722230941405473`; La Playa is
`/h/laplayamiraflores` or `/rooms/1183218735099881004`; anything else is the guidebook or a blog link.

An `airbnb` click is interest, not a booking: Airbnb doesn't tell us what happened next.

## Reading them

`POST /accounts/{account_id}/analytics_engine/sql` with the query as plain text (Claude can run it through the
Cloudflare connector). Always sum `_sample_interval` instead of counting rows.

```sql
SELECT toDate(timestamp) AS day, blob1 AS event, blob3 AS place, blob4 AS target, SUM(_sample_interval) AS clicks
FROM miraflores_events
WHERE timestamp > NOW() - INTERVAL '7' DAY
GROUP BY day, event, place, target
ORDER BY day, clicks DESC
```
