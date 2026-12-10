import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { supabase } from "../lib/supabase";
import { t, type Key, type Lang } from "../lib/i18n";
import type { Villas } from "../lib/villas";
import { byLabel, outletKinds, tableShapes, useRestaurant, type DiningTable, type Outlet, type OutletKind, type Restaurant, type TableShape, type Zone } from "../lib/restaurant";
import { Icon } from "./Icon";

const now = () => new Date().toISOString();

// Settings → Restaurant: the hotel's outlets (restaurant, bar), the stations that prepare orders, and each zone's
// floor plan, where tables are placed by dragging. Owners and managers only.
export function RestaurantSettings({ lang, villas }: { lang: Lang; villas: Villas }) {
  const r = useRestaurant();
  const hotels = villas.properties.filter((p) => p.kind === "hotel");
  const [outletId, setOutletId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<null | { kind: "outlet"; row: Outlet | null } | { kind: "station"; row: { id: string; name: string } | null } | { kind: "zone"; row: Zone | null }>(null);
  const outlet = r.outlets.find((o) => o.id === outletId) ?? r.outlets[0] ?? null;

  if (!hotels.length)
    return (
      <section className="settings-grid">
        <h2 className="title">{t(lang, "set_restaurant")}</h2>
        <p className="muted">{t(lang, "noHotel")}</p>
      </section>
    );

  return (
    <section className="settings-grid">
      <div className="page-head">
        <div>
          <h2 className="title">{t(lang, "set_restaurant")}</h2>
          <p className="muted">{t(lang, "restaurantSetupSub")}</p>
        </div>
        <button className="primary" onClick={() => setDialog({ kind: "outlet", row: null })}>
          <Icon name="plus" size={18} /> {t(lang, "newOutlet")}
        </button>
      </div>

      {!outlet && <p className="muted">{t(lang, "outletsEmpty")}</p>}
      {r.outlets.length > 1 && (
        <div className="segmented" role="tablist">
          {r.outlets.map((o) => (
            <button key={o.id} role="tab" aria-selected={o.id === outlet?.id} className={o.id === outlet?.id ? "on" : ""} onClick={() => setOutletId(o.id)}>
              {o.name}
            </button>
          ))}
        </div>
      )}

      {outlet && (
        <>
          <article className="panel">
            <h2>
              {outlet.name}
              <span className="pill">{t(lang, `outlet_${outlet.kind}` as Key)}</span>
              {hotels.length > 1 && <span className="pill">{villas.properties.find((p) => p.id === outlet.property_id)?.name}</span>}
              <button className="small-btn push" onClick={() => setDialog({ kind: "outlet", row: outlet })}>
                {t(lang, "edit")}
              </button>
            </h2>
            <p className="field-label">{t(lang, "stations")}</p>
            <p className="muted small">{t(lang, "stationsHint")}</p>
            <div className="station-list">
              {r.stations
                .filter((s) => s.outlet_id === outlet.id)
                .map((s) => (
                  <button key={s.id} className="station-chip" onClick={() => setDialog({ kind: "station", row: s })}>
                    {s.name}
                  </button>
                ))}
              <button className="station-chip add" onClick={() => setDialog({ kind: "station", row: null })}>
                <Icon name="plus" size={14} /> {t(lang, "newStation")}
              </button>
            </div>
          </article>
          <FloorPlanEditor key={outlet.id} lang={lang} r={r} outlet={outlet} onZone={(row) => setDialog({ kind: "zone", row })} />
        </>
      )}

      {dialog?.kind === "outlet" && (
        <NameDialog
          lang={lang}
          title={dialog.row ? dialog.row.name : t(lang, "newOutlet")}
          name={dialog.row?.name ?? ""}
          placeholder={t(lang, "outletPlaceholder")}
          kind={dialog.row?.kind ?? "restaurant"}
          property={dialog.row?.property_id ?? hotels[0].id}
          properties={hotels.length > 1 ? hotels : undefined}
          onClose={() => setDialog(null)}
          onSave={async (name, kind, property_id) => {
            const values = { name, kind, property_id };
            const res = dialog.row
              ? await supabase.from("outlets").update(values).eq("id", dialog.row.id)
              : await supabase.from("outlets").insert({ ...values, sort: r.outlets.length + 1 }).select("id").single();
            if (!res.error && !dialog.row && res.data) setOutletId((res.data as { id: string }).id);
            return res.error?.message ?? null;
          }}
          onDelete={
            dialog.row &&
            (async () => {
              const id = dialog.row!.id;
              if (r.zones.some((z) => z.outlet_id === id) || r.stations.some((s) => s.outlet_id === id)) return t(lang, "outletNotEmpty");
              const { error } = await supabase.from("outlets").update({ deleted_at: now() }).eq("id", id);
              setOutletId(null);
              return error?.message ?? null;
            })
          }
          onSaved={r.reload}
        />
      )}
      {dialog?.kind === "station" && outlet && (
        <NameDialog
          lang={lang}
          title={dialog.row ? dialog.row.name : t(lang, "newStation")}
          name={dialog.row?.name ?? ""}
          placeholder={t(lang, "stationPlaceholder")}
          onClose={() => setDialog(null)}
          onSave={async (name) => {
            const res = dialog.row
              ? await supabase.from("stations").update({ name }).eq("id", dialog.row.id)
              : await supabase.from("stations").insert({ name, outlet_id: outlet.id, sort: r.stations.filter((s) => s.outlet_id === outlet.id).length + 1 });
            return res.error?.message ?? null;
          }}
          onDelete={
            dialog.row &&
            (async () => {
              // Menu items routed here fall back to their category's station (or none) once it's gone.
              const id = dialog.row!.id;
              await supabase.from("menu_items").update({ station_id: null }).eq("station_id", id);
              await supabase.from("menu_categories").update({ station_id: null }).eq("station_id", id);
              const { error } = await supabase.from("stations").update({ deleted_at: now() }).eq("id", id);
              return error?.message ?? null;
            })
          }
          onSaved={r.reload}
        />
      )}
      {dialog?.kind === "zone" && outlet && (
        <NameDialog
          lang={lang}
          title={dialog.row ? dialog.row.name : t(lang, "newZone")}
          name={dialog.row?.name ?? ""}
          placeholder={t(lang, "zonePlaceholder")}
          onClose={() => setDialog(null)}
          onSave={async (name) => {
            const res = dialog.row
              ? await supabase.from("dining_zones").update({ name }).eq("id", dialog.row.id)
              : await supabase.from("dining_zones").insert({ name, outlet_id: outlet.id, sort: r.zones.filter((z) => z.outlet_id === outlet.id).length + 1 });
            return res.error?.message ?? null;
          }}
          onDelete={
            dialog.row &&
            (async () => {
              const id = dialog.row!.id;
              if (r.tables.some((x) => x.zone_id === id)) return t(lang, "zoneNotEmpty");
              const { error } = await supabase.from("dining_zones").update({ deleted_at: now() }).eq("id", id);
              return error?.message ?? null;
            })
          }
          onSaved={r.reload}
        />
      )}
    </section>
  );
}

// One zone's plan at a time. Drag a table to move it; tap it to edit. Positions are stored in % of the plan,
// so the same plan fits a phone, a tablet and a laptop.
function FloorPlanEditor({ lang, r, outlet, onZone }: { lang: Lang; r: Restaurant; outlet: Outlet; onZone: (z: Zone | null) => void }) {
  const zones = r.zones.filter((z) => z.outlet_id === outlet.id);
  const [zoneId, setZoneId] = useState<string | null>(null);
  const zone = zones.find((z) => z.id === zoneId) ?? zones[0] ?? null;
  const [editing, setEditing] = useState<DiningTable | "new" | null>(null);
  const tables = zone ? r.tables.filter((x) => x.zone_id === zone.id).sort(byLabel) : [];
  const covers = tables.reduce((n, x) => n + x.seats, 0);

  return (
    <article className="panel">
      <h2>
        {t(lang, "floorPlan")}
        {zone && (
          <span className="pill">
            {tables.length} {t(lang, "tablesWord")} · {covers} {t(lang, "coversWord")}
          </span>
        )}
        <button className="small-btn push" onClick={() => onZone(null)}>
          <Icon name="plus" size={16} /> {t(lang, "newZone")}
        </button>
      </h2>
      {!zone && <p className="muted">{t(lang, "zonesEmpty")}</p>}
      {zone && (
        <>
          <div className="toolbar">
            <div className="segmented" role="tablist">
              {zones.map((z) => (
                <button key={z.id} role="tab" aria-selected={z.id === zone.id} className={z.id === zone.id ? "on" : ""} onClick={() => setZoneId(z.id)}>
                  {z.name}
                </button>
              ))}
            </div>
            <div className="nav">
              <button className="small-btn" onClick={() => onZone(zone)}>
                {t(lang, "renameZone")}
              </button>
              <button className="small-btn" onClick={() => setEditing("new")}>
                <Icon name="plus" size={16} /> {t(lang, "newTable")}
              </button>
            </div>
          </div>
          <FloorCanvas
            tables={tables}
            onMove={async (table, x, y) => {
              r.setTables((all) => all.map((a) => (a.id === table.id ? { ...a, x, y } : a)));
              const { error } = await supabase.from("dining_tables").update({ x, y }).eq("id", table.id);
              if (error) r.reload();
            }}
            onTap={(table) => setEditing(table)}
            emptyText={t(lang, "tablesEmpty")}
          />
          <p className="hint">{t(lang, "floorHint")}</p>
        </>
      )}
      {editing && zone && (
        <TableDialog
          lang={lang}
          row={editing === "new" ? null : editing}
          zone={zone}
          suggested={nextLabel(r.tables.filter((x) => zones.some((z) => z.id === x.zone_id)))}
          spot={freeSpot(tables)}
          onClose={() => setEditing(null)}
          onSaved={r.reload}
        />
      )}
    </article>
  );
}

// The plan itself, shared by the editor and (next) the service screen: tables drawn at their position, sized by seats.
export function FloorCanvas({
  tables,
  onMove,
  onTap,
  emptyText,
  render,
}: {
  tables: DiningTable[];
  onMove?: (t: DiningTable, x: number, y: number) => void;
  onTap: (t: DiningTable) => void;
  emptyText: string;
  render?: (t: DiningTable) => { className?: string; extra?: ReactNode };
}) {
  const plan = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; moved: boolean; sx: number; sy: number } | null>(null);
  // The click that ends a drag must not open the table.
  const dragged = useRef(false);

  const pos = (e: ReactPointerEvent) => {
    const box = plan.current!.getBoundingClientRect();
    const clamp = (v: number) => Math.round(Math.min(97, Math.max(3, v)) * 100) / 100;
    return { x: clamp(((e.clientX - box.left) / box.width) * 100), y: clamp(((e.clientY - box.top) / box.height) * 100) };
  };

  return (
    <div className="floor" ref={plan}>
      {!tables.length && <p className="muted floor-empty">{emptyText}</p>}
      {tables.map((tb) => {
        const here = drag?.id === tb.id ? drag : tb;
        const look = render?.(tb);
        return (
          <button
            key={tb.id}
            type="button"
            className={`table shape-${tb.shape} size-${Math.min(4, Math.ceil(tb.seats / 2))}${drag?.id === tb.id && drag.moved ? " dragging" : ""} ${look?.className ?? ""}`}
            style={{ left: `${here.x}%`, top: `${here.y}%` }}
            onPointerDown={(e) => {
              if (!onMove) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              setDrag({ id: tb.id, x: tb.x, y: tb.y, moved: false, sx: e.clientX, sy: e.clientY });
            }}
            onPointerMove={(e) => {
              if (!drag || drag.id !== tb.id) return;
              const moved = drag.moved || Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) > 6;
              setDrag({ ...drag, ...(moved ? pos(e) : {}), moved });
            }}
            onPointerUp={() => {
              dragged.current = drag?.id === tb.id && drag.moved;
              if (dragged.current) onMove?.(tb, drag!.x, drag!.y);
              setDrag(null);
            }}
            onPointerCancel={() => setDrag(null)}
            onClick={() => {
              if (dragged.current) dragged.current = false;
              else onTap(tb);
            }}
          >
            <strong>{tb.label}</strong>
            {look?.extra ?? <small>{tb.seats}</small>}
          </button>
        );
      })}
    </div>
  );
}

// "T12" after "T11"; plain numbers stay numbers.
function nextLabel(all: DiningTable[]) {
  const nums = all.map((x) => /^(\D*)(\d+)$/.exec(x.label)).filter(Boolean) as RegExpExecArray[];
  if (!nums.length) return "1";
  const last = nums.sort((a, b) => Number(a[2]) - Number(b[2]))[nums.length - 1];
  return `${last[1]}${Number(last[2]) + 1}`;
}

// A grid spot not yet taken, so a new table doesn't land on top of another.
function freeSpot(tables: DiningTable[]) {
  for (let i = 0; i < 48; i++) {
    const x = 10 + (i % 8) * 11.4;
    const y = 14 + Math.floor(i / 8) * 15;
    if (!tables.some((tb) => Math.abs(tb.x - x) < 6 && Math.abs(tb.y - y) < 8)) return { x, y };
  }
  return { x: 50, y: 50 };
}

function TableDialog({
  lang,
  row,
  zone,
  suggested,
  spot,
  onClose,
  onSaved,
}: {
  lang: Lang;
  row: DiningTable | null;
  zone: Zone;
  suggested: string;
  spot: { x: number; y: number };
  onClose: () => void;
  onSaved: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [label, setLabel] = useState(row?.label ?? suggested);
  const [seats, setSeats] = useState(String(row?.seats ?? 4));
  const [shape, setShape] = useState<TableShape>(row?.shape ?? "square");
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    ref.current?.showModal();
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const n = Number(seats);
    if (!label.trim()) return setError(t(lang, "nameRequired"));
    if (!Number.isInteger(n) || n < 1 || n > 40) return setError(t(lang, "seatsInvalid"));
    const values = { label: label.trim(), seats: n, shape };
    const { error } = row
      ? await supabase.from("dining_tables").update(values).eq("id", row.id)
      : await supabase.from("dining_tables").insert({ ...values, zone_id: zone.id, ...spot });
    if (error) return setError(error.code === "23505" ? t(lang, "tableLabelTaken") : `${t(lang, "saveFailed")} ${error.message}`);
    onSaved();
    ref.current?.close();
  }

  async function remove() {
    if (!row) return;
    if (!confirming) return setConfirming(true);
    await supabase.from("dining_tables").update({ deleted_at: now() }).eq("id", row.id);
    onSaved();
    ref.current?.close();
  }

  return (
    <dialog ref={ref} className="dialog" onClose={onClose} onCancel={onClose}>
      <form onSubmit={submit}>
        <h2>{row ? `${t(lang, "table")} ${row.label}` : t(lang, "newTable")}</h2>
        <div className="two">
          <label>
            {t(lang, "tableLabel")}
            <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={12} autoFocus />
          </label>
          <label>
            {t(lang, "seats")}
            <input inputMode="numeric" value={seats} onChange={(e) => setSeats(e.target.value)} />
          </label>
        </div>
        <div className="segmented">
          {tableShapes.map((s) => (
            <button type="button" key={s} className={s === shape ? "on" : ""} onClick={() => setShape(s)}>
              {t(lang, `shape_${s}` as Key)}
            </button>
          ))}
        </div>
        {error && <p className="error small">{error}</p>}
        <div className="actions">
          {row && (
            <button type="button" className={confirming ? "danger confirm" : "danger"} onClick={remove}>
              {confirming ? t(lang, "confirmDeleteTable") : t(lang, "delete")}
            </button>
          )}
          <span className="spacer" />
          <button type="button" onClick={() => ref.current?.close()}>{t(lang, "close")}</button>
          <button className="primary">{t(lang, "save")}</button>
        </div>
      </form>
    </dialog>
  );
}

// A name, and for an outlet its kind and hotel. Shared by outlets, stations and zones.
function NameDialog({
  lang,
  title,
  name: initial,
  placeholder,
  kind: initialKind,
  property: initialProperty,
  properties,
  onSave,
  onDelete,
  onClose,
  onSaved,
}: {
  lang: Lang;
  title: string;
  name: string;
  placeholder: string;
  kind?: OutletKind;
  property?: string;
  properties?: { id: string; name: string }[];
  onSave: (name: string, kind?: OutletKind, property?: string) => Promise<string | null>;
  onDelete?: (() => Promise<string | null>) | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(initial);
  const [kind, setKind] = useState(initialKind);
  const [property, setProperty] = useState(initialProperty);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    ref.current?.showModal();
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError(t(lang, "nameRequired"));
    const err = await onSave(name.trim(), kind, property);
    if (err) return setError(`${t(lang, "saveFailed")} ${err}`);
    onSaved();
    ref.current?.close();
  }

  async function remove() {
    if (!onDelete) return;
    if (!confirming) return setConfirming(true);
    const err = await onDelete();
    if (err) return setError(err);
    onSaved();
    ref.current?.close();
  }

  return (
    <dialog ref={ref} className="dialog" onClose={onClose} onCancel={onClose}>
      <form onSubmit={submit}>
        <h2>{title}</h2>
        <label>
          {t(lang, "name")}
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={placeholder} autoFocus />
        </label>
        {kind && (
          <div className="segmented">
            {outletKinds.map((k) => (
              <button type="button" key={k} className={k === kind ? "on" : ""} onClick={() => setKind(k)}>
                {t(lang, `outlet_${k}` as Key)}
              </button>
            ))}
          </div>
        )}
        {properties && (
          <label>
            {t(lang, "servedAt")}
            <select value={property} onChange={(e) => setProperty(e.target.value)}>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {error && <p className="error small">{error}</p>}
        <div className="actions">
          {onDelete && (
            <button type="button" className={confirming ? "danger confirm" : "danger"} onClick={remove}>
              {confirming ? t(lang, "confirmDeleteIt") : t(lang, "delete")}
            </button>
          )}
          <span className="spacer" />
          <button type="button" onClick={() => ref.current?.close()}>{t(lang, "close")}</button>
          <button className="primary">{t(lang, "save")}</button>
        </div>
      </form>
    </dialog>
  );
}
