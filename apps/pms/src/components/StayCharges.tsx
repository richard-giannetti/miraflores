import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { locale, t, type Lang } from "../lib/i18n";
import { eur } from "../lib/money";
import { withoutVat, type InvoiceLine } from "../lib/invoices";
import { round2, vatBreakdown } from "../lib/till";
import type { CheckItem } from "../lib/service";

// Restaurant and bar bills a hotel guest charged to their room (dining_payments with method 'room').
interface Charge {
  id: string;
  amount: number;
  tip: number;
  created_at: string;
  check: { name: string; discount: number; outlet: { name: string } | null; table: { label: string } | null; items: CheckItem[] } | null;
  sig: { signature: string } | null;
}

const FIELDS =
  "id, amount, tip, created_at, check:dining_checks(name, discount, outlet:outlets(name), table:dining_tables(label), items:check_items(unit_price, qty, status, vat_rate)), sig:room_charge_signatures(signature)";

async function loadCharges(reservationId: string) {
  const { data } = await supabase.from("dining_payments").select(FIELDS).eq("reservation_id", reservationId).eq("method", "room").order("created_at");
  return (data ?? []) as unknown as Charge[];
}

const day = (iso: string) => new Date(iso).toLocaleDateString("es-ES", { timeZone: "Europe/Madrid" });
const where = (c: Charge, lang: Lang = "es") => [c.check?.outlet?.name, c.check?.table ? `${t(lang, "table")} ${c.check.table.label}` : c.check?.name].filter(Boolean).join(", ");

// Invoice lines for the stay's room charges: each charge split by the VAT rates of the bill it paid (prices include
// VAT, so each share is turned into a base); tips go on their own line, not subject to VAT.
export async function roomChargeLines(reservationId: string): Promise<Omit<InvoiceLine, "sort">[]> {
  const lines: Omit<InvoiceLine, "sort">[] = [];
  for (const c of await loadCharges(reservationId)) {
    const items = (c.check?.items ?? []) as CheckItem[];
    const vat = vatBreakdown(items, Number(c.check?.discount ?? 0));
    const billTotal = vat.reduce((n, v) => n + v.total, 0);
    const label = `${t("es", "restaurantCharge")} ${day(c.created_at)} (${where(c)})`;
    let left = Number(c.amount);
    vat.forEach((v, i) => {
      // The last rate takes the rounding remainder, so the lines add up to exactly what was charged.
      const share = i === vat.length - 1 ? round2(left) : round2(billTotal ? (Number(c.amount) * v.total) / billTotal : 0);
      left -= share;
      if (share) lines.push({ description: `${label} · IVA ${v.rate}%`, quantity: 1, unit_price: withoutVat(share, v.rate), vat_rate: v.rate });
    });
    if (!vat.length && Number(c.amount)) lines.push({ description: label, quantity: 1, unit_price: withoutVat(Number(c.amount), 10), vat_rate: 10 });
    if (Number(c.tip)) lines.push({ description: `${t("es", "tipLine")} ${day(c.created_at)}`, quantity: 1, unit_price: Number(c.tip), vat_rate: 0 });
  }
  return lines;
}

// On the reservation: what the guest has charged to the room so far, with the signature they gave.
export function StayCharges({ lang, reservationId }: { lang: Lang; reservationId: string }) {
  const loc = locale[lang];
  const [list, setList] = useState<Charge[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    loadCharges(reservationId).then(setList);
  }, [reservationId]);
  if (!list?.length) return null;
  const total = round2(list.reduce((n, c) => n + Number(c.amount) + Number(c.tip), 0));
  return (
    <section className="checkin-box">
      <h3>
        {t(lang, "roomCharges")} · {eur(total, loc)}
      </h3>
      <p className="muted small">{t(lang, "roomChargesHint")}</p>
      <ul className="list">
        {list.map((c) => (
          <li key={c.id} className="item">
            <span className="item-main">
              <span>
                <strong>{where(c, lang)}</strong>
                <small>
                  {new Date(c.created_at).toLocaleString(loc, { dateStyle: "short", timeStyle: "short" })}
                  {Number(c.tip) > 0 && ` · ${t(lang, "tip")} ${eur(Number(c.tip), loc)}`}
                </small>
              </span>
            </span>
            <strong>{eur(Number(c.amount), loc)}</strong>
            {c.sig && (
              <button type="button" className="link small" onClick={() => setOpen(open === c.id ? null : c.id)}>
                {t(lang, "signature")}
              </button>
            )}
            {open === c.id && c.sig && <img className="sig-img" src={c.sig.signature} alt={t(lang, "signature")} />}
          </li>
        ))}
      </ul>
    </section>
  );
}
