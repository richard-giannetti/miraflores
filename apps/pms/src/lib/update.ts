import { useEffect, useState } from "react";

declare const __BUILD__: string;

// Whether a newer PMS is live than the one running here. Checks /version.json (a tiny static file, no database)
// when the PMS comes back into view and every 30 minutes while it's in view; nothing in development.
export function useUpdateAvailable() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!import.meta.env.PROD || ready) return;
    let last = 0;
    const check = async () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 60_000) return;
      last = Date.now();
      try {
        const res = await fetch("/version.json", { cache: "no-store" });
        if (!res.ok) return;
        const { build } = (await res.json()) as { build?: string };
        if (build && build !== __BUILD__) setReady(true);
      } catch {
        // offline: try again later
      }
    };
    check();
    const timer = window.setInterval(check, 30 * 60_000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [ready]);
  return ready;
}
