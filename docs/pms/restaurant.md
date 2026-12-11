# PMS — restaurant feature draft

**Status:** draft, updated with the father's answers · 2026-11-30

**Scope:** the future hotel only (expected 2028): a restaurant for about 80–100 covers, open to non-guests,
and a separate bar with its own till. The villas don't use any of this.

The father wants the restaurant side of the PMS to go well beyond the menu catalogue that exists today.
Waiters take orders on a tablet; the kitchen and bar receive them; the manager runs service, closes the till
and sees how the restaurant is doing. Because the restaurant belongs to the same system as the stays, a
hotel guest's dinner can go on their room bill, and their allergies are already known when they sit down.

This extends [features.md](features.md), module 12 (hotel extras). It follows the same rules: Spanish and
English, works on a phone or tablet, PWA (no app store), and the macOS 26 design system.

## What exists today

- **Settings → Restaurant menu:** categories and items with names (ES/EN/FR), description, price including
  VAT, VAT rate, the 14 EU allergens and an *available* switch. Per property or for all of them.
  ([Menu.tsx](../../apps/pms/src/components/Menu.tsx), migration `20261127170000_admin_settings.sql`).
- **Staff departments `kitchen` and `restaurant`** exist, but their logins only see Today and Maintenance,
  plus their own time clock.
- Nothing is sold yet: no tables, orders, bills or kitchen screen.

## Who uses it

| Role | Uses it for | Device |
| --- | --- | --- |
| Hotel manager (runs the restaurant and bar) / head waiter | Service overview, table bookings, floor plan, discounts and voids, cash-up, reports | Tablet + laptop |
| Waiter | Take orders at the table, send to kitchen/bar, print and take payment | Tablet (shared), phone |
| Kitchen / bar | See and work through orders by station, mark dishes done, mark items sold out | Wall screen or tablet, or a ticket printer |
| Owner | Daily takings, food cost, how the restaurant contributes to the hotel | Phone + laptop |
| Guest | Read the menu by QR code with allergen filter; book a table | Phone, EN/ES |

## Feature modules

Each module is tagged with its phase (see [Phases](#phases)).

### R1. Floor plan and tables · Phase A

- **Zones** (dining room, terrace) and **tables** drawn on a plan: drag tables into place,
  set seats and shape. One plan per outlet (the bar can use a counter with tabs instead of tables).
  Sized for about 80–100 covers.
- **Live table status** in colour: free, reserved, seated, ordered, mains served, bill asked, paid / to clear.
  Each table shows how long it's been in that state, so a forgotten table stands out.
- **Join and split tables** for a group; **move** a party to another table with its order.
- Waiter assignment per zone or table (sections), so each waiter sees "my tables" first.

### R2. Order taking on the tablet · Phase A

The heart of the module. It must be fast with one hand and never lose an order.

- **Quick login with a 4-digit PIN** on a shared tablet; the app switches waiter in a second and every
  action is recorded under the right person. Auto-lock after inactivity.
- Open a table → number of **covers** → add items by category or search. Large buttons, the most-sold
  items first.
- **Seat numbers** (who ordered what), so the right plate goes to the right person and the bill can be split by seat.
- **Courses:** drinks, starters, mains, desserts. Drinks go straight to the bar; food can be **held** and
  **fired** course by course ("marchar segundos").
- **Modifiers and notes:** cooking point, side choice, "sin cebolla", "sauce on the side"; free-text note
  for the kitchen.
- **Allergen warnings:** mark an allergy on a seat (or it comes from the hotel guest's profile, see R7) and
  every item containing that allergen is flagged before it's sent. The kitchen ticket shows the allergy in red.
- **Sold out (86):** when the kitchen marks an item sold out, it greys out on every tablet immediately.
  Optional count ("only 4 left").
- **Repeat round** of drinks in one tap. Re-send or cancel an item before the kitchen has started it.
- **Works when the Wi-Fi drops:** orders are queued on the tablet and sent when the connection returns,
  with a clear "not sent yet" mark. This is the father's offline requirement, and service can't stop for it.
  The restaurant tablet is the first place to build real offline editing (Wave 4 in features.md).

### R3. Kitchen and bar screens (KDS) · Phase A

- Orders **routed by station:** hot kitchen, cold kitchen / starters, pastry, bar. Each station sees only its items.
- **Tickets as cards** with table, waiter, seat, course, modifiers, allergy flags and a timer that turns amber
  and red. Tap to mark an item or ticket done ("bump"); the waiter's tablet shows "ready to serve".
- **All-day count** ("6 × croquetas pending") so the cooks can batch.
- **Ticket printers as well, or instead:** a network thermal printer per station (Epson or Star, which can
  print straight from the browser over the local network). Useful for the bar, and as a fallback if a screen fails.
- Recall of the last bumped tickets; average ticket time per station for the reports.

### R4. Menu management, extended · Phase A (core) / Phase C (costing)

Builds on today's Settings → Restaurant menu.

- **Option groups and modifiers** with prices: "Cooking point (required, pick 1)", "Extras (+€1.50)".
- **Portions:** tapa / media ración / ración, or glass / bottle for wine, each with its own price.
- **Menú del día and set menus:** a fixed price covering one choice from each course, with supplements.
  Breakfast and half-board menus for hotel guests.
- **Menus by time of day:** breakfast, lunch, dinner, bar; items appear only when that menu is on.
  Optional happy-hour prices.
- **Station routing** per item (which kitchen/bar screen or printer it goes to) and the **course** it belongs to.
- Photos per item (for the QR menu); sort order; tags (vegetarian, vegan, spicy, house special).
- **Printable allergen chart** for the whole menu, generated from the items, to have at the pass and on request.
- **Recipes and food cost** (escandallo, Phase C): ingredients and quantities per dish → cost per plate and
  margin, updated when supplier prices change.

### R5. Bills and payment · Phase A

- **Bill on the tablet or printed**, in the guest's language, with VAT broken down.
- **Split the bill:** equally, by seat, or by picking items. Several payments on one bill.
- **Payment methods:** cash (with change), card, Bizum, **charge to the room/stay** (R7), house account
  for the family/staff.
- **Tips** recorded separately from sales (not VAT), per waiter, ready to be shared out.
- **Discounts and invitations** ("invita la casa") with a reason, limited by role (only the manager can
  approve above a set amount).
- **Nothing is ever deleted.** A sent item can be voided, a paid bill corrected, but always with who, when and
  why, and it shows in the cash-up. This is required by Spain's anti-fraud law (see Legal).
- A **simplified invoice (ticket)** for every bill; a **full invoice** when the customer gives a tax ID, using the
  same invoicing module and numbering as the stays (features.md module 9). VeriFactu from October 2028.
- **Card terminal:** first version uses the bank's own card terminal and the waiter records "card"; later,
  an integrated terminal (Stripe Terminal, once Stripe is live) so the amount is sent to the reader.

### R6. Till, cash-up and daily close · Phase A

- **One till per outlet** (restaurant, bar), each cashed up and closed on its own; a combined daily total for the owner.
- **Opening float** per till; cash in/out movements (paying a supplier in cash) with a reason.
- **Cash-up (arqueo):** expected vs counted cash, card total vs the terminal's report, differences explained.
- **Daily close (Z report):** sales by payment method, VAT by rate, covers, average spend, voids, discounts,
  invitations, tips. Locked once closed; sent by email to the owner.
- Shifts: lunch and dinner can be closed separately.

### R7. Link with the stays (hotel integration) · Phase B

This is what a stand-alone restaurant POS can't do, and the best reason to build it inside the PMS.

- **Charge to room:** pick the in-house reservation (search by room or name; only checked-in stays), the guest
  signs on the tablet, and the charge lands on their stay bill and on the final invoice.
- **Board plans** (only if the hotel's rates include them, not decided yet): a rate can include breakfast, half-board or full-board. The restaurant sees who is entitled
  to what today, and items covered by the plan are charged at zero (drinks extra unless included).
- **Breakfast list** for tomorrow from the calendar: number of in-house guests, children, allergies, early
  departures. Feeds the kitchen's prep and the Today screen.
- **Guest allergies and preferences** recorded at online check-in or on the guest profile flow into the table
  when a hotel guest sits down ("Room 4: coeliac").
- **Extras sold with the stay** (private chef, dinner package, picnic) appear for the kitchen with their date and
  time, as with today's scheduled extras.
- Restaurant revenue per occupied room in the hotel reports.

### R8. Table bookings · Phase A

Moved into Phase A: with 80–100 covers open to the public, bookings and covers per slot are needed from opening night.

- **Booking book** per service: name, phone, covers, time, table or zone, notes (birthday, high chair,
  allergies), source (phone, walk-in, hotel guest, website).
- **Capacity rules:** booking slots (e.g. every 15 min), how long a table is held by party size, maximum covers per
  slot so the kitchen isn't hit by 40 people at 21:00.
- Automatic **table suggestion** that fits the party; drag a booking onto a table on the floor plan.
- **Waiting list** for walk-ins, with an SMS/WhatsApp "your table is ready" later.
- **Confirmation and reminder emails** (through Resend, like the stay emails); **no-show** tracking per customer.
- Hotel guests can book from their guest page; non-guests from the website (Phase D).
- **Deposit for large groups or special nights** (Christmas, New Year) once card payments are live.

### R9. Stock and purchasing · Phase C

- **Ingredients and products** with unit, supplier, price and minimum stock.
- **Stock goes down with each sale** through the recipes (R4); drinks counted by bottle or by glass.
- **Supplier orders** and **deliveries** received against them; price changes update dish costs.
- **Stock counts** (weekly/monthly) with the difference between expected and counted.
- **Waste log:** spoiled, dropped, staff meals, invitations, so the real food cost is known.
- Low-stock alerts on the manager's Today screen. **Wine cellar** list with bins and vintages.

### R10. Food safety records (APPCC) · Phase C

Every Spanish kitchen must keep these records for health inspections; today they're usually on paper.

- **Fridge and freezer temperatures** logged twice a day on the tablet, with an alert when out of range
  (later: wireless sensors that log by themselves).
- **Cleaning plan** per area as checklists, reusing the housekeeping checklist engine.
- **Goods received:** temperature and condition at delivery, supplier, batch/lot and use-by date →
  traceability of which batch went into which service.
- **Allergen matrix** (from R4) and staff **food-handler training** records with dates.
- Everything signed by who did it and kept for inspection; export as PDF.

### R11. Restaurant staff · Phase A (permissions) / Phase B (tips)

Builds on the existing staff module (departments, shifts, time clock).

- **Roles within the restaurant:** waiter, head waiter, bartender, chef, kitchen porter, with permissions
  (who can void, discount, invite, cash up, see reports). The **hotel manager** approves discounts, invitations,
  voids above a set amount and every cash-up; staff can be allowed small amounts if the manager decides so.
- Restaurant staff logins open on the floor plan (waiters) or the kitchen screen (kitchen), not on Today.
- **Tip sharing:** tips per day/shift split by hours worked (from the time clock) or by points per role.
- Sales and average ticket per waiter (for the manager only).

### R12. Manager dashboard and reports · Phase A (live) / Phase D (analysis)

- **Live service view:** covers seated and booked, open tables, sales so far, average ticket, slowest table,
  kitchen times, sold-out items.
- **Reports:** sales by day, service, hour, item, category, waiter and payment method; covers and average spend;
  comparison with the same day last week and last year.
- **Menu engineering:** each dish placed by popularity and margin (stars, workhorses, puzzles, dogs) to decide
  what to keep, reprice or drop.
- **Food cost %** and drinks cost % per period (needs Phase C).
- **Gestor export:** daily closes, VAT summary and invoice register, together with the stay invoices.

### R13. Guest-facing · Phase D

- **QR menu** on each table: read-only menu in EN/ES with photos and an **allergen filter**
  ("hide everything with gluten"). Always in sync with the tablet menu and sold-out items.
- Online table booking on the website and the hotel guest page.
- Later, if wanted: "call the waiter" / "ask for the bill" from the QR page. Ordering and paying from the phone
  is left out on purpose: it changes the service style and adds payment work.

## Legal points that shape the design

To confirm with the gestor; these are the ones that affect the software.

1. **Allergens** (EU Regulation 1169/2011, Spain RD 126/2015): the 14 allergens must be available in writing for
   every dish. Already modelled; R4 adds the printable chart and R2 the warnings.
2. **Anti-fraud law** (Ley 11/2021): till software must not allow sales to be hidden or deleted. Hence voids
   with reasons, locked daily closes and no "training mode" that skips records.
3. **Invoicing and VeriFactu:** every bill gets a ticket (simplified invoice) under the same rules as the stays;
   VeriFactu applies from October 2028 (RDL 43/2026). Restaurant service is generally at **10% VAT**; the
   per-item VAT rate already exists for exceptions.
4. **Food safety (APPCC, EU Regulation 852/2004):** self-checks, traceability and training records (R10).
5. **Free tap water** (Ley 7/2022) and **leftovers to take away at no charge** (food-waste law, Ley 1/2025):
   no software needed beyond a "doggy bag" button that doesn't charge, but worth knowing.
6. **Working time:** restaurant staff clock in and out like everyone else (already built).
7. **Personal data:** table-booking phone numbers and allergies are personal (health) data; same GDPR rules as guests.

## Hardware

- **Tablets for waiters:** iPad or Android, 10–11", in a rugged case with a strap. Two or three for a small hotel restaurant.
- **Kitchen:** a wall-mounted screen or large tablet per station, or a network thermal printer (Epson TM-m30 or
  Star mC-Print class), or both.
- **Bar:** a ticket printer; the receipt printer can double as the bill printer.
- **Card terminal:** the bank's own to start; integrated later.
- **Network:** a dedicated Wi-Fi for staff devices and a 4G backup router (already recommended for the villas).

## Phases

The restaurant only goes live with the hotel (expected 2028), so these phases slot into Wave 4 of features.md.
Phases A and B must both be ready by opening; C and D can follow in the first months. Opening falls around the
VeriFactu start (October 2028), so the restaurant tickets go through the same certified provider as the stays.
Phase A is the minimum to run a service.

| Phase | Goal | Modules |
| --- | --- | --- |
| **A** | **Run a service** | Outlets (restaurant + bar), R1 floor plan, R2 tablet ordering (offline), R3 kitchen/bar screens and printers, R4 menu core, R5 bills and payment, R6 cash-up per till, R8 table bookings, R11 permissions, R12 live view |
| **B** | **Tie it to the hotel** | R7 charge to room, breakfast list, allergies from check-in (board plans if the rates include them); R11 tip sharing |
| **C** | **Control the costs** | R4 recipes and food cost, R9 stock and purchasing, R10 APPCC records |
| **D** | **Grow and analyse** | R12 reports and menu engineering, R13 QR menu and online table booking |

### Built so far (December 2026)

The Restaurant tab appears once an outlet exists (Settings → Restaurant and bar). Nothing is set up yet, so the
family doesn't see it.

- **Set-up** (#54): outlets, stations, zones and a drag-and-drop floor plan; menu categories routed by outlet, course
  and station.
- **Service** (#55): live floor, bar tabs, tablet order pad with seats, allergies, hold/fire and an offline outbox;
  kitchen screen with timers, all-day counts and sold-out switches.
- **Bill and till** (#56): VAT by rate, manager discounts, split by seat or equally, cash/card/Bizum/room/house
  payments with tips; per-outlet till with float, cash movements and a locked Z report.
- **Bookings** (#58): booking book per service with covers per slot, table suggestion, booked tables on the floor,
  walk-in waiting list, no-show history by phone.
- **Waiter PINs** (#60): shared-tablet mode with a lock screen, PINs set in Team, 2-minute idle lock; the waiter is
  stamped on tables, dishes, voids, payments and cash movements.
- **Live view** (R12, managers): sales today, covers, average per cover, open tables, kitchen times and the tables
  waiting longest, bookings still to come, sales by waiter and method, sold-out dishes.

- **Tables linked to stays** (#62, Phase B): hotel guests give allergies at online check-in (cleared 30 days after
  departure); a table can be linked to an in-house guest, whose allergies join it; charge to room needs the guest's
  signature (kept 90 days); room charges show on the reservation and go on the stay's invoice, split by VAT rate.
- **Board plans, breakfast and tips** (Phase B): a hotel stay can be room only, B&B, half or full board (room only
  until the hotel decides its rates); "Included in the stay" pays meals a board plan covers; breakfast list for today
  and tomorrow (party size, board, allergies, departures), also on Today; tip sharing by clocked hours or equal shares;
  restaurant revenue and revenue per occupied room in the hotel's yearly report.

Still to do in Phase A: ticket printers (if the hotel chooses printers over screens). Waiting on the owner: booking
confirmation emails to guests, and the certified invoice and VeriFactu provider for restaurant tickets.
Not built from R7: extras sold with the stay (private chef, picnic) for the kitchen, because the PMS has no stay
extras yet; they come with the extras feature. Tip sharing by points per role waits for restaurant roles (R11).

## Build vs buy — honest note

Restaurant POS is a crowded market in Spain (Revo, Last.app, Ágora, CoverManager for bookings), around
€50–150 a month, with the hard parts already solved: offline tablets, printers and fiscal compliance.
Reasons to build it into the PMS anyway: charge to room, board plans and guest allergies without an
integration, one set of staff logins and time clock, one invoicing and VeriFactu setup, and one report for the
whole hotel. The risk to plan for is reliability during a busy service: Phase A should be tested on a real
dinner (a family evening or a soft opening) before guests rely on it.

## Answers from the father (2026-11-30)

| # | Question | Answer | What it changes |
| --- | --- | --- | --- |
| 1 | Opening date and size | Hotel **probably in 2028**; restaurant for **about 80–100 covers** | Capacity rules and kitchen pacing (R8) matter from day one; plan for several waiters and stations at once. Opening lands around VeriFactu (October 2028), so restaurant tickets must be VeriFactu-ready at launch |
| 2 | Non-guests, breakfast, half-board | **Open to non-guests**, for sure. Breakfast style and half-board not decided | Table bookings (R8) move into Phase A; non-guests pay at the table, hotel guests can also charge to room. Board plans (R7) stay in the design but are switched on only if rates include them |
| 3 | Bar | **Separate**, with its own till | New concept: **outlets** (see below). The bar has its own menu, till, cash-up and printer |
| 4 | Screens or printers | Not decided; **waiters will use tablets for sure** | Build R3 to support both, so the choice can be made with the chef |
| 5 | Bank and card terminal | Not decided | Start with a stand-alone terminal (R5); integration decided later |
| 6 | Reference POS | None yet | Revisit when the hotel project is further along |
| 7 | Use at the villas first | **No, hotel only** | Nothing restaurant-related is shown for the villas; menu categories are created for the hotel property |
| 8 | Who runs it, who may discount | **A dedicated hotel manager** | The manager role approves discounts, invitations, voids and the cash-up (R11) |

### Outlets: restaurant and bar

Because the bar is separate, the restaurant module is built around **outlets** (puntos de venta): the restaurant and
the bar now, others later (pool bar, room service). Each outlet has:
- its own **floor plan** or counter, **menu** (or a subset of the shared menu) and **stations/printers**;
- its own **till**, cash-up and daily close, so the bar's takings are counted apart from the restaurant's;
- the same staff logins, invoicing series rules, charge-to-room and reports, which can be filtered by outlet or combined.

A bill can be **moved from the bar to a restaurant table** (drinks before dinner) without paying twice.

## Still open

1. Breakfast: buffet or à la carte?
2. Will room rates include breakfast or half-board?
3. Kitchen screens, ticket printers, or both (with the chef, once hired).
4. Bank and card terminal.
5. A POS seen elsewhere to take ideas from.
