import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import { load, save } from "./cache";

// The hotel restaurant's set-up (docs/pms/restaurant.md): outlets, stations, zones and tables.

export type OutletKind = "restaurant" | "bar";
export type Course = "drink" | "starter" | "main" | "dessert";
export type TableShape = "square" | "round" | "rect";

export const outletKinds: OutletKind[] = ["restaurant", "bar"];
export const courses: Course[] = ["drink", "starter", "main", "dessert"];
export const tableShapes: TableShape[] = ["square", "round", "rect"];

export interface Outlet {
  id: string;
  property_id: string;
  name: string;
  kind: OutletKind;
  sort: number;
}
export interface Station {
  id: string;
  outlet_id: string;
  name: string;
  sort: number;
}
export interface Zone {
  id: string;
  outlet_id: string;
  name: string;
  sort: number;
}
export interface DiningTable {
  id: string;
  zone_id: string;
  label: string;
  seats: number;
  shape: TableShape;
  x: number;
  y: number;
}

export const TABLE_FIELDS = "id, zone_id, label, seats, shape, x, y";

// All of it in one go: a few dozen rows, cached so the floor plan opens without a connection.
export function useRestaurant() {
  const [outlets, setOutlets] = useState<Outlet[]>(() => load("outlets") ?? []);
  const [stations, setStations] = useState<Station[]>(() => load("stations") ?? []);
  const [zones, setZones] = useState<Zone[]>(() => load("zones") ?? []);
  const [tables, setTables] = useState<DiningTable[]>(() => load("tables") ?? []);

  const reload = useCallback(async () => {
    const [o, s, z, t] = await Promise.all([
      supabase.from("outlets").select("id, property_id, name, kind, sort").is("deleted_at", null).order("sort"),
      supabase.from("stations").select("id, outlet_id, name, sort").is("deleted_at", null).order("sort"),
      supabase.from("dining_zones").select("id, outlet_id, name, sort").is("deleted_at", null).order("sort"),
      supabase.from("dining_tables").select(TABLE_FIELDS).is("deleted_at", null).order("label"),
    ]);
    if (o.data) {
      save("outlets", o.data);
      setOutlets(o.data as Outlet[]);
    }
    if (s.data) {
      save("stations", s.data);
      setStations(s.data as Station[]);
    }
    if (z.data) {
      save("zones", z.data);
      setZones(z.data as Zone[]);
    }
    if (t.data) {
      const rows = (t.data as DiningTable[]).map((r) => ({ ...r, x: Number(r.x), y: Number(r.y) }));
      save("tables", rows);
      setTables(rows);
    }
  }, []);
  useEffect(() => {
    reload();
  }, [reload]);

  return { outlets, stations, zones, tables, setTables, reload };
}

export type Restaurant = ReturnType<typeof useRestaurant>;

// Table labels sort as people read them: 2 before 10.
export const byLabel = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label, undefined, { numeric: true });
