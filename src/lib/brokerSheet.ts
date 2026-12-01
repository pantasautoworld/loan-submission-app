// SERVER ONLY. Builds the stock list that outside brokers see, and checks their personal links.
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchStockBoardVehicles } from "@/lib/stockBoard";
import type { StockBoardId, StockBoardVehicle } from "@/lib/stockBoardShared";
import {
  BROKER_FIELDS,
  STOCK_STATUSES,
  STOCK_STATUS_LABEL,
  isLinkFormat,
  plateFromShortcut,
  plateKey,
  type BrokerRow,
  type BrokerSheetColumn,
  type BrokerSheetData,
  type BrokerSheetSection,
  type BrokerSheetSettings,
} from "@/lib/brokerSheetShared";

const STATUS_ORDER: Record<string, number> = { available: 0, prep: 1, reserved: 2, sold: 3 };

export async function loadBrokerSheetConfig(
  supabase: SupabaseClient
): Promise<{ settings: BrokerSheetSettings; columns: BrokerSheetColumn[] }> {
  const [settingsRes, columnsRes] = await Promise.all([
    supabase.from("broker_sheet_settings").select("title, statuses").eq("id", 1).maybeSingle(),
    supabase
      .from("broker_sheet_columns")
      .select("id, label, kind, field, position, visible, format")
      .order("position")
      .order("created_at"),
  ]);
  if (columnsRes.error) throw new Error(`Broker sheet columns: ${columnsRes.error.message}`);
  return {
    settings: settingsRes.data ?? { title: "Stock List", statuses: ["available", "prep", "reserved"] },
    columns: (columnsRes.data ?? []) as BrokerSheetColumn[],
  };
}

/**
 * Plate -> link to the car's photo PDF in its LuluChat quick reply (copied in by the LuluChat robot).
 * When a plate has more than one, the newest quick reply wins.
 */
export async function loadLuluchatPdfLinks(supabase: SupabaseClient): Promise<Map<string, string>> {
  const { data, error } = await supabase
    .from("luluchat_quick_reply_docs")
    .select("shortcut, url")
    .order("lc_created_at", { ascending: true, nullsFirst: true });
  if (error) throw new Error(`LuluChat PDF links: ${error.message}`);
  const links = new Map<string, string>();
  for (const r of data ?? []) {
    const plate = plateFromShortcut(r.shortcut);
    if (plate) links.set(plate, r.url);
  }
  return links;
}

/** Stock Board (Cash) status names, as the cash board itself shows them. */
const CASH_STATUS_LABEL: Record<string, string> = { ...STOCK_STATUS_LABEL, reserved: "Booking Paid" };
/** Loan-only fields left out of the cash list (cash cars have no installment, deposit or tenure). */
const LOAN_ONLY_FIELDS = new Set(["installment", "deposit", "tenure"]);

/** Statuses a broker sees on one board: the ones chosen on /broker-sheet (cash cars have no Loan Submission step). */
function boardStatuses(settings: BrokerSheetSettings, board: StockBoardId): Set<string> {
  return new Set(
    settings.statuses.filter(
      (s) => (STOCK_STATUSES as readonly string[]).includes(s) && !(board === "cash" && s === "prep")
    )
  );
}

/**
 * The broker view: cars in the chosen statuses, with only the visible columns, in order - the loan
 * Stock Board as the main list, and Stock Board (Cash) as a second list with the same columns minus
 * the loan-only ones (ELK Loan Amount becomes Cash Price; only the car-photos column of your own
 * columns, since the others are only filled in for loan cars).
 */
export async function buildBrokerSheet(supabase: SupabaseClient): Promise<BrokerSheetData> {
  const { settings, columns } = await loadBrokerSheetConfig(supabase);
  const shown = columns.filter((c) => c.visible && (c.kind === "custom" || (c.field && BROKER_FIELDS[c.field])));
  const customIds = shown.filter((c) => c.kind === "custom").map((c) => c.id);
  const wantsPdfs = shown.some((c) => c.kind === "custom" && c.format === "photos");

  const [vehicles, cashVehicles, valuesRes, pdfLinks] = await Promise.all([
    fetchStockBoardVehicles("main"),
    fetchStockBoardVehicles("cash"),
    customIds.length
      ? supabase.from("broker_sheet_values").select("column_id, vehicle_id, value").in("column_id", customIds)
      : Promise.resolve({ data: [] as { column_id: string; vehicle_id: string; value: string }[], error: null }),
    // a missing PDF list must not take the whole sheet down
    wantsPdfs ? loadLuluchatPdfLinks(supabase).catch(() => new Map<string, string>()) : new Map<string, string>(),
  ]);
  if (valuesRes.error) throw new Error(`Broker sheet values: ${valuesRes.error.message}`);
  const values = new Map((valuesRes.data ?? []).map((r) => [`${r.column_id}|${r.vehicle_id}`, r.value]));
  const customValue = (c: BrokerSheetColumn, v: StockBoardVehicle) => {
    const own = values.get(`${c.id}|${v.id}`) ?? "";
    return own || (c.format === "photos" ? pdfLinks.get(plateKey(v.vin ?? "")) ?? "" : "");
  };

  function section(board: StockBoardId, cars: StockBoardVehicle[]): BrokerSheetSection {
    const cash = board === "cash";
    const cols = cash
      ? shown.filter((c) => (c.kind === "custom" ? c.format === "photos" : !LOAN_ONLY_FIELDS.has(c.field!)))
      : shown;
    const statuses = boardStatuses(settings, board);
    const listed = cars
      .filter((v) => v && statuses.has(v.status) && (v.vin || v.vehicle))
      .sort(
        (a, b) =>
          (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9) ||
          (a.vehicle ?? "").localeCompare(b.vehicle ?? "")
      );
    const cell = (c: BrokerSheetColumn, v: StockBoardVehicle) => {
      if (c.kind === "custom") return customValue(c, v);
      if (cash && c.field === "status") return CASH_STATUS_LABEL[v.status] ?? v.status ?? "";
      return BROKER_FIELDS[c.field!].get(v);
    };
    return {
      columns: cols.map((c) => ({
        label: cash && c.field === "price" ? "Cash Price (RM)" : c.label,
        numeric: c.kind === "field" ? !!BROKER_FIELDS[c.field!]?.numeric : c.format === "money",
        link: c.kind === "custom" && isLinkFormat(c.format),
      })),
      rows: listed.map((v) => cols.map((c) => cell(c, v))),
      cars: listed.map((v) => ({ id: v.id, v: v.updatedAt ?? v.addedAt ?? "" })),
    };
  }

  return {
    title: settings.title || "Stock List",
    ...section("main", vehicles),
    cash: section("cash", cashVehicles),
    generatedAt: new Date().toISOString(),
  };
}

const LAST_SEEN_EVERY_MS = 5 * 60_000;

/** The active broker that owns this link key, or null (unknown or blocked). Also stamps last_seen_at. */
export async function findActiveBroker(admin: SupabaseClient, key: string): Promise<BrokerRow | null> {
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(key)) return null;
  const { data } = await admin.from("brokers").select("*").eq("access_key", key).maybeSingle();
  const broker = data as BrokerRow | null;
  if (!broker || !broker.is_active) return null;

  const seen = broker.last_seen_at ? Date.parse(broker.last_seen_at) : 0;
  if (Date.now() - seen > LAST_SEEN_EVERY_MS) {
    await admin.from("brokers").update({ last_seen_at: new Date().toISOString() }).eq("id", broker.id);
  }
  return broker;
}

/** Whether a car is one the broker list currently shows on that board - its photo is only served then. */
export async function isBrokerListedCar(supabase: SupabaseClient, id: string, board: StockBoardId = "main"): Promise<boolean> {
  const [{ settings }, vehicles] = await Promise.all([loadBrokerSheetConfig(supabase), fetchStockBoardVehicles(board)]);
  const car = vehicles.find((v) => v?.id === id);
  return !!car && boardStatuses(settings, board).has(car.status) && !!(car.vin || car.vehicle);
}

export function brokerSheetCsv(sheet: BrokerSheetSection): string {
  const cell = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return [sheet.columns.map((c) => c.label), ...sheet.rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
