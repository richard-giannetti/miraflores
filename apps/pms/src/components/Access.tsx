import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { t, type Key, type Lang } from "../lib/i18n";
import { accessNote, canOpen, defaultRules, levelOn, managerTabs, menuGroups, overviewTabs, ownerOnly, settingsSections, managerInSettings, switchable, useDeptRules, type DeptRules, type Level, type Tab, type Who } from "../lib/access";
import { departments, type Department, type Profile, type Role, type StaffMember } from "../lib/types";
import type { StaffList } from "./Staff";
import { Icon } from "./Icon";

// Who can see and do what, from lib/access (the same rules the menu uses):
//   AccessOverview: Team → App access, a table of every role and department against every screen. An owner
//                   switches a department's screens on and off right in the table (public.department_access).
//   AccessSummary:  in a person's card, what their login sees with the role and department chosen.

const screenName = (lang: Lang, x: Tab) => t(lang, x === "settings" ? "settings" : (`tab_${x}` as Key));

function Cell({ lang, level, note }: { lang: Lang; level: Level; note: string | null }) {
  const label = t(lang, `accessLevel_${level}` as Key);
  if (level === "none") return <span className="acc-none" aria-label={label}>—</span>;
  if (level === "full")
    return (
      <span className="acc-full" aria-label={label} title={label}>
        <Icon name="check" size={16} />
      </span>
    );
  return (
    <span className={`acc-pill acc-${level}`} title={note ? t(lang, note as Key) : label}>
      {label}
    </span>
  );
}

type Row = { key: string; who: Who; label: string };

// Why a staff cell can't be switched, as an i18n key.
const lockReason = (x: Tab): Key =>
  x === "today" ? "accessLock_today" : x === "restaurant" ? "accessLock_restaurant" : x === "me" ? "accessLock_me" : managerTabs.includes(x) ? "accessLock_manager" : "accessLock_role";

export function AccessOverview({ lang, staff, profile }: { lang: Lang; staff: StaffList; profile: Profile }) {
  const isOwner = profile.role === "owner";
  const { rules, setRules, reload } = useDeptRules();
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const isDefault = departments.every((d) => [...rules[d]].sort().join() === [...defaultRules[d]].sort().join());

  // Switch one screen on or off for a department: shown at once, saved, put back if the database refuses.
  async function toggle(d: Department, x: Tab) {
    const before = rules;
    const tabs = rules[d].includes(x) ? rules[d].filter((y) => y !== x) : [...rules[d], x];
    setRules({ ...rules, [d]: tabs });
    setBusy(`${d}|${x}`);
    setNote(null);
    const { error } = await supabase.from("department_access").update({ tabs }).eq("department", d);
    setBusy(null);
    if (error) {
      setRules(before);
      return setNote({ ok: false, text: `${t(lang, "saveFailed")} ${error.message}` });
    }
    setNote({ ok: true, text: t(lang, "accessSaved").replace("{dept}", t(lang, `dept_${d}` as Key)) });
  }
  async function reset() {
    setBusy("reset");
    setNote(null);
    for (const d of departments) {
      const { error } = await supabase.from("department_access").update({ tabs: defaultRules[d] }).eq("department", d);
      if (error) {
        setBusy(null);
        reload();
        return setNote({ ok: false, text: `${t(lang, "saveFailed")} ${error.message}` });
      }
    }
    await reload();
    setBusy(null);
    setNote({ ok: true, text: t(lang, "accessResetDone") });
  }

  const rows: Row[] = [
    { key: "owner", who: { role: "owner", department: null }, label: t(lang, "role_owner") },
    { key: "manager", who: { role: "manager", department: "management" }, label: t(lang, "accessRole_manager") },
    ...departments.map((d) => ({ key: d, who: { role: "staff" as Role, department: d }, label: t(lang, `dept_${d}` as Key) })),
  ];
  const [open, setOpen] = useState<string | null>(null);
  // Every login's name and role (owners and managers may have no team record).
  const [logins, setLogins] = useState<{ id: string; full_name: string; role: Role }[]>([]);
  useEffect(() => {
    supabase.from("profiles").select("id, full_name, role").then(({ data }) => setLogins((data ?? []) as typeof logins));
  }, []);
  // Who is in each row: owners and managers by role; staff logins by their team record's department.
  const roleOf = (s: StaffMember) => (s.user_id ? staff.roles[s.user_id] : undefined);
  const people = (r: Row): string[] =>
    r.who.role === "staff"
      ? staff.list.filter((s) => s.active && s.user_id && roleOf(s) === "staff" && s.department === r.who.department).map((s) => s.full_name)
      : logins.filter((l) => l.role === r.who.role).map((l) => l.full_name);
  const groupOf = (x: Tab) => menuGroups.find((g) => g.tabs.includes(x))?.id;

  return (
    <section className="access">
      <p className="muted">{t(lang, "accessOverviewSub")}</p>
      {isOwner ? <p className="hint access-edit-hint">{t(lang, "accessEditHint")}</p> : <p className="muted small">{t(lang, "accessOwnerEdits")}</p>}
      <div className="access-legend">
        {(["full", "limited", "view", "none"] as Level[]).map((l) => (
          <span key={l}>
            <Cell lang={lang} level={l} note={null} /> {t(lang, `accessLegend_${l}` as Key)}
          </span>
        ))}
      </div>
      <div className="access-wrap">
        <table className="access-table">
          <thead>
            <tr className="access-groups">
              <th />
              {overviewTabs.map((x, i) => {
                const g = groupOf(x);
                const first = i === 0 || groupOf(overviewTabs[i - 1]) !== g;
                if (!first) return null;
                const span = overviewTabs.filter((y) => groupOf(y) === g).length;
                return (
                  <th key={x} colSpan={g ? span : 1}>
                    {g ? t(lang, `grp_${g}` as Key) : ""}
                  </th>
                );
              })}
            </tr>
            <tr>
              <th className="access-corner">{t(lang, "accessWho")}</th>
              {overviewTabs.map((x) => (
                <th key={x} scope="col">
                  {screenName(lang, x)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const ppl = people(r);
              return (
                <tr key={r.key} className={open === r.key ? "on" : ""}>
                  <th scope="row">
                    <button className="access-row" onClick={() => setOpen(open === r.key ? null : r.key)} aria-expanded={open === r.key}>
                      <strong>{r.label}</strong>
                      <small>
                        {r.who.role === "staff" && `${t(lang, "role_staff").split(" (")[0]} · `}
                        {ppl.length ? ppl.map((p) => p.split(" ")[0] || p).join(", ") : t(lang, "accessNobody")}
                      </small>
                    </button>
                  </th>
                  {overviewTabs.map((x) => {
                    const cell = <Cell lang={lang} level={levelOn(r.who, x, rules)} note={accessNote(r.who, x, rules)} />;
                    const d = r.who.department;
                    // Owners switch the switchable screens of staff departments; other cells say why they're fixed.
                    if (isOwner && r.who.role === "staff" && d && switchable.includes(x)) {
                      const on = rules[d].includes(x);
                      return (
                        <td key={x}>
                          <button
                            className={`acc-toggle${on ? " acc-on" : ""}`}
                            aria-pressed={on}
                            disabled={busy !== null}
                            title={t(lang, on ? "accessTurnOff" : "accessTurnOn").replace("{screen}", screenName(lang, x)).replace("{dept}", r.label)}
                            onClick={() => toggle(d, x)}
                          >
                            {cell}
                          </button>
                        </td>
                      );
                    }
                    return (
                      <td key={x} title={isOwner && r.who.role === "staff" ? t(lang, lockReason(x)) : undefined}>
                        {cell}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {note && <p className={note.ok ? "ok-text" : "error small"}>{note.text}</p>}
      {isOwner && (
        <div className="form-end">
          <button disabled={busy !== null || isDefault} onClick={reset}>
            {t(lang, "accessReset")}
          </button>
        </div>
      )}
      {open && (
        <div className="panel">
          <AccessSummary lang={lang} who={rows.find((r) => r.key === open)!.who} title={rows.find((r) => r.key === open)!.label} rules={rules} />
        </div>
      )}
      <div className="panel">
        <h2>{t(lang, "accessInSettings")}</h2>
        <p className="muted small">{t(lang, "accessInSettingsSub")}</p>
        <div className="access-wrap">
          <table className="access-table access-settings">
            <thead>
              <tr>
                <th className="access-corner">{t(lang, "settings")}</th>
                <th scope="col">{t(lang, "role_owner")}</th>
                <th scope="col">{t(lang, "accessRole_manager")}</th>
                <th scope="col">{t(lang, "accessStaffCol")}</th>
              </tr>
            </thead>
            <tbody>
              {settingsSections.map((x) => {
                const m = managerInSettings[x];
                return (
                  <tr key={x}>
                    <th scope="row">
                      <a className="access-row" href={`#settings/${x}`}>
                        <strong>{t(lang, `set_${x}` as Key)}</strong>
                        <small>{t(lang, `set_${x}_sub` as Key)}</small>
                      </a>
                    </th>
                    <td>
                      <Cell lang={lang} level="full" note={null} />
                    </td>
                    <td>
                      <Cell lang={lang} level={m} note={m === "full" ? null : `accessSet_${x}`} />
                    </td>
                    <td>
                      <Cell lang={lang} level="none" note={null} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <div className="panel">
        <h2>{t(lang, "accessFixedTitle")}</h2>
        <ul className="access-notes">
          {(["accessLock_today", "accessLock_restaurant", "accessLock_manager", "accessLock_me"] as Key[]).map((k) => (
            <li key={k}>{t(lang, k)}</li>
          ))}
        </ul>
      </div>
      <div className="panel">
        <h2>{t(lang, "ownerOnlyTitle")}</h2>
        <ul className="access-notes">
          {ownerOnly.map((k) => (
            <li key={k}>{t(lang, `ownerOnly_${k}` as Key)}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}

// What a login with this role and department sees: its screens, and what's limited on them.
export function AccessSummary({ lang, who, title, hasRecord = true, rules: given }: { lang: Lang; who: Who; title: string; hasRecord?: boolean; rules?: DeptRules }) {
  const loaded = useDeptRules().rules;
  const rules = given ?? loaded;
  const screens = overviewTabs.filter((x) => canOpen(who, x, rules, { hasOutlets: true, hasRecord }));
  const notes = screens.map((x) => ({ x, note: accessNote(who, x, rules) })).filter((n) => n.note);
  return (
    <div className="access-summary">
      <p className="access-summary-title">{t(lang, "accessWillSee").replace("{who}", title)}</p>
      <div className="access-chips">
        {screens.map((x) => (
          <span key={x} className={`chip acc-chip acc-${levelOn(who, x, rules)}`}>
            {screenName(lang, x)}
          </span>
        ))}
      </div>
      {notes.length > 0 && (
        <ul className="access-notes">
          {notes.map((n) => (
            <li key={n.x}>
              <strong>{screenName(lang, n.x)}:</strong> {t(lang, n.note as Key)}
            </li>
          ))}
        </ul>
      )}
      {who.role !== "owner" && <p className="muted small">{t(lang, "accessNoOwnerOnly")}</p>}
    </div>
  );
}

