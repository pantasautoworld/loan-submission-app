"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export interface DisplayCar {
  id: string;
  plate: string;
  year: string;
  model: string;
  engine: string;
  transmission: string;
  /** Formatted, e.g. "10,800" - "" when no price is set. */
  price: string;
}

// v2: a fresh key so everyone gets the real number, not a placeholder they may have saved before.
const CONTACT_KEY = "sunshine-display-contact-v2";
const DEFAULT_CONTACT = "Call / WhatsApp: 016-230 3131";

// Print colours exactly (the black and amber panels), A4 landscape with no browser margins.
const PRINT_CSS = `
@page { size: A4 landscape; margin: 0; }
.dc-sheet { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
@media print {
  html, body { background: #fff !important; }
  .dc-noprint { display: none !important; }
  .dc-wrap { padding: 0 !important; gap: 0 !important; background: #fff !important; }
  .dc-sheet { box-shadow: none !important; margin: 0 !important; break-after: page; }
  .dc-sheet:last-child { break-after: auto; }
}
`;

function Spec({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ borderLeft: "2.2mm solid #F5A300", paddingLeft: "4mm" }}>
      <div style={{ fontSize: "4mm", letterSpacing: "0.6mm", color: "#6b6b6b", fontWeight: 600 }}>{label}</div>
      <div className="font-display" style={{ fontSize: "10mm", fontWeight: 700, color: "#111", lineHeight: 1.1 }}>
        {value || "—"}
      </div>
    </div>
  );
}

/** One A4 landscape card (297 x 210 mm). */
function Card({ car, contact }: { car: DisplayCar; contact: string }) {
  const modelSize = car.model.length > 34 ? "13mm" : car.model.length > 24 ? "15mm" : "18mm";
  return (
    <div
      className="dc-sheet"
      style={{
        width: "297mm",
        height: "210mm",
        background: "#fff",
        color: "#111",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        boxShadow: "0 4px 24px rgba(0,0,0,.35)",
        fontFamily: "var(--font-sans), sans-serif",
      }}
    >
      {/* Header: logo + FOR SALE */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "9mm 14mm 5mm" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- static logo, printed at a fixed mm size */}
        <img src="/sunshine-logo.png" alt="Sunshine Autoworld" style={{ height: "40mm", width: "auto" }} />
        <div style={{ textAlign: "right" }}>
          <div
            className="font-display"
            style={{ background: "#111", color: "#fff", fontSize: "17mm", fontWeight: 700, lineHeight: 1, padding: "3.5mm 9mm", borderRadius: "3mm", letterSpacing: "0.8mm" }}
          >
            FOR SALE
          </div>
          <div className="font-display" style={{ color: "#F5A300", fontSize: "8mm", fontWeight: 700, letterSpacing: "2.5mm", marginTop: "2mm" }}>
            DIJUAL
          </div>
        </div>
      </div>

      <div style={{ height: "2.2mm", background: "linear-gradient(90deg, #F5A300, #FFC93C)", margin: "0 14mm" }} />

      {/* Body: car details + price */}
      <div style={{ flex: 1, display: "flex", gap: "10mm", padding: "8mm 14mm" }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: "4mm" }}>
            {car.year && (
              <span className="font-display" style={{ background: "#F5A300", color: "#111", fontSize: "11mm", fontWeight: 700, padding: "1mm 4mm", borderRadius: "2mm", lineHeight: 1.1 }}>
                {car.year}
              </span>
            )}
            {car.plate && (
              <span
                style={{ border: "1mm solid #111", background: "#f2f1ec", fontFamily: "var(--font-mono), monospace", fontWeight: 700, fontSize: "9mm", padding: "0.5mm 4mm", borderRadius: "2mm", letterSpacing: "0.8mm" }}
              >
                {car.plate}
              </span>
            )}
          </div>
          <div
            className="font-display"
            style={{ fontSize: modelSize, fontWeight: 700, lineHeight: 1.05, textTransform: "uppercase", marginTop: "5mm", overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}
          >
            {car.model || "—"}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "5mm", marginTop: "auto" }}>
            <Spec label="YEAR / TAHUN" value={car.year} />
            <Spec label="ENGINE" value={car.engine} />
            <Spec label="GEAR" value={car.transmission} />
          </div>
        </div>

        <div
          style={{ width: "108mm", background: "#111", color: "#fff", borderRadius: "5mm", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", padding: "6mm", textAlign: "center" }}
        >
          <div className="font-display" style={{ color: "#F5A300", fontSize: "9mm", fontWeight: 700, letterSpacing: "1mm" }}>
            CASH PRICE
          </div>
          <div style={{ color: "#bdbdbd", fontSize: "5mm", letterSpacing: "1.2mm", fontWeight: 600 }}>HARGA TUNAI</div>
          {car.price ? (
            <div className="font-display" style={{ marginTop: "4mm", lineHeight: 1, fontWeight: 700, whiteSpace: "nowrap" }}>
              <span style={{ fontSize: "11mm", color: "#F5A300", verticalAlign: "top" }}>RM</span>
              <span style={{ fontSize: car.price.length > 7 ? "20mm" : "25mm" }}>{car.price}</span>
            </div>
          ) : (
            <div className="font-display" style={{ marginTop: "4mm", fontSize: "14mm", fontWeight: 700 }}>ASK US</div>
          )}
        </div>
      </div>

      {/* Footer: contact */}
      <div
        style={{ background: "#111", color: "#fff", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 14mm", height: "20mm", borderTop: "2.2mm solid #F5A300" }}
      >
        <div className="font-display" style={{ fontSize: "10mm", fontWeight: 700, letterSpacing: "0.4mm" }}>
          {contact}
        </div>
        <div className="font-display" style={{ color: "#F5A300", fontSize: "6.5mm", fontWeight: 700, letterSpacing: "1.5mm" }}>
          SUNSHINE AUTOWORLD
        </div>
      </div>
    </div>
  );
}

/** The cards on screen (scaled to fit) with a toolbar to set the contact line and print. */
export function DisplayCards({ cars, single }: { cars: DisplayCar[]; single: boolean }) {
  const [contact, setContact] = useState(DEFAULT_CONTACT);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(CONTACT_KEY);
      if (saved) setContact(saved);
    } catch {}
  }, []);

  function changeContact(value: string) {
    setContact(value);
    try {
      localStorage.setItem(CONTACT_KEY, value);
    } catch {}
  }

  return (
    <div className="flex flex-1 flex-col bg-[#3a3d42]">
      <style>{PRINT_CSS}</style>
      <div className="dc-noprint sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-line bg-panel px-4 py-3">
        <Link href="/stock-board-cash" className="text-sm text-muted hover:text-fg">
          ← Stock Board (Cash)
        </Link>
        <span className="text-sm font-semibold text-fg">
          {single ? "Display card" : `Display cards - ${cars.length} available cars`}
        </span>
        <label className="flex min-w-[260px] flex-1 items-center gap-2 text-sm text-muted">
          Bottom line
          <input
            value={contact}
            onChange={(e) => changeContact(e.target.value)}
            className="flex-1 rounded-[7px] border border-line bg-panel-raised px-2 py-1.5 text-sm text-fg outline-none focus:border-amber"
          />
        </label>
        <button
          onClick={() => window.print()}
          disabled={cars.length === 0}
          className="rounded-[7px] bg-amber px-4 py-2 text-sm font-semibold text-amber-fg hover:brightness-110 disabled:opacity-50"
        >
          Print
        </button>
        <span className="w-full text-xs text-muted">
          Print on A4, Landscape, margins None, and tick &quot;Background graphics&quot; so the black and yellow panels print.
        </span>
      </div>

      {cars.length === 0 ? (
        <p className="dc-noprint py-16 text-center text-sm text-white/70">No cars to show.</p>
      ) : (
        <div className="dc-wrap flex flex-col items-center gap-8 overflow-x-auto p-6">
          {cars.map((car) => (
            <div key={car.id} className="dc-scale">
              <Card car={car} contact={contact} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
