import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import { load, save } from "./cache";
import type { Course } from "./restaurant";

// Restaurant service (docs/pms/restaurant.md, R2–R3): checks, their items, and an outbox so an order taken while
// the Wi-Fi is down is kept on the tablet and sent when the connection returns.

export type CheckStatus = "open" | "paid" | "cancelled";
export type ItemStatus = "new" | "held" | "sent" | "ready" | "served" | "void";

export interface Check {
  id: string;
  outlet_id: string;
  table_id: string | null;
  name: string;
  covers: number;
  allergies: Record<string, string[]>;
  status: CheckStatus;
  opened_by: string | null;
  opened_at: string;
  note: string;
  discount: number;
  discount_reason: string | null;
  waiter_id?: string | null;
  // The hotel stay this table belongs to (an in-house guest), if any.
  reservation_id?: string | null;
}

export interface CheckItem {
  id: string;
  check_id: string;
  outlet_id: string;
  station_id: string | null;
  menu_item_id: string | null;
  name: string;
  unit_price: number;
  vat_rate: number;
  qty: number;
  seat: number | null;
  course: Course;
  note: string;
  alert: string[];
  status: ItemStatus;
  created_by: string | null;
  created_at: string;
  sent_at: string | null;
  ready_at: string | null;
  void_reason: string | null;
  waiter_id?: string | null;
  void_waiter_id?: string | null;
  // Only on this device: still waiting in the outbox.
  pending?: boolean;
}

export const CHECK_FIELDS = "id, outlet_id, table_id, name, covers, allergies, status, opened_by, opened_at, note, discount, discount_reason, waiter_id, reservation_id";
export const ITEM_FIELDS =
  "id, check_id, outlet_id, station_id, menu_item_id, name, unit_price, vat_rate, qty, seat, course, note, alert, status, created_by, created_at, sent_at, ready_at, void_reason, waiter_id, void_waiter_id";

export const num = (v: unknown) => Number(v ?? 0);
export const lineTotal = (i: Pick<CheckItem, "unit_price" | "qty" | "status">) => (i.status === "void" ? 0 : num(i.unit_price) * i.qty);
export const minutesSince = (iso: string | null, now = Date.now()) => (iso ? Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000)) : 0);

// ---- Outbox ----------------------------------------------------------------------------------------------

type Op =
  | { kind: "check"; row: Partial<Check> & { id: string } }
  | { kind: "items"; rows: Partial<CheckItem>[] }
  | { kind: "update"; table: "check_items" | "dining_checks"; ids: string[]; patch: Record<string, unknown> }
  | { kind: "delete"; id: string };

const KEY = "outbox";
const listeners = new Set<() => void>();
const readBox = (): Op[] => load<Op[]>(KEY) ?? [];
const writeBox = (ops: Op[]) => {
  save(KEY, ops);
  listeners.forEach((f) => f());
};

const isNetwork = (e: { message?: string } | null) => !navigator.onLine || /fetch|network|load failed/i.test(e?.message ?? "");

async function exec(op: Op): Promise<{ message: string } | null> {
  if (op.kind === "check") return (await supabase.from("dining_checks").upsert(op.row, { onConflict: "id", ignoreDuplicates: true })).error;
  if (op.kind === "items") return (await supabase.from("check_items").upsert(op.rows, { onConflict: "id", ignoreDuplicates: true })).error;
  if (op.kind === "update") return (await supabase.from(op.table).update(op.patch).in("id", op.ids)).error;
  return (await supabase.from("check_items").delete().eq("id", op.id)).error;
}

let flushing = false;
// Sends what's waiting, in order; stops at the first network error so nothing is sent out of order.
export async function flush() {
  if (flushing) return;
  flushing = true;
  try {
    let ops = readBox();
    while (ops.length) {
      const err = await exec(ops[0]);
      if (err && isNetwork(err)) break;
      if (err) console.warn("Outbox: dropped an operation the server refused", err.message, ops[0]);
      ops = readBox().slice(1);
      writeBox(ops);
    }
  } finally {
    flushing = false;
  }
}

// Runs an operation now, or keeps it for later if the tablet is offline. Returns an error the server gave, if any.
export async function run(op: Op): Promise<string | null> {
  if (readBox().length) {
    // Keep the order: anything new waits behind what's already queued.
    writeBox([...readBox(), op]);
    flush();
    return null;
  }
  const err = await exec(op);
  if (!err) return null;
  if (isNetwork(err)) {
    writeBox([...readBox(), op]);
    return null;
  }
  return err.message;
}

// What's queued, for showing "not sent yet" and for drawing orders taken offline.
export function useOutbox() {
  const [ops, setOps] = useState<Op[]>(readBox);
  useEffect(() => {
    const f = () => setOps(readBox());
    listeners.add(f);
    const online = () => flush();
    window.addEventListener("online", online);
    // While something is waiting, retry now and then (local timer; no server polling when the box is empty).
    const timer = window.setInterval(() => {
      if (readBox().length) flush();
    }, 15_000);
    flush();
    return () => {
      listeners.delete(f);
      window.removeEventListener("online", online);
      clearInterval(timer);
    };
  }, []);
  const pendingChecks = ops.flatMap((o) => (o.kind === "check" ? [o.row as Check] : []));
  const pendingItems = ops.flatMap((o) => (o.kind === "items" ? (o.rows as CheckItem[]).map((r) => ({ ...r, pending: true })) : []));
  const pendingIds = new Set(ops.flatMap((o) => (o.kind === "update" ? o.ids : o.kind === "delete" ? [o.id] : [])));
  return { count: ops.length, pendingChecks, pendingItems, pendingIds };
}

// ---- Live service data for one outlet ------------------------------------------------------------------

// Open checks and their items, kept current through one Realtime channel filtered to this outlet.
export function useService(outletId: string | null) {
  const [checks, setChecks] = useState<Check[]>(() => (outletId ? (load<Check[]>(`checks:${outletId}`) ?? []) : []));
  const [items, setItems] = useState<CheckItem[]>(() => (outletId ? (load<CheckItem[]>(`items:${outletId}`) ?? []) : []));

  const refresh = useCallback(async () => {
    if (!outletId) return;
    const c = await supabase.from("dining_checks").select(CHECK_FIELDS).eq("outlet_id", outletId).eq("status", "open").order("opened_at");
    if (c.error) return;
    const list = c.data as Check[];
    const i = list.length
      ? await supabase.from("check_items").select(ITEM_FIELDS).in("check_id", list.map((x) => x.id)).order("created_at")
      : { data: [], error: null };
    if (i.error) return;
    setChecks(list);
    setItems(i.data as CheckItem[]);
    save(`checks:${outletId}`, list);
    save(`items:${outletId}`, i.data);
  }, [outletId]);

  useEffect(() => {
    if (!outletId) return;
    refresh();
    let t: number | undefined;
    // Bursts of changes (a whole order sent at once) cause one reload, not one per item.
    const soon = () => {
      clearTimeout(t);
      t = window.setTimeout(refresh, 250);
    };
    const channel = supabase
      .channel(`service:${outletId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "dining_checks", filter: `outlet_id=eq.${outletId}` }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "check_items", filter: `outlet_id=eq.${outletId}` }, soon)
      .subscribe();
    return () => {
      clearTimeout(t);
      supabase.removeChannel(channel);
    };
  }, [outletId, refresh]);

  return { checks, items, setItems, setChecks, refresh };
}

// Re-renders every 30 s, for "12 min" timers.
export function useTick(ms = 30_000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}
