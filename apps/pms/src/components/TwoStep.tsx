import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { Factor } from "@supabase/supabase-js";
import { signOut, supabase } from "../lib/supabase";
import { format } from "../lib/dates";
import { locale, t, type Lang } from "../lib/i18n";
import { Icon } from "./Icon";

const digits = (s: string) => s.replace(/\D/g, "").slice(0, 6);

function CodeInput({ lang, value, onChange }: { lang: Lang; value: string; onChange: (v: string) => void }) {
  return (
    <label>
      {t(lang, "codeLabel")}
      <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required autoFocus value={value} onChange={(e) => onChange(digits(e.target.value))} />
    </label>
  );
}

// After the password: the 6-digit code from the authenticator app. With several phones set up, any of them works.
export function CodeStep({ lang, onDone }: { lang: Lang; onDone: () => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { data, error: failed } = await supabase.auth.mfa.listFactors();
    let ok = false;
    for (const f of data?.totp ?? []) {
      ok = !(await supabase.auth.mfa.challengeAndVerify({ factorId: f.id, code })).error;
      if (ok) break;
    }
    setBusy(false);
    if (ok) return onDone();
    setCode("");
    setError(failed ? `${t(lang, "saveFailed")} ${failed.message}` : t(lang, "codeWrong"));
  }

  return (
    <div className="splash">
      <form className="login" onSubmit={submit}>
        <img className="login-logo" src="/logo.png" alt="Miraflores Costa Tropical" />
        <h1>{t(lang, "codeTitle")}</h1>
        <p className="muted">{t(lang, "codeSub")}</p>
        <CodeInput lang={lang} value={code} onChange={setCode} />
        {error && <p className="error">{error}</p>}
        <button className="primary big" disabled={busy || code.length !== 6}>{t(lang, "continue")}</button>
        <button type="button" className="link" onClick={signOut}>{t(lang, "signOut")}</button>
      </form>
    </div>
  );
}

// Settings → Two-step login: add a phone (scan the QR, type a code), or remove one.
export function TwoStepSettings({ lang }: { lang: Lang }) {
  const [factors, setFactors] = useState<Factor[] | null>(null);
  const [adding, setAdding] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const loc = locale[lang];

  const refresh = useCallback(async () => {
    const { data, error } = await supabase.auth.mfa.listFactors();
    if (error) return setError(`${t(lang, "saveFailed")} ${error.message}`);
    setFactors(data.all);
  }, [lang]);
  useEffect(() => {
    refresh();
  }, [refresh]);
  const on = (factors ?? []).filter((f) => f.status === "verified");

  async function start(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    // A setup left halfway would block the next one with the same name.
    for (const f of (factors ?? []).filter((f) => f.status !== "verified")) await supabase.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: name.trim(), issuer: "Miraflores PMS" });
    setBusy(false);
    if (error) return setError(error.code === "mfa_factor_name_conflict" ? t(lang, "phoneNameTaken") : `${t(lang, "saveFailed")} ${error.message}`);
    setCode("");
    // The picture arrives as raw SVG after a data: prefix; encoded, so a "#" in it doesn't cut it short.
    const svg = data.totp.qr_code.replace(/^data:image\/svg\+xml;utf-8,/, "");
    setAdding({ id: data.id, qr: `data:image/svg+xml,${encodeURIComponent(svg)}`, secret: data.totp.secret });
  }

  async function confirm(e: FormEvent) {
    e.preventDefault();
    if (!adding) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: adding.id, code });
    setBusy(false);
    if (error) {
      setCode("");
      return setError(t(lang, "codeWrong"));
    }
    setAdding(null);
    setName("");
    refresh();
  }

  async function cancel() {
    if (adding) await supabase.auth.mfa.unenroll({ factorId: adding.id });
    setAdding(null);
    setError(null);
    refresh();
  }

  async function remove(id: string) {
    if (removing !== id) return setRemoving(id);
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.mfa.unenroll({ factorId: id });
    setBusy(false);
    setRemoving(null);
    if (error) return setError(`${t(lang, "saveFailed")} ${error.message}`);
    refresh();
  }

  return (
    <section className="settings-grid">
      <div className="page-head">
        <div>
          <h2 className="title">{t(lang, "set_security")}</h2>
          <p className="muted">{t(lang, "twoStepSub")}</p>
        </div>
        {factors && <span className={`pill ${on.length ? "ok" : "in_progress"}`}>{t(lang, on.length ? "twoStepOn" : "twoStepOff")}</span>}
      </div>
      {error && <p className="error">{error}</p>}
      {on.length > 0 && (
        <ul className="list panel">
          {on.map((f) => (
            <li key={f.id} className="item">
              <div className="item-main">
                <span className="h-icon"><Icon name="phone" /></span>
                <span>
                  <strong>{f.friendly_name || t(lang, "phoneName")}</strong>
                  <small>{format(f.created_at.slice(0, 10), loc, { day: "numeric", month: "long", year: "numeric" })}</small>
                </span>
              </div>
              <button className={`small-btn ${removing === f.id ? "danger confirm" : "danger"}`} disabled={busy} onClick={() => remove(f.id)}>
                {t(lang, removing === f.id ? "phoneRemoveSure" : "phoneRemove")}
              </button>
            </li>
          ))}
        </ul>
      )}
      {on.length === 1 && !adding && <p className="banner">{t(lang, "twoStepSecond")}</p>}
      {factors && !adding && (
        <form className="guide-edit" onSubmit={start}>
          <label>
            {t(lang, "phoneName")}
            <input required maxLength={40} value={name} placeholder={t(lang, "phoneNameExample")} onChange={(e) => setName(e.target.value)} />
          </label>
          <button className="primary" disabled={busy || !name.trim()}>{t(lang, "phoneAdd")}</button>
        </form>
      )}
      {adding && (
        <form className="guide-edit two-step" onSubmit={confirm}>
          <p>{t(lang, "scanQr")}</p>
          <img className="qr" src={adding.qr} alt={t(lang, "scanQr")} width={200} height={200} />
          <p className="hint">{t(lang, "qrByHand")} <code>{adding.secret}</code></p>
          <CodeInput lang={lang} value={code} onChange={setCode} />
          <div className="actions" style={{ position: "static", margin: 0, padding: 0 }}>
            <button type="button" onClick={cancel}>{t(lang, "cancel")}</button>
            <button className="primary" disabled={busy || code.length !== 6}>{t(lang, "twoStepTurnOn")}</button>
          </div>
        </form>
      )}
    </section>
  );
}
