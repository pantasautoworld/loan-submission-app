"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { safeLink, type BrokerSheetData } from "@/lib/brokerSheetShared";

const REFRESH_MS = 60_000;

function fmtCell(value: string, numeric: boolean): string {
  if (!numeric || value === "") return value || "—";
  const n = Number(value);
  return Number.isFinite(n) ? n.toLocaleString("en-MY", { maximumFractionDigits: 2 }) : value;
}

/** A cell's content: a tappable button for link columns, formatted text otherwise. */
function CellValue({ value, column }: { value: string; column: { numeric: boolean; link: boolean } }) {
  if (column.link) {
    const href = safeLink(value);
    return href ? (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-block rounded-[6px] border border-amber px-2 py-0.5 text-xs font-semibold text-amber hover:bg-amber hover:text-amber-fg"
      >
        Open
      </a>
    ) : (
      <>—</>
    );
  }
  return <>{fmtCell(value, column.numeric)}</>;
}

function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-MY", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kuala_Lumpur" });
}

/** The car's Stock Board photo, or a plain "No photo" box when it has none. */
function CarPhoto({ src, alt, className }: { src: string | null; alt: string; className: string }) {
  const [missing, setMissing] = useState(false);
  useEffect(() => setMissing(false), [src]);
  return (
    <div className={`flex items-center justify-center overflow-hidden bg-panel-raised ${className}`}>
      {src && !missing ? (
        // eslint-disable-next-line @next/next/no-img-element -- photo served from Firebase via our own route, not a static asset
        <img src={src} alt={alt} loading="lazy" className="h-full w-full object-cover" onError={() => setMissing(true)} />
      ) : (
        <span className="text-xs text-muted">No photo</span>
      )}
    </div>
  );
}

/**
 * Read-only stock list for an outside broker: a photo card per car (like the Stock Board), or a
 * table on a wider screen. Refreshes itself every minute.
 */
export function BrokerStockView({
  sheet,
  brokerName,
  excelPath,
  photoPath,
}: {
  sheet: BrokerSheetData;
  brokerName: string;
  excelPath: string;
  photoPath: string;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [copied, setCopied] = useState(false);
  const [view, setView] = useState<"cards" | "table">("cards");
  // Loan stock = the Stock Board; Cash stock = Stock Board (Cash).
  const [tab, setTab] = useState<"loan" | "cash">("loan");
  const cashSection = sheet.cash ?? { columns: [], rows: [], cars: [] };
  const section = tab === "cash" ? cashSection : sheet;

  useEffect(() => {
    const timer = setInterval(() => router.refresh(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [router]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const all = section.rows.map((cells, i) => {
      const car = section.cars?.[i];
      const photo = car
        ? `${photoPath}/${encodeURIComponent(car.id)}?v=${encodeURIComponent(car.v)}${tab === "cash" ? "&board=cash" : ""}`
        : null;
      return { cells, photo, key: car?.id ?? String(i) };
    });
    return q ? all.filter((r) => r.cells.some((cell) => cell.toLowerCase().includes(q))) : all;
  }, [search, section.rows, section.cars, photoPath, tab]);

  // The car name column (if shown) doubles as the photo's alt text.
  const nameCol = section.columns.findIndex((c) => /car|model|vehicle|kereta/i.test(c.label));

  async function copyExcelLink() {
    const link = `${window.location.origin}${excelPath}${tab === "cash" ? "?board=cash" : ""}`;
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      window.prompt("Excel link:", link);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  const [first, ...rest] = section.columns;
  const tabs = [
    { id: "loan" as const, label: "Loan stock", count: sheet.rows.length },
    { id: "cash" as const, label: "Cash stock", count: cashSection.rows.length },
  ];

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-5">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-fg">{sheet.title}</h1>
          <p className="text-xs text-muted">
            For {brokerName} · {sheet.rows.length + cashSection.rows.length} cars · updated {fmtTime(sheet.generatedAt)} (refreshes every minute)
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setView(view === "cards" ? "table" : "cards")}
            className="hidden rounded-[7px] border border-line bg-panel-raised px-3 py-1.5 text-sm text-fg hover:border-amber md:block"
          >
            {view === "cards" ? "Table view" : "Photo view"}
          </button>
          <button
            onClick={copyExcelLink}
            className="rounded-[7px] border border-line bg-panel-raised px-3 py-1.5 text-sm text-fg hover:border-amber"
          >
            {copied ? `${tab === "cash" ? "Cash " : ""}Excel link copied ✓` : `Copy ${tab === "cash" ? "Cash " : ""}Excel link`}
          </button>
        </div>
      </header>

      <div className="mb-3 flex gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex-1 rounded-[7px] border px-3 py-2 text-sm font-semibold sm:flex-none sm:px-5 ${
              tab === t.id ? "border-amber bg-amber text-amber-fg" : "border-line bg-panel-raised text-fg hover:border-amber"
            }`}
          >
            {t.label} ({t.count})
          </button>
        ))}
      </div>

      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search plate, model…"
        className="mb-4 w-full rounded-[7px] border border-line bg-panel-raised px-3 py-2 text-sm text-fg outline-none focus:border-amber"
      />

      {rows.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted">No cars match.</p>
      ) : (
        <>
          {/* One photo card per car - always on a phone, and on wider screens unless Table view is picked */}
          <div className={`grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 ${view === "table" ? "md:hidden" : ""}`}>
            {rows.map((r) => (
              <div key={r.key} className="flex flex-col overflow-hidden rounded-[10px] border border-line bg-panel">
                <CarPhoto
                  src={r.photo}
                  alt={nameCol >= 0 ? r.cells[nameCol] : r.cells[0]}
                  className="aspect-[4/3] border-b border-line"
                />
                <div className="p-3">
                  {first && (
                    <div className="mb-2 font-mono text-base font-bold text-fg">
                      <CellValue value={r.cells[0]} column={first} />
                    </div>
                  )}
                  <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                    {rest.map((c, j) => (
                      <div key={j} className="contents">
                        <dt className="text-muted">{c.label}</dt>
                        <dd className={`text-fg ${c.numeric ? "font-mono" : ""}`}>
                          <CellValue value={r.cells[j + 1]} column={c} />
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </div>
            ))}
          </div>

          {/* Wider screens, Table view: a table with a small photo per row */}
          <div className={`hidden overflow-x-auto rounded-[10px] border border-line ${view === "table" ? "md:block" : ""}`}>
            <table className="w-full text-sm">
              <thead className="bg-panel-raised text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Photo</th>
                  {section.columns.map((c, j) => (
                    <th key={j} className={`px-3 py-2 font-medium ${c.numeric ? "text-right" : ""}`}>
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key} className="border-t border-line bg-panel">
                    <td className="px-3 py-1.5">
                      {view === "table" && (
                        <CarPhoto src={r.photo} alt={nameCol >= 0 ? r.cells[nameCol] : r.cells[0]} className="h-14 w-20 rounded-[6px]" />
                      )}
                    </td>
                    {section.columns.map((c, j) => (
                      <td key={j} className={`px-3 py-2 text-fg ${c.numeric ? "text-right font-mono" : ""} ${j === 0 ? "font-mono font-semibold" : ""}`}>
                        <CellValue value={r.cells[j]} column={c} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </main>
  );
}
