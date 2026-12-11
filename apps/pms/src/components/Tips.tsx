import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { locale, t, type Key, type Lang } from "../lib/i18n";
import { eur } from "../lib/money";
import type { Outlet } from "../lib/restaurant";
import { round2 } from "../lib/till";
import { todayISO } from "../lib/bookings";
import { Icon } from "./Icon";

interface Hours {
  staff_id: string;
  full_name: string;
  department: string;
  hours: number;
}

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
// Monday of the week a day falls in.
const monday = (iso: string) => addDays(iso, -((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7));
// Madrid midnight of a day as an instant (good to the hour; tills don't open at midnight).
const startOf = (iso: string) => new Date(`${iso}T00:00:00+01:00`).toISOString();

// Tip sharing (R11): card and Bizum tips taken through the tills of this hotel's outlets in a period, shared by the
// hours each person clocked (time clock) or in equal parts. The manager picks who takes part. Nothing is saved:
// it's a calculation to pay out and print.
export function Tips({ lang, outlets, outlet }: { lang: Lang; outlets: Outlet[]; outlet: Outlet }) {
  const loc = locale[lang];
  const [from, setFrom] = useState(() => monday(todayISO()));
  const [to, setTo] = useState(() => todayISO());
  const [mode, setMode] = useState<"hours" | "equal">("hours");
  const [hours, setHours] = useState<Hours[]>([]);
  const [tips, setTips] = useState<{ total: number; cashTips: number; count: number } | null>(null);
  const [out, setOut] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const hotelOutlets = useMemo(() => outlets.filter((o) => o.property_id === outlet.property_id).map((o) => o.id), [outlets, outlet.property_id]);

  useEffect(() => {
    if (to < from) return;
    setError(null);
    (async () => {
      const [h, s] = await Promise.all([
        supabase.rpc("tip_hours", { p_from: from, p_to: to }),
        // Tills opened in the period at this hotel; their payments carry the tips.
        supabase.from("till_sessions").select("id").in("outlet_id", hotelOutlets).gte("opened_at", startOf(from)).lt("opened_at", startOf(addDays(to, 1))),
      ]);
      if (h.error || s.error) return setError(t(lang, "loadFailed"));
      const people = (h.data ?? []) as Hours[];
      setHours(people);
      // Kitchen porters and managers usually don't share; start with the floor and the kitchen in, management out.
      setOut(new Set(people.filter((p) => p.department === "management").map((p) => p.staff_id)));
      const ids = (s.data ?? []).map((x) => x.id as string);
      const p = ids.length ? await supabase.from("dining_payments").select("tip, method").in("session_id", ids).gt("tip", 0) : { data: [], error: null };
      if (p.error) return setError(t(lang, "loadFailed"));
      const rows = (p.data ?? []) as { tip: number; method: string }[];
      setTips({
        total: round2(rows.reduce((n, r) => n + Number(r.tip), 0)),
        cashTips: round2(rows.filter((r) => r.method === "cash").reduce((n, r) => n + Number(r.tip), 0)),
        count: rows.length,
      });
    })();
  }, [from, to, hotelOutlets, lang]);

  const sharing = hours.filter((p) => !out.has(p.staff_id) && (mode === "equal" || Number(p.hours) > 0));
  const totalHours = sharing.reduce((n, p) => n + Number(p.hours), 0);
  const pot = tips?.total ?? 0;
  // Shares rounded to the cent; the last person takes the rounding remainder so the shares add up to the pot.
  const shares = new Map<string, number>();
  let left = pot;
  sharing.forEach((p, i) => {
    const raw = mode === "equal" ? pot / sharing.length : totalHours ? (pot * Number(p.hours)) / totalHours : 0;
    const v = i === sharing.length - 1 ? round2(left) : round2(raw);
    left = round2(left - v);
    shares.set(p.staff_id, v);
  });
  const toggle = (id: string) => setOut((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });

  return (
    <section className="tips">
      <div className="toolbar no-print">
        <label className="inline">
          {t(lang, "from")}
          <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="inline">
          {t(lang, "to")}
          <input type="date" value={to} min={from} max={addDays(from, 62)} onChange={(e) => setTo(e.target.value)} />
        </label>
        <div className="segmented">
          <button className={mode === "hours" ? "on" : ""} onClick={() => setMode("hours")}>
            {t(lang, "byHours")}
          </button>
          <button className={mode === "equal" ? "on" : ""} onClick={() => setMode("equal")}>
            {t(lang, "equalShares")}
          </button>
        </div>
        <span className="spacer" />
        <button className="small-btn" onClick={() => window.print()}>
          <Icon name="printer" size={14} /> {t(lang, "print")}
        </button>
      </div>
      <h2 className="print-only">
        {t(lang, "tipSharing")} · {from} – {to}
      </h2>
      {error && <p className="error">{error}</p>}

      <div className="stats live-stats">
        <div className="stat panel">
          <span className="muted small">{t(lang, "tipsInTills")}</span>
          <strong>{eur(pot, loc)}</strong>
          <small className="muted">
            {t(lang, "paymentsWord")}: {tips?.count ?? 0}
            {tips && tips.cashTips > 0 && ` · ${t(lang, "pay_cash")} ${eur(tips.cashTips, loc)}`}
          </small>
        </div>
        <div className="stat panel">
          <span className="muted small">{t(lang, "sharingPeople")}</span>
          <strong>{sharing.length}</strong>
          <small className="muted">{mode === "hours" ? `${round2(totalHours)} h` : t(lang, "equalShares")}</small>
        </div>
      </div>

      <article className="panel">
        <p className="muted small">{t(lang, "tipSharingHint")}</p>
        {!hours.length && <p className="muted">{t(lang, "noRestaurantStaff")}</p>}
        {hours.length > 0 && (
          <table className="data text-table">
            <thead>
              <tr>
                <th className="no-print" />
                <th>{t(lang, "person")}</th>
                <th>{t(lang, "department")}</th>
                <th className="num">{t(lang, "hoursWorked")}</th>
                <th className="num">{t(lang, "share")}</th>
              </tr>
            </thead>
            <tbody>
              {hours.map((p) => (
                <tr key={p.staff_id} className={out.has(p.staff_id) ? "muted no-print-row" : ""}>
                  <td className="no-print">
                    <input type="checkbox" checked={!out.has(p.staff_id)} onChange={() => toggle(p.staff_id)} aria-label={p.full_name} />
                  </td>
                  <td>{p.full_name}</td>
                  <td>{t(lang, `dept_${p.department}` as Key)}</td>
                  <td className="num">{Number(p.hours).toLocaleString(loc, { maximumFractionDigits: 2 })}</td>
                  <td className="num">
                    <strong>{shares.has(p.staff_id) ? eur(shares.get(p.staff_id)!, loc) : "—"}</strong>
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
