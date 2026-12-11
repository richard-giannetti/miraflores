import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { locale, t, type Key, type Lang } from "../lib/i18n";
import { load, save } from "../lib/cache";
import type { Villas } from "../lib/villas";
import type { Outlet } from "../lib/restaurant";
import { todayISO } from "../lib/bookings";
import { Icon } from "./Icon";

// One stay on the breakfast list (public.breakfast_list).
interface Row {
  reservation_id: string;
  unit_id: string;
  guest_name: string;
  adults: number;
  children: number;
  board: "room_only" | "breakfast" | "half" | "full";
  allergies: string[];
  diet_note: string;
  leaving: boolean;
  arrival_time: string;
  checked_in: boolean;
}

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

// Breakfast list (R7): who slept at the hotel the night before, with party size, board plan, allergies and who leaves
// that morning. Today's and tomorrow's, so the kitchen can prep the evening before. Printable.
export function Breakfast({ lang, villas, outlet }: { lang: Lang; villas: Villas; outlet: Outlet }) {
  const loc = locale[lang];
  const [day, setDay] = useState(() => addDays(todayISO(), 1));
  const key = `breakfast:${outlet.property_id}:${day}`;
  const [rows, setRows] = useState<Row[] | null>(() => load<Row[]>(key));

  useEffect(() => {
    setRows(load<Row[]>(key));
    supabase.rpc("breakfast_list", { p_property: outlet.property_id, p_day: day }).then(({ data, error }) => {
      if (error || !data) return;
      setRows(data as Row[]);
      save(key, data);
    });
  }, [key, outlet.property_id, day]);

  const list = rows ?? [];
  const people = (r: Row) => r.adults + r.children;
  const included = list.filter((r) => r.board !== "room_only");
  const allergyCount = new Map<string, number>();
  for (const r of list) for (const a of r.allergies) allergyCount.set(a, (allergyCount.get(a) ?? 0) + 1);
  const today = todayISO();

  return (
    <section className="breakfast">
      <div className="toolbar no-print">
        <div className="segmented">
          <button className={day === today ? "on" : ""} onClick={() => setDay(today)}>
            {t(lang, "today")}
          </button>
          <button className={day === addDays(today, 1) ? "on" : ""} onClick={() => setDay(addDays(today, 1))}>
            {t(lang, "tomorrow")}
          </button>
        </div>
        <span className="spacer" />
        <button className="small-btn" onClick={() => window.print()}>
          <Icon name="printer" size={14} /> {t(lang, "print")}
        </button>
      </div>

      <h2 className="print-only">
        {t(lang, "breakfastList")} · {new Date(`${day}T12:00:00Z`).toLocaleDateString(loc, { weekday: "long", day: "numeric", month: "long" })}
      </h2>

      <div className="stats live-stats">
        <div className="stat panel">
          <span className="muted small">{t(lang, "breakfastGuests")}</span>
          <strong>{list.reduce((n, r) => n + people(r), 0)}</strong>
          <small className="muted">
            {list.reduce((n, r) => n + r.adults, 0)} {t(lang, "adults").toLowerCase()} · {list.reduce((n, r) => n + r.children, 0)} {t(lang, "children").toLowerCase()}
          </small>
        </div>
        <div className="stat panel">
          <span className="muted small">{t(lang, "breakfastIncluded")}</span>
          <strong>{included.reduce((n, r) => n + people(r), 0)}</strong>
          <small className="muted">
            {t(lang, "roomsWord")}: {included.length}/{list.length}
          </small>
        </div>
        <div className="stat panel">
          <span className="muted small">{t(lang, "leavingThatDay")}</span>
          <strong>{list.filter((r) => r.leaving).length}</strong>
          <small className="muted">{t(lang, "earlyBreakfastHint")}</small>
        </div>
        <div className="stat panel">
          <span className="muted small">{t(lang, "allergies")}</span>
          <strong>{list.filter((r) => r.allergies.length || r.diet_note).length}</strong>
          <small className="muted">
            {[...allergyCount].map(([a, n]) => `${t(lang, `allergen_${a}` as Key)} ${n}`).join(" · ") || "—"}
          </small>
        </div>
      </div>

      <article className="panel">
        {rows === null && <p className="muted small">{t(lang, "loading")}</p>}
        {rows !== null && !list.length && <p className="muted">{t(lang, "noBreakfasts")}</p>}
        {list.length > 0 && (
          <table className="data text-table">
            <thead>
              <tr>
                <th>{t(lang, "room")}</th>
                <th>{t(lang, "guest")}</th>
                <th className="num">{t(lang, "people")}</th>
                <th>{t(lang, "boardPlan")}</th>
                <th>{t(lang, "allergies")}</th>
                <th>{t(lang, "notes")}</th>
              </tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.reservation_id}>
                  <td>
                    <strong>{villas.unitName(r.unit_id)}</strong>
                  </td>
                  <td>{r.guest_name}</td>
                  <td className="num">
                    {r.adults}
                    {r.children > 0 && ` + ${r.children}`}
                  </td>
                  <td>{r.board === "room_only" ? <span className="muted">{t(lang, "board_room_only")}</span> : t(lang, `board_${r.board}` as Key)}</td>
                  <td className="danger-text">{r.allergies.map((a) => t(lang, `allergen_${a}` as Key)).join(", ")}</td>
                  <td>
                    {[r.diet_note, r.leaving ? t(lang, "leavingToday") : "", !r.checked_in ? t(lang, "notArrivedYet") : ""].filter(Boolean).join(" · ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </article>
    </section>
  );
}

// On Today, for the hotel: how many breakfasts tomorrow, so the kitchen and the manager can plan the evening before.
export function BreakfastTomorrow({ lang, propertyId }: { lang: Lang; propertyId: string }) {
  const day = addDays(todayISO(), 1);
  const [rows, setRows] = useState<Row[] | null>(() => load<Row[]>(`breakfast:${propertyId}:${day}`));
  useEffect(() => {
    supabase.rpc("breakfast_list", { p_property: propertyId, p_day: day }).then(({ data, error }) => {
      if (error || !data) return;
      setRows(data as Row[]);
      save(`breakfast:${propertyId}:${day}`, data);
    });
  }, [propertyId, day]);
  if (!rows?.length) return null;
  const people = rows.reduce((n, r) => n + r.adults + r.children, 0);
  const included = rows.filter((r) => r.board !== "room_only").reduce((n, r) => n + r.adults + r.children, 0);
  const allergic = rows.filter((r) => r.allergies.length || r.diet_note).length;
  return (
    <section className="panel">
      <h2>
        <span className="h-icon">
          <Icon name="bed" size={16} />
        </span>
        {t(lang, "breakfastTomorrow")}
      </h2>
      <p>
        <strong>{people}</strong> · {t(lang, "breakfastIncluded").toLowerCase()}: {included}
        {allergic > 0 && <span className="danger-text"> · {t(lang, "allergies").toLowerCase()}: {allergic}</span>}
      </p>
      <a className="hint" href="#restaurant/breakfast">
        {t(lang, "breakfastList")} →
      </a>
    </section>
  );
}
