import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { supabase, OVERLAP } from "../lib/supabase";
import { addDays, addMonths, daysBetween, daysInMonth, format, range, startOfMonth, startOfWeek, today, weekday, type Day } from "../lib/dates";
import { locale, t, type Lang } from "../lib/i18n";
import { load, save } from "../lib/cache";
import { eur } from "../lib/money";
import { RESERVATION_FIELDS, type Villas } from "../lib/villas";
import type { Property, Reservation, Role, Unit } from "../lib/types";
import { ReservationDialog, type Draft } from "./ReservationDialog";
import { Icon } from "./Icon";

// The timeline: one row per bookable unit, grouped by property (a hotel's rooms under its name).
//   2 weeks: wide days for working day to day.  Month: the whole month on screen.
//   List: each unit's stays and the free nights between them, in date order (the phone's default).
// Bars are coloured by source (Airbnb or direct); their style shows the status. The villa's colour is its row's dot.

type Mode = "2w" | "month" | "list";
const MIN_DAY_W: Record<Exclude<Mode, "list">, number> = { "2w": 40, month: 24 };
const LIST_DAYS = 90;

interface Props {
  lang: Lang;
  role: Role;
  villas: Villas;
  // From the address: #calendar/2028-03 (a month) or #calendar/2028-03-10 (that day's week).
  view?: string | null;
}

type Drag =
  | { mode: "select"; unitId: string; from: number; to: number }
  | { mode: "move" | "resize"; res: Reservation; x0: number; dDays: number; unitId: string; moved: boolean };

const narrow = () => typeof window !== "undefined" && window.matchMedia("(max-width: 600px)").matches;
function initial(view: string | null | undefined): { mode: Mode; start: Day } {
  if (view && /^\d{4}-\d{2}$/.test(view)) return { mode: "month", start: `${view}-01` };
  if (view && /^\d{4}-\d{2}-\d{2}$/.test(view)) return { mode: narrow() ? "list" : "2w", start: startOfWeek(view) };
  return narrow() ? { mode: "list", start: today() } : { mode: "2w", start: startOfWeek(today()) };
}

// Collapsed property groups, remembered on this device.
function useCollapsed() {
  const [set, setSet] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem("calendar.collapsed") ?? "[]"));
    } catch {
      return new Set();
    }
  });
  const toggle = (id: string) =>
    setSet((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      try {
        localStorage.setItem("calendar.collapsed", JSON.stringify([...n]));
      } catch {}
      return n;
    });
  return { has: (id: string) => set.has(id), toggle };
}

export function Calendar({ lang, role, villas, view }: Props) {
  const { properties, units } = villas;
  const canEdit = role === "owner" || role === "manager";
  const first = useMemo(() => initial(view), [view]);
  const [mode, setMode] = useState<Mode>(first.mode);
  const [start, setStart] = useState<Day>(first.start);
  useEffect(() => {
    setMode(first.mode);
    setStart(first.start);
  }, [first]);
  const span = mode === "month" ? daysInMonth(start) : mode === "2w" ? 14 : LIST_DAYS;
  const days = useMemo(() => range(start, span), [start, span]);
  const end = addDays(start, span);
  const collapsed = useCollapsed();

  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [offline, setOffline] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [hover, setHover] = useState<{ r: Reservation; x: number; y: number } | null>(null);
  const dragRef = useRef<Drag | null>(null);
  dragRef.current = drag;

  // Day columns stretch to fill the screen, never narrower than the mode's minimum (the grid scrolls instead).
  const wrapRef = useRef<HTMLDivElement>(null);
  const cornerRef = useRef<HTMLDivElement>(null);
  const [DAY_W, setDayW] = useState(48);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || mode === "list") return;
    const fit = () => setDayW(Math.max(MIN_DAY_W[mode], Math.floor((el.clientWidth - (cornerRef.current?.offsetWidth ?? 160)) / span)));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [span, mode]);

  // Reservations overlapping the visible range, plus a margin so neighbouring pages are cached too.
  const from = addDays(start, -31);
  const to = addDays(end, 62);
  const refresh = useCallback(async () => {
    const { data, error } = await supabase
      .from("reservations")
      .select(RESERVATION_FIELDS)
      .is("deleted_at", null)
      .neq("status", "cancelled")
      .lt("check_in", to)
      .gt("check_out", from);
    if (error) {
      setOffline(true);
      const cached = load<Reservation[]>("reservations");
      if (cached) setReservations(cached.filter((r) => r.status !== "cancelled"));
      return;
    }
    setOffline(false);
    setReservations(data as unknown as Reservation[]);
    // Keep a wide window for offline reading.
    save("reservations", data);
  }, [from, to]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Live updates from other devices, and a refresh when the connection comes back.
  useEffect(() => {
    const channel = supabase
      .channel("reservations")
      .on("postgres_changes", { event: "*", schema: "public", table: "reservations" }, () => refresh())
      .subscribe();
    const online = () => refresh();
    const offlineEvt = () => setOffline(true);
    window.addEventListener("online", online);
    window.addEventListener("offline", offlineEvt);
    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offlineEvt);
    };
  }, [refresh]);

  const todayDay = today();
  const loc = locale[lang];
  const dayIndexAt = (clientX: number, el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    return Math.max(0, Math.min(span - 1, Math.floor((clientX - rect.left) / DAY_W)));
  };

  // Navigation: by week (2 weeks), by month (month), by 30 days (list); "Today"; and a date picker.
  const step = (dir: 1 | -1) =>
    setStart((s) => (mode === "month" ? addMonths(s, dir) : addDays(s, dir * (mode === "2w" ? 7 : 30))));
  const goTo = (d: Day) => setStart(mode === "month" ? startOfMonth(d) : mode === "2w" ? startOfWeek(d) : d);
  const switchMode = (m: Mode) => {
    setMode(m);
    setStart((s) => (m === "month" ? startOfMonth(s) : m === "2w" ? startOfWeek(s < todayDay && s.slice(0, 7) === todayDay.slice(0, 7) ? todayDay : s) : s));
  };
  const pickerRef = useRef<HTMLInputElement>(null);

  // Drag across empty days to create a reservation.
  function onRowPointerDown(e: ReactPointerEvent<HTMLDivElement>, unitId: string) {
    if (!canEdit || e.button !== 0 || (e.target as HTMLElement).closest(".bar")) return;
    const i = dayIndexAt(e.clientX, e.currentTarget);
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ mode: "select", unitId, from: i, to: i });
  }

  function onBarPointerDown(e: ReactPointerEvent<HTMLDivElement>, res: Reservation) {
    if (e.button !== 0) return;
    e.stopPropagation();
    setHover(null);
    if (!canEdit) return setDraft(toDraft(res));
    e.currentTarget.setPointerCapture(e.pointerId);
    const resize = (e.target as HTMLElement).classList.contains("handle");
    setDrag({ mode: resize ? "resize" : "move", res, x0: e.clientX, dDays: 0, unitId: res.unit_id, moved: false });
  }

  function onPointerMove(e: ReactPointerEvent<HTMLElement>) {
    const d = dragRef.current;
    if (!d) return;
    if (d.mode === "select") {
      const row = e.currentTarget.querySelector<HTMLElement>(`[data-unit="${d.unitId}"]`) ?? e.currentTarget;
      setDrag({ ...d, to: dayIndexAt(e.clientX, row) });
      return;
    }
    const dDays = Math.round((e.clientX - d.x0) / DAY_W);
    // Moving onto another unit's row.
    let unitId = d.unitId;
    if (d.mode === "move") {
      const over = document.elementsFromPoint(e.clientX, e.clientY).find((el) => (el as HTMLElement).dataset?.unit) as HTMLElement | undefined;
      if (over?.dataset.unit) unitId = over.dataset.unit;
    }
    const moved = d.moved || Math.abs(e.clientX - d.x0) > 4 || unitId !== d.res.unit_id;
    if (dDays !== d.dDays || unitId !== d.unitId || moved !== d.moved) setDrag({ ...d, dDays, unitId, moved });
  }

  async function onPointerUp() {
    const d = dragRef.current;
    setDrag(null);
    if (!d) return;
    if (d.mode === "select") {
      const a = Math.min(d.from, d.to);
      const b = Math.max(d.from, d.to);
      setDraft({ unit_id: d.unitId, check_in: days[a], check_out: addDays(days[b], 1) });
      return;
    }
    if (!d.moved || (d.dDays === 0 && d.unitId === d.res.unit_id)) {
      if (!d.moved) setDraft(toDraft(d.res));
      return;
    }
    const patch =
      d.mode === "move"
        ? { unit_id: d.unitId, check_in: addDays(d.res.check_in, d.dDays), check_out: addDays(d.res.check_out, d.dDays) }
        : { check_out: maxDay(addDays(d.res.check_out, d.dDays), addDays(d.res.check_in, 1)) };
    // Show the change straight away; undo it if the database refuses.
    setReservations((rs) => rs.map((r) => (r.id === d.res.id ? { ...r, ...patch } : r)));
    const { error } = await supabase.from("reservations").update(patch).eq("id", d.res.id);
    if (error) {
      setMessage(error.code === OVERLAP ? t(lang, "overlap") : `${t(lang, "saveFailed")} ${error.message}`);
      refresh();
    }
  }

  // Where a reservation's bar sits, with any drag in progress applied.
  function barFor(r: Reservation) {
    let checkIn = r.check_in;
    let checkOut = r.check_out;
    let unitId = r.unit_id;
    if (drag && drag.mode !== "select" && drag.res.id === r.id) {
      if (drag.mode === "move") {
        checkIn = addDays(checkIn, drag.dDays);
        checkOut = addDays(checkOut, drag.dDays);
        unitId = drag.unitId;
      } else {
        checkOut = maxDay(addDays(checkOut, drag.dDays), addDays(checkIn, 1));
      }
    }
    // Hotel-style: a stay starts mid-day on arrival and ends mid-day on departure.
    const rawLeft = (daysBetween(start, checkIn) + 0.5) * DAY_W;
    const rawRight = rawLeft + daysBetween(checkIn, checkOut) * DAY_W;
    // Stays running past either edge are clipped there, so the name stays readable.
    const left = Math.max(0, rawLeft);
    const right = Math.min(span * DAY_W, rawRight);
    return { unitId, left, width: right - left, nights: daysBetween(checkIn, checkOut), cutLeft: rawLeft < 0, cutRight: rawRight > span * DAY_W };
  }

  const label = (r: Reservation) =>
    r.kind === "block" ? r.title || t(lang, "block") : [r.guest?.first_name, r.guest?.last_name].filter(Boolean).join(" ") || r.title || t(lang, "untitled");
  const guests = (r: Reservation) => `${r.adults + r.children} ${t(lang, "guests")}`;
  const short = (d: Day) => format(d, loc, { day: "numeric", month: "short" });

  // Properties in order, each with its units; a property with several units (a hotel) gets a heading row.
  const groups = properties
    .map((p) => ({ p, list: units.filter((u) => u.property_id === p.id) }))
    .filter((g) => g.list.length > 0);
  const grouped = (g: { p: Property; list: Unit[] }) => g.list.length > 1 || g.p.kind === "hotel";

  // Occupancy of the visible period per unit: nights booked (blocks apart) out of the nights shown.
  const nightsIn = (r: Reservation, a: Day, b: Day) => Math.max(0, daysBetween(maxDay(r.check_in, a), minDay(r.check_out, b)));
  const stats = (u: Unit) => {
    const mine = reservations.filter((r) => r.unit_id === u.id);
    const booked = mine.filter((r) => r.kind === "booking").reduce((n, r) => n + nightsIn(r, start, end), 0);
    const blocked = mine.filter((r) => r.kind === "block").reduce((n, r) => n + nightsIn(r, start, end), 0);
    return { booked, blocked, free: Math.max(0, span - booked - blocked), pct: Math.round((booked / span) * 100) };
  };

  const title =
    mode === "month"
      ? format(start, loc, { month: "long", year: "numeric" })
      : `${format(start, loc, { day: "numeric", month: "short" })} – ${format(addDays(end, -1), loc, { day: "numeric", month: "short", year: "numeric" })}`;

  const unitCell = (u: Unit, p: Property, inGroup: boolean) => (
    <div className={`unit${inGroup ? " in-group" : ""}`} style={{ ["--villa" as string]: p.color }}>
      <strong>{u.name}</strong>
      <span>
        {inGroup ? "" : `${p.locality} · `}
        {u.capacity} {t(lang, "guests")}
      </span>
    </div>
  );

  const timelineRow = (u: Unit, p: Property, inGroup: boolean) => {
    const sel = drag?.mode === "select" && drag.unitId === u.id ? drag : null;
    return (
      <div key={u.id} className="row">
        {unitCell(u, p, inGroup)}
        <div className="cells" data-unit={u.id} onPointerDown={(e) => onRowPointerDown(e, u.id)} style={{ width: span * DAY_W }}>
          {days.map((d) => (
            <div key={d} className={`cell${isWeekend(d) ? " weekend" : ""}${d === todayDay ? " is-today" : ""}${d.endsWith("-01") ? " month-start" : ""}`} style={{ width: DAY_W }} />
          ))}
          {sel && <div className="selection" style={{ left: Math.min(sel.from, sel.to) * DAY_W, width: (Math.abs(sel.to - sel.from) + 1) * DAY_W }} />}
          {reservations.map((r) => {
            const b = barFor(r);
            if (b.unitId !== u.id || b.width <= 0) return null;
            const roomy = b.width >= 96;
            return (
              <div
                key={r.id}
                className={`bar ${r.kind} status-${r.status} ${r.source === "airbnb" ? "src-airbnb" : "src-direct"}${b.cutLeft ? " cut-left" : ""}${b.cutRight ? " cut-right" : ""}${roomy ? "" : " tight"}${drag && drag.mode !== "select" && drag.res.id === r.id ? " dragging" : ""}`}
                style={{ left: b.left, width: b.width }}
                onPointerDown={(e) => onBarPointerDown(e, r)}
                onPointerEnter={(e) => e.pointerType === "mouse" && !drag && setHover({ r, x: e.clientX, y: e.currentTarget.getBoundingClientRect().bottom })}
                onPointerLeave={() => setHover(null)}
                aria-label={`${label(r)} · ${short(r.check_in)} → ${short(r.check_out)}`}
              >
                <span className="label">{label(r)}</span>
                {r.kind === "booking" && roomy && (
                  <span className="meta">
                    {guests(r)} · {t(lang, `source_${r.source}`)}
                  </span>
                )}
                {canEdit && <span className="handle" />}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <main className={`calendar mode-${mode}`} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={() => setDrag(null)}>
      <div className="toolbar">
        <div className="nav">
          <button className="icon-btn" onClick={() => step(-1)} aria-label={t(lang, "previous")}>
            <Icon name="left" />
          </button>
          <button onClick={() => goTo(todayDay)}>{t(lang, "today")}</button>
          <button className="icon-btn" onClick={() => step(1)} aria-label={t(lang, "next")}>
            <Icon name="right" />
          </button>
          {/* The period's name opens a date picker to jump anywhere. */}
          <button className="range picker-btn" onClick={() => pickerRef.current?.showPicker?.()} title={t(lang, "goToDate")}>
            {title} <Icon name="calendar" size={14} />
          </button>
          <input ref={pickerRef} type="date" className="hidden-picker" tabIndex={-1} aria-label={t(lang, "goToDate")} value={start} onChange={(e) => e.target.value && goTo(e.target.value)} />
        </div>
        <div className="nav">
          <div className="segmented">
            <button className={mode === "2w" ? "on" : ""} onClick={() => switchMode("2w")}>{t(lang, "twoWeeks")}</button>
            <button className={mode === "month" ? "on" : ""} onClick={() => switchMode("month")}>{t(lang, "month")}</button>
            <button className={mode === "list" ? "on" : ""} onClick={() => switchMode("list")}>{t(lang, "listView")}</button>
          </div>
          {canEdit ? (
            <button className="primary" onClick={() => units[0] && setDraft({ unit_id: units[0].id, check_in: todayDay, check_out: addDays(todayDay, 1) })}>
              <Icon name="plus" size={18} /> <span className="btn-label">{t(lang, "newReservation")}</span>
            </button>
          ) : (
            <span className="badge">{t(lang, "readOnly")}</span>
          )}
        </div>
      </div>

      {offline && <p className="banner">{t(lang, "offline")}</p>}
      {message && (
        <p className="banner error" onClick={() => setMessage(null)}>
          {message}
        </p>
      )}

      {mode === "list" ? (
        <ListView
          lang={lang}
          groups={groups}
          reservations={reservations}
          start={start}
          end={end}
          label={label}
          guests={guests}
          short={short}
          onOpen={(r) => setDraft(toDraft(r))}
          onNew={canEdit ? (unit_id, a, b) => setDraft({ unit_id, check_in: a, check_out: b }) : undefined}
        />
      ) : (
        <div className="grid-wrap" ref={wrapRef}>
          <div className="grid">
            <div className="head">
              <div className="corner" ref={cornerRef} />
              {days.map((d) => (
                <div key={d} className={`day${isWeekend(d) ? " weekend" : ""}${d === todayDay ? " is-today" : ""}${d.endsWith("-01") ? " month-start" : ""}`} style={{ width: DAY_W }}>
                  <span>{format(d, loc, { weekday: mode === "month" ? "narrow" : "short" })}</span>
                  <strong>{format(d, loc, { day: "numeric" })}</strong>
                  {mode === "2w" && (d === start || d.endsWith("-01")) && <em>{format(d, loc, { month: "short" })}</em>}
                </div>
              ))}
            </div>

            {groups.map((g) =>
              grouped(g) ? (
                <div key={g.p.id} className="group">
                  <div className="row group-row">
                    <button className="unit group-head" style={{ ["--villa" as string]: g.p.color }} onClick={() => collapsed.toggle(g.p.id)} aria-expanded={!collapsed.has(g.p.id)}>
                      <Icon name={collapsed.has(g.p.id) ? "right" : "down"} size={14} />
                      <strong>{g.p.name}</strong>
                      <span>
                        {g.p.locality} · {g.list.length} {t(lang, g.p.kind === "hotel" ? "roomsLower" : "unitsLower")}
                      </span>
                    </button>
                    <div className="cells group-fill" style={{ width: span * DAY_W }} />
                  </div>
                  {!collapsed.has(g.p.id) && g.list.map((u) => timelineRow(u, g.p, true))}
                </div>
              ) : (
                g.list.map((u) => timelineRow(u, g.p, false))
              ),
            )}
          </div>
        </div>
      )}

      {mode !== "list" && (
        <div className="legend">
          <span><i className="sw airbnb" /> Airbnb</span>
          <span><i className="sw direct" /> {t(lang, "legendDirect")}</span>
          <span><i className="sw option" /> {t(lang, "status_option")}</span>
          <span><i className="sw inhouse" /> {t(lang, "status_checked_in")}</span>
          <span><i className="sw done" /> {t(lang, "status_checked_out")}</span>
          <span><i className="sw block" /> {t(lang, "block")}</span>
        </div>
      )}

      {/* The period in numbers: how full each unit is. */}
      <section className="panel occupancy">
        <h2>
          {t(lang, "occupancy")} <span className="muted small">· {title}</span>
        </h2>
        <ul className="list">
          {groups.flatMap((g) =>
            g.list.map((u) => {
              const s = stats(u);
              return (
                <li key={u.id} className="item">
                  <span className="occ-name" style={{ ["--villa" as string]: g.p.color }}>
                    <strong>{grouped(g) ? `${g.p.name} · ${u.name}` : u.name}</strong>
                    <small>
                      {s.booked} {t(lang, "nightsBookedShort")} · {s.free} {t(lang, "nightsFree")}
                      {s.blocked > 0 && ` · ${s.blocked} ${t(lang, "nightsBlocked")}`}
                    </small>
                  </span>
                  <span className="occ-bar" aria-hidden>
                    <i style={{ width: `${s.pct}%` }} />
                  </span>
                  <strong className="occ-pct">{s.pct} %</strong>
                </li>
              );
            }),
          )}
        </ul>
      </section>

      {canEdit && mode !== "list" && <p className="hint">{t(lang, "dragHint")}</p>}

      {hover && (
        <div className="hover-card" style={{ left: Math.min(hover.x, window.innerWidth - 280), top: hover.y + 6 }} role="tooltip">
          <strong>{label(hover.r)}</strong>
          <span>
            {format(hover.r.check_in, loc, { weekday: "short", day: "numeric", month: "short" })} → {format(hover.r.check_out, loc, { weekday: "short", day: "numeric", month: "short" })} ·{" "}
            {daysBetween(hover.r.check_in, hover.r.check_out)} {t(lang, "nights")}
          </span>
          {hover.r.kind === "booking" && (
            <span>
              {hover.r.adults} {t(lang, "adults").toLowerCase()}
              {hover.r.children > 0 && `, ${hover.r.children} ${t(lang, "children").toLowerCase()}`} · {t(lang, `source_${hover.r.source}`)} · {t(lang, `status_${hover.r.status}`)}
            </span>
          )}
          {hover.r.kind === "booking" && hover.r.total_amount != null && <span>{eur(Number(hover.r.total_amount), loc)}</span>}
          {hover.r.guest?.phone && <span>{hover.r.guest.phone}</span>}
        </div>
      )}

      {draft && (
        <ReservationDialog
          lang={lang}
          draft={draft}
          units={units}
          properties={properties}
          canEdit={canEdit}
          onClose={() => setDraft(null)}
          onSaved={() => {
            setDraft(null);
            refresh();
          }}
        />
      )}
    </main>
  );
}

// List view: per unit, the stays in the period and the free nights between them (tap a gap to book it).
function ListView({
  lang,
  groups,
  reservations,
  start,
  end,
  label,
  guests,
  short,
  onOpen,
  onNew,
}: {
  lang: Lang;
  groups: { p: Property; list: Unit[] }[];
  reservations: Reservation[];
  start: Day;
  end: Day;
  label: (r: Reservation) => string;
  guests: (r: Reservation) => string;
  short: (d: Day) => string;
  onOpen: (r: Reservation) => void;
  onNew?: (unitId: string, a: Day, b: Day) => void;
}) {
  const todayDay = today();
  return (
    <div className="cal-list">
      {groups.flatMap((g) =>
        g.list.map((u) => {
          const stays = reservations
            .filter((r) => r.unit_id === u.id && r.check_out > start && r.check_in < end)
            .sort((a, b) => a.check_in.localeCompare(b.check_in));
          // Stays and the gaps between them, in order.
          const items: ({ kind: "stay"; r: Reservation } | { kind: "gap"; a: Day; b: Day })[] = [];
          let cursor = maxDay(start, todayDay > start ? todayDay : start);
          for (const r of stays) {
            if (r.check_in > cursor) items.push({ kind: "gap", a: cursor, b: r.check_in });
            items.push({ kind: "stay", r });
            cursor = maxDay(cursor, r.check_out);
          }
          if (cursor < end) items.push({ kind: "gap", a: cursor, b: end });
          return (
            <section key={u.id} className="panel">
              <h2 style={{ ["--villa" as string]: g.p.color }} className="cal-list-head">
                <i className="dot" />
                {g.list.length > 1 || g.p.kind === "hotel" ? `${g.p.name} · ${u.name}` : u.name}
              </h2>
              <ul className="list">
                {items.map((x) =>
                  x.kind === "stay" ? (
                    <li key={x.r.id} className="item">
                      <button className="item-main" onClick={() => onOpen(x.r)}>
                        <span className={`stay-mark ${x.r.kind} status-${x.r.status} ${x.r.source === "airbnb" ? "src-airbnb" : "src-direct"}`} />
                        <span>
                          <strong>{label(x.r)}</strong>
                          <small>
                            {short(x.r.check_in)} → {short(x.r.check_out)} · {daysBetween(x.r.check_in, x.r.check_out)} {t(lang, "nights")}
                            {x.r.kind === "booking" && ` · ${guests(x.r)} · ${t(lang, `source_${x.r.source}`)}`}
                            {x.r.status === "option" && ` · ${t(lang, "status_option")}`}
                          </small>
                        </span>
                      </button>
                    </li>
                  ) : (
                    <li key={`gap-${x.a}`} className="item gap">
                      <button className="item-main" disabled={!onNew} onClick={() => onNew?.(u.id, x.a, x.b)}>
                        <span className="stay-mark free" />
                        <span>
                          <strong>{t(lang, "freeNights").replace("{n}", String(daysBetween(x.a, x.b)))}</strong>
                          <small>
                            {short(x.a)} → {short(x.b)}
                          </small>
                        </span>
                      </button>
                    </li>
                  ),
                )}
              </ul>
            </section>
          );
        }),
      )}
    </div>
  );
}

const isWeekend = (d: Day) => [0, 6].includes(weekday(d));
const maxDay = (a: Day, b: Day) => (a > b ? a : b);
const minDay = (a: Day, b: Day) => (a < b ? a : b);

export function toDraft(r: Reservation): Draft {
  return {
    id: r.id,
    unit_id: r.unit_id,
    guest_id: r.guest_id,
    kind: r.kind,
    status: r.status,
    source: r.source,
    check_in: r.check_in,
    check_out: r.check_out,
    adults: r.adults,
    children: r.children,
    total_amount: r.total_amount,
    payment_method: r.payment_method,
    board: r.board ?? "room_only",
    title: r.title,
    notes: r.notes,
    first_name: r.guest?.first_name ?? "",
    last_name: r.guest?.last_name ?? "",
    email: r.guest?.email ?? "",
    phone: r.guest?.phone ?? "",
  };
}
