import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { t, type Key, type Lang } from "../lib/i18n";
import { pickLang, type Multi } from "../lib/checkin";
import { load, save } from "../lib/cache";
import type { Villas } from "../lib/villas";
import { courses, type Outlet, type Restaurant } from "../lib/restaurant";
import { waiterName } from "../lib/waiter";
import { minutesSince, run, useService, useTick, type CheckItem } from "../lib/service";

// Ticket colour by waiting time.
const LATE = 20;
const SLOW = 10;

interface Ticket {
  key: string;
  checkId: string;
  sentAt: string;
  items: CheckItem[];
}

// Kitchen and bar screen (R3): what's been sent, grouped into tickets by table and send time, per station.
// Tap a dish when it's ready, or "Ready" for the whole ticket; the waiter's tablet shows it at once.
export function Kitchen({ lang, villas, r, outlet }: { lang: Lang; villas: Villas; r: Restaurant; outlet: Outlet }) {
  const s = useService(outlet.id);
  const now = useTick(15_000);
  const stations = r.stations.filter((x) => x.outlet_id === outlet.id);
  const [stationId, setStationId] = useState<string>(() => load("station") ?? "");
  const [recall, setRecall] = useState(false);
  const [soldOut, setSoldOut] = useState(false);
  const station = stations.find((x) => x.id === stationId) ?? null;

  const mine = (i: CheckItem) => !station || i.station_id === station.id;
  const tickets = useMemo(() => {
    const map = new Map<string, Ticket>();
    for (const i of s.items) {
      if (!i.sent_at || !mine(i) || !["sent", "ready"].includes(i.status)) continue;
      // Items sent together (same check, same minute) make one ticket.
      const key = `${i.check_id}|${i.sent_at.slice(0, 16)}`;
      const tk = map.get(key) ?? { key, checkId: i.check_id, sentAt: i.sent_at, items: [] };
      tk.items.push(i);
      map.set(key, tk);
    }
    return [...map.values()].sort((a, b) => a.sentAt.localeCompare(b.sentAt));
  }, [s.items, station?.id]);
  const waiting = tickets.filter((tk) => tk.items.some((i) => i.status === "sent"));
  const recent = tickets.filter((tk) => tk.items.every((i) => i.status === "ready")).slice(-12).reverse();
  const shown = recall ? recent : waiting;

  // All-day counts: how many of each dish are still to make.
  const allDay = useMemo(() => {
    const m = new Map<string, number>();
    for (const tk of waiting) for (const i of tk.items) if (i.status === "sent") m.set(i.name, (m.get(i.name) ?? 0) + i.qty);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [waiting]);

  const where = (checkId: string) => {
    const c = s.checks.find((x) => x.id === checkId);
    const tb = r.tables.find((x) => x.id === c?.table_id);
    return { label: tb ? `${t(lang, "table")} ${tb.label}` : (c?.name ?? "—"), waiter: waiterName(c?.waiter_id) ?? villas.team.find((p) => p.id === c?.opened_by)?.full_name ?? "", covers: c?.covers ?? 0 };
  };

  const setStatus = async (ids: string[], status: "ready" | "sent") => {
    if (!ids.length) return;
    s.setItems((l) => l.map((i) => (ids.includes(i.id) ? { ...i, status, ready_at: status === "ready" ? new Date().toISOString() : null } : i)));
    const err = await run({ kind: "update", table: "check_items", ids, patch: { status } });
    if (err) s.refresh();
  };

  return (
    <>
      <div className="toolbar">
        <div className="segmented">
          <button
            className={!station ? "on" : ""}
            onClick={() => {
              setStationId("");
              save("station", "");
            }}
          >
            {t(lang, "allStations")}
          </button>
          {stations.map((x) => (
            <button
              key={x.id}
              className={station?.id === x.id ? "on" : ""}
              onClick={() => {
                setStationId(x.id);
                save("station", x.id);
              }}
            >
              {x.name}
            </button>
          ))}
        </div>
        <div className="nav">
          <button className={`small-btn${recall ? " on" : ""}`} onClick={() => setRecall(!recall)}>
            {t(lang, "recall")}
          </button>
          <button className="small-btn" onClick={() => setSoldOut(true)}>
            {t(lang, "soldOut")}
          </button>
        </div>
      </div>

      {!recall && allDay.length > 0 && (
        <div className="all-day">
          {allDay.map(([name, n]) => (
            <span key={name} className="pill">
              {n} × {name}
            </span>
          ))}
        </div>
      )}

      {!shown.length && <p className="muted">{recall ? t(lang, "nothingRecent") : t(lang, "kitchenClear")}</p>}
      <div className="kds">
        {shown.map((tk) => {
          const w = where(tk.checkId);
          const mins = minutesSince(tk.sentAt, now);
          const open = tk.items.filter((i) => i.status === "sent");
          return (
            <article key={tk.key} className={`kds-ticket${mins >= LATE ? " late" : mins >= SLOW ? " slow" : ""}`}>
              <header>
                <strong>{w.label}</strong>
                <span>
                  {w.covers}p · {mins}′
                </span>
              </header>
              {w.waiter && <p className="muted small">{w.waiter}</p>}
              {courses.map((course) => {
                const list = tk.items.filter((i) => i.course === course);
                if (!list.length) return null;
                return (
                  <div key={course}>
                    <p className="ticket-course">{t(lang, `course_${course}` as Key)}</p>
                    <ul className="kds-lines">
                      {list.map((i) => (
                        <li key={i.id}>
                          <button className={i.status === "ready" ? "done" : ""} onClick={() => setStatus([i.id], i.status === "ready" ? "sent" : "ready")}>
                            <strong>
                              {i.qty} × {i.name}
                            </strong>
                            {i.seat && <small>{t(lang, "seat")} {i.seat}</small>}
                            {i.note && <em>{i.note}</em>}
                            {i.alert.length > 0 && <span className="alert">⚠ {i.alert.map((a) => t(lang, `allergen_${a}` as Key)).join(", ")}</span>}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
              {open.length > 0 && (
                <button className="primary" onClick={() => setStatus(open.map((i) => i.id), "ready")}>
                  {t(lang, "ticketReady")}
                </button>
              )}
            </article>
          );
        })}
      </div>
      {soldOut && <SoldOutDialog lang={lang} outlet={outlet} onClose={() => setSoldOut(false)} />}
    </>
  );
}

// Switch dishes off when they run out (and back on): every waiter's tablet greys them out at once.
function SoldOutDialog({ lang, outlet, onClose }: { lang: Lang; outlet: Outlet; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [items, setItems] = useState<{ id: string; name: Multi; available: boolean; category_id: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    ref.current?.showModal();
    (async () => {
      const c = await supabase.from("menu_categories").select("id, outlet_id, property_id").is("deleted_at", null);
      const ids = (c.data ?? []).filter((x) => (x.outlet_id ? x.outlet_id === outlet.id : !x.property_id || x.property_id === outlet.property_id)).map((x) => x.id as string);
      if (!ids.length) return;
      const i = await supabase.from("menu_items").select("id, name, available, category_id").is("deleted_at", null).in("category_id", ids).order("sort");
      setItems(((i.data ?? []) as typeof items).sort((a, b) => pickLang(a.name, lang).localeCompare(pickLang(b.name, lang))));
    })();
  }, [outlet.id, outlet.property_id, lang]);

  async function toggle(id: string, on: boolean) {
    setItems((l) => l.map((x) => (x.id === id ? { ...x, available: on } : x)));
    const { error } = await supabase.rpc("set_menu_item_available", { p_id: id, p_available: on });
    if (error) setError(error.message);
  }

  return (
    <dialog ref={ref} className="dialog" onClose={onClose} onCancel={onClose}>
      <form method="dialog">
        <h2>{t(lang, "soldOut")}</h2>
        <p className="muted small">{t(lang, "soldOutHint")}</p>
        <ul className="list sold-out">
          {items.map((x) => (
            <li key={x.id} className={`item${x.available ? "" : " faded"}`}>
              <label className="inline">
                <input type="checkbox" checked={!x.available} onChange={(e) => toggle(x.id, !e.target.checked)} /> {pickLang(x.name, lang)}
              </label>
            </li>
          ))}
        </ul>
        {error && <p className="error small">{error}</p>}
        <div className="actions">
          <span className="spacer" />
          <button>{t(lang, "close")}</button>
        </div>
      </form>
    </dialog>
  );
}

