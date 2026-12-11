import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { locale, t, type Key, type Lang } from "../lib/i18n";
import { eur } from "../lib/money";
import type { Villas } from "../lib/villas";
import type { Outlet, Restaurant } from "../lib/restaurant";
import type { Check, CheckItem } from "../lib/service";
import { billTotal, bySeat, parseAmount, PAYMENT_FIELDS, payMethods, round2, vatBreakdown, type PayMethod, type Payment } from "../lib/till";
import { Icon } from "./Icon";
import { waiterId } from "../lib/waiter";

interface Guest {
  id: string;
  unit_id: string;
  guest: { first_name: string; last_name: string } | null;
}

// The bill (R5): what's owed with VAT by rate, discounts by the manager, split helpers, and payments by method
// until it's covered. Payments need a connection: they go straight to the till.
export function Bill({
  lang,
  villas,
  r,
  outlet,
  check,
  items,
  canDiscount,
  onBack,
  onClosed,
}: {
  lang: Lang;
  villas: Villas;
  r: Restaurant;
  outlet: Outlet;
  check: Check;
  items: CheckItem[];
  canDiscount: boolean;
  onBack: () => void;
  onClosed: () => void;
}) {
  const loc = locale[lang];
  const [payments, setPayments] = useState<Payment[]>([]);
  // The till session is set by the database (the outlet's open one).
  const [discount, setDiscount] = useState(Number(check.discount ?? 0));
  const [discountReason, setDiscountReason] = useState(check.discount_reason ?? "");
  const [method, setMethod] = useState<PayMethod>("card");
  const [amount, setAmount] = useState("");
  const [tip, setTip] = useState("");
  const [given, setGiven] = useState("");
  const [guestId, setGuestId] = useState("");
  const [guests, setGuests] = useState<Guest[]>([]);
  const [split, setSplit] = useState<"none" | "equal" | "seat">("none");
  const [ways, setWays] = useState(Math.max(2, check.covers));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [discounting, setDiscounting] = useState(false);
  const table = r.tables.find((x) => x.id === check.table_id);

  const total = billTotal(items, discount);
  const paid = round2(payments.reduce((n, p) => n + Number(p.amount), 0));
  const due = round2(Math.max(0, total - paid));
  const vat = vatBreakdown(items, discount);
  const lines = useMemo(() => {
    const m = new Map<string, { name: string; qty: number; amount: number }>();
    for (const i of items) {
      if (i.status === "void") continue;
      const k = `${i.name}|${i.unit_price}`;
      const x = m.get(k) ?? { name: i.name, qty: 0, amount: 0 };
      x.qty += i.qty;
      x.amount += Number(i.unit_price) * i.qty;
      m.set(k, x);
    }
    return [...m.values()];
  }, [items]);
  const unsent = items.some((i) => i.status === "new" || i.status === "held");

  useEffect(() => {
    supabase
      .from("dining_payments")
      .select(PAYMENT_FIELDS)
      .eq("check_id", check.id)
      .order("created_at")
      .then(({ data }) => data && setPayments(data as Payment[]));
    // In-house guests of this hotel, for charging to the room.
    const units = villas.units.filter((u) => u.property_id === outlet.property_id).map((u) => u.id);
    if (units.length)
      supabase
        .from("reservations")
        .select("id, unit_id, guest:guests(first_name, last_name)")
        .eq("status", "checked_in")
        .in("unit_id", units)
        .then(({ data }) => data && setGuests(data as unknown as Guest[]));
  }, [check.id, outlet.property_id, villas.units]);

  useEffect(() => {
    setAmount(due ? String(due).replace(".", loc.startsWith("en") ? "." : ",") : "");
  }, [due, loc]);

  async function pay() {
    setError(null);
    const a = parseAmount(amount);
    const tp = tip.trim() ? parseAmount(tip) : 0;
    if (!(a > 0)) return setError(t(lang, "amountRequired"));
    if (!(tp >= 0)) return setError(t(lang, "amountRequired"));
    if (method === "room" && !guestId) return setError(t(lang, "pickGuest"));
    setBusy(true);
    const { data, error } = await supabase
      .from("dining_payments")
      .insert({ check_id: check.id, method, amount: round2(a), tip: round2(tp), reservation_id: method === "room" ? guestId : null, waiter_id: waiterId() })
      .select(PAYMENT_FIELDS)
      .single();
    setBusy(false);
    if (error) return setError(error.message.includes("open the till") ? t(lang, "tillClosedFirst") : `${t(lang, "saveFailed")} ${error.message}`);
    setPayments((l) => [...l, data as Payment]);
    setTip("");
    setGiven("");
  }

  async function close() {
    setBusy(true);
    const { error } = await supabase.from("dining_checks").update({ status: "paid" }).eq("id", check.id);
    setBusy(false);
    if (error) return setError(`${t(lang, "saveFailed")} ${error.message}`);
    onClosed();
  }

  // The guest hands over cash for the amount and the tip together.
  const change = method === "cash" && given.trim() ? round2(parseAmount(given) - parseAmount(amount || "0") - (tip.trim() ? parseAmount(tip) || 0 : 0)) : null;
  const guestName = (g: Guest) => `${villas.unitName(g.unit_id)} · ${g.guest ? `${g.guest.first_name} ${g.guest.last_name}` : ""}`;

  return (
    <section className="pad bill">
      <div className="pad-head no-print">
        <button className="icon-btn" onClick={onBack} aria-label={t(lang, "back")}>
          <Icon name="left" />
        </button>
        <h2 className="title">
          {t(lang, "bill")} · {table ? `${t(lang, "table")} ${table.label}` : check.name}
        </h2>
        <span className="spacer" />
        <button className="small-btn" onClick={() => window.print()}>
          <Icon name="printer" size={16} /> {t(lang, "printBill")}
        </button>
      </div>

      <div className="pad-body">
        {/* The part that prints: a pre-bill, not an invoice. */}
        <article className="ticket print-bill">
          <p className="print-only">
            <strong>{outlet.name}</strong>
            <br />
            {table ? `${t(lang, "table")} ${table.label}` : check.name} · {new Date().toLocaleString(loc, { dateStyle: "short", timeStyle: "short" })}
          </p>
          <ul className="list">
            {lines.map((l) => (
              <li key={`${l.name}${l.amount}`} className="item bill-line">
                <span>
                  {l.qty} × {l.name}
                </span>
                <span className="ticket-price">{eur(l.amount, loc)}</span>
              </li>
            ))}
          </ul>
          {discount > 0 && (
            <div className="bill-row">
              <span>
                {t(lang, "discount")}
                {discountReason ? ` · ${discountReason}` : ""}
              </span>
              <span>−{eur(discount, loc)}</span>
            </div>
          )}
          <div className="ticket-foot">
            <span>{t(lang, "total")}</span>
            <strong>{eur(total, loc)}</strong>
          </div>
          <table className="vat-table">
            <thead>
              <tr>
                <th>{t(lang, "vat")}</th>
                <th>{t(lang, "base")}</th>
                <th>{t(lang, "vatAmount")}</th>
              </tr>
            </thead>
            <tbody>
              {vat.map((v) => (
                <tr key={v.rate}>
                  <td>{v.rate} %</td>
                  <td>{eur(v.base, loc)}</td>
                  <td>{eur(v.vat, loc)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small print-only">{t(lang, "notAnInvoice")}</p>
          {canDiscount && (
            <button className="link no-print" onClick={() => setDiscounting(true)}>
              {t(lang, "discountOrInvite")}
            </button>
          )}
        </article>

        <aside className="ticket no-print">
          <div className="segmented">
            {(["none", "equal", "seat"] as const).map((s) => (
              <button key={s} className={split === s ? "on" : ""} onClick={() => setSplit(s)}>
                {t(lang, `split_${s}` as Key)}
              </button>
            ))}
          </div>
          {split === "equal" && (
            <div className="split-box">
              <div className="stepper">
                <button onClick={() => setWays(Math.max(2, ways - 1))}>−</button>
                <strong>{ways}</strong>
                <button onClick={() => setWays(Math.min(50, ways + 1))}>+</button>
              </div>
              <button className="small-btn" onClick={() => setAmount(String(round2(total / ways)))}>
                {t(lang, "eachPays")} {eur(round2(total / ways), loc)}
              </button>
            </div>
          )}
          {split === "seat" && (
            <div className="split-box seats">
              {bySeat(items, check.covers, discount).map((s) => (
                <button key={s.seat} className="small-btn" onClick={() => setAmount(String(s.amount))}>
                  {t(lang, "seat")} {s.seat}: {eur(s.amount, loc)}
                </button>
              ))}
            </div>
          )}

          {payments.length > 0 && (
            <ul className="list">
              {payments.map((p) => (
                <li key={p.id} className="item bill-line">
                  <span>
                    {t(lang, `pay_${p.method}` as Key)}
                    {Number(p.tip) > 0 && <small> · {t(lang, "tip")} {eur(Number(p.tip), loc)}</small>}
                  </span>
                  <span className="ticket-price">{eur(Number(p.amount), loc)}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="ticket-foot">
            <span>{t(lang, "due")}</span>
            <strong>{eur(due, loc)}</strong>
          </div>

          {unsent && <p className="banner">{t(lang, "unsentBeforeBill")}</p>}
          {due > 0 ? (
            <>
              <div className="pay-methods">
                {payMethods.map((m) => (
                  <button key={m} className={method === m ? "on" : ""} onClick={() => setMethod(m)} disabled={m === "room" && !guests.length}>
                    {t(lang, `pay_${m}` as Key)}
                  </button>
                ))}
              </div>
              {method === "room" && (
                <label>
                  {t(lang, "inHouseGuest")}
                  <select value={guestId} onChange={(e) => setGuestId(e.target.value)}>
                    <option value="">—</option>
                    {guests.map((g) => (
                      <option key={g.id} value={g.id}>
                        {guestName(g)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="two">
                <label>
                  {t(lang, "payAmount")}
                  <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
                </label>
                <label>
                  {t(lang, "tip")}
                  <input inputMode="decimal" value={tip} onChange={(e) => setTip(e.target.value)} placeholder="0" />
                </label>
              </div>
              {method === "cash" && (
                <label>
                  {t(lang, "cashGiven")}
                  <input inputMode="decimal" value={given} onChange={(e) => setGiven(e.target.value)} />
                  {change !== null && change >= 0 && (
                    <span className="ok-text">
                      {t(lang, "change")}: {eur(change, loc)}
                    </span>
                  )}
                </label>
              )}
              <button className="primary big" disabled={busy || unsent} onClick={pay}>
                {t(lang, "takePayment")}
              </button>
            </>
          ) : (
            <button className="primary big" disabled={busy || unsent} onClick={close}>
              <Icon name="check" size={18} /> {t(lang, "closeBill")}
            </button>
          )}
          {error && <p className="error small">{error}</p>}
        </aside>
      </div>

      {discounting && (
        <DiscountDialog
          lang={lang}
          gross={billTotal(items, 0)}
          current={discount}
          reason={discountReason}
          onClose={() => setDiscounting(false)}
          onSave={async (value, reason) => {
            const { error } = await supabase.from("dining_checks").update({ discount: value, discount_reason: value ? reason : null }).eq("id", check.id);
            if (error) return error.message;
            setDiscount(value);
            setDiscountReason(value ? reason : "");
            return null;
          }}
        />
      )}
    </section>
  );
}

// An amount or a percentage off, or the whole bill on the house; always with a reason.
function DiscountDialog({ lang, gross, current, reason: r0, onClose, onSave }: { lang: Lang; gross: number; current: number; reason: string; onClose: () => void; onSave: (v: number, reason: string) => Promise<string | null> }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<"amount" | "percent" | "invite">("percent");
  const [value, setValue] = useState(current ? String(current) : "");
  const [reason, setReason] = useState(r0);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const amount = mode === "invite" ? gross : mode === "percent" ? round2((gross * (parseAmount(value || "0") || 0)) / 100) : round2(parseAmount(value || "0") || 0);
  return (
    <dialog ref={ref} className="dialog" onClose={onClose} onCancel={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (amount < 0 || amount > gross) return setError(t(lang, "amountRequired"));
          if (amount > 0 && !reason.trim()) return setError(t(lang, "reasonRequired"));
          const err = await onSave(amount, reason.trim());
          if (err) return setError(err);
          ref.current?.close();
        }}
      >
        <h2>{t(lang, "discountOrInvite")}</h2>
        <div className="segmented">
          {(["percent", "amount", "invite"] as const).map((m) => (
            <button type="button" key={m} className={mode === m ? "on" : ""} onClick={() => setMode(m)}>
              {t(lang, `disc_${m}` as Key)}
            </button>
          ))}
        </div>
        {mode !== "invite" && (
          <label>
            {mode === "percent" ? "%" : "€"}
            <input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
          </label>
        )}
        <label>
          {t(lang, "reason")}
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t(lang, "discountReasonPlaceholder")} />
        </label>
        <p className="muted small">
          {t(lang, "discount")}: {amount.toFixed(2)} €
        </p>
        {error && <p className="error small">{error}</p>}
        <div className="actions">
          {current > 0 && (
            <button
              type="button"
              className="danger"
              onClick={async () => {
                const err = await onSave(0, "");
                if (err) return setError(err);
                ref.current?.close();
              }}
            >
              {t(lang, "removeDiscount")}
            </button>
          )}
          <span className="spacer" />
          <button type="button" onClick={() => ref.current?.close()}>{t(lang, "close")}</button>
          <button className="primary">{t(lang, "save")}</button>
        </div>
      </form>
    </dialog>
  );
}
