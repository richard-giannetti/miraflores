import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { supabase } from "../lib/supabase";
import { locale, t, type Key, type Lang } from "../lib/i18n";
import { pickLang, type Multi } from "../lib/checkin";
import { eur } from "../lib/money";
import { load, save } from "../lib/cache";
import type { Villas } from "../lib/villas";
import type { Profile, StaffMember } from "../lib/types";
import { byLabel, courses, useRestaurant, type Course, type DiningTable, type Outlet } from "../lib/restaurant";
import { lineTotal, minutesSince, run, useOutbox, useService, useTick, type Check, type CheckItem } from "../lib/service";
import { allergens as allAllergens } from "./Menu";
import { FloorCanvas } from "./RestaurantSetup";
import { Kitchen } from "./Kitchen";
import { Bill } from "./Bill";
import { Till } from "./Till";
import { Bookings } from "./Bookings";
import { Live } from "./Live";
import { Breakfast } from "./Breakfast";
import { Tips } from "./Tips";
import { hhmm, nowMin, todayISO, toMin, useBookings, type Booking } from "../lib/bookings";
import { Icon } from "./Icon";
import { WaiterLock } from "./WaiterLock";
import { useInHouse, withGuestAllergies, type InHouse } from "../lib/stays";
import { setSelf, setSharedTablet, setWaiter, useActiveWaiter, useIdleLock, useSharedTablet, useWaiters, waiterId, waiterName } from "../lib/waiter";

interface MenuCat {
  id: string;
  name: Multi;
  course: Course;
  station_id: string | null;
  outlet_id: string | null;
  property_id: string | null;
}
interface MenuItem {
  id: string;
  category_id: string;
  name: Multi;
  price: number;
  vat_rate: number;
  allergens: string[];
  available: boolean;
  station_id: string | null;
}

const uid = () => crypto.randomUUID();

// The restaurant tab: the floor plan with live table status, the order pad, and (#restaurant/kitchen) the kitchen
// and bar screen. Waiters, kitchen staff and managers of the hotel restaurant.
export function Restaurant({ lang, profile, villas, me, view }: { lang: Lang; profile: Profile; villas: Villas; me: StaffMember | null; view: string | null }) {
  const r = useRestaurant();
  const [outletId, setOutletId] = useState<string | null>(() => load("outlet"));
  const outlet = r.outlets.find((o) => o.id === outletId) ?? r.outlets[0] ?? null;
  const isManager = profile.role === "owner" || profile.role === "manager";
  // Kitchen staff only see the kitchen screen; floor staff and managers switch between the two.
  const kitchenOnly = !isManager && me?.department === "kitchen";
  const kitchen = (kitchenOnly && view !== "breakfast") || view === "kitchen";
  const till = !kitchenOnly && view === "till";
  const bookings = !kitchenOnly && view === "bookings";
  // The hotel manager (owner/manager login, or the management department) gives discounts and closes the till.
  const boss = isManager || me?.department === "management";
  const live = boss && view === "live";
  const tipsView = boss && view === "tips";
  // The breakfast list is for hotels only; the kitchen sees it too.
  const atHotel = villas.properties.find((p) => p.id === outlet?.property_id)?.kind === "hotel";
  const breakfast = atHotel && view === "breakfast";
  // Shared tablet: each waiter unlocks it with their PIN (the kitchen screen needs no one).
  const shared = useSharedTablet();
  const active = useActiveWaiter();
  const waiters = useWaiters();
  const [tabletDialog, setTabletDialog] = useState(false);
  const locked = shared && !active && !kitchen && !breakfast;
  useEffect(() => setSelf(me), [me]);
  useIdleLock(shared && !!active && !kitchen);

  const pickOutlet = (id: string) => {
    setOutletId(id);
    save("outlet", id);
  };

  if (!outlet)
    return (
      <main className="page">
        <h1 className="title">{t(lang, "tab_restaurant")}</h1>
        <p className="muted">{t(lang, "noOutlets")}</p>
      </main>
    );

  return (
    <main className="page service-page">
      <div className="page-head">
        <h1 className="title">{outlet.name}</h1>
        <div className="nav">
          {r.outlets.length > 1 && (
            <div className="segmented">
              {r.outlets.map((o) => (
                <button key={o.id} className={o.id === outlet.id ? "on" : ""} onClick={() => pickOutlet(o.id)}>
                  {o.name}
                </button>
              ))}
            </div>
          )}
          {!kitchenOnly && (
            <div className="segmented">
              <a className={`seg-link${kitchen || till || bookings || live || tipsView || breakfast ? "" : " on"}`} href="#restaurant">
                {t(lang, "floor")}
              </a>
              <a className={`seg-link${bookings ? " on" : ""}`} href="#restaurant/bookings">
                {t(lang, "bookingsTab")}
              </a>
              <a className={`seg-link${kitchen ? " on" : ""}`} href="#restaurant/kitchen">
                {t(lang, "kitchenScreen")}
              </a>
              <a className={`seg-link${till ? " on" : ""}`} href="#restaurant/till">
                {t(lang, "till")}
              </a>
              {atHotel && (
                <a className={`seg-link${breakfast ? " on" : ""}`} href="#restaurant/breakfast">
                  {t(lang, "breakfastTab")}
                </a>
              )}
              {boss && (
                <a className={`seg-link${live ? " on" : ""}`} href="#restaurant/live">
                  {t(lang, "liveView")}
                </a>
              )}
              {boss && (
                <a className={`seg-link${tipsView ? " on" : ""}`} href="#restaurant/tips">
                  {t(lang, "tipsTab")}
                </a>
              )}
            </div>
          )}
          {kitchenOnly && atHotel && (
            <div className="segmented">
              <a className={`seg-link${kitchen ? " on" : ""}`} href="#restaurant/kitchen">
                {t(lang, "kitchenScreen")}
              </a>
              <a className={`seg-link${breakfast ? " on" : ""}`} href="#restaurant/breakfast">
                {t(lang, "breakfastTab")}
              </a>
            </div>
          )}
          {!kitchenOnly && shared && active && (
            <button className="small-btn waiter-chip" onClick={() => setWaiter(null)} title={t(lang, "lockTablet")}>
              <Icon name="lock" size={14} /> {active.name}
            </button>
          )}
          {!kitchenOnly && !locked && (
            <button className="icon-btn" onClick={() => setTabletDialog(true)} aria-label={t(lang, "sharedTablet")}>
              <Icon name="team" size={18} />
            </button>
          )}
        </div>
      </div>
      {tabletDialog && <SharedTabletDialog lang={lang} shared={shared} onClose={() => setTabletDialog(false)} onOpenTeam={waiters.refresh} />}
      {locked ? (
        <WaiterLock lang={lang} waiters={waiters.list} />
      ) : kitchen ? (
        <Kitchen key={outlet.id} lang={lang} villas={villas} r={r} outlet={outlet} />
      ) : breakfast ? (
        <Breakfast key={outlet.id} lang={lang} villas={villas} outlet={outlet} />
      ) : tipsView ? (
        <Tips key={outlet.id} lang={lang} outlets={r.outlets} outlet={outlet} />
      ) : live ? (
        <Live key={outlet.id} lang={lang} villas={villas} r={r} outlet={outlet} />
      ) : bookings ? (
        <Bookings key={outlet.id} lang={lang} villas={villas} r={r} outlet={outlet} boss={boss} />
      ) : till ? (
        <Till key={outlet.id} lang={lang} villas={villas} outlet={outlet} canClose={boss} />
      ) : (
        <Floor key={outlet.id} lang={lang} villas={villas} r={r} outlet={outlet} boss={boss} />
      )}
    </main>
  );
}

// Menu for one outlet: its own categories, and those shared by every outlet of the property.
function useMenu(outlet: Outlet) {
  const [cats, setCats] = useState<MenuCat[]>(() => load(`menu-cats:${outlet.id}`) ?? []);
  const [items, setItems] = useState<MenuItem[]>(() => load(`menu-items:${outlet.id}`) ?? []);
  useEffect(() => {
    const refresh = async () => {
      const c = await supabase.from("menu_categories").select("id, name, course, station_id, outlet_id, property_id").is("deleted_at", null).order("sort");
      if (c.error) return;
      const mine = (c.data as MenuCat[]).filter((x) => (x.outlet_id ? x.outlet_id === outlet.id : !x.property_id || x.property_id === outlet.property_id));
      const i = mine.length
        ? await supabase.from("menu_items").select("id, category_id, name, price, vat_rate, allergens, available, station_id").is("deleted_at", null).in("category_id", mine.map((x) => x.id)).order("sort")
        : { data: [], error: null };
      if (i.error) return;
      setCats(mine);
      setItems(i.data as MenuItem[]);
      save(`menu-cats:${outlet.id}`, mine);
      save(`menu-items:${outlet.id}`, i.data);
    };
    refresh();
    // Sold-out switches from the kitchen reach every tablet at once.
    const channel = supabase.channel(`menu:${outlet.id}`).on("postgres_changes", { event: "*", schema: "public", table: "menu_items" }, refresh).subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [outlet.id, outlet.property_id]);
  return { cats, items };
}

// What a table shows on the plan, from its open check.
function tableState(items: CheckItem[]) {
  const live = items.filter((i) => i.status !== "void");
  if (!live.length) return "seated";
  if (live.some((i) => i.status === "ready")) return "ready";
  if (live.some((i) => i.status === "sent")) return "ordered";
  if (live.every((i) => i.status === "served")) return "served";
  return "seated";
}

function Floor({ lang, villas, r, outlet, boss }: { lang: Lang; villas: Villas; r: ReturnType<typeof useRestaurant>; outlet: Outlet; boss: boolean }) {
  const s = useService(outlet.id);
  const stays = useInHouse(outlet.property_id);
  const box = useOutbox();
  const now = useTick();
  const zones = r.zones.filter((z) => z.outlet_id === outlet.id);
  const [zoneId, setZoneId] = useState<string | null>(() => load("zone"));
  const zone = zones.find((z) => z.id === zoneId) ?? zones[0] ?? null;
  const [openId, setOpenId] = useState<string | null>(null);
  const [seating, setSeating] = useState<DiningTable | "tab" | null>(null);
  // Today's bookings, loaded when the floor opens (the bookings screen is the live one).
  const bk = useBookings(outlet.id, todayISO(), false);
  const bookingFor = (tableId: string) => {
    const m = nowMin();
    return bk.list.find((b) => b.status === "booked" && b.table_id === tableId && b.at && toMin(b.at) - m <= 90 && toMin(b.at) - m >= -45) ?? null;
  };

  // Server rows plus anything still waiting in this tablet's outbox.
  const checks = useMemo(() => [...s.checks, ...box.pendingChecks.filter((p) => p.outlet_id === outlet.id && !s.checks.some((c) => c.id === p.id))], [s.checks, box.pendingChecks, outlet.id]);
  const items = useMemo(() => [...s.items.map((i) => (box.pendingIds.has(i.id) ? { ...i, pending: true } : i)), ...box.pendingItems.filter((p) => !s.items.some((i) => i.id === p.id))], [s.items, box]);
  const itemsOf = (checkId: string) => items.filter((i) => i.check_id === checkId);
  const checkOn = (tableId: string) => checks.find((c) => c.table_id === tableId && c.status === "open");
  const open = checks.find((c) => c.id === openId && c.status === "open") ?? null;
  const tables = zone ? r.tables.filter((x) => x.zone_id === zone.id).sort(byLabel) : [];
  const tabs = checks.filter((c) => !c.table_id && c.status === "open");

  async function seat(table: DiningTable | null, covers: number, name: string, booking?: Booking) {
    // A booking made for an in-house guest brings the stay along, with the allergies they gave at check-in.
    const guest = booking?.reservation_id ? stays.list.find((g) => g.reservation_id === booking.reservation_id) : undefined;
    const row = {
      id: uid(),
      outlet_id: outlet.id,
      table_id: table?.id ?? null,
      covers,
      name,
      status: "open" as const,
      opened_at: new Date().toISOString(),
      allergies: guest ? withGuestAllergies({}, guest) : {},
      note: [booking?.notes, guest?.diet_note].filter(Boolean).join(" · "),
      waiter_id: waiterId(),
      reservation_id: guest?.reservation_id ?? null,
    };
    setSeating(null);
    s.setChecks((l) => [...l, row as Check]);
    const err = await run({ kind: "check", row });
    if (err) {
      s.refresh();
      return alert(err);
    }
    if (booking) await supabase.from("dining_bookings").update({ status: "seated", check_id: row.id }).eq("id", booking.id);
    setOpenId(row.id);
  }

  if (open)
    return (
      <OrderPad
        lang={lang}
        villas={villas}
        r={r}
        outlet={outlet}
        check={open}
        boss={boss}
        items={itemsOf(open.id)}
        freeTables={r.tables.filter((x) => zones.some((z) => z.id === x.zone_id) && !checkOn(x.id)).sort(byLabel)}
        stays={stays.list}
        onLocal={(f) => s.setItems(f)}
        onCheck={(patch) => s.setChecks((l) => l.map((c) => (c.id === open.id ? { ...c, ...patch } : c)))}
        onBack={() => setOpenId(null)}
        refresh={s.refresh}
      />
    );

  return (
    <>
      {box.count > 0 && (
        <p className="banner">
          <Icon name="clock" size={16} /> {t(lang, "outboxWaiting").replace("{n}", String(box.count))}
        </p>
      )}
      {!zones.length && <p className="muted">{t(lang, "zonesEmpty")}</p>}
      {zone && (
        <article className="panel">
          <div className="toolbar">
            {zones.length > 1 ? (
              <div className="segmented">
                {zones.map((z) => (
                  <button
                    key={z.id}
                    className={z.id === zone.id ? "on" : ""}
                    onClick={() => {
                      setZoneId(z.id);
                      save("zone", z.id);
                    }}
                  >
                    {z.name}
                  </button>
                ))}
              </div>
            ) : (
              <strong>{zone.name}</strong>
            )}
            <span className="legend">
              {(["free", "booked", "seated", "ordered", "ready", "served"] as const).map((k) => (
                <span key={k} className="legend-item">
                  <span className={`dot-st st-${k}`} /> {t(lang, `st_${k}` as Key)}
                </span>
              ))}
            </span>
          </div>
          <FloorCanvas
            tables={tables}
            emptyText={t(lang, "tablesEmpty")}
            onTap={(tb) => {
              const c = checkOn(tb.id);
              if (c) setOpenId(c.id);
              else setSeating(tb);
            }}
            render={(tb) => {
              const c = checkOn(tb.id);
              if (!c) {
                const b = bookingFor(tb.id);
                return b ? { className: "st-free st-booked", extra: <small>{hhmm(b.at)} · {b.covers}p</small> } : { className: "st-free" };
              }
              const mins = minutesSince(c.opened_at, now);
              return {
                className: `st-${tableState(itemsOf(c.id))}`,
                extra: (
                  <small>
                    {c.covers}p · {mins}′
                  </small>
                ),
              };
            }}
          />
        </article>
      )}

      <article className="panel">
        <h2>
          {t(lang, "barTabs")}
          <button className="small-btn push" onClick={() => setSeating("tab")}>
            <Icon name="plus" size={16} /> {t(lang, "newTab")}
          </button>
        </h2>
        {!tabs.length && <p className="muted small">{t(lang, "noTabs")}</p>}
        <ul className="list">
          {tabs.map((c) => {
            const its = itemsOf(c.id);
            return (
              <li key={c.id} className="item">
                <button className="item-main" onClick={() => setOpenId(c.id)}>
                  <span className={`dot-st st-${tableState(its)}`} />
                  <span>
                    <strong>{c.name}</strong>
                    <small>
                      {minutesSince(c.opened_at, now)}′ · {waiterName(c.waiter_id) ?? villas.team.find((p) => p.id === c.opened_by)?.full_name ?? ""}
                    </small>
                  </span>
                </button>
                <strong>{eur(its.reduce((n, i) => n + lineTotal(i), 0), locale[lang])}</strong>
              </li>
            );
          })}
        </ul>
      </article>

      {seating && (
        <SeatDialog
          lang={lang}
          table={seating === "tab" ? null : seating}
          booking={seating === "tab" ? null : bookingFor(seating.id)}
          onClose={() => setSeating(null)}
          onSeat={(covers, name, booking) => seat(seating === "tab" ? null : seating, covers, name, booking)}
        />
      )}
    </>
  );
}

// How many people sit down (or the bar tab's name).
function SeatDialog({
  lang,
  table,
  booking,
  onClose,
  onSeat,
}: {
  lang: Lang;
  table: DiningTable | null;
  booking: Booking | null;
  onClose: () => void;
  onSeat: (covers: number, name: string, booking?: Booking) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState("");
  const [custom, setCustom] = useState("");
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const go = (n: number) => {
    if (!table && !name.trim()) return;
    onSeat(n, name.trim());
    ref.current?.close();
  };
  const quick = Array.from({ length: Math.max(table?.seats ?? 4, 6) }, (_, i) => i + 1);
  return (
    <dialog ref={ref} className="dialog" onClose={onClose} onCancel={onClose}>
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          go(Number(custom) || (table ? table.seats : 1));
        }}
      >
        <h2>{table ? `${t(lang, "table")} ${table.label}` : t(lang, "newTab")}</h2>
        {!table && (
          <label>
            {t(lang, "tabName")}
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t(lang, "tabNamePlaceholder")} autoFocus />
          </label>
        )}
        {booking && (
          <button
            type="button"
            className="primary big wide"
            onClick={() => {
              onSeat(booking.covers, booking.name, booking);
              ref.current?.close();
            }}
          >
            {t(lang, "seatBooking")}: {booking.name} · {booking.covers}p · {hhmm(booking.at)}
          </button>
        )}
        <p className="field-label">{t(lang, "coversQuestion")}</p>
        <div className="pad-grid">
          {quick.map((n) => (
            <button type="button" key={n} className="big" onClick={() => go(n)}>
              {n}
            </button>
          ))}
        </div>
        <label>
          {t(lang, "otherNumber")}
          <input inputMode="numeric" value={custom} onChange={(e) => setCustom(e.target.value)} />
        </label>
        <div className="actions">
          <span className="spacer" />
          <button type="button" onClick={() => ref.current?.close()}>{t(lang, "close")}</button>
          <button className="primary">{t(lang, "seatThem")}</button>
        </div>
      </form>
    </dialog>
  );
}

function OrderPad({
  lang,
  villas,
  r,
  outlet,
  check,
  boss,
  items,
  freeTables,
  stays,
  onLocal,
  onCheck,
  onBack,
  refresh,
}: {
  lang: Lang;
  villas: Villas;
  r: ReturnType<typeof useRestaurant>;
  outlet: Outlet;
  check: Check;
  boss: boolean;
  items: CheckItem[];
  freeTables: DiningTable[];
  stays: InHouse[];
  onLocal: (f: (l: CheckItem[]) => CheckItem[]) => void;
  onCheck: (patch: Partial<Check>) => void;
  onBack: () => void;
  refresh: () => void;
}) {
  const menu = useMenu(outlet);
  const loc = locale[lang];
  const [seat, setSeat] = useState<number | null>(null);
  const [catId, setCatId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [warn, setWarn] = useState<{ id: string; list: string[] } | null>(null);
  const [line, setLine] = useState<CheckItem | null>(null);
  const [dialog, setDialog] = useState<"allergies" | "move" | "guest" | null>(null);
  const stay = check.reservation_id ? stays.find((g) => g.reservation_id === check.reservation_id) : undefined;
  const [billing, setBilling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const table = r.tables.find((x) => x.id === check.table_id);
  const cat = menu.cats.find((c) => c.id === catId) ?? null;
  const shown = menu.items.filter((i) => i.available && (query ? pickLang(i.name, lang).toLowerCase().includes(query.toLowerCase()) : cat ? i.category_id === cat.id : true));
  const seats = Array.from({ length: Math.max(1, check.covers) }, (_, i) => i + 1);

  // Allergies of whoever the dish is for: the seat's, the whole table's, or anyone's when no seat is chosen.
  const allergic = (forSeat: number | null) => {
    const a = check.allergies ?? {};
    const keys = forSeat ? ["0", String(forSeat)] : Object.keys(a);
    return [...new Set(keys.flatMap((k) => a[k] ?? []))];
  };

  const act = async (op: Parameters<typeof run>[0]) => {
    const err = await run(op);
    if (err) {
      setError(err);
      refresh();
    }
  };

  async function add(m: MenuItem) {
    const c = menu.cats.find((x) => x.id === m.category_id);
    const clash = m.allergens.filter((a) => allergic(seat).includes(a));
    if (clash.length && warn?.id !== m.id) return setWarn({ id: m.id, list: clash });
    setWarn(null);
    setError(null);
    // The same dish for the same seat, not yet sent: one more of it.
    const same = items.find((i) => i.menu_item_id === m.id && i.seat === seat && i.status === "new" && !i.note && !i.pending);
    if (same) {
      onLocal((l) => l.map((i) => (i.id === same.id ? { ...i, qty: i.qty + 1 } : i)));
      return act({ kind: "update", table: "check_items", ids: [same.id], patch: { qty: same.qty + 1 } });
    }
    const row: CheckItem = {
      id: uid(),
      check_id: check.id,
      outlet_id: outlet.id,
      station_id: m.station_id ?? c?.station_id ?? null,
      menu_item_id: m.id,
      // The kitchen reads Spanish.
      name: pickLang(m.name, "es") || pickLang(m.name, lang),
      unit_price: Number(m.price),
      vat_rate: Number(m.vat_rate),
      qty: 1,
      seat,
      course: c?.course ?? "main",
      note: "",
      alert: clash,
      status: "new",
      created_by: null,
      created_at: new Date().toISOString(),
      sent_at: null,
      ready_at: null,
      void_reason: null,
      waiter_id: waiterId(),
    };
    onLocal((l) => [...l, row]);
    // Who, when and the kitchen times are stamped by the database.
    const insert: Partial<CheckItem> = { ...row };
    for (const k of ["created_by", "created_at", "sent_at", "ready_at", "void_reason"] as const) delete insert[k];
    act({ kind: "items", rows: [insert] });
  }

  const setStatus = (ids: string[], status: CheckItem["status"]) => {
    if (!ids.length) return;
    onLocal((l) => l.map((i) => (ids.includes(i.id) ? { ...i, status } : i)));
    act({ kind: "update", table: "check_items", ids, patch: { status } });
  };
  const toSend = items.filter((i) => i.status === "new");
  const total = items.reduce((n, i) => n + lineTotal(i), 0);
  const waiter = waiterName(check.waiter_id) ?? villas.team.find((p) => p.id === check.opened_by)?.full_name;

  if (billing)
    return (
      <Bill
        lang={lang}
        villas={villas}
        r={r}
        outlet={outlet}
        check={check}
        items={items}
        canDiscount={boss}
        onBack={() => {
          setBilling(false);
          refresh();
        }}
        onClosed={() => {
          onCheck({ status: "paid" });
          onBack();
        }}
      />
    );

  return (
    <section className="pad">
      <div className="pad-head">
        <button className="icon-btn" onClick={onBack} aria-label={t(lang, "floor")}>
          <Icon name="left" />
        </button>
        <div>
          <h2 className="title">{table ? `${t(lang, "table")} ${table.label}` : check.name}</h2>
          <p className="muted small">
            {check.covers} {t(lang, "coversWord")} · {minutesSince(check.opened_at)}′{waiter ? ` · ${waiter}` : ""}
          </p>
          {stay && (
            <p className="small stay-line">
              <Icon name="bed" /> {villas.unitName(stay.unit_id)} · {stay.guest_name}
              {stay.board !== "room_only" && <span className="pill">{t(lang, `board_${stay.board}` as Key)}</span>}
              {stay.allergies.length > 0 && <strong className="danger-text"> · {stay.allergies.map((a) => t(lang, `allergen_${a}` as Key)).join(", ")}</strong>}
              {stay.diet_note && <span className="muted"> · {stay.diet_note}</span>}
            </p>
          )}
        </div>
        <span className="spacer" />
        <button className="small-btn" onClick={() => setDialog("allergies")}>
          {t(lang, "allergies")}
          {Object.values(check.allergies ?? {}).some((a) => a.length) && <span className="dot-st st-alert" />}
        </button>
        {stays.length > 0 && (
          <button className="small-btn" onClick={() => setDialog("guest")}>
            {t(lang, "hotelGuest")}
            {stay && <span className="dot-st st-seated" />}
          </button>
        )}
        {table && (
          <button className="small-btn" onClick={() => setDialog("move")}>
            {t(lang, "moveTable")}
          </button>
        )}
        {!items.some((i) => i.status !== "void") && (
          <button
            className="small-btn"
            onClick={async () => {
              const err = await run({ kind: "update", table: "dining_checks", ids: [check.id], patch: { status: "cancelled" } });
              if (err) return setError(err);
              onCheck({ status: "cancelled" });
              onBack();
            }}
          >
            {t(lang, "freeTable")}
          </button>
        )}
      </div>

      <div className="pad-body">
        <div className="pad-menu">
          <div className="seat-row" role="group" aria-label={t(lang, "seat")}>
            <button className={seat === null ? "on" : ""} onClick={() => setSeat(null)}>
              {t(lang, "wholeTable")}
            </button>
            {seats.map((n) => (
              <button key={n} className={seat === n ? "on" : ""} onClick={() => setSeat(n)}>
                {n}
                {(check.allergies?.[String(n)] ?? []).length > 0 && <span className="dot-st st-alert" />}
              </button>
            ))}
          </div>
          <div className="search-box">
            <Icon name="search" size={16} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t(lang, "searchMenu")} />
          </div>
          <div className="cat-row">
            <button className={!cat ? "on" : ""} onClick={() => setCatId(null)}>
              {t(lang, "allDishes")}
            </button>
            {menu.cats.map((c) => (
              <button key={c.id} className={cat?.id === c.id ? "on" : ""} onClick={() => setCatId(c.id)}>
                {pickLang(c.name, lang)}
              </button>
            ))}
          </div>
          {warn && (
            <p className="banner error">
              ⚠ {t(lang, "allergyWarn").replace("{list}", warn.list.map((a) => t(lang, `allergen_${a}` as Key)).join(", "))}
            </p>
          )}
          {!menu.items.length && <p className="muted">{t(lang, "menuForOutletEmpty")}</p>}
          <div className="dish-grid">
            {shown.map((m) => {
              const clash = m.allergens.some((a) => allergic(seat).includes(a));
              return (
                <button key={m.id} className={`dish${clash ? " clash" : ""}${warn?.id === m.id ? " warned" : ""}`} onClick={() => add(m)}>
                  <strong>{pickLang(m.name, lang)}</strong>
                  <small>{eur(Number(m.price), loc)}</small>
                </button>
              );
            })}
          </div>
        </div>

        <aside className="ticket">
          {courses.map((course) => {
            const group = items.filter((i) => i.course === course);
            if (!group.length) return null;
            const fresh = group.filter((i) => i.status === "new");
            const held = group.filter((i) => i.status === "held");
            return (
              <div key={course} className="ticket-group">
                <p className="ticket-course">
                  {t(lang, `course_${course}` as Key)}
                  {fresh.length > 0 && course !== "drink" && (
                    <button className="link" onClick={() => setStatus(fresh.map((i) => i.id), "held")}>
                      {t(lang, "hold")}
                    </button>
                  )}
                  {held.length > 0 && (
                    <button className="link" onClick={() => setStatus(held.map((i) => i.id), "sent")}>
                      {t(lang, "fire")}
                    </button>
                  )}
                </p>
                <ul className="list">
                  {group.map((i) => (
                    <li key={i.id} className={`item line st-${i.status}`}>
                      <button className="item-main" onClick={() => setLine(i)}>
                        <span>
                          <strong>
                            {i.qty} × {i.name}
                          </strong>
                          <small>
                            {[i.seat ? `${t(lang, "seat")} ${i.seat}` : "", i.note, i.alert.length ? `⚠ ${i.alert.map((a) => t(lang, `allergen_${a}` as Key)).join(", ")}` : ""].filter(Boolean).join(" · ")}
                          </small>
                        </span>
                      </button>
                      <span className={`pill st-${i.status}`}>{i.pending ? t(lang, "notSentYet") : t(lang, `item_${i.status}` as Key)}</span>
                      <span className="ticket-price">{eur(lineTotal(i), loc)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          {!items.length && <p className="muted small">{t(lang, "ticketEmpty")}</p>}
          {error && <p className="error small">{error}</p>}
          <div className="ticket-foot">
            <span>{t(lang, "total")}</span>
            <strong>{eur(total, loc)}</strong>
          </div>
          <div className="ticket-btns">
            <button className="primary big" disabled={!toSend.length} onClick={() => setStatus(toSend.map((i) => i.id), "sent")}>
              {t(lang, "sendOrder")}
              {toSend.length > 0 && ` (${toSend.reduce((n, i) => n + i.qty, 0)})`}
            </button>
            <button className="big" disabled={!items.some((i) => i.status !== "void") || items.some((i) => i.pending)} onClick={() => setBilling(true)}>
              {t(lang, "bill")}
            </button>
          </div>
        </aside>
      </div>

      {line && (
        <LineDialog
          lang={lang}
          item={line}
          seats={seats}
          onClose={() => setLine(null)}
          onChange={(patch) => {
            onLocal((l) => l.map((i) => (i.id === line.id ? { ...i, ...patch } : i)));
            act({ kind: "update", table: "check_items", ids: [line.id], patch });
          }}
          onRemove={() => {
            onLocal((l) => l.filter((i) => i.id !== line.id));
            act({ kind: "delete", id: line.id });
          }}
        />
      )}
      {dialog === "allergies" && (
        <AllergyDialog
          lang={lang}
          check={check}
          seats={seats}
          onClose={() => setDialog(null)}
          onSave={(allergies) => {
            onCheck({ allergies });
            act({ kind: "update", table: "dining_checks", ids: [check.id], patch: { allergies } });
          }}
        />
      )}
      {dialog === "guest" && (
        <GuestDialog
          lang={lang}
          villas={villas}
          stays={stays}
          current={check.reservation_id ?? null}
          onClose={() => setDialog(null)}
          onPick={(g) => {
            const patch: Partial<Check> = g
              ? { reservation_id: g.reservation_id, allergies: withGuestAllergies(check.allergies, g), note: [check.note, g.diet_note].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(" · ") }
              : { reservation_id: null };
            onCheck(patch);
            act({ kind: "update", table: "dining_checks", ids: [check.id], patch });
          }}
        />
      )}
      {dialog === "move" && (
        <MoveDialog
          lang={lang}
          tables={freeTables}
          zoneName={(tb) => r.zones.find((z) => z.id === tb.zone_id)?.name ?? ""}
          onClose={() => setDialog(null)}
          onMove={(tb) => {
            onCheck({ table_id: tb.id });
            act({ kind: "update", table: "dining_checks", ids: [check.id], patch: { table_id: tb.id } });
          }}
        />
      )}
    </section>
  );
}

// One line of the order: before it's sent, change quantity, seat and note, or remove it. After, mark it served or void it.
function LineDialog({
  lang,
  item,
  seats,
  onClose,
  onChange,
  onRemove,
}: {
  lang: Lang;
  item: CheckItem;
  seats: number[];
  onClose: () => void;
  onChange: (patch: Partial<CheckItem>) => void;
  onRemove: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const editable = item.status === "new" || item.status === "held";
  const [qty, setQty] = useState(item.qty);
  const [note, setNote] = useState(item.note);
  const [seat, setSeat] = useState(item.seat);
  const [reason, setReason] = useState("");
  const [voiding, setVoiding] = useState(false);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const close = () => ref.current?.close();

  return (
    <dialog ref={ref} className="dialog" onClose={onClose} onCancel={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (editable) onChange({ qty, note: note.trim(), seat });
          close();
        }}
      >
        <h2>{item.name}</h2>
        {editable ? (
          <>
            <div className="stepper">
              <button type="button" onClick={() => setQty(Math.max(1, qty - 1))} aria-label="−">
                −
              </button>
              <strong>{qty}</strong>
              <button type="button" onClick={() => setQty(Math.min(99, qty + 1))} aria-label="+">
                +
              </button>
            </div>
            <div className="seat-row">
              <button type="button" className={seat === null ? "on" : ""} onClick={() => setSeat(null)}>
                {t(lang, "wholeTable")}
              </button>
              {seats.map((n) => (
                <button type="button" key={n} className={seat === n ? "on" : ""} onClick={() => setSeat(n)}>
                  {n}
                </button>
              ))}
            </div>
            <label>
              {t(lang, "kitchenNote")}
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t(lang, "kitchenNotePlaceholder")} />
            </label>
          </>
        ) : (
          <p className="muted">
            {t(lang, `item_${item.status}` as Key)}
            {item.status === "void" && item.void_reason ? ` · ${item.void_reason}` : ""}
          </p>
        )}
        {voiding && (
          <label>
            {t(lang, "voidReason")}
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t(lang, "voidReasonPlaceholder")} autoFocus />
          </label>
        )}
        <div className="actions">
          {editable && (
            <button
              type="button"
              className="danger"
              onClick={() => {
                onRemove();
                close();
              }}
            >
              {t(lang, "remove")}
            </button>
          )}
          {["sent", "ready", "served"].includes(item.status) && (
            <button
              type="button"
              className={voiding ? "danger confirm" : "danger"}
              onClick={() => {
                if (!voiding) return setVoiding(true);
                if (!reason.trim()) return;
                onChange({ status: "void", void_reason: reason.trim(), void_waiter_id: waiterId() });
                close();
              }}
            >
              {voiding ? t(lang, "confirmVoid") : t(lang, "voidItem")}
            </button>
          )}
          <span className="spacer" />
          {item.status === "ready" && (
            <button
              type="button"
              onClick={() => {
                onChange({ status: "served" });
                close();
              }}
            >
              {t(lang, "markServed")}
            </button>
          )}
          <button type="button" onClick={close}>
            {t(lang, "close")}
          </button>
          {editable && <button className="primary">{t(lang, "save")}</button>}
        </div>
      </form>
    </dialog>
  );
}

// Allergies per seat ("0" = the whole table); dishes containing them are flagged on the pad and in red in the kitchen.
function AllergyDialog({ lang, check, seats, onClose, onSave }: { lang: Lang; check: Check; seats: number[]; onClose: () => void; onSave: (a: Record<string, string[]>) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [map, setMap] = useState<Record<string, string[]>>(check.allergies ?? {});
  const [who, setWho] = useState("0");
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const list = map[who] ?? [];
  const toggle = (a: string) => setMap({ ...map, [who]: list.includes(a) ? list.filter((x) => x !== a) : [...list, a] });
  return (
    <dialog ref={ref} className="dialog" onClose={onClose} onCancel={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave(Object.fromEntries(Object.entries(map).filter(([, v]) => v.length)));
          ref.current?.close();
        }}
      >
        <h2>{t(lang, "allergies")}</h2>
        <div className="seat-row">
          <button type="button" className={who === "0" ? "on" : ""} onClick={() => setWho("0")}>
            {t(lang, "wholeTable")}
          </button>
          {seats.map((n) => (
            <button type="button" key={n} className={who === String(n) ? "on" : ""} onClick={() => setWho(String(n))}>
              {n}
              {(map[String(n)] ?? []).length > 0 && <span className="dot-st st-alert" />}
            </button>
          ))}
        </div>
        <div className="allergen-grid">
          {allAllergens.map((a) => (
            <label key={a} className="inline small">
              <input type="checkbox" checked={list.includes(a)} onChange={() => toggle(a)} /> {t(lang, `allergen_${a}` as Key)}
            </label>
          ))}
        </div>
        <div className="actions">
          <span className="spacer" />
          <button type="button" onClick={() => ref.current?.close()}>{t(lang, "close")}</button>
          <button className="primary">{t(lang, "save")}</button>
        </div>
      </form>
    </dialog>
  );
}

function MoveDialog({ lang, tables, zoneName, onClose, onMove }: { lang: Lang; tables: DiningTable[]; zoneName: (t: DiningTable) => string; onClose: () => void; onMove: (t: DiningTable) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} className="dialog" onClose={onClose} onCancel={onClose}>
      <form method="dialog">
        <h2>{t(lang, "moveTo")}</h2>
        {!tables.length && <p className="muted">{t(lang, "noFreeTables")}</p>}
        <div className="pad-grid">
          {tables.map((tb) => (
            <button
              type="button"
              key={tb.id}
              className="big"
              title={zoneName(tb)}
              onClick={() => {
                onMove(tb);
                ref.current?.close();
              }}
            >
              {tb.label}
            </button>
          ))}
        </div>
        <div className="actions">
          <span className="spacer" />
          <button>{t(lang, "close")}</button>
        </div>
      </form>
    </dialog>
  );
}

// Per device: turn on PINs for a tablet that several waiters share.
function SharedTabletDialog({ lang, shared, onClose, onOpenTeam }: { lang: Lang; shared: boolean; onClose: () => void; onOpenTeam: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
    onOpenTeam();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <dialog ref={ref} className="dialog" onClose={onClose} onCancel={onClose}>
      <form onSubmit={(e) => e.preventDefault()}>
        <h2>{t(lang, "sharedTablet")}</h2>
        <p className="muted">{t(lang, "sharedTabletHint")}</p>
        <div className="actions">
          <span className="spacer" />
          <button type="button" onClick={() => ref.current?.close()}>
            {t(lang, "close")}
          </button>
          <button
            type="button"
            className={shared ? "danger" : "primary"}
            onClick={() => {
              setSharedTablet(!shared);
              ref.current?.close();
            }}
          >
            {shared ? t(lang, "sharedTabletOff") : t(lang, "sharedTabletOn")}
          </button>
        </div>
      </form>
    </dialog>
  );
}

// Link the table to a hotel guest checked in now: their allergies join the table's, and the bill can charge the room.
function GuestDialog({
  lang,
  villas,
  stays,
  current,
  onClose,
  onPick,
}: {
  lang: Lang;
  villas: Villas;
  stays: InHouse[];
  current: string | null;
  onClose: () => void;
  onPick: (g: InHouse | null) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const needle = q.trim().toLowerCase();
  const shown = stays.filter((g) => !needle || `${villas.unitName(g.unit_id)} ${g.guest_name}`.toLowerCase().includes(needle));
  const pick = (g: InHouse | null) => {
    onPick(g);
    ref.current?.close();
  };
  return (
    <dialog ref={ref} className="dialog" onClose={onClose} onCancel={onClose}>
      <form method="dialog">
        <h2>{t(lang, "hotelGuest")}</h2>
        <p className="muted small">{t(lang, "hotelGuestHint")}</p>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t(lang, "roomOrName")} autoFocus />
        <ul className="list guest-pick">
          {shown.map((g) => (
            <li key={g.reservation_id}>
              <button type="button" className={`item${g.reservation_id === current ? " on" : ""}`} onClick={() => pick(g)}>
                <span className="item-main">
                  <span>
                    <strong>
                      {villas.unitName(g.unit_id)} · {g.guest_name}
                    </strong>
                    <small>
                      {g.adults + g.children}p
                      {g.allergies.length > 0 && <span className="danger-text"> · {g.allergies.map((a) => t(lang, `allergen_${a}` as Key)).join(", ")}</span>}
                      {g.diet_note && ` · ${g.diet_note}`}
                    </small>
                  </span>
                </span>
              </button>
            </li>
          ))}
          {!shown.length && <li className="muted small">{t(lang, "noInHouse")}</li>}
        </ul>
        <div className="actions">
          {current && (
            <button type="button" onClick={() => pick(null)}>
              {t(lang, "unlinkGuest")}
            </button>
          )}
          <span className="spacer" />
          <button type="button" onClick={() => ref.current?.close()}>
            {t(lang, "close")}
          </button>
        </div>
      </form>
    </dialog>
  );
}
