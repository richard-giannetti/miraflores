// Who can see and do what in the PMS: the one place that decides it. The menu (App.tsx) and the access overview in
// Team (components/Access.tsx) both read it, so what the overview says is what people actually get.
// The database enforces the same rules with row-level security; this mirrors them for the screens.
import type { Department, Role } from "./types";
import { departmentTabs } from "./staff";

export type Tab = "today" | "restaurant" | "calendar" | "cleaning" | "maintenance" | "guests" | "invoices" | "money" | "rates" | "staff" | "me" | "settings" | "more";
export const tabs: Tab[] = ["today", "restaurant", "calendar", "cleaning", "maintenance", "guests", "invoices", "money", "rates", "staff", "me", "settings", "more"];
// Screens only owners and managers see.
export const managerTabs: Tab[] = ["guests", "invoices", "money", "rates", "staff", "settings"];
// A staff login with no team record (so no department) sees these.
const noRecordTabs: Tab[] = ["today", "cleaning", "maintenance"];

// The menu's hierarchy: Today on top, then these groups, then Settings.
export type Group = "bookings" | "operations" | "finance" | "people";
export const menuGroups: { id: Group; tabs: Tab[] }[] = [
  { id: "bookings", tabs: ["calendar", "guests", "rates"] },
  { id: "operations", tabs: ["cleaning", "maintenance", "restaurant"] },
  { id: "finance", tabs: ["money", "invoices"] },
  { id: "people", tabs: ["staff", "me"] },
];

export interface Who {
  role: Role;
  // The team record's department; null when the login has no team record.
  department: Department | null;
}

// Whether a login may open a screen. `restaurant` also needs the hotel to have a restaurant set up, and `me`
// (clocking in) a team record; `opts` says whether those exist (the overview assumes they do).
export function canOpen(who: Who, x: Tab, opts: { hasOutlets: boolean; hasRecord: boolean } = { hasOutlets: true, hasRecord: true }) {
  if (x === "restaurant" && !opts.hasOutlets) return false;
  if (x === "me") return opts.hasRecord;
  if (x === "more") return true;
  if (who.role === "owner" || who.role === "manager") return true;
  if (managerTabs.includes(x)) return false;
  return (who.department ? (departmentTabs[who.department] as Tab[]) : noRecordTabs).includes(x);
}

// How much someone can do on a screen they can open.
//   full: everything on it · limited: part of it (see accessNote) · view: look only.
export type Level = "full" | "limited" | "view" | "none";
export function levelOn(who: Who, x: Tab): Level {
  if (!canOpen(who, x)) return "none";
  if (who.role === "owner") return "full";
  // Managers: everything, except the owner-only parts of Settings.
  if (who.role === "manager") return x === "settings" ? "limited" : "full";
  if (x === "calendar") return "view";
  if (x === "today" || x === "cleaning" || x === "maintenance") return "limited";
  return "full";
}

// The reason behind a "limited" or "view" level, as an i18n key (accessNote_<role or staff>_<screen>).
export function accessNote(who: Who, x: Tab): string | null {
  const l = levelOn(who, x);
  if (l !== "limited" && l !== "view") return null;
  return `accessNote_${who.role === "manager" ? "manager" : "staff"}_${x}`;
}

// What only an owner can do (i18n keys ownerOnly_<item>).
export const ownerOnly = ["logins", "properties", "company", "airbnbLinks"] as const;

// The screens of the overview, in menu order.
export const overviewTabs: Tab[] = ["today", ...menuGroups.flatMap((g) => g.tabs), "settings"];
