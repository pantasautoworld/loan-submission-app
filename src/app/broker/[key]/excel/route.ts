import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { brokerSheetCsv, buildBrokerSheet, findActiveBroker } from "@/lib/brokerSheet";

/**
 * GET /broker/:key/excel - the broker's stock list as CSV, for Excel (Data > From Web, refreshed
 * on a timer) or Google Sheets (=IMPORTDATA). Same columns and cars as their phone page;
 * ?board=cash gives the Cash stock list instead.
 * No staff login: the key is the access check; a blocked broker gets 403.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const cash = new URL(request.url).searchParams.get("board") === "cash";
  const admin = createAdminClient();
  const broker = await findActiveBroker(admin, key);
  if (!broker) return new NextResponse("This link is not active.", { status: 403 });

  let csv: string;
  try {
    const sheet = await buildBrokerSheet(admin);
    csv = brokerSheetCsv(cash ? sheet.cash : sheet);
  } catch {
    return new NextResponse("Stock list is temporarily unavailable. Try again in a minute.", { status: 502 });
  }
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `inline; filename="${cash ? "cash-stock-list" : "stock-list"}.csv"`,
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
