# Blog backlog

Ranked list of topics, kept up to date by the blog agent. **Evidence** comes from Google
autocomplete (December 2026). Search Console and Bing volumes get added once access is set up.
Each topic is one post in English and one in Spanish, each with its own keyword.

Status: `todo` → `writing` → `published (PR link)` · `skipped (reason)`

## Next up (first 6 months)

| # | Publish | EN target keyword | ES target keyword | Category | Links to | Evidence / angle | Status |
|---|---|---|---|---|---|---|---|
| 1 | Jan 2027 | costa tropical weather by month | tiempo en la costa tropical por meses | guides | both villas | Autocomplete has weather for 9 separate months. Winter-sun searchers. Honest sea temperatures and rain days. | published ([#47](https://github.com/richard-giannetti/miraflores/pull/47)) |
| 2 | Jan 2027 | ski and beach same day sierra nevada | esquiar en sierra nevada y playa el mismo día | day-trips | Los Olivos | "sierra nevada ski and beach", "can you ski in sierra nevada". Timing plan, 1 h 30 from the villas. | published ([#65](https://github.com/richard-giannetti/miraflores/pull/65)) |
| 3 | Feb 2027 | alpujarra villages | pueblos de la alpujarra que ver | day-trips | Los Olivos | "alpujarra villages / map / white villages". Pampaneira, Bubión, Capileira; 1 h from the villas. | todo |
| 4 | Feb 2027 | things to do in motril | qué hacer en motril y alrededores (con niños) | towns | Los Olivos | Many autocomplete variants in both languages; families in Spanish. | todo |
| 5 | Mar 2027 | large group villa andalucia with private pool | casa grande para grupos en granada con piscina | stays | Los Olivos | "large group villa spain", "casa para 15 personas con piscina". Closest to a booking; publish before Semana Santa and summer planning. | todo |
| 6 | Mar 2027 | how to get to the costa tropical (granada / malaga airport) | cómo llegar a la costa tropical | guides | both villas | "granada to motril train" (there is no train: bus and car). "salobreña to malaga airport". | todo |
| 7 | Apr 2027 | best beaches costa tropical | playas de granada de arena fina (sin piedras) | beach | La Playa | "playas de granada sin piedras / arena fina / snorkel". Honest about shingle beaches. | todo |
| 8 | Apr 2027 | salobreña things to do | qué ver en salobreña | towns | Los Olivos | "salobreña castle / beach / que ver en un día". 15 min from Los Olivos. | todo |
| 9 | May 2027 | almuñécar things to do | qué ver en almuñécar con niños | towns | both villas | "almunecar old town / castle / market", "que ver con niños". EN: link ExpatAndalucia's [Living in Almuñécar](https://expatandalucia.com/en/living-in-almunecar/) guide (local partner) where it fits. | todo |
| 10 | May 2027 | calahonda granada guide | calahonda granada qué ver y dónde comer | towns | La Playa | "calahonda granada playa / restaurantes / donde comer". Always "Granada", never Mijas. | todo |
| 11 | Jun 2027 | best coves and snorkelling costa tropical | mejores calas de la costa tropical | beach | La Playa | "calas costa tropical", "playas para hacer snorkel". Links to the La Rijana post. | todo |
| 12 | Jun 2027 | villa with private jacuzzi granada coast | casa con jacuzzi privado en granada | stays | La Playa | "casa con jacuzzi privado granada" (several variants). Rooftop jacuzzi angle. | todo |

## Promised to partners

- **Guest post for Malcamino's blog (promised 18 Dec 2026, "in the coming weeks")**: in Spanish, a day trip to the Tabernas Desert from the Costa Tropical, with a link to miraflorescostatropical.com. It goes on *their* blog (malcaminos.com), not ours; the owner reviews it before it is sent to cristinamalcaminos@gmail.com. Malcamino's pays us 10% commission on routes our guests book.
- **Cabo de Gata posts for Toyo Aventura**: only if Merche says yes to the proposal (sent 16 Dec 2026). Ecoágata (snorkelling) also fits there.

## Later

- what to do in Motril from a cruise ship / Motril cruise port day (traffic, few bookings)
- winter sun in mainland Spain: why the Costa Tropical (Sept, before the winter-sun season); link ExpatAndalucia (local partner) for readers thinking of a long stay or a move
- Castell de Ferro beach and village
- La Herradura and Cerro Gordo (diving, coves)
- Frigiliana + Nerja combined (check against the existing Nerja post first)
- Costa Tropical with kids / qué hacer en la Costa Tropical con niños
- Celebrations at a villa: birthdays, anniversaries, reunions (ES: celebraciones en casa grande)
- Tropical fruit of the Costa Tropical: mangoes, avocados, chirimoyas (seasonal, unique local angle)
- Semana Santa and summer ferias on the coast (event dates must be checked every year)
- Golf at Los Moriscos
- Costa Tropical in winter: what to do on a rainy day (from the weather post)
- Costa Tropical in September/October: sea temperature and swimming
- Sierra Nevada in winter beyond skiing: snowshoeing, Hoya de la Mora, sledging (check official facts first)
- Granada to Sierra Nevada and the coast by bus, no car (check timetables)

## Refresh queue

| Post | Action | Status |
|---|---|---|
| discover-the-charm-of-nerja… (EN + ES) | Fix "less than 30 minutes" → about 45 minutes; refresh opening times | done 2026-12-22: distance, FAQ, Nerja Caves hours (cuevadenerja.es), links, alt text, title shortened; tapas/bar names removed (unverified) |
| a-day-in-granada… (EN + ES) | Drive time about 1 hour; check Alhambra ticket info | done 2026-12-22 (distance, FAQ, links, official ticket link). Alhambra prices/hours could not be fetched (official ticket site returned 403): post points readers to the official site. Recheck next refresh |
| unveiling-the-secret-charms-of-la-rijana-beach… | Title is 90+ characters: shorten to ≤ 60 | done 2026-12-22: rewritten (title 48 chars, FAQ, drive times from villa-facts, banned words removed). Slug is still 15 words; URL unchanged |
| all four | Add FAQ and links to the new posts once published | partly done 2026-12-22 (FAQ and links to weather post, ski post and villa pages added to Nerja, Granada, La Rijana). Junta de los Ríos post still needs FAQ, links, alt text and banned-word cleanup: next refresh |

## Results

(Monthly Search Console summary, added by the refresh run.)

### December 2026

Search Console not available (GSC_CREDENTIALS not set in this run), so no click/impression figures or top queries this month. Posts were picked from the Refresh queue instead: Nerja, Granada and La Rijana (EN + ES). `check-posts.mjs`: 0 errors; remaining warnings are word counts and long slugs on posts published before the rules, plus tripadvisor/ayonerja links that block automated checks (403/503).
