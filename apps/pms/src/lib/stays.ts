import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import { load, save } from "./cache";

// Hotel guests checked in now, as the restaurant sees them (public.in_house_guests): no contact details,
// only what service needs. Cached per hotel so a tablet that loses Wi-Fi still knows who is in house.
export interface InHouse {
  reservation_id: string;
  unit_id: string;
  guest_name: string;
  adults: number;
  children: number;
  check_in: string;
  check_out: string;
  allergies: string[];
  diet_note: string;
  board: "room_only" | "breakfast" | "half" | "full";
}

export function useInHouse(propertyId: string | null | undefined) {
  const key = `inHouse:${propertyId}`;
  const [list, setList] = useState<InHouse[]>(() => (propertyId ? (load<InHouse[]>(key) ?? []) : []));
  const refresh = useCallback(async () => {
    if (!propertyId) return;
    const { data, error } = await supabase.rpc("in_house_guests", { p_property: propertyId });
    if (error || !data) return;
    setList(data as InHouse[]);
    save(key, data);
  }, [propertyId, key]);
  useEffect(() => {
    refresh();
  }, [refresh]);
  return { list, refresh };
}

// The table's allergies with a guest's added to the whole table ("0").
export function withGuestAllergies(current: Record<string, string[]> | null | undefined, guest: InHouse) {
  const a = { ...(current ?? {}) };
  if (guest.allergies.length) a["0"] = [...new Set([...(a["0"] ?? []), ...guest.allergies])];
  return a;
}
