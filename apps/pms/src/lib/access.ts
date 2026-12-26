// Who can see and do what in the PMS: the one place that decides it. The menu (App.tsx) and the access overview in
// Team (components/Access.tsx) both read it, so what the overview says is what people actually get.
// The database enforces the same rules with row-level security; this mirrors them for the screens.
import { useCallback, useEffect, useState } from "react";
import type { Department, Role } from "./types";
import { departmentTabs } from "./staff";
import { supabase } from "./supabase";
import { load, save } from "./cache";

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

// Each staff department's screens: stored in public.department_access (an owner changes them in Team → App
// access); the code's defaults until it has loaded, offline from the last copy.
export type DeptRules = Record<Department, Tab[]>;
export const defaultRules = departmentTabs as DeptRules;
// The screens an owner may switch per department; the rest is fixed (Today is everyone's home, the restaurant
// follows its own database rules, manager screens need the Manager role, My time needs a team record).
export const switchable: Tab[] = ["calendar", "cleaning", "maintenance"];
export function useDeptRules() {
  const [rules, setRules] = useState<DeptRules>(() => load<DeptRules>("deptRules") ?? defaultRules);
  const reload = useCallback(async () => {
    const { data } = await supabase.from("department_access").select("department, tabs");
    if (!data?.length) return;
    const next = { ...defaultRules };
    for (const r of data) next[r.department as Department] = r.tabs as Tab[];
    save("deptRules", next);
    setRules(next);
  }, []);
  useEffect(() => {
    reload();
  }, [reload]);
  return { rules, setRules, reload };
}

// Whether a login may open a screen. `restaurant` also needs the hotel to have a restaurant set up, and `me`
// (clocking in) a team record; `opts` says whether those exist (the overview assumes they do).
export function canOpen(who: Who, x: Tab, rules: DeptRules = defaultRules, opts: { hasOutlets: boolean; hasRecord: boolean } = { hasOutlets: true, hasRecord: true }) {
  if (x === "restaurant" && !opts.hasOutlets) return false;
  if (x === "me") return opts.hasRecord;
  if (x === "more") return true;
  if (who.role === "owner" || who.role === "manager") return true;
  if (managerTabs.includes(x)) return false;
  return (who.department ? rules[who.department] : noRecordTabs).includes(x);
}

// How much someone can do on a screen they can open.
//   full: everything on it · limited: part of it (see accessNote) · view: look only.
export type Level = "full" | "limited" | "view" | "none";
export function levelOn(who: Who, x: Tab, rules: DeptRules = defaultRules): Level {
  if (!canOpen(who, x, rules)) return "none";
  if (who.role === "owner") return "full";
  // Managers: everything, except the owner-only parts of Settings.
  if (who.role === "manager") return x === "settings" ? "limited" : "full";
  if (x === "calendar") return "view";
  if (x === "today" || x === "cleaning" || x === "maintenance") return "limited";
  return "full";
}

// The reason behind a "limited" or "view" level, as an i18n key (accessNote_<role or staff>_<screen>).
export function accessNote(who: Who, x: Tab, rules: DeptRules = defaultRules): string | null {
  const l = levelOn(who, x, rules);
  if (l !== "limited" && l !== "view") return null;
  return `accessNote_${who.role === "manager" ? "manager" : "staff"}_${x}`;
}

// What only an owner can do (i18n keys ownerOnly_<item>).
export const ownerOnly = ["logins", "properties", "company", "airbnbLinks"] as const;

// The screens of the overview, in menu order.
export const overviewTabs: Tab[] = ["today", ...menuGroups.flatMap((g) => g.tabs), "settings"];

// Inside Settings (owners and managers only): what a manager may do in each section, from the database rules.
// Owners have everything; staff don't see Settings.
export const settingsSections = ["properties", "restaurant", "menu", "guide", "messages", "emails", "chat", "airbnb", "company", "team", "access", "security"] as const;
export type SettingsSection = (typeof settingsSections)[number];
export const managerInSettings: Record<SettingsSection, Level> = {
  properties: "view",
  restaurant: "full",
  menu: "full",
  guide: "full",
  messages: "full",
  emails: "full",
  chat: "full",
  airbnb: "limited",
  company: "view",
  team: "limited",
  access: "view",
  security: "full",
};
