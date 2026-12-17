-- Website chat, stage 2 (asked 2026-12-17): owners and managers edit what the website's AI chat knows from the PMS
-- (Settings → Website chat) instead of code. The website's Worker reads it through public.chat_config() at most
-- once every 10 minutes per Cloudflare location, and falls back to its last copy (or apps/web/chat/knowledge.md)
-- when Supabase can't be reached. Both tables are small, admin-edited config: no growth, no retention rule needed.

-- What the chat knows: sections of facts in English (the chat answers Spanish questions from them too).
create table public.chat_knowledge (
  id uuid primary key default gen_random_uuid(),
  title text not null default '' check (length(title) <= 120),
  body text not null default '' check (length(body) <= 8000),
  sort integer not null default 0,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One row: extra rules added after the fixed guardrails, and daily limits (the Worker also caps them in code).
create table public.chat_settings (
  id boolean primary key default true check (id),
  extra_rules text not null default '' check (length(extra_rules) <= 2000),
  -- Workers AI neurons a day (free allowance 10,000); the cheaper model takes over at 70 % of it.
  daily_neurons integer not null default 8500 check (daily_neurons between 0 and 9000),
  -- Questions emailed to the family a day (Resend's free plan allows 100).
  daily_handoffs integer not null default 40 check (daily_handoffs between 0 and 80),
  updated_at timestamptz not null default now()
);
insert into public.chat_settings default values;

create trigger chat_knowledge_updated_at before update on public.chat_knowledge for each row execute function public.set_updated_at();
create trigger chat_settings_updated_at before update on public.chat_settings for each row execute function public.set_updated_at();

alter table public.chat_knowledge enable row level security;
alter table public.chat_settings enable row level security;
-- Owners and managers manage it in the PMS.
create policy "managers manage chat knowledge" on public.chat_knowledge for all to authenticated
  using ((select private.is_manager())) with check ((select private.is_manager()));
create policy "managers manage chat settings" on public.chat_settings for select to authenticated
  using ((select private.is_manager()));
create policy "managers update chat settings" on public.chat_settings for update to authenticated
  using ((select private.is_manager())) with check ((select private.is_manager()));
-- The website (anonymous) may read only what the chat already tells visitors: the sections that are on, and the
-- settings row. Only through chat_config(): no direct table grants.
create policy "website reads enabled chat knowledge" on public.chat_knowledge for select to anon using (enabled);
create policy "website reads chat settings" on public.chat_settings for select to anon using (true);
revoke all on public.chat_knowledge, public.chat_settings from anon;
grant select (title, body, sort, enabled, updated_at) on public.chat_knowledge to anon;
grant select (extra_rules, daily_neurons, daily_handoffs, updated_at) on public.chat_settings to anon;

-- Everything the Worker needs in one small call. Security invoker: anon sees only what the policies above allow.
create function public.chat_config() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'facts', coalesce((
      select string_agg('## ' || k.title || E'\n' || k.body, E'\n\n' order by k.sort, k.title)
      from public.chat_knowledge k where k.enabled and length(trim(k.body)) > 0), ''),
    'extra_rules', s.extra_rules,
    'daily_neurons', s.daily_neurons,
    'daily_handoffs', s.daily_handoffs,
    'updated_at', greatest(s.updated_at, (select max(k.updated_at) from public.chat_knowledge k))
  )
  from public.chat_settings s;
$$;
revoke execute on function public.chat_config() from public;
grant execute on function public.chat_config() to anon, authenticated;

-- Start from what apps/web/chat/knowledge.md held on 2026-12-17.
insert into public.chat_knowledge (title, body, sort) values
  ($k$The business$k$, $k$- Miraflores Costa Tropical: two family-run holiday villas on the Costa Tropical (the coast of Granada province, southern Spain, between the Costa del Sol and Almería).
- Run by the family: Jean-Pierre and Pilar (hosts on Airbnb, with co-hosts Javi and Nicolas). Very quick to reply (Airbnb: 100% response rate, within a few hours).
- Website: miraflorescostatropical.com (English and Spanish). Email: info@miraflorescostatropical.com. Instagram: @olivosdemiraflores.
- Booking: on Airbnb for now (secure booking and payment there). Each villa page has a "Check dates and prices" form that opens the Airbnb listing with dates and guests filled in, showing the exact price in euros. Direct booking on the website is not available yet. For groups, events, special requests or questions: email or the contact page.
- Prices and availability change with dates: the assistant never quotes them; use the "Check dates and prices" form or Airbnb.$k$, 10),
  ($k$Villa Los Olivos (hills above Motril)$k$, $k$- Page: /villa-los-olivos/ (Spanish: /es/villa-los-olivos/). Airbnb: airbnb.com/h/losolivosmiraflores (listing "Seaview Family Villa with Infinity Pool").
- Where: in the hills above Motril (Granada), among olive, avocado and mango groves; quiet hillside setting. About 5–10 minutes by car to Motril centre, about 10 minutes to the beaches (Playa Granada, Playa Poniente). A car is recommended.
- Size: 7 suites, each with its own en-suite bathroom, air conditioning, Wi-Fi and garden access. Up to 14 guests. Bigger groups: 2 extra bedrooms can be opened on request (contact the family).
- Beds: master suite with king-size bed and bathtub; 4 suites with a king-size bed; 2 double suites with 2 beds each (on request).
- Outdoors: heated saltwater infinity pool with views of the Mediterranean and Motril, rooftop jacuzzi with views, sauna, sun loungers, outdoor dining terrace, lawn lounge with mountain views, bar and terrace.
- Inside: big open-plan kitchen, dining and living room with panoramic windows and sea views; very large dining table; fully equipped kitchen; washing machine; TV.
- Free parking on site (about 10 spaces).
- Views: the Mediterranean on one side, the Sierra Nevada mountains on the other.
- Services: cleaning and cooking can be arranged.
- Airbnb rating 4.95 from 20 reviews, "Guest favourite" (cleanliness, accuracy, check-in and communication all 5.0). Guests praise the view, the pool, the hosts' hospitality and the size for big families and groups.
- Tourist registration: VTAR/GR/03018.$k$, 20),
  ($k$Villa La Playa (beachfront, Calahonda)$k$, $k$- Page: /villa-la-playa-calahonda/ (Spanish: /es/villa-la-playa-calahonda/). Airbnb: airbnb.com/h/laplayamiraflores.
- Where: beachfront in Calahonda, Granada (Costa Tropical, Motril municipality) — the beach is right in front of the house. Not the "Calahonda" in Mijas on the Costa del Sol. Plaza Neptuno, the village square, is about a 5-minute walk.
- Size: 4 suites, each with a king-size bed, en-suite bathroom, air conditioning and Wi-Fi. Up to 8 guests.
- Outdoors: rooftop terrace with jacuzzi and panoramic sea views, covered terrace lounge, patio with seating and barbecue, bar and terrace. No swimming pool (the sea is in front; Villa Los Olivos has the pool).
- Inside: living room, dining area, fully equipped kitchen, washing machine, TV, central air conditioning.
- Parking: 1 space on the driveway.
- New on Airbnb (5.0 from its first reviews).
- Tourist registration: CTC-2024162749.$k$, 30),
  ($k$Both villas$k$, $k$- Family-run; every detail chosen by the family. Quiet, private stays, with the family a message or call away.
- Check-in and check-out are flexible: guests call ahead and someone meets them on arrival; guests then get a secure PIN code for access during the stay. Exact times are agreed with the family.
- On request (arranged by the family, extra cost): private chef at the villa, spa treatments, yoga and wellness sessions, private events (celebrations, retreats), catering, private boat trips, private guides, tickets and restaurant bookings.
- Guests get the family's Airbnb guidebook and a personal guide with restaurants, chefs and tips.
- Good for: big families, groups of friends, multi-generation trips, celebrations and small retreats.
- Not in this file (so the family must answer): pets, smoking, parties and events rules, cot/high chair, exact check-in/out times, deposits, cancellation terms, accessibility, towels/linen details, early or late arrivals.$k$, 40),
  ($k$Getting there (approximate drive times)$k$, $k$- Granada airport: about 1 h 05–1 h 10. Málaga airport: about 1 h 30–1 h 45 (most international flights). Almería airport: about 1 h 25–1 h 40.
- Granada city and the Alhambra: about 1 h. Sierra Nevada ski station: about 1 h 30. Nerja: about 45 min. Frigiliana: about 50 min. Pampaneira (Alpujarra): about 1 h.
- From Los Olivos: Motril centre 10 min, Salobreña 15 min, Villa La Playa 20 min, Almuñécar 30 min, La Rijana beach 30 min, La Herradura 35 min.
- From La Playa: Castell de Ferro 10 min, La Rijana beach 15 min, Motril 15 min, Salobreña 20 min, Almuñécar 35 min.
- A hire car is the easiest way to get around. The family can help with transfers on request.$k$, 50),
  ($k$The area$k$, $k$- Costa Tropical: La Herradura, Almuñécar, Salobreña, Motril, Calahonda, Castell de Ferro. Subtropical microclimate: mild winters, hot dry summers; mangoes, avocados and custard apples grow here. Beaches are mostly shingle or coarse sand with clear water and coves, good for snorkelling and diving.
- Shopping: Motril (10–15 min by car) has supermarkets, restaurants, a weekly market and tapas bars. For shops closer to each villa, the family can advise.
- Weather at Motril, monthly averages (day high / night low / days with rain / sea): Jan 17/9 °C, 5 rain days, sea 15 °C · Feb 17/10, 5, 15 · Mar 19/11, 5, 15 · Apr 20/13, 4, 16 · May 23/16, 2, 18 · Jun 27/19, 1, 20 · Jul 29/22, 0, 23 · Aug 30/22, 0, 25 · Sep 27/20, 2, 23 · Oct 24/16, 5, 21 · Nov 20/13, 5, 18 · Dec 18/10, 5, 16. About 39 rainy days a year, mostly October to April (October to December are among the wettest months); June to August are almost dry. Best swimming: July to September. Mild sightseeing weather: April to June.
- Things to do: beaches and hidden coves (La Rijana is a favourite); private boat trips; Granada with the Alhambra and Albaicín (book Alhambra tickets well ahead); Nerja (caves, Balcony of Europe, Burriana beach) and the white village of Frigiliana; the Alpujarra villages (Pampaneira, Capileira); canyoning at La Junta de los Ríos (Otívar); skiing in the Sierra Nevada (in season you can ski in the morning and be on the beach in the afternoon with an early start); water sports (windsurf, kitesurf, sailing, diving, snorkelling, paddleboard); tennis and padel clubs in Motril; Los Moriscos golf club (18 holes, about 10 min from Los Olivos).
- Food: tapas in Granada (free tapa with a drink is a tradition), espetos (sardines grilled on the beach), local restaurant La Roka near Los Olivos, weekly market and tapas bars in Motril.
- Local businesses the family recommends: Bodegas Calvente (family winery in Jete, tastings), Cueva Flamenca La Comino (flamenco in a cave in Granada's Albaicín), Scubasur (PADI diving, La Herradura), AWA Watersports (surf, paddleboard, kayak, snorkel on Playa Granada, Motril).
- More on the website: "Things to do" page (/things-to-do-costa-tropical/) and the blog (/blog/): weather by month, a day in Granada, Nerja day trip, La Rijana beach, canyoning, ski and beach in one day.$k$, 60);
