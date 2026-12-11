import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { locale, t, type Key, type Lang } from "../lib/i18n";
import { pickLang, type Multi } from "../lib/checkin";
import { eur } from "../lib/money";
import type { Villas } from "../lib/villas";
import type { Outlet, Restaurant } from "../lib/restaurant";
import { CHECK_FIELDS, ITEM_FIELDS, lineTotal, minutesSince, useService, useTick, type Check, type CheckItem } from "../lib/service";
import { PAYMENT_FIELDS, payMethods, round2, type Payment } from "../lib/till";
import { todayISO, useBookings } from "../lib/bookings";
import { waiterName } from "../lib/waiter";

// Midnight in Madrid today, as an instant (the restaurant's day).
function madridMidnight() {
  const day = todayISO();
  const noonUtc = new Date(`${day}T12:00:00Z`);
  const madridNoon = Number(noonUtc.toLocaleTimeString("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", hour12: false }));
  return new Date(Date.parse(`${day}T00:00:00Z`) - (madridNoon - 12) * 3600_000).toISOString();
}

// The manager's live view of a service (docs/pms/restaurant.md, R12): open tables, sales so far, covers, bookings
// still to come, kitchen times and sold-out dishes. Uses the floor's live channel; today's totals reload with it.
export function Live({ lang, villas, r, outlet }: { lang: Lang; villas: Villas; r: Restaurant; outlet: Outlet }) {
  const loc = locale[lang];
  const s = useService(outlet.id);
  const bk = useBookings(outlet.id, todayISO(), false);
  const now = useTick(30_000);
  const [closed, setClosed] = useState<Check[]>([]);
  const [closedItems, setClosedItems] = useState<CheckItem[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [soldOut, setSoldOut] = useState<string[]>([]);
  const [updated, setUpdated] = useState<Date | null>(null);

  const loadToday = useCallback(async () => {
    const since = madridMidnight();
    const [c, tills, menu] = await Promise.all([
      supabase.from("dining_checks").select(CHECK_FIELDS).eq("outlet_id", outlet.id).eq("status", "paid").gte("closed_at", since),
      // Today's tills (and one left open since yesterday); payments are found through them.
      supabase.from("till_sessions").select("id, closed_at, opened_at").eq("outlet_id", outlet.id).or(`closed_at.is.null,opened_at.gte.${since}`),
      supabase.from("menu_items").select("name, category:menu_categories!inner(outlet_id, property_id)").eq("available", false).is("deleted_at", null),
    ]);
    const checks = (c.data ?? []) as Check[];
    setClosed(checks);
    const ids = checks.map((x) => x.id);
    const sessions = (tills.data ?? []).map((x) => x.id as string);
    const [items, pays] = await Promise.all([
      ids.length ? supabase.from("check_items").select(ITEM_FIELDS).in("check_id", ids) : Promise.resolve({ data: [] }),
      sessions.length ? supabase.from("dining_payments").select(PAYMENT_FIELDS).in("session_id", sessions).gte("created_at", since) : Promise.resolve({ data: [] }),
    ]);
    setClosedItems((items.data ?? []) as CheckItem[]);
    setPayments((pays.data ?? []) as Payment[]);
    type Row = { name: Multi; category: { outlet_id: string | null; property_id: string | null } };
    setSoldOut(
      ((menu.data ?? []) as unknown as Row[])
        .filter((m) => m.category.outlet_id === outlet.id || (!m.category.outlet_id && (!m.category.property_id || m.category.property_id === outlet.property_id)))
        .map((m) => pickLang(m.name, lang)),
    );
    setUpdated(new Date());
  }, [outlet.id, outlet.property_id, lang]);

  // Reload today's totals when the floor changes (a check paid, a table opened), at most every few seconds.
  useEffect(() => {
    const id = window.setTimeout(loadToday, 800);
    return () => clearTimeout(id);
  }, [loadToday, s.checks, s.items]);
  useEffect(() => {
    const id = window.setInterval(bk.refresh, 5 * 60_000);
    return () => clearInterval(id);
  }, [bk.refresh]);

  const open = s.checks.filter((c) => c.status === "open");
  const itemsOf = (id: string, list: CheckItem[]) => list.filter((i) => i.check_id === id);
  const sales = round2(payments.reduce((n, p) => n + Number(p.amount), 0));
  const tips = round2(payments.reduce((n, p) => n + Number(p.tip), 0));
  const openValue = round2(open.reduce((n, c) => n + itemsOf(c.id, s.items).reduce((m, i) => m + lineTotal(i), 0), 0));
  const seatedCovers = open.reduce((n, c) => n + c.covers, 0);
  const servedCovers = closed.reduce((n, c) => n + c.covers, 0);
  const tables = r.tables.filter((x) => r.zones.some((z) => z.id === x.zone_id && z.outlet_id === outlet.id));
  const openTables = open.filter((c) => c.table_id).length;

  const toCome = bk.list.filter((b) => b.status === "booked");
  const noShows = bk.list.filter((b) => b.status === "no_show");
  const waiting = bk.list.filter((b) => b.status === "waiting");

  // Kitchen: dishes cooking now, the average time from sent to ready today, and the tables waiting longest.
  const allItems = useMemo(() => [...s.items, ...closedItems], [s.items, closedItems]);
  const cooking = s.items.filter((i) => i.status === "sent");
  const times = allItems.filter((i) => i.sent_at && i.ready_at && Date.parse(i.ready_at) >= Date.parse(madridMidnight())).map((i) => (Date.parse(i.ready_at!) - Date.parse(i.sent_at!)) / 60_000);
  const avgDish = times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null;
  const longest = open
    .map((c) => {
      const pending = itemsOf(c.id, s.items).filter((i) => (i.status === "sent" || i.status === "ready") && i.sent_at);
      const oldest = pending.reduce<string | null>((o, i) => (!o || i.sent_at! < o ? i.sent_at! : o), null);
      return { c, mins: oldest ? minutesSince(oldest, now) : null, ready: pending.some((i) => i.status === "ready") };
    })
    .filter((x) => x.mins !== null)
    .sort((a, b) => b.mins! - a.mins!)
    .slice(0, 5);
  const label = (c: Check) => {
    const tb = tables.find((x) => x.id === c.table_id);
    return tb ? `${t(lang, "table")} ${tb.label}` : c.name;
  };

  // Sales by waiter and by method.
  const byWaiter = [...payments.reduce((m, p) => m.set(p.waiter_id ?? "", (m.get(p.waiter_id ?? "") ?? 0) + Number(p.amount)), new Map<string, number>())]
    .map(([id, amount]) => ({ name: waiterName(id) ?? (id ? "—" : t(lang, "noWaiter")), amount: round2(amount) }))
    .sort((a, b) => b.amount - a.amount);
  const byMethod = payMethods.map((m) => ({ m, amount: round2(payments.filter((p) => p.method === m).reduce((n, p) => n + Number(p.amount), 0)) })).filter((x) => x.amount);

  return (
    <>
      <div className="stats live-stats">
        <div className="stat panel">
          <span className="muted small">{t(lang, "salesToday")}</span>
          <strong>{eur(sales, loc)}</strong>
          <small className="muted">
            + {eur(openValue, loc)} {t(lang, "onOpenTables")}
          </small>
        </div>
        <div className="stat panel">
          <span className="muted small">{t(lang, "coversServed")}</span>
          <strong>{servedCovers + seatedCovers}</strong>
          <small className="muted">
            {seatedCovers} {t(lang, "atTablesNow")}
          </small>
        </div>
        <div className="stat panel">
          <span className="muted small">{t(lang, "avgPerCover")}</span>
          <strong>{servedCovers ? eur(round2(closed.reduce((n, c) => n + itemsOf(c.id, closedItems).reduce((m, i) => m + lineTotal(i), 0) - Number(c.discount ?? 0), 0) / servedCovers), loc) : "—"}</strong>
          <small className="muted">
            {t(lang, "billsClosed")}: {closed.length}
          </small>
        </div>
        <div className="stat panel">
          <span className="muted small">{t(lang, "openTables")}</span>
          <strong>
            {openTables}/{tables.length}
          </strong>
          <small className="muted">
            {open.length - openTables} {t(lang, "barTabs").toLowerCase()}
          </small>
        </div>
      </div>

      <div className="live-grid">
        <article className="panel">
          <h2>{t(lang, "kitchenScreen")}</h2>
          <div className="kv">
            <span>{t(lang, "dishesCooking")}</span>
            <strong>{cooking.reduce((n, i) => n + i.qty, 0)}</strong>
            <span>{t(lang, "avgDishTime")}</span>
            <strong>{avgDish === null ? "—" : `${avgDish}′`}</strong>
          </div>
          <p className="field-label">{t(lang, "waitingLongest")}</p>
          {!longest.length && <p className="muted small">{t(lang, "nothingWaiting")}</p>}
          <ul className="list">
            {longest.map(({ c, mins, ready }) => (
              <li key={c.id} className="item">
                <span className="item-main">
                  <span>
                    <strong>{label(c)}</strong>
                    <small>
                      {c.covers}p · {waiterName(c.waiter_id) ?? villas.team.find((p) => p.id === c.opened_by)?.full_name ?? ""}
                    </small>
                  </span>
                </span>
                <span className={`pill ${ready ? "st-ready" : mins! >= 20 ? "late" : mins! >= 10 ? "slow" : ""}`}>{ready ? t(lang, "st_ready") : `${mins}′`}</span>
              </li>
            ))}
          </ul>
        </article>

        <article className="panel">
          <h2>{t(lang, "bookingsTab")}</h2>
          <div className="kv">
            <span>{t(lang, "stillToArrive")}</span>
            <strong>
              {toCome.length} · {toCome.reduce((n, b) => n + b.covers, 0)}p
            </strong>
            <span>{t(lang, "waitingList")}</span>
            <strong>{waiting.length}</strong>
            <span>{t(lang, "noShow")}</span>
            <strong>{noShows.length}</strong>
          </div>
          {toCome.length > 0 && (
            <p className="muted small">
              {t(lang, "nextBooking")}: {toCome[0].at?.slice(0, 5)} · {toCome[0].name} · {toCome[0].covers}p
            </p>
          )}
        </article>

        <article className="panel">
          <h2>{t(lang, "salesByWaiter")}</h2>
          {!byWaiter.length && <p className="muted small">{t(lang, "noSalesYet")}</p>}
          <div className="kv">
            {byWaiter.map((w) => (
              <span key={w.name} className="contents">
                <span>{w.name}</span>
                <strong>{eur(w.amount, loc)}</strong>
              </span>
            ))}
          </div>
          {byMethod.length > 0 && (
            <p className="muted small">
              {byMethod.map((x) => `${t(lang, `pay_${x.m}` as Key)} ${eur(x.amount, loc)}`).join(" · ")}
              {tips > 0 && ` · ${t(lang, "tip")} ${eur(tips, loc)}`}
            </p>
          )}
        </article>

        <article className="panel">
          <h2>{t(lang, "soldOut")}</h2>
          {!soldOut.length ? <p className="muted small">{t(lang, "nothingSoldOut")}</p> : <p>{soldOut.join(" · ")}</p>}
        </article>
      </div>
      {updated && (
        <p className="muted small">
          {t(lang, "updatedAt")} {updated.toLocaleTimeString(loc, { timeStyle: "short" })}
        </p>
      )}
    </>
  );
}
