// Wave 1 offline support: the last data loaded is kept on the device, so the calendar can still be
// read when the internet is down. Full offline editing comes in Wave 4 (docs/pms/features.md).

// Closed after signing out, so a request still on its way can't put data back.
let open = true;

export function save(key: string, value: unknown) {
  if (!open) return;
  try {
    localStorage.setItem(`cache:${key}`, JSON.stringify(value));
  } catch {}
}

export function load<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(`cache:${key}`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

// Signing out: nothing about guests, bookings or the team stays on the device. Preferences (language, theme) do.
export function wipe() {
  open = false;
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith("cache:"))
      .forEach((k) => localStorage.removeItem(k));
  } catch {}
}
export const reopen = () => {
  open = true;
};
