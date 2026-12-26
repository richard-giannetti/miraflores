# apps/pms — property management system

The back-office for both villas: [features](../../docs/pms/features.md),
[backend decision](../../docs/adr/0002-pms-backend.md). React + Vite single-page app, data in Supabase
(project `miraflores`, EU), served by the `miraflores-pms` Cloudflare Worker at `pms.miraflorescostatropical.com`.

## Wave 1 so far

- Sign-in with email and password; accounts are created by an owner in Supabase (no public sign-up).
- Calendar: a timeline per bookable unit, grouped by property (a hotel's rooms under a collapsible heading).
  Views: **2 weeks**, **Month** (the whole month on screen) and **List** (each unit's stays and the free nights
  between them; the phone's default; tap a gap to book it). Bars are coloured by source (Airbnb pink, direct blue) and
  styled by status (option striped, checked in solid, checked out faded, block grey); the villa colour is the row's
  dot. Hovering a booking shows a summary; the period's occupancy per unit is shown underneath. The period's name
  opens a date picker; `#calendar/2028-03` or `#calendar/2028-03-10` open a month or a week. Drag across days to
  create a reservation, drag a reservation to move it (also to another unit), drag its right edge to change
  departure, click to edit. Cancelled bookings aren't shown.
- Bookings and blocks; the guest's main details; source and status colours.
- Double bookings are refused by the database (`reservations_no_overlap`).
- Live updates between devices; the last loaded data stays readable offline.
- Interface in Spanish, French and English.
- **Today** screen: arrivals, departures, in house, blocks, and the cleaning due (or overdue), with
  one-tap "checked in / checked out".
- **Cleaning**: a task is created automatically for every booking's departure day and follows the booking
  (moved, cancelled, reconfirmed). Shows who's leaving and the next arrival (warns on same-day turnovers).
  Assign to a team member, tick the villa's checklist, add notes, mark done (who and when is recorded).
- **Guests**: search, profile with contact details, nationality, language, notes and every stay.
- **Online check-in** (Wave 2): "Create check-in link" in a booking gives a private link `/c/<token>`
  (copy, WhatsApp, email). The guest page (EN/ES/FR) collects every traveller's SES.Hospedajes data,
  arrival time, optional company invoice details, house-rules acceptance and signature, then shows the
  villa guide (Wi-Fi, directions…). The guest page only uses the `checkin_get` / `checkin_submit` database
  functions. Owners see the registration, print the traveller sheet and mark it as sent to SES.
  Registration data is deleted 3 years after departure (nightly pg_cron job). Guide texts: ⚙ Settings.
- **Invoices** (Wave 2, owners and managers): draft from a reservation in one click, edit customer and lines
  (enter prices with or without VAT), issue. Issuing numbers the invoice in its series with no gaps
  (`F2026-0001`, `S…` simplified, `R…` corrective), dates it today, freezes the company details and locks it;
  corrections go through a corrective invoice. Printable bilingual (ES/EN) invoice, save as PDF from the browser.
  Company details (NIF, address, default VAT) under "Company details" (owners).
  **Not yet VeriFactu-signed**: from 2027 a certified service must sign them (see docs/pms/features.md, module 9).

## Wave 2, the rest of internal management

- **Team** (owners and managers): people and departments, one login each (an owner sets a temporary password
  through the `staff-admin` Edge Function), weekly schedule, and the hours register. Staff clock in and out on
  "My time" and on Today; corrections go through database functions that log the reason.
  **App access** (Team → App access) shows every role and department against every screen (full, part, view
  only, none, with what "part" means), who is in each, and what only an owner can do; each person's card shows what
  their login will see as their role or department is changed. Both read `src/lib/access.ts`, the same rules the
  menu uses. An owner changes a department's screens right in that table (framed cells: Calendar, Cleaning,
  Maintenance), saved in `department_access`; Today, Restaurant, the manager screens and My time are fixed because
  the database rules decide them. "Back to the original rights" restores the defaults.
- **Maintenance** (everyone): report an issue with photos (private `issue-photos` bucket), assign it, follow it
  to resolved. Recurring jobs open their issue a few days ahead (nightly `spawn-recurring-issues` job) and
  schedule the next one when it's resolved. Urgent and assigned issues show on Today.
- **Money** (owners and managers): income and expenses per villa, Airbnb's earnings CSV import (gross as income,
  host fee as expense, never twice), CSV export for the gestor, and a yearly summary: occupancy, average nightly
  rate, revenue per available night, channels, lead time, nationalities, monthly result.
- **Guest messages**: templates in EN/ES/FR with placeholders and a moment (days before arrival…), edited in
  Settings. Today lists the ones due; a tap opens WhatsApp or email with the text ready, or copies it, and
  records the send. Airbnb guests are skipped unless a template says otherwise. A template can also be sent
  automatically by email (see Automatic emails below).
- **Menu:** Today on top, then four groups under small headings (Bookings: calendar, guests, rates · Operations:
  cleaning, maintenance, restaurant · Finance: money, invoices · Staff: team, my time), Settings at the bottom.
  A login only sees its own screens. On phones: a bottom bar with Today, Calendar, Operations, Finance and More
  (Operations and Finance open a sheet with their screens; More lists the whole menu); a login with five screens or
  fewer gets them all directly. The phone's top bar shows the screen's name and an account button (language,
  appearance, settings, sign out). Settings is grouped too (Properties, Guests, Connections, Company and team) and
  holds the company details (moved from Invoices).

## Wave 3: connecting to the outside

- **Airbnb calendar sync (iCal), both ways.** Settings → Airbnb calendar sync, per villa:
  - *Airbnb calendar* (owners): the villa's Airbnb export link. The `ical-sync` Edge Function reads it every hour
    (pg_cron, at :07, authenticated by a Vault secret) or on "Sync now": new Airbnb reservations become bookings
    (source airbnb, keyed by the HM… code), hand-typed ones with the same dates are linked, moved ones follow,
    vanished ones are cancelled. An Airbnb booking that overlaps one already here is refused by the database and
    reported as a conflict (Settings and a warning on Today). Airbnb's "Not available" events are ignored.
  - *PMS link*: `ical-export/<units.ical_token>.ics` (Airbnb only accepts links ending in .ics), the villa's own bookings and blocks (not Airbnb's) for Airbnb
    to import. Airbnb refreshes imported calendars every few hours, so a direct booking takes a while to close
    the dates there.

- **Rates** (owners and managers, "Rates" tab): per villa, price per night and for Friday/Saturday, seasons
  (the shorter one wins where they overlap), cleaning fee, guests included and extra-guest fee, minimum stay,
  booking window, gap nights (shorter minimum and a discount for short gaps), rate types that switch on by
  themselves (early bird, last minute, non-refundable), and promo codes. One calculation, `public.quote()`, is used
  by the PMS price check and the website, so both always show the same price.
- **Book direct on the website**: a villa opened to direct booking (a switch in Rates) shows a form on its pages:
  dates, guests, promo code → price and rate options → a request (`public.request_booking()`, recalculated
  server-side, rate-limited). Requests don't block dates; they show on Today, where an owner or manager accepts
  them (as an option or confirmed: guest and booking are created) or declines. Card payment comes with Stripe.
- **Quotes** (owners and managers, panel on Today; "Send quote" on website requests): villa, dates, guests, the price
  from the rate calculation (editable; typed by hand when no automatic price), deposit (the villa's %), how long it
  holds the dates (Company details, 3 days by default) and a personal note. Creating it makes an **option booking**
  that blocks the dates (on Airbnb too) and a private link `/q/<token>` (copy, WhatsApp, or emailed automatically).
  The guest accepts or declines there; accepting shows the **bank details** (Company details, typed by an owner) and
  a transfer reference, and emails them; "Deposit received: confirm" turns the option into a confirmed booking.
  Declined or expired quotes (hourly `expire-quotes` job) free the dates. Card payment links come with Stripe.
- Channels: direct and Airbnb only (Booking.com is out for now).

- **SES.Hospedajes data** (see [docs/pms/ses-hospedajes.md](../../docs/pms/ses-hospedajes.md)): online check-in asks
  residents of Spain for their town from INE's official list (`public/municipios.json`, code stored for SES),
  gives minors the main traveller's address and a fixed relationship list, and has a **Scan passport or ID card**
  button (the machine-readable lines are read in the guest's browser with Tesseract and decoded with `mrz`; the photo
  is never uploaded). The country list covers every ISO country. Bookings record **Paid by** (SES's payment codes).
  Automatic sending to SES waits for the villas' registration and web-service access.

## Security

- **Two-step login** (Settings → Two-step login): optional per login, with any authenticator app; several phones can be
  added. Once on, the database gives a password-only session nothing (`private.second_step_ok`, used by every role
  helper) and the Edge Functions refuse it. Lost every phone: remove the login's factors in the Supabase dashboard.
- **Staff logins** see stays without amounts, notes or guest details (`public.staff_stays`), and never the private
  calendar links (`public.calendar_links`, owners and managers). A new column on `units` needs adding to its grant.
- **Headers** in `public/_headers`: no scripts but the app's own and the pinned ID-scan engine; no embedding in other
  sites. Nothing may rely on an inline script (printed sheets use `src/lib/print.ts`).
- **Signing out** wipes the offline copies of bookings, guests and team from the device (`src/lib/cache.ts`).

## Settings (the admin's menu)

The gear opens **Settings**, one menu of sections (requested by the father, 2026-11-27):
- **Villas and rooms** (owners): create a property (villa or hotel; it gets its Rates row, closed to direct booking),
  add its bookable units (the whole villa, or hotel rooms), switch a room off (refused while it has bookings to come),
  remove a property that never had a booking. Each property's cleaning checklist is edited here (owners and managers).
- **Restaurant menu** (owners and managers): categories and items with names in ES/EN/FR, price incl. VAT, VAT rate
  (10 % food, 21 % alcohol), the 14 EU allergens and an "available" switch. A catalogue for now; the hotel's guest bill
  and restaurant screens will use it.
- **Team** (leads to the Team screen), **Guest information**, **Messages**, **Airbnb sync**.
- **Automatic emails** (owners and managers), through Resend (`RESEND_API_KEY` secret, domain verified in Resend):
  a master switch (off by default); guest templates ticked "Send by email automatically" go out on their day between
  9:00 and 21:00 Madrid time; website requests get an acknowledgement; the family gets an email for each new request,
  Airbnb booking and Airbnb conflict. Everything goes through one queue, `public.emails` (also the log shown in
  Settings and in each booking): rows come from database triggers and a 5-minute pg_cron job, the `email-send`
  Edge Function renders and sends them (Vault secret `email_send_secret`), retries up to 5 times, never twice.
  Replies go to the company email unless another address is set.

## Design system

The interface follows the **macOS 26 UI** design system (a Design System artifact in Claude). Its tokens live in
`src/design/tokens.json`; `node scripts/gen-tokens.mjs` turns them into `src/design/tokens.css` (light and dark,
following the device). `src/styles.css` uses only those variables — no hard-coded colours. Desktop uses the
floating glass sidebar; phones get a glass top bar and tab bar with 44px touch targets. The printed invoice and the
signature pad stay white paper in both themes.

## Develop

```bash
pnpm --filter @miraflores/pms dev     # http://localhost:4874
```

Database changes go in `supabase/migrations/` (one SQL file per change, reviewed in a PR).

## Access

| Role | Can |
| --- | --- |
| owner | everything, including users, villas and rooms |
| manager | reservations and guests |
| staff | read the calendar, update the cleaning tasks assigned to them |

To give someone access: create the user in Supabase (Authentication → Users → Add user), then add a
row in `profiles` with their user id and role.
