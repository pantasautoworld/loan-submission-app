import type { Metadata } from "next";
import { requireSalesStaff } from "@/lib/auth";
import { refreshStockBoardVehicles } from "@/lib/stockBoard";
import { splitVehicleYearAndModel } from "@/lib/stockBoardShared";
import { DisplayCards, type DisplayCar } from "@/components/stockBoard/DisplayCards";

export const metadata: Metadata = { title: "Display cards - Sunshine Autoworld" };

/**
 * Printable A4 landscape "for sale" cards for the front of a car, with the Sunshine Autoworld logo -
 * filled in from Stock Board (Cash). ?id=<car id> for one car; no id = every Available car, one per page.
 */
export default async function DisplayCardsPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  await requireSalesStaff();
  const { id } = await searchParams;
  const vehicles = await refreshStockBoardVehicles("cash");
  const picked = id ? vehicles.filter((v) => v?.id === id) : vehicles.filter((v) => v?.status === "available");

  const cars: DisplayCar[] = picked
    .filter((v) => v && (v.vin || v.vehicle))
    .sort((a, b) => (a.vehicle ?? "").localeCompare(b.vehicle ?? ""))
    .map((v) => {
      const { yearMade, model } = splitVehicleYearAndModel(v.vehicle ?? "");
      const engine = model.match(/\b(\d\.\d)\b/)?.[1];
      const transmission = /\bauto|\bcvt\b|\bat\b/i.test(model) ? "Automatic" : /\bmanual\b|\bmt\b/i.test(model) ? "Manual" : "";
      const price = Number(String(v.price ?? "").replace(/[^0-9.]/g, ""));
      return {
        id: v.id,
        plate: (v.vin ?? "").trim().toUpperCase(),
        year: yearMade ? String(yearMade) : "",
        model,
        engine: engine ? `${engine}L` : "",
        transmission,
        price: String(v.price ?? "").trim() && Number.isFinite(price) && price > 0 ? price.toLocaleString("en-MY") : "",
      };
    });

  return <DisplayCards cars={cars} single={!!id} />;
}
