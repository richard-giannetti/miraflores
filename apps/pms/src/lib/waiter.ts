import { useEffect, useState, useSyncExternalStore } from "react";
import { supabase } from "./supabase";
import { load, save } from "./cache";
import type { StaffMember } from "./types";

// Waiter PINs on a shared tablet (docs/pms/restaurant.md, R11). The tablet stays signed in with one restaurant
// login; each waiter unlocks it with their PIN, and their staff record is stamped on what they do (waiter_id).

export interface Waiter {
  id: string;
  full_name: string;
  department: string;
  has_pin: boolean;
}
interface Active {
  id: string;
  name: string;
}

// After this long without a touch the tablet locks again (never while offline: the PIN check needs the server).
export const IDLE_LOCK_MS = 2 * 60 * 1000;

let active: Active | null = load<Active>("waiter");
let names = new Map((load<Waiter[]>("waiters") ?? []).map((w) => [w.id, w.full_name]));
// A staff record's name, for "who opened this table".
export const waiterName = (id: string | null | undefined) => (id ? names.get(id) : undefined);
let shared: boolean = load<boolean>("sharedTablet") ?? false;
const subs = new Set<() => void>();
const notify = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};

export function setWaiter(w: Active | null) {
  active = w;
  save("waiter", w);
  notify();
}
export function setSharedTablet(on: boolean) {
  shared = on;
  save("sharedTablet", on);
  if (!on) setWaiter(null);
  else notify();
}
export const useActiveWaiter = () => useSyncExternalStore(subscribe, () => active);
export const useSharedTablet = () => useSyncExternalStore(subscribe, () => shared);

// The signed-in person's own staff record, set by the restaurant screen.
let self: StaffMember | null = null;
export const setSelf = (me: StaffMember | null) => {
  self = me;
};

// The staff record to stamp: the waiter who unlocked a shared tablet, or the signed-in person on their own device.
export function waiterId() {
  if (shared) return active?.id ?? null;
  return self && (self.department === "restaurant" || self.department === "management") ? self.id : null;
}

// Restaurant and management staff, and whether each has a PIN.
export function useWaiters() {
  const [list, setList] = useState<Waiter[]>(() => load<Waiter[]>("waiters") ?? []);
  const refresh = async () => {
    const { data } = await supabase.rpc("pin_waiters");
    if (data) {
      setList(data as Waiter[]);
      save("waiters", data);
      names = new Map((data as Waiter[]).map((w) => [w.id, w.full_name]));
    }
  };
  useEffect(() => {
    refresh();
  }, []);
  return { list, refresh };
}

// Locks a shared tablet after a while without a touch.
export function useIdleLock(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let timer: number | undefined;
    const arm = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (navigator.onLine) setWaiter(null);
        else arm();
      }, IDLE_LOCK_MS);
    };
    const events = ["pointerdown", "keydown"] as const;
    events.forEach((e) => window.addEventListener(e, arm, { passive: true }));
    arm();
    return () => {
      clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, arm));
    };
  }, [enabled]);
}
