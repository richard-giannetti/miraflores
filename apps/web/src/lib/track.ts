// Anonymous click counts (Airbnb, email, contact form, chat), sent to /api/event (apps/web/chat/worker.ts).
// No cookies, no visitor ID, nothing the visitor typed. How to read them: docs/analytics.md.
export type TrackEvent = "airbnb" | "email" | "contact_sent" | "chat_open" | "chat_question" | "chat_handoff";

export function track(event: TrackEvent, place = "", target = "") {
  try {
    const lang = document.documentElement.lang.slice(0, 2);
    navigator.sendBeacon("/api/event", JSON.stringify({ event, page: location.pathname, place, target, lang }));
  } catch { /* counting must never break the page */ }
}

const isAirbnb = (host: string) => /(^|\.)airbnb\.[a-z.]+$/.test(host);

// One listener for every link and Airbnb form on the page, including links in blog posts and chat answers.
export function trackClicks() {
  const onClick = (e: MouseEvent) => {
    if (e.type === "auxclick" && e.button !== 1) return; // middle click opens a tab; right click doesn't
    const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
    if (!a) return;
    const place = a.closest("#mf-chat") ? "chat" : a.closest("footer") ? "footer" : a.matches(".listing") ? "listing_card" : "page";
    if (a.protocol === "mailto:") track("email", place);
    else if (isAirbnb(a.hostname)) track("airbnb", place, a.pathname);
  };
  document.addEventListener("click", onClick);
  document.addEventListener("auxclick", onClick);
  // "Check dates and prices": submit only fires once the dates are valid.
  document.addEventListener("submit", (e) => {
    const form = e.target;
    if (!(form instanceof HTMLFormElement) || !form.matches("form.availability")) return;
    track("airbnb", "dates_form", new URL(form.action).pathname);
  });
}
