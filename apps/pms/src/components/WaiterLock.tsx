import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { t, type Lang } from "../lib/i18n";
import { setWaiter, type Waiter } from "../lib/waiter";
import { Icon } from "./Icon";

// The shared tablet's lock screen: tap your name, type your PIN.
export function WaiterLock({ lang, waiters }: { lang: Lang; waiters: Waiter[] }) {
  const [who, setWho] = useState<Waiter | null>(null);
  const [pin, setPin] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    window.addEventListener("online", on);
    window.addEventListener("offline", on);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", on);
    };
  }, []);

  async function check(value: string) {
    if (!who || value.length < 4) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("verify_staff_pin", { p_staff: who.id, p_pin: value });
    setBusy(false);
    setPin("");
    if (error) return setMsg(`${t(lang, "saveFailed")} ${error.message}`);
    if (data === "ok") return setWaiter({ id: who.id, name: who.full_name });
    setMsg(t(lang, data === "locked" ? "pinLocked" : "pinWrong"));
  }

  const press = (d: string) => {
    setMsg(null);
    const next = (pin + d).slice(0, 6);
    setPin(next);
    if (next.length === 6) check(next);
  };

  if (!who)
    return (
      <article className="panel lock">
        <h2>
          <Icon name="lock" size={18} /> {t(lang, "whoIsServing")}
        </h2>
        {!online && <p className="banner">{t(lang, "pinNeedsConnection")}</p>}
        {!waiters.length && <p className="muted">{t(lang, "noWaiters")}</p>}
        <div className="waiter-grid">
          {waiters.map((w) => (
            <button key={w.id} className="big" disabled={!w.has_pin} onClick={() => setWho(w)}>
              {w.full_name}
              {!w.has_pin && <small>{t(lang, "noPinYet")}</small>}
            </button>
          ))}
        </div>
      </article>
    );

  return (
    <article className="panel lock">
      <h2>
        <button
          className="icon-btn"
          onClick={() => {
            setWho(null);
            setPin("");
            setMsg(null);
          }}
          aria-label={t(lang, "back")}
        >
          <Icon name="left" />
        </button>
        {who.full_name}
      </h2>
      <div className="pin-dots" aria-label={t(lang, "pin")}>
        {Array.from({ length: Math.max(4, pin.length) }, (_, i) => (
          <span key={i} className={i < pin.length ? "on" : ""} />
        ))}
      </div>
      {msg && <p className="error small center">{msg}</p>}
      {!online && <p className="banner">{t(lang, "pinNeedsConnection")}</p>}
      <div className="pin-pad">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
          <button key={d} className="big" disabled={busy} onClick={() => press(d)}>
            {d}
          </button>
        ))}
        <button className="big" disabled={busy || !pin} onClick={() => setPin(pin.slice(0, -1))} aria-label={t(lang, "remove")}>
          ⌫
        </button>
        <button className="big" disabled={busy} onClick={() => press("0")}>
          0
        </button>
        <button className="big primary" disabled={busy || pin.length < 4 || !online} onClick={() => check(pin)}>
          OK
        </button>
      </div>
    </article>
  );
}
