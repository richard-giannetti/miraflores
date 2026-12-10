import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import type { DiningTable, Outlet } from "./restaurant";

// Table bookings (docs/pms/restaurant.md, R8).

export type BookingStatus = "booked" | "waiting" | "seated" | "cancelled" | "no_show";
export type BookingSource = "phone" | "walk_in" | "hotel" | "email" | "website";
export const bookingSources: BookingSource[] = ["phone", "walk_in", "hotel", "email"];
export type Service = "lunch" | "dinner";

export interface Booking {
  id: string;
  outlet_id: string;
  day: string;
  at: string | null;
  covers: number;
  name: string;
  phone: string;
  email: string;
  notes: string;
  source: BookingSource;
  status: BookingStatus;
  table_id: string | null;
  check_id: string | null;
  reservation_id: string | null;
  created_at: string;
  seated_at: string | null;
}
export const BOOKING_FIELDS = "id, outlet_id, day, at, covers, name, phone, email, notes, source, status, table_id, check_id, reservation_id, created_at, seated_at";

// "13:00:00" → minutes after midnight, and back.
export const toMin = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + (m || 0);
};
export const toTime = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export const hhmm = (t: string | null) => (t ? t.slice(0, 5) : "");

export function serviceRange(o: Outlet, s: Service) {
  return s === "lunch" ? [toMin(o.lunch_from), toMin(o.lunch_to)] : [toMin(o.dinner_from), toMin(o.dinner_to)];
}
export function slots(o: Outlet, s: Service) {
  const [from, to] = serviceRange(o, s);
  const out: string[] = [];
  for (let m = from; m <= to; m += o.slot_minutes) out.push(toTime(m));
  return out;
}
// Lunch until halfway between the end of lunch and the start of dinner.
export const serviceOf = (o: Outlet, at: string): Service => (toMin(at) < (toMin(o.lunch_to) + toMin(o.dinner_from)) / 2 ? "lunch" : "dinner");
export const holdFor = (o: Outlet, covers: number) => (covers > 4 ? o.hold_minutes_large : o.hold_minutes);

const active = (b: Booking) => b.status === "booked" || b.status === "seated";

// Covers arriving in each slot (the kitchen's load), not counting one booking (when editing it).
export function coversAt(list: Booking[], o: Outlet, at: string, except?: string) {
  const start = toMin(at);
  return list
    .filter((b) => b.id !== except && active(b) && b.at)
    .filter((b) => {
      const m = toMin(b.at!);
      return m >= start && m < start + o.slot_minutes;
    })
    .reduce((n, b) => n + b.covers, 0);
}

// Tables already held around that time by other bookings.
export function heldTables(list: Booking[], o: Outlet, at: string, covers: number, except?: string) {
  const start = toMin(at);
  const end = start + holdFor(o, covers);
  return new Set(
    list
      .filter((b) => b.id !== except && b.status === "booked" && b.at && b.table_id)
      .filter((b) => {
        const s = toMin(b.at!);
        return s < end && start < s + holdFor(o, b.covers);
      })
      .map((b) => b.table_id!),
  );
}

// The smallest free table that seats the party.
export function suggestTable(tables: DiningTable[], list: Booking[], o: Outlet, at: string, covers: number, except?: string) {
  const held = heldTables(list, o, at, covers, except);
  return [...tables].filter((t) => t.seats >= covers && !held.has(t.id)).sort((a, b) => a.seats - b.seats)[0] ?? null;
}

// One day's bookings for an outlet. `live` subscribes to changes (the bookings screen); the floor just loads once.
export function useBookings(outletId: string | null, day: string, live: boolean) {
  const [list, setList] = useState<Booking[]>([]);
  const refresh = useCallback(async () => {
    if (!outletId) return;
    const { data } = await supabase.from("dining_bookings").select(BOOKING_FIELDS).eq("outlet_id", outletId).eq("day", day).order("at", { nullsFirst: false }).order("created_at");
    if (data) setList(data as Booking[]);
  }, [outletId, day]);
  useEffect(() => {
    refresh();
    if (!live || !outletId) return;
    let t: number | undefined;
    const channel = supabase
      .channel(`bookings:${outletId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "dining_bookings", filter: `outlet_id=eq.${outletId}` }, () => {
        clearTimeout(t);
        t = window.setTimeout(refresh, 250);
      })
      .subscribe();
    return () => {
      clearTimeout(t);
      supabase.removeChannel(channel);
    };
  }, [outletId, live, refresh]);
  return { list, setList, refresh };
}

// Today's date in the hotel's time zone (YYYY-MM-DD).
export const todayISO = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
export const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const nowMin = () => toMin(new Date().toLocaleTimeString("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit" }));
