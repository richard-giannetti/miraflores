import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { locale, t, type Key, type Lang } from "../lib/i18n";
import { eur } from "../lib/money";
import type { Villas } from "../lib/villas";
import type { Outlet } from "../lib/restaurant";
import { CHECK_FIELDS, ITEM_FIELDS, type Check, type CheckItem } from "../lib/service";
import { MOVEMENT_FIELDS, parseAmount, PAYMENT_FIELDS, payMethods, round2, SESSION_FIELDS, vatBreakdown, type Movement, type Payment, type TillSession } from "../lib/till";
import { Icon } from "./Icon";
import { waiterId } from "../lib/waiter";

// The outlet's till (R6): open it with a float, record cash in and out, and close it with a cash-up that becomes
// the day's Z report. Closing is for the hotel manager; a closed session is locked.
export function Till({ lang, villas, outlet, canClose }: { lang: Lang; villas: Villas; outlet: Outlet; canClose: boolean }) {
  const loc = locale[lang];
  const [open, setOpen] = useState<TillSession | null>(null);
  const [history, setHistory] = useState<TillSession[]>([]);
  const [viewing, setViewing] = useState<TillSession | null>(null);
  const [float, setFloat] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase.from("till_sessions").select(SESSION_FIELDS).eq("outlet_id", outlet.id).order("opened_at", { ascending: false }).limit(15);
    const list = (data ?? []) as TillSession[];
    setOpen(list.find((s) => !s.closed_at) ?? null);
    setHistory(list.filter((s) => s.closed_at));
  }, [outlet.id]);
  useEffect(() => {
    load();
  }, [load]);

  async function openTill() {
    const f = float.trim() ? parseAmount(float) : 0;
    if (!(f >= 0)) return setError(t(lang, "amountRequired"));
    const { error } = await supabase.from("till_sessions").insert({ outlet_id: outlet.id, opening_float: round2(f) });
    if (error) return setError(`${t(lang, "saveFailed")} ${error.message}`);
    setFloat("");
    setError(null);
    load();
  }

  if (viewing) return <SessionReport lang={lang} villas={villas} session={viewing} canClose={false} onBack={() => setViewing(null)} onClosed={load} />;

  return (
    <>
      {open ? (
        <SessionReport lang={lang} villas={villas} session={open} canClose={canClose} onClosed={load} />
      ) : (
        <article className="panel">
          <h2>{t(lang, "tillClosed")}</h2>
          <p className="muted small">{t(lang, "openTillHint")}</p>
          <div className="row-btns">
            <label>
              {t(lang, "openingFloat")}
              <input inputMode="decimal" value={float} onChange={(e) => setFloat(e.target.value)} placeholder="150,00" />
            </label>
            <button className="primary" onClick={openTill}>
              {t(lang, "openTill")}
            </button>
          </div>
          {error && <p className="error small">{error}</p>}
        </article>
      )}
      {history.length > 0 && (
        <article className="panel">
          <h2>{t(lang, "pastCashUps")}</h2>
          <ul className="list">
            {history.map((s) => (
              <li key={s.id} className="item">
                <button className="item-main" onClick={() => setViewing(s)}>
                  <span>
                    <strong>{new Date(s.opened_at).toLocaleDateString(loc, { weekday: "short", day: "numeric", month: "short" })}</strong>
                    <small>
                      {new Date(s.opened_at).toLocaleTimeString(loc, { timeStyle: "short" })}–{new Date(s.closed_at!).toLocaleTimeString(loc, { timeStyle: "short" })} ·{" "}
                      {villas.team.find((p) => p.id === s.closed_by)?.full_name ?? ""}
                    </small>
                  </span>
                </button>
                <Icon name="right" size={16} />
              </li>
            ))}
          </ul>
        </article>
      )}
    </>
  );
}

// One till session: live while open, the Z report once closed.
function SessionReport({
  lang,
  villas,
  session,
  canClose,
  onBack,
  onClosed,
}: {
  lang: Lang;
  villas: Villas;
  session: TillSession;
  canClose: boolean;
  onBack?: () => void;
  onClosed: () => void;
}) {
  const loc = locale[lang];
  const [payments, setPayments] = useState<Payment[]>([]);
  const [moves, setMoves] = useState<Movement[]>([]);
  const [checks, setChecks] = useState<Check[]>([]);
  const [items, setItems] = useState<CheckItem[]>([]);
  const [move, setMove] = useState({ amount: "", reason: "", out: true });
  const [count, setCount] = useState({ cash: "", card: "", note: "" });
  const [error, setError] = useState<string | null>(null);
  const closed = !!session.closed_at;

  const load = useCallback(async () => {
    const [p, m] = await Promise.all([
      supabase.from("dining_payments").select(PAYMENT_FIELDS).eq("session_id", session.id).order("created_at"),
      supabase.from("till_movements").select(MOVEMENT_FIELDS).eq("session_id", session.id).order("created_at"),
    ]);
    const pays = (p.data ?? []) as Payment[];
    setPayments(pays);
    setMoves((m.data ?? []) as Movement[]);
    const ids = [...new Set(pays.map((x) => x.check_id))];
    if (ids.length) {
      const [c, i] = await Promise.all([
        supabase.from("dining_checks").select(CHECK_FIELDS).in("id", ids),
        supabase.from("check_items").select(ITEM_FIELDS).in("check_id", ids),
      ]);
      setChecks((c.data ?? []) as Check[]);
      setItems((i.data ?? []) as CheckItem[]);
    } else {
      setChecks([]);
      setItems([]);
    }
  }, [session.id]);
  useEffect(() => {
    load();
  }, [load]);

  const byMethod = payMethods.map((m) => ({ m, amount: round2(payments.filter((p) => p.method === m).reduce((n, p) => n + Number(p.amount), 0)) })).filter((x) => x.amount);
  const sales = round2(payments.reduce((n, p) => n + Number(p.amount), 0));
  const tips = round2(payments.reduce((n, p) => n + Number(p.tip), 0));
  const cashIn = byMethod.find((x) => x.m === "cash")?.amount ?? 0;
  const cardIn = byMethod.find((x) => x.m === "card")?.amount ?? 0;
  const moved = round2(moves.reduce((n, x) => n + Number(x.amount), 0));
  // Cash tips are left in the drawer until shared out, so they count in the expected cash.
  const cashTips = round2(payments.filter((p) => p.method === "cash").reduce((n, p) => n + Number(p.tip), 0));
  const expected = round2(Number(session.opening_float) + cashIn + cashTips + moved);
  const covers = checks.reduce((n, c) => n + c.covers, 0);
  const voids = items.filter((i) => i.status === "void");
  const discounts = round2(checks.reduce((n, c) => n + Number(c.discount ?? 0), 0));
  const vat = (() => {
    const m = new Map<number, { base: number; vat: number; total: number }>();
    for (const c of checks)
      for (const v of vatBreakdown(
        items.filter((i) => i.check_id === c.id),
        Number(c.discount ?? 0),
      )) {
        const x = m.get(v.rate) ?? { base: 0, vat: 0, total: 0 };
        m.set(v.rate, { base: round2(x.base + v.base), vat: round2(x.vat + v.vat), total: round2(x.total + v.total) });
      }
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  })();

  async function addMove() {
    const a = parseAmount(move.amount);
    if (!(a > 0)) return setError(t(lang, "amountRequired"));
    if (!move.reason.trim()) return setError(t(lang, "reasonRequired"));
    const { error } = await supabase.from("till_movements").insert({ session_id: session.id, amount: move.out ? -round2(a) : round2(a), reason: move.reason.trim(), waiter_id: waiterId() });
    if (error) return setError(`${t(lang, "saveFailed")} ${error.message}`);
    setMove({ amount: "", reason: "", out: true });
    setError(null);
    load();
  }

  async function closeTill() {
    const cash = parseAmount(count.cash);
    const card = count.card.trim() ? parseAmount(count.card) : null;
    if (!(cash >= 0)) return setError(t(lang, "countCashFirst"));
    const { error } = await supabase
      .from("till_sessions")
      .update({ closed_at: new Date().toISOString(), counted_cash: round2(cash), counted_card: card === null ? null : round2(card), close_note: count.note.trim() })
      .eq("id", session.id);
    if (error) return setError(`${t(lang, "saveFailed")} ${error.message}`);
    onClosed();
  }

  const diff = closed && session.counted_cash !== null ? round2(Number(session.counted_cash) - expected) : null;
  const who = (id: string | null) => villas.team.find((p) => p.id === id)?.full_name ?? "";

  return (
    <article className="panel z-report">
      <h2>
        {onBack && (
          <button className="icon-btn no-print" onClick={onBack} aria-label={t(lang, "back")}>
            <Icon name="left" />
          </button>
        )}
        {closed ? t(lang, "zReport") : t(lang, "tillOpen")}
        <span className="pill">
          {new Date(session.opened_at).toLocaleString(loc, { dateStyle: "short", timeStyle: "short" })} · {who(session.opened_by)}
        </span>
        {closed && (
          <button className="small-btn push no-print" onClick={() => window.print()}>
            <Icon name="printer" size={16} /> {t(lang, "printBill")}
          </button>
        )}
      </h2>

      <div className="stats z-stats">
        <div className="stat">
          <span className="muted small">{t(lang, "sales")}</span>
          <strong>{eur(sales, loc)}</strong>
        </div>
        <div className="stat">
          <span className="muted small">{t(lang, "coversServed")}</span>
          <strong>{covers}</strong>
        </div>
        <div className="stat">
          <span className="muted small">{t(lang, "avgPerCover")}</span>
          <strong>{covers ? eur(round2(sales / covers), loc) : "—"}</strong>
        </div>
        <div className="stat">
          <span className="muted small">{t(lang, "tip")}</span>
          <strong>{eur(tips, loc)}</strong>
        </div>
      </div>

      <table className="vat-table">
        <tbody>
          {byMethod.map((x) => (
            <tr key={x.m}>
              <td>{t(lang, `pay_${x.m}` as Key)}</td>
              <td className="right">{eur(x.amount, loc)}</td>
            </tr>
          ))}
          <tr>
            <td>{t(lang, "discount")}</td>
            <td className="right">{eur(discounts, loc)}</td>
          </tr>
          <tr>
            <td>
              {t(lang, "voids")} ({voids.length})
            </td>
            <td className="right">{eur(round2(voids.reduce((n, i) => n + Number(i.unit_price) * i.qty, 0)), loc)}</td>
          </tr>
        </tbody>
      </table>
      <table className="vat-table">
        <thead>
          <tr>
            <th>{t(lang, "vat")}</th>
            <th>{t(lang, "base")}</th>
            <th>{t(lang, "vatAmount")}</th>
            <th>{t(lang, "total")}</th>
          </tr>
        </thead>
        <tbody>
          {vat.map(([rate, v]) => (
            <tr key={rate}>
              <td>{rate} %</td>
              <td>{eur(v.base, loc)}</td>
              <td>{eur(v.vat, loc)}</td>
              <td>{eur(v.total, loc)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="field-label">{t(lang, "cashDrawer")}</p>
      <table className="vat-table">
        <tbody>
          <tr>
            <td>{t(lang, "openingFloat")}</td>
            <td className="right">{eur(Number(session.opening_float), loc)}</td>
          </tr>
          <tr>
            <td>{t(lang, "pay_cash")} (+ {t(lang, "tip")})</td>
            <td className="right">{eur(round2(cashIn + cashTips), loc)}</td>
          </tr>
          {moves.map((x) => (
            <tr key={x.id}>
              <td>
                {x.reason} <small className="muted">· {who(x.created_by)}</small>
              </td>
              <td className="right">{eur(Number(x.amount), loc)}</td>
            </tr>
          ))}
          <tr className="strong">
            <td>{t(lang, "expectedCash")}</td>
            <td className="right">{eur(expected, loc)}</td>
          </tr>
          {closed && (
            <>
              <tr>
                <td>{t(lang, "countedCash")}</td>
                <td className="right">{eur(Number(session.counted_cash), loc)}</td>
              </tr>
              <tr className={diff ? "warn" : ""}>
                <td>{t(lang, "difference")}</td>
                <td className="right">{eur(diff ?? 0, loc)}</td>
              </tr>
              {session.counted_card !== null && (
                <tr className={round2(Number(session.counted_card) - cardIn) ? "warn" : ""}>
                  <td>{t(lang, "cardTerminal")}</td>
                  <td className="right">
                    {eur(Number(session.counted_card), loc)} / {eur(cardIn, loc)}
                  </td>
                </tr>
              )}
            </>
          )}
        </tbody>
      </table>
      {closed && session.close_note && <p className="muted small">{session.close_note}</p>}
      {closed && (
        <p className="muted small">
          {t(lang, "closedBy")} {who(session.closed_by)} · {new Date(session.closed_at!).toLocaleString(loc, { dateStyle: "short", timeStyle: "short" })}
        </p>
      )}

      {!closed && (
        <div className="no-print">
          <p className="field-label">{t(lang, "cashMovement")}</p>
          <div className="row-btns">
            <div className="segmented">
              <button className={move.out ? "on" : ""} onClick={() => setMove({ ...move, out: true })}>
                {t(lang, "cashOut")}
              </button>
              <button className={!move.out ? "on" : ""} onClick={() => setMove({ ...move, out: false })}>
                {t(lang, "cashIn")}
              </button>
            </div>
            <input inputMode="decimal" value={move.amount} onChange={(e) => setMove({ ...move, amount: e.target.value })} placeholder="0,00" aria-label={t(lang, "payAmount")} />
            <input value={move.reason} onChange={(e) => setMove({ ...move, reason: e.target.value })} placeholder={t(lang, "movementPlaceholder")} aria-label={t(lang, "reason")} />
            <button onClick={addMove}>{t(lang, "add")}</button>
          </div>

          {canClose ? (
            <>
              <p className="field-label">{t(lang, "cashUp")}</p>
              <div className="two">
                <label>
                  {t(lang, "countedCash")}
                  <input inputMode="decimal" value={count.cash} onChange={(e) => setCount({ ...count, cash: e.target.value })} />
                </label>
                <label>
                  {t(lang, "cardTerminalTotal")}
                  <input inputMode="decimal" value={count.card} onChange={(e) => setCount({ ...count, card: e.target.value })} />
                </label>
              </div>
              {count.cash.trim() && parseAmount(count.cash) >= 0 && (
                <p className={round2(parseAmount(count.cash) - expected) ? "warn" : "ok-text"}>
                  {t(lang, "difference")}: {eur(round2(parseAmount(count.cash) - expected), loc)}
                </p>
              )}
              <label>
                {t(lang, "note")}
                <input value={count.note} onChange={(e) => setCount({ ...count, note: e.target.value })} placeholder={t(lang, "cashUpNotePlaceholder")} />
              </label>
              <button className="primary" onClick={closeTill}>
                {t(lang, "closeTill")}
              </button>
            </>
          ) : (
            <p className="muted small">{t(lang, "managerClosesTill")}</p>
          )}
          {error && <p className="error small">{error}</p>}
        </div>
      )}
    </article>
  );
}
