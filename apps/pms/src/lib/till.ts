import type { CheckItem } from "./service";

// Bills and tills (docs/pms/restaurant.md, R5–R6).

// "board": a meal included in the stay's board plan (half or full board, breakfast).
export type PayMethod = "cash" | "card" | "bizum" | "room" | "board" | "house";
export const payMethods: PayMethod[] = ["cash", "card", "bizum", "room", "board", "house"];

export interface Payment {
  id: string;
  check_id: string;
  session_id: string;
  method: PayMethod;
  amount: number;
  tip: number;
  reservation_id: string | null;
  created_by: string | null;
  created_at: string;
  waiter_id: string | null;
}
export interface TillSession {
  id: string;
  outlet_id: string;
  opened_by: string | null;
  opened_at: string;
  opening_float: number;
  closed_by: string | null;
  closed_at: string | null;
  counted_cash: number | null;
  counted_card: number | null;
  close_note: string;
}
export interface Movement {
  id: string;
  session_id: string;
  amount: number;
  reason: string;
  created_by: string | null;
  created_at: string;
}

export const PAYMENT_FIELDS = "id, check_id, session_id, method, amount, tip, reservation_id, created_by, created_at, waiter_id";
export const SESSION_FIELDS = "id, outlet_id, opened_by, opened_at, opening_float, closed_by, closed_at, counted_cash, counted_card, close_note";
export const MOVEMENT_FIELDS = "id, session_id, amount, reason, created_by, created_at";

export const round2 = (n: number) => Math.round(n * 100) / 100;
export const parseAmount = (s: string) => Number(s.replace(",", ".").trim());
const live = (items: CheckItem[]) => items.filter((i) => i.status !== "void");
export const gross = (items: CheckItem[]) => round2(live(items).reduce((n, i) => n + Number(i.unit_price) * i.qty, 0));
export const billTotal = (items: CheckItem[], discount: number) => round2(Math.max(0, gross(items) - discount));

// VAT by rate. Prices include VAT; a discount is shared across rates in proportion to what was sold at each.
export function vatBreakdown(items: CheckItem[], discount: number) {
  const g = gross(items);
  const share = g > 0 ? Math.min(1, discount / g) : 0;
  const byRate = new Map<number, number>();
  for (const i of live(items)) byRate.set(Number(i.vat_rate), (byRate.get(Number(i.vat_rate)) ?? 0) + Number(i.unit_price) * i.qty);
  return [...byRate.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([rate, amount]) => {
      const total = round2(amount * (1 - share));
      const base = round2(total / (1 + rate / 100));
      return { rate, base, vat: round2(total - base), total };
    });
}

// Each seat's share; dishes for the whole table are split evenly across the covers.
export function bySeat(items: CheckItem[], covers: number, discount: number) {
  const n = Math.max(1, covers);
  const g = gross(items);
  const share = g > 0 ? Math.min(1, discount / g) : 0;
  const out = Array.from({ length: n }, (_, i) => ({ seat: i + 1, amount: 0 }));
  for (const i of live(items)) {
    const v = Number(i.unit_price) * i.qty * (1 - share);
    if (i.seat && i.seat <= n) out[i.seat - 1].amount += v;
    else out.forEach((s) => (s.amount += v / n));
  }
  return out.map((s) => ({ ...s, amount: round2(s.amount) }));
}
