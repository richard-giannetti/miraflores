import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { t, type Lang } from "../lib/i18n";
import { Icon } from "./Icon";

// Settings → Website chat: what the AI chat on the website knows (sections of facts, in English), extra notes for
// it, and its daily limits. The website reads them at most every 10 minutes (apps/web/chat/worker.ts); the fixed
// guardrails (stay on topic, never quote prices, hand off to the family…) stay in code and always come first.

interface Section {
  id: string;
  title: string;
  body: string;
  sort: number;
  enabled: boolean;
}
interface ChatSettings {
  extra_rules: string;
  daily_neurons: number;
  daily_handoffs: number;
}
const SECTION_FIELDS = "id, title, body, sort, enabled";
const SETTINGS_FIELDS = "extra_rules, daily_neurons, daily_handoffs";

export function WebsiteChatSettings({ lang }: { lang: Lang }) {
  const [sections, setSections] = useState<Section[]>([]);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase.from("chat_knowledge").select(SECTION_FIELDS).order("sort").order("title");
    setSections((data ?? []) as Section[]);
    setLoaded(true);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function add() {
    const sort = Math.max(0, ...sections.map((s) => s.sort)) + 10;
    await supabase.from("chat_knowledge").insert({ title: "", body: "", sort, enabled: false });
    load();
  }

  // Swap with the neighbour above or below, then number them 10, 20, 30… (only changed rows are written).
  async function move(i: number, by: -1 | 1) {
    if (!sections[i + by]) return;
    const order = [...sections];
    [order[i], order[i + by]] = [order[i + by], order[i]];
    await Promise.all(
      order.map((s, n) => ((n + 1) * 10 === s.sort ? null : supabase.from("chat_knowledge").update({ sort: (n + 1) * 10 }).eq("id", s.id))),
    );
    load();
  }

  // Every enabled section is sent with each question: show roughly how much (≈ 4 characters a token).
  const chars = sections.filter((s) => s.enabled).reduce((n, s) => n + s.title.length + s.body.length + 5, 0);
  const tokens = Math.round(chars / 4 / 100) * 100;

  return (
    <section className="settings-grid">
      <div className="page-head">
        <div>
          <h2 className="title">{t(lang, "set_chat")}</h2>
          <p className="muted">{t(lang, "chatSub")}</p>
        </div>
      </div>

      <ChatSettingsBox lang={lang} />

      <div className="toolbar chat-toolbar">
        <div>
          <h3 className="subhead" style={{ margin: 0 }}>{t(lang, "chatKnowledge")}</h3>
          <p className="muted small">{t(lang, "chatKnowledgeHint").replace("{n}", tokens.toLocaleString())}</p>
        </div>
        <button onClick={add}>
          <Icon name="plus" size={18} /> {t(lang, "addSection").replace("+ ", "")}
        </button>
      </div>
      {loaded && sections.length === 0 && <p className="muted small">{t(lang, "chatEmpty")}</p>}
      {sections.map((s, i) => (
        <KnowledgeSection
          key={s.id}
          lang={lang}
          section={s}
          onChanged={load}
          onUp={i > 0 ? () => move(i, -1) : undefined}
          onDown={i < sections.length - 1 ? () => move(i, 1) : undefined}
        />
      ))}
    </section>
  );
}

function ChatSettingsBox({ lang }: { lang: Lang }) {
  const [saved, setSaved] = useState<ChatSettings | null>(null);
  const [f, setF] = useState<ChatSettings | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    supabase.from("chat_settings").select(SETTINGS_FIELDS).maybeSingle().then(({ data }) => {
      setSaved(data as ChatSettings | null);
      setF(data as ChatSettings | null);
    });
  }, []);
  if (!f || !saved) return null;
  const dirty = JSON.stringify(f) !== JSON.stringify(saved);
  const num = (v: string, max: number) => Math.min(Math.max(Math.round(Number(v) || 0), 0), max);

  async function save() {
    if (!f) return;
    setNote(null);
    const values = { ...f, extra_rules: f.extra_rules.trim() };
    const { error } = await supabase.from("chat_settings").update(values).eq("id", true);
    if (error) return setNote({ ok: false, text: `${t(lang, "saveFailed")} ${error.message}` });
    setSaved(values);
    setF(values);
    setNote({ ok: true, text: t(lang, "chatSavedLive") });
  }

  return (
    <div className="guide-edit">
      <h3 className="subhead" style={{ marginTop: 0 }}>{t(lang, "chatRules")}</h3>
      <p className="muted small">{t(lang, "chatFixedRules")}</p>
      <label>
        {t(lang, "chatExtraRules")}
        <textarea rows={4} maxLength={2000} value={f.extra_rules} placeholder={t(lang, "chatExtraRulesExample")} onChange={(e) => setF({ ...f, extra_rules: e.target.value })} />
        <small className="muted">{t(lang, "chatExtraRulesHint")}</small>
      </label>

      <h3 className="subhead">{t(lang, "chatLimits")}</h3>
      <div className="two">
        <label>
          {t(lang, "chatDailyAi")}
          <span className="with-suffix">
            <input type="number" min={0} max={9000} step={500} value={f.daily_neurons} onChange={(e) => setF({ ...f, daily_neurons: num(e.target.value, 9000) })} />
            <span className="muted">{t(lang, "chatNeurons")}</span>
          </span>
          <small className="muted">{t(lang, "chatDailyAiHint")}</small>
        </label>
        <label>
          {t(lang, "chatDailyEmails")}
          <span className="with-suffix">
            <input type="number" min={0} max={80} value={f.daily_handoffs} onChange={(e) => setF({ ...f, daily_handoffs: num(e.target.value, 80) })} />
            <span className="muted">{t(lang, "chatPerDay")}</span>
          </span>
          <small className="muted">{t(lang, "chatDailyEmailsHint")}</small>
        </label>
      </div>

      <div className="form-end">
        {note && <span className={note.ok ? "ok-text" : "error small"}>{note.text}</span>}
        <button className="primary" disabled={!dirty} onClick={save}>
          {t(lang, "save")}
        </button>
      </div>
    </div>
  );
}

function KnowledgeSection({ lang, section, onChanged, onUp, onDown }: { lang: Lang; section: Section; onChanged: () => void; onUp?: () => void; onDown?: () => void }) {
  const [f, setF] = useState(section);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  useEffect(() => setF((cur) => ({ ...cur, sort: section.sort })), [section.sort]);
  const dirty = f.title !== section.title || f.body !== section.body || f.enabled !== section.enabled;

  async function save() {
    setState("saving");
    setError("");
    const { error } = await supabase.from("chat_knowledge").update({ title: f.title.trim(), body: f.body.trim(), enabled: f.enabled }).eq("id", section.id);
    setState(error ? "idle" : "saved");
    if (error) return setError(`${t(lang, "saveFailed")} ${error.message}`);
    onChanged();
  }

  async function remove() {
    if (!confirming) return setConfirming(true);
    await supabase.from("chat_knowledge").delete().eq("id", section.id);
    onChanged();
  }

  const lines = f.body.split("\n").length;
  return (
    <section className={`guide-edit${section.enabled ? "" : " chat-off"}`}>
      <header>
        <label className="inline switch-row">
          <input type="checkbox" checked={f.enabled} onChange={(e) => setF({ ...f, enabled: e.target.checked })} />
          <span>{t(lang, f.enabled ? "chatSectionOn" : "chatSectionOff")}</span>
        </label>
        <span className="row-btns-inline">
          <button className="small-btn" disabled={!onUp} onClick={onUp} aria-label={t(lang, "moveUp")} title={t(lang, "moveUp")}>
            <Icon name="up" size={16} />
          </button>
          <button className="small-btn" disabled={!onDown} onClick={onDown} aria-label={t(lang, "moveDown")} title={t(lang, "moveDown")}>
            <Icon name="down" size={16} />
          </button>
        </span>
      </header>
      <label>
        {t(lang, "sectionTitle")}
        <input value={f.title} maxLength={120} onChange={(e) => setF({ ...f, title: e.target.value })} />
      </label>
      <label>
        {t(lang, "chatFacts")}
        <textarea rows={Math.min(Math.max(lines + 1, 4), 16)} maxLength={8000} value={f.body} placeholder={t(lang, "chatFactsExample")} onChange={(e) => setF({ ...f, body: e.target.value })} />
      </label>
      {error && <p className="error small">{error}</p>}
      <div className="form-end">
        <button className={confirming ? "danger confirm" : "danger"} onClick={remove}>
          {confirming ? t(lang, "confirmDeleteSection") : t(lang, "delete")}
        </button>
        <span className="spacer" />
        {state === "saved" && !dirty && <span className="muted">✓ {t(lang, "chatSavedLive")}</span>}
        <button className="primary" disabled={!dirty || state === "saving" || (f.enabled && !f.body.trim())} onClick={save}>
          {t(lang, "save")}
        </button>
      </div>
    </section>
  );
}
