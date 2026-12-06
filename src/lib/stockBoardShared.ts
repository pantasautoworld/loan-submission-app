// Stock Board types, option lists and pure helpers that are safe to use in the browser.
// Anything that talks to Firebase lives in src/lib/stockBoard.ts (server only), since the
// database is locked down and only the server holds its credentials.

export interface StockBoardVehicle {
  id: string;
  vin: string; // actually holds the plate number, e.g. "WWT7595"
  vehicle: string; // e.g. "2012 PERODUA ALZA 1.5 EZI AUTO"
  price: string; // ELK loan amount
  tahun: string; // tenure in years, e.g. "7"
  status: "available" | "reserved" | "sold" | "prep" | string;
  notes: string;
  cost: string; // shown in the UI as "Monthly Installment"
  deposit: string;
  /** Which of our companies owns this car - one of COMPANY_OPTIONS (KIWI / PANTAS). Shown next to the status tag. */
  company?: string;
  /** Where the car was sourced from - normally one of SUPPLIER_OPTIONS (CARSOME, GMART, ...). */
  supplier?: string;
  addedBy?: string;
  addedAt?: string;
  updatedBy?: string;
  updatedAt?: string;
  submittedBy?: string;
  submissionDate?: string;
  approvalDate?: string;
  soldDate?: string;
  /** Firebase's array key for this record (e.g. "5") - needed to write back to it. */
  _key: string;
  /** Only set where cars from both boards are mixed in one list (e.g. Car Photos); a missing value means the main board. */
  board?: StockBoardId;
}

/** The two companies that own stock. */
export const COMPANY_OPTIONS = ["KIWI", "PANTAS"] as const;

/** Where stock is sourced from. A car can still carry another supplier name (e.g. one-off ones) - the form keeps it as typed. */
export const SUPPLIER_OPTIONS = ["CARSOME", "GMART", "SPANCO", "MYTUKAR"] as const;

/**
 * The app has two separate stock boards, each with its own car list, photos and activity log:
 * "main" (the loan Stock Board - the loan wizard, Telegram approvals, deposits, Puspakom, recon and
 * the Broker Sheet all work on this one only) and "cash" (Stock Board (Cash), for Sunshine Autoworld).
 */
export type StockBoardId = "main" | "cash";
export const STOCK_BOARDS: Record<
  StockBoardId,
  { title: string; path: string; companies: readonly string[]; /** preset on a new car */ defaultCompany: string }
> = {
  main: { title: "Stock Board", path: "/stock-board", companies: COMPANY_OPTIONS, defaultCompany: "" },
  cash: {
    title: "Stock Board (Cash)",
    path: "/stock-board-cash",
    companies: ["SUNSHINE", ...COMPANY_OPTIONS],
    defaultCompany: "SUNSHINE",
  },
};
/** Anything that isn't exactly "cash" (e.g. a missing or tampered value) means the main board. */
export const asStockBoardId = (value: unknown): StockBoardId => (value === "cash" ? "cash" : "main");

export interface ActivityLogEntry {
  who: string;
  action: string;
  at: string;
}

/** Fields the Add/Edit Car form collects - mirrors the standalone tool's own saveCar(). */
export interface SaveVehicleInput {
  vehicle: string;
  vin: string;
  price: string;
  cost: string;
  deposit: string;
  tahun: string;
  status: StockBoardVehicle["status"];
  notes: string;
  company: string;
  supplier: string;
  submittedBy?: string;
  submissionDate?: string;
  approvalDate?: string;
  soldDate?: string;
}

export function findByPlate(
  plate: string,
  vehicles: StockBoardVehicle[]
): StockBoardVehicle | undefined {
  const normalized = plate.trim().toUpperCase().replace(/\s+/g, "");
  return vehicles.find((v) => (v.vin ?? "").toUpperCase().replace(/\s+/g, "") === normalized);
}

/** A car found by plate on one of the two stock boards. */
export interface BoardMatch {
  vehicle: StockBoardVehicle;
  board: StockBoardId;
}

/** Looks the plate up on the main Stock Board first, then on Stock Board (Cash). */
export function findByPlateOnBoards(
  plate: string,
  boards: { main: StockBoardVehicle[]; cash: StockBoardVehicle[] }
): BoardMatch | undefined {
  const main = findByPlate(plate, boards.main);
  if (main) return { vehicle: main, board: "main" };
  const cash = findByPlate(plate, boards.cash);
  return cash ? { vehicle: cash, board: "cash" } : undefined;
}

export function findById(
  id: string,
  vehicles: StockBoardVehicle[]
): StockBoardVehicle | undefined {
  return vehicles.find((v) => v.id === id);
}

/**
 * The Stock Board's `vehicle` field leads with the model year, e.g.
 * "2015 NISSAN ALMERA VL 1.5 AT" - split that into Year Made and the
 * remaining model description.
 */
export function splitVehicleYearAndModel(vehicle: string): {
  yearMade: number | null;
  model: string;
} {
  const match = (vehicle ?? "").trim().match(/^(\d{4})\s+(.*)$/);
  if (!match) return { yearMade: null, model: (vehicle ?? "").trim() };
  return { yearMade: Number(match[1]), model: match[2] };
}
