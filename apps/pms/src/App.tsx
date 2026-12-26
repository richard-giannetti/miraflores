import { useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { needsCode, signOut, supabase } from "./lib/supabase";
import { initialLang, langs, t, type Lang } from "./lib/i18n";
import { load, reopen, save, wipe } from "./lib/cache";
import type { Profile, StaffMember } from "./lib/types";
import { STAFF_FIELDS } from "./lib/staff";
import { canOpen, menuGroups, tabs, useDeptRules, type Group, type Tab } from "./lib/access";
import { useUpdateAvailable } from "./lib/update";
import { Login } from "./components/Login";
import { CodeStep } from "./components/TwoStep";
import { Calendar } from "./components/Calendar";
import { Today } from "./components/Today";
import { Tasks } from "./components/Tasks";
import { Guests } from "./components/Guests";
import { Invoices } from "./components/Invoices";
import { Settings } from "./components/Settings";
import { Staff } from "./components/Staff";
import { MyTime } from "./components/MyTime";
import { ChangePassword } from "./components/ChangePassword";
import { Maintenance } from "./components/Maintenance";
import { Money } from "./components/Money";
import { Rates } from "./components/Rates";
import { Restaurant } from "./components/Service";
import { Avatar, Icon, type IconName } from "./components/Icon";
import { useVillas } from "./lib/villas";
import { ThemeButton } from "./components/ThemeButton";

// Not in the groups: Settings sits at the bottom of the sidebar, "More" is the phone's full menu.
const hiddenTabs: Tab[] = ["settings", "more"];
// The menu's hierarchy and who may open what come from lib/access (shared with Team → Access).
const groupIcon: Record<Group, IconName> = { bookings: "calendar", operations: "cleaning", finance: "money", people: "team" };
const groups = menuGroups.map((g) => ({ ...g, icon: groupIcon[g.id] }));
// The phone's bottom bar has room for this many buttons.
const BOTTOM_SLOTS = 5;
// "#invoices/<id>" opens one invoice; "#staff/schedule" a part of the team screen.
// No hash: each login's home screen (see Workspace).
const route = (): { tab: Tab | null; id: string | null } => {
  const [h, id] = location.hash.slice(1).split("/") as [Tab, string | undefined];
  return { tab: tabs.includes(h) ? h : null, id: id ?? null };
};

export function App() {
  const [lang, setLang] = useState<Lang>(initialLang);
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  // The team record linked to this login, if any: its department picks the screens, and it can clock in.
  const [me, setMe] = useState<StaffMember | null>(() => load("me"));
  // Two-step login was switched on from another device: this session doesn't know yet, but the server does.
  const [codeAsked, setCodeAsked] = useState(false);
  const askCode = !!session && (codeAsked || needsCode(session));

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem("lang", lang);
    } catch {}
  }, [lang]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === "SIGNED_OUT") {
        wipe();
        setMe(null);
        setCodeAsked(false);
      } else if (s) reopen();
      setSession(s);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) {
      setProfile(session === null ? null : undefined);
      return;
    }
    if (askCode) return setProfile(undefined);
    Promise.all([
      supabase.from("profiles").select("id, full_name, role, language, must_change_password").eq("id", session.user.id).maybeSingle(),
      supabase.from("staff_members").select(STAFF_FIELDS).eq("user_id", session.user.id).is("deleted_at", null).maybeSingle(),
    ]).then(async ([{ data, error }, s]) => {
      if (error) return setProfile(load<Profile>("profile")); // offline: last known profile
      if (!data) {
        const { data: fresh } = await supabase.auth.getUser();
        if (fresh.user && needsCode({ ...session, user: fresh.user })) return setCodeAsked(true);
      }
      save("profile", data);
      setProfile(data as Profile | null);
      if (!s.error) {
        save("me", s.data);
        setMe(s.data as StaffMember | null);
      }
    });
  }, [session, askCode]);

  const langPicker = (
    <div className="langs" role="group" aria-label="Language">
      {langs.map((l) => (
        <button key={l} className={l === lang ? "on" : ""} onClick={() => setLang(l)}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );

  if (session && askCode) return <CodeStep lang={lang} onDone={() => setCodeAsked(false)} />;
  if (session === undefined || (session && profile === undefined)) return <div className="splash"><img src="/logo.png" alt="Miraflores" /></div>;
  if (!session) return <Login lang={lang} langPicker={langPicker} />;
  if (!profile)
    return (
      <div className="splash">
        <img src="/logo.png" alt="Miraflores" />
        <p>{t(lang, "noAccess")}</p>
        <button onClick={signOut}>{t(lang, "signOut")}</button>
      </div>
    );
  if (profile.must_change_password) return <ChangePassword lang={lang} onDone={() => setProfile({ ...profile, must_change_password: false })} />;
  return <Workspace lang={lang} profile={profile} me={me} langPicker={langPicker} />;
}

const tabIcon: Record<Tab, IconName> = {
  today: "today",
  restaurant: "utensils",
  calendar: "calendar",
  cleaning: "cleaning",
  maintenance: "wrench",
  guests: "guests",
  invoices: "invoices",
  money: "money",
  rates: "tag",
  staff: "team",
  me: "clock",
  settings: "settings",
  more: "more",
};

function Workspace({ lang, profile, me, langPicker }: { lang: Lang; profile: Profile; me: StaffMember | null; langPicker: ReactNode }) {
  const villas = useVillas();
  const [{ tab: askedTab, id }, setRoute] = useState(route);
  const isManager = profile.role === "owner" || profile.role === "manager";
  // The restaurant tab appears once the hotel has an outlet (Settings → Restaurant and bar).
  const [hasOutlets, setHasOutlets] = useState<boolean>(() => !!load<unknown[]>("outlets")?.length);
  useEffect(() => {
    supabase
      .from("outlets")
      .select("id")
      .is("deleted_at", null)
      .limit(1)
      .then(({ data }) => data && setHasOutlets(data.length > 0));
  }, []);
  // Waiters and cooks start on the restaurant screen; everyone else on Today.
  const home: Tab = me && ["restaurant", "kitchen"].includes(me.department) && hasOutlets ? "restaurant" : "today";
  const asked = askedTab ?? home;
  // Owners and managers see everything; a staff login sees its department's screens (cleaning without a team record).
  // Which screens each department sees (Team → App access).
  const { rules } = useDeptRules();
  const allowed = (x: Tab) => canOpen({ role: profile.role, department: me?.department ?? null }, x, rules, { hasOutlets, hasRecord: !!me });
  const visible = tabs.filter((x) => allowed(x) && !hiddenTabs.includes(x));
  const tab: Tab = allowed(asked) ? asked : "today";

  useEffect(() => {
    const onHash = () => setRoute(route());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // Desktop sidebar folded to icons only; remembered on this device.
  const [narrow, setNarrow] = useState(() => localStorage.getItem("sidebarNarrow") === "1");
  const toggleNarrow = () =>
    setNarrow((n) => {
      localStorage.setItem("sidebarNarrow", n ? "0" : "1");
      return !n;
    });

  // Close a sheet when the screen changes.
  const [sheet, setSheet] = useState<Group | "account" | null>(null);
  useEffect(() => setSheet(null), [tab, id]);

  const link = (x: Tab, on = x === tab) => (
    <a key={x} href={`#${x}`} className={on ? "on" : ""} aria-current={on ? "page" : undefined} title={t(lang, `tab_${x}`)}>
      <Icon name={tabIcon[x]} />
      <span>{t(lang, x === "settings" ? "settings" : `tab_${x}`)}</span>
    </a>
  );
  // The groups with what this login may see in them, in order (empty groups are left out).
  const shown = groups.map((g) => ({ ...g, tabs: g.tabs.filter((x) => visible.includes(x)) })).filter((g) => g.tabs.length);

  // Desktop sidebar: Today, then each group under its heading, then Settings at the bottom.
  const sideNav = (
    <>
      {visible.includes("today") && link("today")}
      {shown.map((g) => (
        <div key={g.id} className="nav-group" role="group" aria-labelledby={`grp-${g.id}`}>
          <p className="nav-heading" id={`grp-${g.id}`}>{t(lang, `grp_${g.id}`)}</p>
          {g.tabs.map((x) => link(x))}
        </div>
      ))}
    </>
  );

  // Phone bottom bar: everything when it fits; otherwise Today, Calendar, then the groups (each opens a sheet)
  // and "More" with the whole menu.
  const direct = visible.length <= BOTTOM_SLOTS;
  const firstTabs = (["today", "calendar"] as Tab[]).filter((x) => visible.includes(x));
  // Which groups get a button first: day-to-day work and money; the rest is under "More".
  const slotOrder: Group[] = ["operations", "finance", "bookings", "people"];
  const groupSlots = direct
    ? []
    : shown
        .filter((g) => !g.tabs.every((x) => firstTabs.includes(x)))
        .sort((a, b) => slotOrder.indexOf(a.id) - slotOrder.indexOf(b.id))
        .slice(0, BOTTOM_SLOTS - 1 - firstTabs.length);
  const groupButton = (g: (typeof shown)[number]) => {
    const rest = g.tabs.filter((x) => !firstTabs.includes(x));
    const on = rest.includes(tab);
    // A group with a single screen is just a link to it.
    if (rest.length === 1) return link(rest[0]);
    return (
      <button key={g.id} className={`nav-btn${on || sheet === g.id ? " on" : ""}`} onClick={() => setSheet(sheet === g.id ? null : g.id)} aria-expanded={sheet === g.id} aria-haspopup="menu">
        <Icon name={g.icon} />
        <span>{t(lang, `grp_${g.id}`)}</span>
      </button>
    );
  };
  const inSlots = [...firstTabs, ...groupSlots.flatMap((g) => g.tabs)];
  const bottomLinks = direct
    ? visible.map((x) => link(x))
    : [...firstTabs.map((x) => link(x)), ...groupSlots.map(groupButton), link("more", tab === "more" || tab === "settings" || !inSlots.includes(tab))];
  const sheetGroup = shown.find((g) => g.id === sheet);

  const updateReady = useUpdateAvailable();
  const signOutBtn = (
    <button className="icon-btn" onClick={signOut} aria-label={t(lang, "signOut")} title={t(lang, "signOut")}>
      <Icon name="logout" />
    </button>
  );
  const title = tab === "settings" ? t(lang, "settings") : t(lang, `tab_${tab}`);

  return (
    <div className={`shell${narrow ? " narrow" : ""}`}>
      {/* Desktop: a floating glass sidebar (macOS 26 Window + Sidebar). */}
      <aside className="sidebar">
        <div className="sidebar-head">
          <a className="brand" href="#today" aria-label="Miraflores">
            <img src="/logo.png" alt="" />
          </a>
          <button className="icon-btn sidebar-toggle" onClick={toggleNarrow} aria-expanded={!narrow} aria-label={t(lang, narrow ? "sidebarShow" : "sidebarHide")} title={t(lang, narrow ? "sidebarShow" : "sidebarHide")}>
            <Icon name="sidebar" />
          </button>
        </div>
        <nav className="nav-side">{sideNav}</nav>
        {isManager && <nav className="nav-side nav-settings">{link("settings")}</nav>}
        <div className="sidebar-foot">
          {langPicker}
          <div className="sidebar-me">
            <Avatar name={profile.full_name || "?"} />
            <span className="sidebar-name">{profile.full_name}</span>
            <ThemeButton lang={lang} />
            {signOutBtn}
          </div>
        </div>
      </aside>
      {/* Phones and tablets: logo, the screen's name, and the account button; the menu is at the bottom. */}
      <header className="top">
        <a className="brand" href="#today" aria-label="Miraflores">
          <img src="/logo.png" alt="" />
        </a>
        <strong className="top-title">{title}</strong>
        <button className="avatar-btn" onClick={() => setSheet(sheet === "account" ? null : "account")} aria-label={t(lang, "account")} aria-expanded={sheet === "account"}>
          <Avatar name={profile.full_name || "?"} />
        </button>
      </header>
      <div className="content">
        {updateReady && (
          <div className="banner update-banner" role="status">
            <span>{t(lang, "updateReady")}</span>
            <button className="primary" onClick={() => window.location.reload()}>
              {t(lang, "updateReload")}
            </button>
          </div>
        )}
        {tab === "today" && <Today lang={lang} profile={profile} villas={villas} me={me} view={id} />}
        {tab === "restaurant" && <Restaurant lang={lang} profile={profile} villas={villas} me={me} view={id} />}
        {tab === "calendar" && <Calendar lang={lang} role={profile.role} villas={villas} view={id} />}
        {tab === "cleaning" && <Tasks lang={lang} profile={profile} villas={villas} />}
        {tab === "maintenance" && <Maintenance lang={lang} profile={profile} villas={villas} view={id} />}
        {tab === "guests" && isManager && <Guests lang={lang} />}
        {tab === "invoices" && isManager && <Invoices lang={lang} profile={profile} openId={id} />}
        {tab === "money" && isManager && <Money lang={lang} villas={villas} view={id} />}
        {tab === "rates" && isManager && <Rates lang={lang} villas={villas} />}
        {tab === "staff" && isManager && <Staff lang={lang} profile={profile} villas={villas} view={id} />}
        {tab === "me" && <MyTime lang={lang} me={me} villas={villas} />}
        {tab === "settings" && isManager && <Settings lang={lang} villas={villas} profile={profile} section={id} />}
        {tab === "more" && (
          <main className="page narrow more-page">
            <h1 className="title">{t(lang, "tab_more")}</h1>
            {[{ id: "home" as const, tabs: visible.includes("today") ? (["today"] as Tab[]) : [] }, ...shown].map(
              (g) =>
                g.tabs.length > 0 && (
                  <section key={g.id}>
                    {g.id !== "home" && <h2 className="more-heading">{t(lang, `grp_${g.id}`)}</h2>}
                    <ul className="list panel more-list">
                      {g.tabs.map((x) => (
                        <li key={x} className="item">
                          <a className="item-main" href={`#${x}`}>
                            <span className="h-icon"><Icon name={tabIcon[x]} /></span>
                            <span><strong>{t(lang, `tab_${x}`)}</strong></span>
                          </a>
                          <Icon name="right" size={16} />
                        </li>
                      ))}
                    </ul>
                  </section>
                ),
            )}
            {isManager && (
              <ul className="list panel more-list">
                <li className="item">
                  <a className="item-main" href="#settings">
                    <span className="h-icon"><Icon name="settings" /></span>
                    <span><strong>{t(lang, "settings")}</strong></span>
                  </a>
                  <Icon name="right" size={16} />
                </li>
              </ul>
            )}
          </main>
        )}
      </div>
      <nav className="nav-bottom">{bottomLinks}</nav>

      {/* Phone sheets: a group's screens, or the account (language, appearance, settings, sign out). */}
      {sheet && <div className="sheet-backdrop" onClick={() => setSheet(null)} />}
      {sheetGroup && (
        <div className="sheet" role="menu" aria-label={t(lang, `grp_${sheetGroup.id}`)}>
          <p className="sheet-title">{t(lang, `grp_${sheetGroup.id}`)}</p>
          <ul className="list">
            {sheetGroup.tabs.map((x) => (
              <li key={x} className={`item${x === tab ? " on" : ""}`}>
                <a className="item-main" href={`#${x}`} role="menuitem">
                  <span className="h-icon"><Icon name={tabIcon[x]} /></span>
                  <span><strong>{t(lang, `tab_${x}`)}</strong></span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      {sheet === "account" && (
        <div className="sheet" role="dialog" aria-label={t(lang, "account")}>
          <div className="sheet-me">
            <Avatar name={profile.full_name || "?"} />
            <strong>{profile.full_name}</strong>
          </div>
          <div className="sheet-row">
            <span>{t(lang, "language")}</span>
            {langPicker}
          </div>
          <div className="sheet-row">
            <span>{t(lang, "appearance")}</span>
            <ThemeButton lang={lang} />
          </div>
          <ul className="list">
            {isManager && (
              <li className="item">
                <a className="item-main" href="#settings">
                  <span className="h-icon"><Icon name="settings" /></span>
                  <span><strong>{t(lang, "settings")}</strong></span>
                </a>
              </li>
            )}
            <li className="item">
              <button className="item-main" onClick={signOut}>
                <span className="h-icon danger-icon"><Icon name="logout" /></span>
                <span><strong>{t(lang, "signOut")}</strong></span>
              </button>
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}
