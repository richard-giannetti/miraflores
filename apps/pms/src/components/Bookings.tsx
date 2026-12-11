import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { locale, t, type Key, type Lang } from "../lib/i18n";
import type { Villas } from "../lib/villas";
import { byLabel, type DiningTable, type Outlet, type Restaurant } from "../lib/restaurant";
import { run } from "../lib/service";
import {
  addDays,
  bookingSources,
  coversAt,
  heldTables,
  hhmm,
  nowMin,
  serviceOf,
  slots,
  suggestTable,
  todayISO,
  toMin,
  toTime,
  useBookings,
  type Booking,
  type BookingSource,
  type Service,
} from "../lib/bookings";
import { Icon } from "./Icon";
import { waiterId } from "../lib/waiter";

interface Guest {
  id: string;
  unit_id: string;
  guest: { first_name: string; last_name: string; phone: string | null; email: string | null } | null;
}

// The booking book (R8): one day and service at a time, covers per slot against the kitchen's limit, the walk-in
// waiting list, and seating a booking at its table.
export function Bookings({ lang, villas, r, outlet, boss }: { lang: Lang; villas: Villas; r: Restaurant; outlet: Outlet; boss: boolean }) {
  const loc = locale[lang];
  const [day, setDay] = useState(todayISO);
  const [service, setService] = useState<Service>(() => serviceOf(outlet, toTime(nowMin())));
  const [editing, setEditing] = useState<Booking | "new" | "walkin" | null>(null);
  const [seating, setSeating] = useState<Booking | null>(null);
  const [rules, setRules] = useState(false);
  const { list, refresh } = useBookings(outlet.id, day, true);
  const tables = useMemo(() => r.tables.filter((x) => r.zones.some((z) => z.id === x.zone_id && z.outlet_id === outlet.id)).sort(byLabel), [r.tables, r.zones, outlet.id]);
  const label = (id: string | null) => tables.find((x) => x.id === id)?.label;
  const isToday = day === todayISO();

  const booked = list.filter((b) => b.at && b.status !== "waiting" && serviceOf(outlet, b.at) === service);
  const waiting = list.filter((b) => b.status === "waiting");
  const live = booked.filter((b) => b.status === "booked" || b.status === "seated");
  // Every slot of the service, plus any booking made outside the usual hours.
  const slotOf = (at: string) => toTime(Math.floor(toMin(at) / outlet.slot_minutes) * outlet.slot_minutes);
  const rows = [...new Set([...slots(outlet, service), ...booked.map((b) => slotOf(b.at!))])].sort();

  async function setStatus(b: Booking, status: Booking["status"]) {
    const { error } = await supabase.from("dining_bookings").update({ status }).eq("id", b.id);
    if (error) alert(`${t(lang, "saveFailed")} ${error.message}`);
    refresh();
  }

  return (
    <>
      <article className="panel">
        <div className="toolbar">
          <div className="day-nav">
            <button className="icon-btn" onClick={() => setDay(addDays(day, -1))} aria-label={t(lang, "back")}>
              <Icon name="left" />
            </button>
            <input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label={t(lang, "date")} />
            <button className="icon-btn" onClick={() => setDay(addDays(day, 1))} aria-label={t(lang, "next")}>
              <Icon name="right" />
            </button>
            {!isToday && (
              <button className="small-btn" onClick={() => setDay(todayISO())}>
                {t(lang, "today")}
              </button>
            )}
          </div>
          <div className="segmented">
            {(["lunch", "dinner"] as const).map((s) => (
              <button key={s} className={service === s ? "on" : ""} onClick={() => setService(s)}>
                {t(lang, `svc_${s}` as Key)}
              </button>
            ))}
          </div>
          <span className="spacer" />
          {boss && (
            <button className="icon-btn" onClick={() => setRules(true)} aria-label={t(lang, "bookingRules")}>
              <Icon name="settings" size={18} />
            </button>
          )}
          <button className="primary" onClick={() => setEditing("new")}>
            <Icon name="plus" size={16} /> {t(lang, "newBooking")}
          </button>
        </div>
        <p className="muted small">
          {new Date(`${day}T12:00:00`).toLocaleDateString(loc, { weekday: "long", day: "numeric", month: "long" })} · {t(lang, "bookingsTab")}: {live.length} ·{" "}
          {t(lang, "coversServed")}: {live.reduce((n, b) => n + b.covers, 0)}
        </p>

        <ul className="list slots">
          {rows.map((s) => {
            const here = booked.filter((b) => slotOf(b.at!) === s);
            const covers = coversAt(list, outlet, s);
            const pct = Math.min(100, (covers / outlet.max_covers_per_slot) * 100);
            return (
              <li key={s} className={`slot${here.length ? "" : " empty"}`}>
                <div className="slot-head">
                  <strong>{s}</strong>
                  <span className="load" title={`${covers} / ${outlet.max_covers_per_slot}`}>
                    <span className={covers > outlet.max_covers_per_slot ? "over" : covers >= outlet.max_covers_per_slot * 0.8 ? "full" : ""} style={{ width: `${pct}%` }} />
                  </span>
                  <small className="muted">
                    {covers}/{outlet.max_covers_per_slot}
                  </small>
                </div>
                {here.map((b) => (
                  <div key={b.id} className={`booking b-${b.status}`}>
                    <button className="item-main" onClick={() => setEditing(b)}>
                      <span>
                        <strong>
                          {hhmm(b.at)} · {b.name} · {b.covers}p
                        </strong>
                        <small>
                          {label(b.table_id) ? `${t(lang, "table")} ${label(b.table_id)}` : t(lang, "noTableYet")}
                          {b.notes && ` · ${b.notes}`}
                          {b.phone && ` · ${b.phone}`}
                        </small>
                      </span>
                    </button>
                    {b.status === "booked" ? (
                      isToday && (
                        <span className="row-btns">
                          <button className="small-btn" onClick={() => setStatus(b, "no_show")}>
                            {t(lang, "noShow")}
                          </button>
                          <button className="small-btn primary" onClick={() => setSeating(b)}>
                            {t(lang, "seat")}
                          </button>
                        </span>
                      )
                    ) : (
                      <span className={`pill bs-${b.status}`}>{t(lang, `bs_${b.status}` as Key)}</span>
                    )}
                  </div>
                ))}
              </li>
            );
          })}
        </ul>
      </article>

      {isToday && (
        <article className="panel">
          <h2>
            {t(lang, "waitingList")}
            <button className="small-btn push" onClick={() => setEditing("walkin")}>
              <Icon name="plus" size={16} /> {t(lang, "addWalkIn")}
            </button>
          </h2>
          {!waiting.length && <p className="muted small">{t(lang, "waitingEmpty")}</p>}
          <ul className="list">
            {waiting.map((b) => (
              <li key={b.id} className="item">
                <button className="item-main" onClick={() => setEditing(b)}>
                  <span>
                    <strong>
                      {b.name} · {b.covers}p
                    </strong>
                    <small>
                      {t(lang, "waitingFor")} {Math.max(0, Math.round((Date.now() - new Date(b.created_at).getTime()) / 60000))}′{b.phone && ` · ${b.phone}`}
                    </small>
                  </span>
                </button>
                <span className="row-btns">
                  <button className="small-btn" onClick={() => setStatus(b, "cancelled")}>
                    {t(lang, "leftQueue")}
                  </button>
                  <button className="small-btn primary" onClick={() => setSeating(b)}>
                    {t(lang, "seat")}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </article>
      )}

      {editing && (
        <BookingDialog
          lang={lang}
          villas={villas}
          outlet={outlet}
          tables={tables}
          list={list}
          day={day}
          service={service}
          booking={typeof editing === "string" ? null : editing}
          walkIn={editing === "walkin"}
          onClose={() => setEditing(null)}
          onSaved={refresh}
          onStatus={(b, s) => setStatus(b, s)}
        />
      )}
      {seating && <SeatBookingDialog lang={lang} outlet={outlet} tables={tables} list={list} booking={seating} onClose={() => setSeating(null)} onDone={refresh} />}
      {rules && <RulesDialog lang={lang} outlet={outlet} onClose={() => setRules(false)} onSaved={r.reload} />}
    </>
  );
}

function BookingDialog({
  lang,
  villas,
  outlet,
  tables,
  list,
  day: day0,
  service,
  booking,
  walkIn,
  onClose,
  onSaved,
  onStatus,
}: {
  lang: Lang;
  villas: Villas;
  outlet: Outlet;
  tables: DiningTable[];
  list: Booking[];
  day: string;
  service: Service;
  booking: Booking | null;
  walkIn: boolean;
  onClose: () => void;
  onSaved: () => void;
  onStatus: (b: Booking, s: Booking["status"]) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const waitingList = walkIn || booking?.status === "waiting";
  const svcSlots = slots(outlet, service);
  const [f, setF] = useState({
    name: booking?.name ?? "",
    phone: booking?.phone ?? "",
    email: booking?.email ?? "",
    covers: booking?.covers ?? 2,
    day: booking?.day ?? day0,
    at: hhmm(booking?.at ?? null) || svcSlots[Math.floor(svcSlots.length / 3)] || "",
    table_id: booking?.table_id ?? "",
    source: (booking?.source ?? (walkIn ? "walk_in" : "phone")) as BookingSource,
    notes: booking?.notes ?? "",
    reservation_id: booking?.reservation_id ?? "",
  });
  const [noShows, setNoShows] = useState(0);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const editable = !booking || booking.status === "booked" || booking.status === "waiting";
  useEffect(() => {
    ref.current?.showModal();
    const units = villas.units.filter((u) => u.property_id === outlet.property_id).map((u) => u.id);
    if (units.length)
      supabase
        .from("reservations")
        .select("id, unit_id, guest:guests(first_name, last_name, phone, email)")
        .in("status", ["confirmed", "checked_in"])
        .in("unit_id", units)
        .lte("check_in", f.day)
        .gte("check_out", f.day)
        .then(({ data }) => data && setGuests(data as unknown as Guest[]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Earlier no-shows by the same phone number.
  useEffect(() => {
    const p = f.phone.trim();
    if (p.length < 6) return setNoShows(0);
    const id = window.setTimeout(async () => {
      const { count } = await supabase.from("dining_bookings").select("id", { count: "exact", head: true }).eq("phone", p).eq("status", "no_show");
      setNoShows(count ?? 0);
    }, 400);
    return () => clearTimeout(id);
  }, [f.phone]);

  // Bookings on another day aren't in `list`; capacity and table hints only cover the day on screen.
  const sameDay = f.day === day0;
  const held = sameDay && f.at ? heldTables(list, outlet, f.at, f.covers, booking?.id) : new Set<string>();
  const load = (at: string) => (sameDay ? coversAt(list, outlet, at, booking?.id) : 0);
  const over = !waitingList && f.at && load(f.at) + f.covers > outlet.max_covers_per_slot;
  const allSlots = [...slots(outlet, "lunch"), ...slots(outlet, "dinner")];

  function suggest() {
    const tb = sameDay ? suggestTable(tables, list, outlet, f.at, f.covers, booking?.id) : null;
    setF((x) => ({ ...x, table_id: tb?.id ?? "" }));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!f.name.trim()) return setError(t(lang, "nameRequired"));
    if (!(f.covers >= 1)) return setError(t(lang, "coversRequired"));
    setBusy(true);
    const row = {
      name: f.name.trim(),
      phone: f.phone.trim(),
      email: f.email.trim(),
      covers: f.covers,
      day: waitingList ? todayISO() : f.day,
      at: waitingList ? null : f.at,
      table_id: f.table_id || null,
      source: f.source,
      notes: f.notes.trim(),
      reservation_id: f.reservation_id || null,
    };
    const { error } = booking
      ? await supabase.from("dining_bookings").update(row).eq("id", booking.id)
      : await supabase.from("dining_bookings").insert({ ...row, outlet_id: outlet.id, status: waitingList ? "waiting" : "booked" });
    setBusy(false);
    if (error) return setError(`${t(lang, "saveFailed")} ${error.message}`);
    onSaved();
    ref.current?.close();
  }

  const guestName = (g: Guest) => `${villas.unitName(g.unit_id)} · ${g.guest ? `${g.guest.first_name} ${g.guest.last_name}` : ""}`;

  return (
    <dialog ref={ref} className="dialog" onClose={onClose} onCancel={onClose}>
      <form onSubmit={save}>
        <h2>{booking ? booking.name : waitingList ? t(lang, "addWalkIn") : t(lang, "newBooking")}</h2>
        {booking && !editable && <p className="banner">{t(lang, `bs_${booking.status}` as Key)}</p>}
        <fieldset disabled={!editable} className="plain">
          {!waitingList && (
            <div className="segmented">
              {bookingSources
                .filter((s) => s !== "walk_in")
                .map((s) => (
                  <button type="button" key={s} className={f.source === s ? "on" : ""} onClick={() => setF({ ...f, source: s })}>
                    {t(lang, `src_${s}` as Key)}
                  </button>
                ))}
            </div>
          )}
          {f.source === "hotel" && (
            <label>
              {t(lang, "hotelGuest")}
              <select
                value={f.reservation_id}
                onChange={(e) => {
                  const g = guests.find((x) => x.id === e.target.value);
                  setF({
                    ...f,
                    reservation_id: e.target.value,
                    name: g?.guest ? `${g.guest.first_name} ${g.guest.last_name}` : f.name,
                    phone: g?.guest?.phone ?? f.phone,
                    email: g?.guest?.email ?? f.email,
                  });
                }}
              >
                <option value="">—</option>
                {guests.map((g) => (
                  <option key={g.id} value={g.id}>
                    {guestName(g)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {t(lang, "name")}
            <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus={!booking} />
          </label>
          <div className="two">
            <label>
              {t(lang, "phone")}
              <input type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
              {noShows > 0 && <span className="warn-text">⚠ {t(lang, "noShowsBefore").replace("{n}", String(noShows))}</span>}
            </label>
            <label>
              {t(lang, "people")}
              <div className="stepper">
                <button type="button" onClick={() => setF({ ...f, covers: Math.max(1, f.covers - 1) })}>
                  −
                </button>
                <strong>{f.covers}</strong>
                <button type="button" onClick={() => setF({ ...f, covers: Math.min(99, f.covers + 1) })}>
                  +
                </button>
              </div>
            </label>
          </div>
          {!waitingList && (
            <div className="two">
              <label>
                {t(lang, "date")}
                <input type="date" value={f.day} onChange={(e) => e.target.value && setF({ ...f, day: e.target.value })} />
              </label>
              <label>
                {t(lang, "time")}
                <select value={f.at} onChange={(e) => setF({ ...f, at: e.target.value })}>
                  {[...new Set([...allSlots, f.at])].filter(Boolean).sort().map((s) => (
                    <option key={s} value={s}>
                      {s}
                      {sameDay ? ` · ${Math.max(0, outlet.max_covers_per_slot - load(s))} ${t(lang, "left")}` : ""}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {over && <p className="banner">{t(lang, "slotFull")}</p>}
          <label>
            {t(lang, "table")}
            <span className="row-btns">
              <select value={f.table_id} onChange={(e) => setF({ ...f, table_id: e.target.value })}>
                <option value="">{t(lang, "anyTable")}</option>
                {tables.map((x) => (
                  <option key={x.id} value={x.id} disabled={held.has(x.id)}>
                    {x.label} · {x.seats}p{held.has(x.id) ? ` · ${t(lang, "taken")}` : ""}
                  </option>
                ))}
              </select>
              {!waitingList && (
                <button type="button" className="small-btn" onClick={suggest}>
                  {t(lang, "suggestTable")}
                </button>
              )}
            </span>
          </label>
          <label>
            {t(lang, "note")}
            <input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder={t(lang, "bookingNotePlaceholder")} />
          </label>
        </fieldset>
        {error && <p className="error small">{error}</p>}
        <div className="actions">
          {booking && editable && (
            <button
              type="button"
              className="danger"
              onClick={() => {
                onStatus(booking, "cancelled");
                ref.current?.close();
              }}
            >
              {t(lang, "cancelBooking")}
            </button>
          )}
          {booking && (booking.status === "no_show" || booking.status === "cancelled") && (
            <button
              type="button"
              onClick={() => {
                onStatus(booking, "booked");
                ref.current?.close();
              }}
            >
              {t(lang, "restoreBooking")}
            </button>
          )}
          <span className="spacer" />
          <button type="button" onClick={() => ref.current?.close()}>{t(lang, "close")}</button>
          {editable && (
            <button className="primary" disabled={busy}>
              {t(lang, "save")}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}

// Seat a booking (or a walk-in from the list): pick a free table, open its check.
function SeatBookingDialog({ lang, outlet, tables, list, booking, onClose, onDone }: { lang: Lang; outlet: Outlet; tables: DiningTable[]; list: Booking[]; booking: Booking; onClose: () => void; onDone: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busyTables, setBusyTables] = useState<Set<string> | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    ref.current?.showModal();
    supabase
      .from("dining_checks")
      .select("table_id")
      .eq("outlet_id", outlet.id)
      .eq("status", "open")
      .then(({ data }) => setBusyTables(new Set((data ?? []).map((x) => x.table_id as string).filter(Boolean))));
  }, [outlet.id]);
  const at = booking.at ? hhmm(booking.at) : toTime(nowMin());
  const held = heldTables(list, outlet, at, booking.covers, booking.id);
  const free = tables.filter((x) => !busyTables?.has(x.id));
  // The booked table first, then tables that fit and aren't held for someone else.
  const sorted = [...free].sort((a, b) => {
    const score = (x: DiningTable) => (x.id === booking.table_id ? 0 : x.seats >= booking.covers && !held.has(x.id) ? 1 : 2);
    return score(a) - score(b) || a.seats - b.seats;
  });

  async function seat(tb: DiningTable) {
    setError(null);
    const check = { id: crypto.randomUUID(), outlet_id: outlet.id, table_id: tb.id, covers: booking.covers, name: booking.name, status: "open" as const, opened_at: new Date().toISOString(), allergies: {}, note: booking.notes, waiter_id: waiterId() };
    const err = await run({ kind: "check", row: check });
    if (err) return setError(`${t(lang, "saveFailed")} ${err}`);
    const { error } = await supabase.from("dining_bookings").update({ status: "seated", table_id: tb.id, check_id: check.id, at: booking.at ?? toTime(nowMin()) }).eq("id", booking.id);
    if (error) return setError(`${t(lang, "saveFailed")} ${error.message}`);
    onDone();
    ref.current?.close();
    location.hash = "#restaurant";
  }

  return (
    <dialog ref={ref} className="dialog" onClose={onClose} onCancel={onClose}>
      <form onSubmit={(e) => e.preventDefault()}>
        <h2>
          {booking.name} · {booking.covers}p
        </h2>
        {booking.notes && <p className="banner">{booking.notes}</p>}
        <p className="field-label">{t(lang, "pickTable")}</p>
        {busyTables && !sorted.length && <p className="muted">{t(lang, "noFreeTables")}</p>}
        <div className="pad-grid">
          {sorted.map((x) => (
            <button type="button" key={x.id} className={`big${x.id === booking.table_id ? " primary" : ""}${x.seats < booking.covers || held.has(x.id) ? " dim" : ""}`} onClick={() => seat(x)}>
              {x.label}
              <small> · {x.seats}p</small>
            </button>
          ))}
        </div>
        {error && <p className="error small">{error}</p>}
        <div className="actions">
          <span className="spacer" />
          <button type="button" onClick={() => ref.current?.close()}>{t(lang, "close")}</button>
        </div>
      </form>
    </dialog>
  );
}

// Service hours, slot size, covers per slot and how long a table is held (manager).
function RulesDialog({ lang, outlet, onClose, onSaved }: { lang: Lang; outlet: Outlet; onClose: () => void; onSaved: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [f, setF] = useState({
    lunch_from: hhmm(outlet.lunch_from),
    lunch_to: hhmm(outlet.lunch_to),
    dinner_from: hhmm(outlet.dinner_from),
    dinner_to: hhmm(outlet.dinner_to),
    slot_minutes: outlet.slot_minutes,
    max_covers_per_slot: outlet.max_covers_per_slot,
    hold_minutes: outlet.hold_minutes,
    hold_minutes_large: outlet.hold_minutes_large,
  });
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const num = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: Number(e.target.value) });
  const time = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <dialog ref={ref} className="dialog" onClose={onClose} onCancel={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (f.lunch_from > f.lunch_to || f.dinner_from > f.dinner_to) return setError(t(lang, "hoursOrder"));
          const { error } = await supabase.from("outlets").update(f).eq("id", outlet.id);
          if (error) return setError(`${t(lang, "saveFailed")} ${error.message}`);
          onSaved();
          ref.current?.close();
        }}
      >
        <h2>{t(lang, "bookingRules")}</h2>
        <p className="field-label">{t(lang, "svc_lunch")}</p>
        <div className="two">
          <label>
            {t(lang, "firstBooking")}
            <input type="time" value={f.lunch_from} onChange={time("lunch_from")} />
          </label>
          <label>
            {t(lang, "lastBooking")}
            <input type="time" value={f.lunch_to} onChange={time("lunch_to")} />
          </label>
        </div>
        <p className="field-label">{t(lang, "svc_dinner")}</p>
        <div className="two">
          <label>
            {t(lang, "firstBooking")}
            <input type="time" value={f.dinner_from} onChange={time("dinner_from")} />
          </label>
          <label>
            {t(lang, "lastBooking")}
            <input type="time" value={f.dinner_to} onChange={time("dinner_to")} />
          </label>
        </div>
        <div className="two">
          <label>
            {t(lang, "slotEvery")}
            <select value={f.slot_minutes} onChange={(e) => setF({ ...f, slot_minutes: Number(e.target.value) })}>
              {[15, 30, 60].map((m) => (
                <option key={m} value={m}>
                  {m} min
                </option>
              ))}
            </select>
          </label>
          <label>
            {t(lang, "maxCoversPerSlot")}
            <input type="number" min={1} max={500} value={f.max_covers_per_slot} onChange={num("max_covers_per_slot")} />
          </label>
        </div>
        <div className="two">
          <label>
            {t(lang, "holdSmall")}
            <input type="number" min={30} max={300} step={15} value={f.hold_minutes} onChange={num("hold_minutes")} />
          </label>
          <label>
            {t(lang, "holdLarge")}
            <input type="number" min={30} max={300} step={15} value={f.hold_minutes_large} onChange={num("hold_minutes_large")} />
          </label>
        </div>
        {error && <p className="error small">{error}</p>}
        <div className="actions">
          <span className="spacer" />
          <button type="button" onClick={() => ref.current?.close()}>{t(lang, "close")}</button>
          <button className="primary">{t(lang, "save")}</button>
        </div>
      </form>
    </dialog>
  );
}
