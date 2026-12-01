"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { STOCK_BOARDS, SUPPLIER_OPTIONS, type StockBoardId, type StockBoardVehicle } from "@/lib/stockBoardShared";
import { deleteCarAction, listStockBoardVehiclesAction } from "@/app/stock-board/actions";
import type { PuspakomStatusInfo } from "@/lib/puspakomBookings";
import { RECON_LOCATIONS } from "@/lib/recon";
import { CarModal } from "./CarModal";
import { reloadIfOutdated } from "@/lib/reloadOnNewVersion";

const STATUS_LABEL: Record<string, string> = {
  prep: "Loan Submission",
  available: "Available",
  reserved: "Loan Approved",
  sold: "Sold",
};
/** Stock Board (Cash): no loan submission step, and "reserved" means the buyer's booking is paid. */
const CASH_STATUS_LABEL: Record<string, string> = { ...STATUS_LABEL, reserved: "Booking Paid" };
const STATUS_BG: Record<string, string> = {
  prep: "bg-status-prep",
  available: "bg-status-available",
  reserved: "bg-status-reserved",
  sold: "bg-status-sold",
};

interface Props {
  /** Which board this is: the Stock Board ("main") or Stock Board (Cash) ("cash") - separate car lists. */
  board?: StockBoardId;
  role: string;
  staffNames: string[];
  /** Sum of approved deposit payments per car, keyed by Stock Board vehicle id. */
  depositTotals: Record<string, number>;
  /** Sum of forfeited deposit payments per car (an earlier buyer backed out and we kept the money), keyed by Stock Board vehicle id. */
  forfeitedTotals: Record<string, number>;
  /** Each car's most recent Puspakom booking (B5 and B7 are done together, so one status per car), keyed by Stock Board vehicle id. */
  puspakomStatusByVehicle: Record<string, PuspakomStatusInfo>;
  /** Current recon Location per car, keyed by Stock Board vehicle id. */
  locationByVehicle: Record<string, string>;
  /** Count of pending recon tasks per car, keyed by Stock Board vehicle id. */
  pendingTaskCounts: Record<string, number>;
}

function fmtMoney(n: string | number | undefined): string {
  if (n === undefined || n === null || n === "") return "—";
  const num = Number(n);
  return Number.isFinite(num) ? num.toLocaleString() : "—";
}
function fmtDate(iso: string | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return (
    d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) +
    " " +
    d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
  );
}
function fmtDateShort(isoDate: string | undefined): string {
  if (!isoDate) return "";
  const d = new Date(isoDate + "T00:00:00");
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
/** Includes the year - used for Puspakom booking/expiry dates, which can run months out. */
function fmtDateLong(isoDate: string): string {
  const d = new Date(isoDate + "T00:00:00");
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
/** Puspakom B5/B7 inspections are valid 120 days from the appointment date. */
function puspakomExpiryIso(appointmentDateIso: string): string {
  const d = new Date(appointmentDateIso + "T00:00:00");
  d.setDate(d.getDate() + 120);
  return d.toISOString().slice(0, 10);
}
function agingInfo(approvalDate: string): { text: string; level: "" | "warm" | "hot" } {
  const approved = new Date(approvalDate + "T00:00:00");
  const days = Math.max(0, Math.floor((Date.now() - approved.getTime()) / 86400000));
  const text = days === 0 ? "Approved today" : days === 1 ? "1 day ago" : `${days} days ago`;
  const level = days >= 14 ? "hot" : days >= 7 ? "warm" : "";
  return { text, level };
}

const AGING_CLASS: Record<string, string> = {
  hot: "border-status-sold text-status-sold",
  warm: "border-status-reserved text-status-reserved",
  "": "border-line text-muted",
};

export function StockBoardApp({
  board = "main",
  role,
  staffNames,
  depositTotals,
  forfeitedTotals,
  puspakomStatusByVehicle,
  locationByVehicle,
  pendingTaskCounts,
}: Props) {
  const [vehicles, setVehicles] = useState<StockBoardVehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [staffFilter, setStaffFilter] = useState("");
  const [depositFilter, setDepositFilter] = useState<"" | "no_booking" | "received">("");
  const [puspakomFilter, setPuspakomFilter] = useState<"" | "pending" | "done">("");
  // "" = all cars, "__none" = cars with no location set, otherwise one location name
  const [locationFilter, setLocationFilter] = useState<string>("");
  // "" = all, "__none" = cars with none set, otherwise one company / supplier name
  const [companyFilter, setCompanyFilter] = useState<string>("");
  const [supplierFilter, setSupplierFilter] = useState<string>("");
  const [sortBy, setSortBy] = useState<"recent" | "submittedBy" | "company">("recent");
  // undefined = modal closed, null = add mode, a vehicle = edit mode
  const [modalVehicle, setModalVehicle] = useState<StockBoardVehicle | null | undefined>(undefined);
  // Cars whose photo request came back empty (no photo saved), so the card shows "No photo".
  const [missingPhotos, setMissingPhotos] = useState<Record<string, boolean>>({});
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const boardInfo = STOCK_BOARDS[board];
  // Deposits, Puspakom and recon locations are tracked for the main Stock Board's cars only.
  const loanExtras = board === "main";
  const statusLabel = loanExtras ? STATUS_LABEL : CASH_STATUS_LABEL;

  const load = useCallback(async () => {
    try {
      const list = await listStockBoardVehiclesAction(board);
      setVehicles(list);
      setError(null);
    } catch (err) {
      if (reloadIfOutdated(err)) return; // the app was updated since this page opened
      setError(err instanceof Error ? err.message : "Failed to load the Stock Board");
    } finally {
      setLoading(false);
    }
  }, [board]);

  useEffect(() => {
    listStockBoardVehiclesAction(board)
      .then((list) => {
        setVehicles(list);
        setError(null);
      })
      .catch((err) => {
        if (!reloadIfOutdated(err)) setError(err instanceof Error ? err.message : "Failed to load the Stock Board");
      })
      .finally(() => setLoading(false));

    const timer = setInterval(load, 8000);
    return () => clearInterval(timer);
  }, [load, board]);

  const stats = useMemo(() => {
    const s = { prep: 0, available: 0, reserved: 0, sold: 0 };
    vehicles.forEach((v) => {
      if (v.status in s) s[v.status as keyof typeof s]++;
    });
    return s;
  }, [vehicles]);

  const submittedByOptions = useMemo(() => {
    const fromVehicles = vehicles.map((v) => v.submittedBy).filter((n): n is string => !!n);
    return Array.from(new Set([...staffNames, ...fromVehicles])).sort((a, b) => a.localeCompare(b));
  }, [vehicles, staffNames]);

  const companyFilterOptions = useMemo(() => {
    const extras = vehicles.map((v) => v.company).filter((c): c is string => !!c && !boardInfo.companies.includes(c));
    return [...boardInfo.companies, ...Array.from(new Set(extras)).sort()];
  }, [vehicles, boardInfo]);
  const supplierFilterOptions = useMemo(() => {
    const extras = vehicles.map((v) => v.supplier).filter((c): c is string => !!c && !(SUPPLIER_OPTIONS as readonly string[]).includes(c));
    return [...SUPPLIER_OPTIONS, ...Array.from(new Set(extras)).sort()];
  }, [vehicles]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = vehicles.filter((v) => {
      if (statusFilter && v.status !== statusFilter) return false;
      if (staffFilter && v.submittedBy !== staffFilter) return false;
      if (depositFilter === "received") {
        if (v.status === "sold" || (depositTotals[v.id] ?? 0) <= 0) return false; // sold, or no approved payment yet
      } else if (depositFilter === "no_booking") {
        if ((depositTotals[v.id] ?? 0) > 0) return false; // already has at least one approved payment
      }
      if (puspakomFilter === "pending") {
        if (puspakomStatusByVehicle[v.id]) return false; // already has a booking (scheduled or done)
      } else if (puspakomFilter === "done") {
        if (!puspakomStatusByVehicle[v.id]) return false; // not booked yet
      }
      if (companyFilter === "__none") {
        if (v.company) return false;
      } else if (companyFilter) {
        if (v.company !== companyFilter) return false;
      }
      if (supplierFilter === "__none") {
        if (v.supplier) return false;
      } else if (supplierFilter) {
        if (v.supplier !== supplierFilter) return false;
      }
      if (locationFilter === "__none") {
        if (locationByVehicle[v.id]) return false;
      } else if (locationFilter) {
        if (locationByVehicle[v.id] !== locationFilter) return false;
      }
      if (!q) return true;
      return `${v.vehicle} ${v.vin}`.toLowerCase().includes(q);
    });

    if (sortBy === "submittedBy") {
      return list.sort((a, b) => {
        const byStaff = (a.submittedBy || "￿").localeCompare(b.submittedBy || "￿");
        if (byStaff !== 0) return byStaff;
        return (
          new Date(b.updatedAt || b.addedAt || 0).getTime() -
          new Date(a.updatedAt || a.addedAt || 0).getTime()
        );
      });
    }

    if (sortBy === "company") {
      // Grouped by company (KIWI, then PANTAS; cars with none last), then by supplier, then most recent first.
      const blankLast = "￿";
      return list.sort((a, b) => {
        const byCompany = (a.company || blankLast).localeCompare(b.company || blankLast);
        if (byCompany !== 0) return byCompany;
        const bySupplier = (a.supplier || blankLast).localeCompare(b.supplier || blankLast);
        if (bySupplier !== 0) return bySupplier;
        return (
          new Date(b.updatedAt || b.addedAt || 0).getTime() -
          new Date(a.updatedAt || a.addedAt || 0).getTime()
        );
      });
    }

    return list.sort(
      (a, b) =>
        new Date(b.updatedAt || b.addedAt || 0).getTime() -
        new Date(a.updatedAt || a.addedAt || 0).getTime()
    );
  }, [
    vehicles,
    search,
    statusFilter,
    staffFilter,
    depositFilter,
    depositTotals,
    puspakomFilter,
    puspakomStatusByVehicle,
    locationFilter,
    companyFilter,
    supplierFilter,
    locationByVehicle,
    sortBy,
  ]);

  async function handleDelete(v: StockBoardVehicle) {
    if (!confirm(`Delete "${v.vehicle}" from ${boardInfo.title}?`)) return;
    setDeletingId(v.id);
    try {
      const result = await deleteCarAction(v.id, board);
      if (!result.ok) throw new Error(result.error);
      await load();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Could not delete - try again.");
    } finally {
      setDeletingId(null);
    }
  }

  const depositReceivedCount = useMemo(
    () => vehicles.filter((v) => v.status !== "sold" && (depositTotals[v.id] ?? 0) > 0).length,
    [vehicles, depositTotals]
  );

  const statCards = [
    {
      label: "Total stock",
      value: stats.available + stats.reserved + stats.prep,
      key: "",
      type: "status" as const,
    },
    { label: "Available", value: stats.available, key: "available", type: "status" as const },
    { label: loanExtras ? "Loan approved" : "Booking paid", value: stats.reserved, key: "reserved", type: "status" as const },
    { label: "Deposit received", value: depositReceivedCount, key: "received", type: "deposit" as const },
    { label: "Loan submission", value: stats.prep, key: "prep", type: "status" as const },
    { label: "Sold", value: stats.sold, key: "sold", type: "status" as const },
  ].filter((s) => loanExtras || (s.type !== "deposit" && s.key !== "prep"));

  return (
    <div className="mx-auto max-w-[1200px] px-6 py-5">
      <div className="mb-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        {statCards.map((s) => {
          const isActive = s.type === "deposit" ? depositFilter === s.key : statusFilter === s.key;
          return (
            <button
              key={s.label}
              onClick={() => {
                if (s.type === "deposit") {
                  setDepositFilter(s.key as "" | "no_booking" | "received");
                } else {
                  setStatusFilter(s.key);
                  if (s.key === "") setDepositFilter("");
                }
              }}
              className={`rounded-[10px] border px-4 py-3 text-left transition-colors ${
                isActive ? "border-amber bg-panel-raised" : "border-line bg-panel hover:border-amber"
              }`}
            >
              <div className="font-display text-2xl font-bold text-fg">{s.value}</div>
              <div className="text-[11px] uppercase tracking-wide text-muted">{s.label}</div>
            </button>
          );
        })}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2.5">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search make, model, plate no…"
          className="max-w-[240px] rounded-[7px] border border-line bg-panel-raised px-2 py-1.5 text-sm text-fg outline-none focus:border-amber"
        />
        <select
          value={staffFilter}
          onChange={(e) => setStaffFilter(e.target.value)}
          className="rounded-[7px] border border-line bg-panel-raised px-2 py-1.5 text-sm text-fg outline-none focus:border-amber"
        >
          <option value="">All staff</option>
          {submittedByOptions.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as "recent" | "submittedBy" | "company")}
          className="rounded-[7px] border border-line bg-panel-raised px-2 py-1.5 text-sm text-fg outline-none focus:border-amber"
        >
          <option value="recent">Sort: Most recent</option>
          <option value="submittedBy">Sort: Staff submitted</option>
          <option value="company">Sort: Company</option>
        </select>
        {loanExtras && (
          <>
            <select
              value={depositFilter}
              onChange={(e) => setDepositFilter(e.target.value as "" | "no_booking" | "received")}
              className="rounded-[7px] border border-line bg-panel-raised px-2 py-1.5 text-sm text-fg outline-none focus:border-amber"
            >
              <option value="">All deposits</option>
              <option value="no_booking">No booking</option>
              <option value="received">Booking paid</option>
            </select>
            <select
              value={puspakomFilter}
              onChange={(e) => setPuspakomFilter(e.target.value as "" | "pending" | "done")}
              className="rounded-[7px] border border-line bg-panel-raised px-2 py-1.5 text-sm text-fg outline-none focus:border-amber"
            >
              <option value="">All Puspakom</option>
              <option value="pending">Pending Booking</option>
              <option value="done">Booking Done</option>
            </select>
            <select
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              className="rounded-[7px] border border-line bg-panel-raised px-2 py-1.5 text-sm text-fg outline-none focus:border-amber"
            >
              <option value="">All locations</option>
              {RECON_LOCATIONS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
              <option value="__none">No location set</option>
            </select>
          </>
        )}
        <select
          value={companyFilter}
          onChange={(e) => setCompanyFilter(e.target.value)}
          className="rounded-[7px] border border-line bg-panel-raised px-2 py-1.5 text-sm text-fg outline-none focus:border-amber"
        >
          <option value="">All companies</option>
          {companyFilterOptions.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
          <option value="__none">No company set</option>
        </select>
        <select
          value={supplierFilter}
          onChange={(e) => setSupplierFilter(e.target.value)}
          className="rounded-[7px] border border-line bg-panel-raised px-2 py-1.5 text-sm text-fg outline-none focus:border-amber"
        >
          <option value="">All suppliers</option>
          {supplierFilterOptions.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
          <option value="__none">No supplier set</option>
        </select>
        <div className="flex-1" />
        {error && <span className="text-xs text-danger">{error}</span>}
        {board === "cash" && (
          <a
            href="/stock-board-cash/display"
            target="_blank"
            rel="noopener"
            className="rounded-[7px] border border-line bg-panel-raised px-4 py-2 text-sm font-semibold text-fg hover:border-amber"
          >
            Print display cards
          </a>
        )}
        <a
          href={`/api/stock-board/excel?board=${board}`}
          className="rounded-[7px] border border-line bg-panel-raised px-4 py-2 text-sm font-semibold text-fg hover:border-amber"
        >
          Download Excel
        </a>
        <button
          onClick={() => setModalVehicle(null)}
          className="rounded-[7px] bg-amber px-4 py-2 text-sm font-semibold text-amber-fg hover:brightness-110"
        >
          + Add car
        </button>
      </div>

      {loading ? (
        <p className="py-16 text-center text-sm text-muted">Loading Stock Board…</p>
      ) : filtered.length === 0 ? (
        <div className="rounded-[10px] border border-line bg-panel py-16 text-center text-sm text-muted">
          No cars match yet.{vehicles.length === 0 && " Add your first one to get the board moving."}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((v) => {
            const photoSrc = missingPhotos[v.id]
              ? null
              : `/api/stock-board/photo/${encodeURIComponent(v.id)}?v=${encodeURIComponent(v.updatedAt ?? v.addedAt ?? "")}${board === "main" ? "" : `&board=${board}`}`;
            const aging = v.status === "reserved" && v.approvalDate ? agingInfo(v.approvalDate) : null;
            const showSubmittedBy =
              (v.status === "prep" || v.status === "reserved" || v.status === "sold") && v.submittedBy;
            const depositRequired = Number(v.deposit) || 0;
            const depositCollected = depositTotals[v.id] ?? 0;
            const depositFullyPaid = depositRequired > 0 && depositCollected >= depositRequired;
            // Only shown once the first payment has actually landed - a car that
            // simply has a deposit requirement set with nothing paid yet stays tag-free.
            const depositPending = depositRequired > 0 && depositCollected > 0 && !depositFullyPaid;

            return (
              <div key={v.id} className="flex flex-col overflow-hidden rounded-[10px] border border-line bg-panel">
                <div className="flex aspect-[4/3] items-center justify-center overflow-hidden border-b border-line bg-panel-raised">
                  {photoSrc ? (
                    // eslint-disable-next-line @next/next/no-img-element -- photo served from Firebase via our own route, not a static asset
                    <img
                      src={photoSrc}
                      alt={v.vehicle}
                      loading="lazy"
                      className="h-full w-full object-cover"
                      onError={() => setMissingPhotos((m) => ({ ...m, [v.id]: true }))}
                    />
                  ) : (
                    <span className="text-xs text-muted">No photo</span>
                  )}
                </div>
                <div className="flex flex-1 flex-col p-4">
                  {v.vin && (
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <div className="inline-flex w-fit items-center rounded-md border-2 border-[#1a1d21] bg-[#f2f1ec] px-3.5 py-1 font-mono text-base font-bold tracking-wide text-[#14171a]">
                        {v.vin}
                      </div>
                      {puspakomStatusByVehicle[v.id] &&
                        (puspakomStatusByVehicle[v.id].status === "completed" ? (
                          <>
                            <span className="rounded-full bg-success px-2.5 py-0.5 text-[11px] font-semibold text-[#0d0f12]">
                              B5 B7 READY
                            </span>
                            <span className="rounded-full bg-success px-2.5 py-0.5 text-[11px] font-semibold text-[#0d0f12]">
                              Expiry: {fmtDateLong(puspakomExpiryIso(puspakomStatusByVehicle[v.id].appointmentDate))}
                            </span>
                          </>
                        ) : (
                          <span className="rounded-full bg-danger px-2.5 py-0.5 text-[11px] font-semibold text-[#0d0f12]">
                            Booking: {fmtDateLong(puspakomStatusByVehicle[v.id].appointmentDate)}
                          </span>
                        ))}
                      {locationByVehicle[v.id] && (
                        <span className="rounded-full border border-line px-2.5 py-0.5 text-[11px] text-muted">
                          📍 {locationByVehicle[v.id]}
                        </span>
                      )}
                      {(pendingTaskCounts[v.id] ?? 0) > 0 && (
                        <span className="rounded-full border border-amber px-2.5 py-0.5 text-[11px] font-semibold text-amber">
                          {pendingTaskCounts[v.id]} task{pendingTaskCounts[v.id] === 1 ? "" : "s"} pending
                        </span>
                      )}
                    </div>
                  )}
                  <div className="font-display mb-1 text-base font-semibold text-fg">{v.vehicle}</div>
                  <div className="mb-2.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                    <span
                      className={`rounded-r-md py-1 pl-3 pr-2.5 text-[11px] font-semibold uppercase tracking-wide text-[#0d0f12] ${
                        STATUS_BG[v.status] ?? "bg-line"
                      }`}
                    >
                      {statusLabel[v.status] ?? v.status}
                    </span>
                    {(depositFullyPaid || depositPending) && (
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          depositFullyPaid ? "border-success text-success" : "border-danger text-danger"
                        }`}
                      >
                        RM{depositCollected.toLocaleString()} of RM{depositRequired.toLocaleString()}
                      </span>
                    )}
                    {(forfeitedTotals[v.id] ?? 0) > 0 && (
                      <span
                        title="An earlier buyer backed out and the deposit was kept"
                        className="rounded-full border border-amber px-2.5 py-0.5 text-[11px] font-semibold text-amber"
                      >
                        RM{forfeitedTotals[v.id].toLocaleString()} forfeited
                      </span>
                    )}
                    {v.supplier && (
                      <span
                        title="Supplier"
                        className="rounded-full border border-sync/60 px-2.5 py-0.5 text-[11px] text-sync"
                      >
                        {v.supplier}
                      </span>
                    )}
                    {v.company && (
                      <span
                        title="Company"
                        className="rounded-full border border-line px-2.5 py-0.5 text-[11px] text-muted"
                      >
                        {v.company}
                      </span>
                    )}
                    {aging && (
                      <span className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] ${AGING_CLASS[aging.level]}`}>
                        {loanExtras
                          ? `Approved ${fmtDateShort(v.approvalDate)} · ${aging.text}`
                          : `Booking paid ${fmtDateShort(v.approvalDate)} · ${aging.text.replace("Approved today", "today")}`}
                      </span>
                    )}
                    {showSubmittedBy && (
                      <span className="rounded-full border border-line px-2.5 py-0.5 font-mono text-[11px] text-muted">
                        Submitted by {v.submittedBy}
                        {v.submissionDate ? ` on ${fmtDateShort(v.submissionDate)}` : ""}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-3.5 text-sm">
                    <div>
                      <span className="block text-[10px] uppercase tracking-wide text-muted">
                        {loanExtras ? "ELK Loan Amount" : "Cash Price"}
                      </span>
                      <span className="font-mono text-base font-semibold text-fg">{fmtMoney(v.price)}</span>
                    </div>
                    {loanExtras && (
                      <>
                        <div>
                          <span className="block text-[10px] uppercase tracking-wide text-muted">Monthly Installment</span>
                          <span className="font-mono text-base font-semibold text-fg">{fmtMoney(v.cost)}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] uppercase tracking-wide text-muted">Deposit Required</span>
                          <span className="font-mono text-base font-semibold text-fg">{fmtMoney(v.deposit)}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] uppercase tracking-wide text-muted">Tahun</span>
                          <span className="font-mono text-base font-semibold text-fg">{v.tahun || "—"}</span>
                        </div>
                      </>
                    )}
                  </div>
                  {v.notes && <div className="mt-2.5 text-sm italic text-muted">&quot;{v.notes}&quot;</div>}
                  <div className="mt-2.5 border-t border-dashed border-line pt-2 text-[11px] text-muted">
                    Added by {v.addedBy || "—"} · {fmtDate(v.addedAt)}
                    {v.updatedBy ? `  |  Updated by ${v.updatedBy} · ${fmtDate(v.updatedAt)}` : ""}
                  </div>
                  <div className="mt-3.5 flex gap-2">
                    <button
                      onClick={() => setModalVehicle(v)}
                      className="rounded-md border border-line px-2.5 py-1.5 text-xs text-muted hover:border-amber hover:text-fg"
                    >
                      Edit
                    </button>
                    {board === "cash" && (
                      <a
                        href={`/stock-board-cash/display?id=${encodeURIComponent(v.id)}`}
                        target="_blank"
                        rel="noopener"
                        className="rounded-md border border-line px-2.5 py-1.5 text-xs text-muted hover:border-amber hover:text-fg"
                      >
                        Display card
                      </a>
                    )}
                    {role === "admin" && (
                      <button
                        onClick={() => handleDelete(v)}
                        disabled={deletingId === v.id}
                        className="rounded-md border border-line px-2.5 py-1.5 text-xs text-muted hover:border-danger hover:text-danger disabled:opacity-50"
                      >
                        {deletingId === v.id ? "Deleting…" : "Delete"}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalVehicle !== undefined && (
        <CarModal
          board={board}
          vehicle={modalVehicle}
          staffNames={staffNames}
          onClose={() => setModalVehicle(undefined)}
          onSaved={() => {
            setModalVehicle(undefined);
            setMissingPhotos({}); // a photo may have just been added
            load();
          }}
        />
      )}
    </div>
  );
}
