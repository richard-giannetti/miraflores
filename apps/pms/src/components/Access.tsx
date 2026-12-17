import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { t, type Key, type Lang } from "../lib/i18n";
import { accessNote, canOpen, levelOn, menuGroups, overviewTabs, ownerOnly, type Level, type Tab, type Who } from "../lib/access";
import { departments, type Role, type StaffMember } from "../lib/types";
import type { StaffList } from "./Staff";
import { Icon } from "./Icon";

// Who can see and do what, from lib/access (the same rules the menu uses):
//   AccessOverview: Team → App access, a table of every role and department against every screen.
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

export function AccessOverview({ lang, staff }: { lang: Lang; staff: StaffList }) {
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
                  {overviewTabs.map((x) => (
                    <td key={x}>
                      <Cell lang={lang} level={levelOn(r.who, x)} note={accessNote(r.who, x)} />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {open && (
        <div className="panel">
          <AccessSummary lang={lang} who={rows.find((r) => r.key === open)!.who} title={rows.find((r) => r.key === open)!.label} />
        </div>
      )}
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
export function AccessSummary({ lang, who, title, hasRecord = true }: { lang: Lang; who: Who; title: string; hasRecord?: boolean }) {
  const screens = overviewTabs.filter((x) => canOpen(who, x, { hasOutlets: true, hasRecord }));
  const notes = screens.map((x) => ({ x, note: accessNote(who, x) })).filter((n) => n.note);
  return (
    <div className="access-summary">
      <p className="access-summary-title">{t(lang, "accessWillSee").replace("{who}", title)}</p>
      <div className="access-chips">
        {screens.map((x) => (
          <span key={x} className={`chip acc-chip acc-${levelOn(who, x)}`}>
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

