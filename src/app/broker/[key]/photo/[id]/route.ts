import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { findActiveBroker, isBrokerListedCar } from "@/lib/brokerSheet";
import { fetchPhoto } from "@/lib/stockBoard";

/**
 * GET /broker/:key/photo/:id - the Stock Board photo of a car on the broker's stock list.
 * No staff login: the broker's key is the access check, and only cars the list shows
 * (not sold or hidden ones) are served. Add ?v=<updatedAt> so a re-saved car gets its new photo.
 */
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ key: string; id: string }> }) {
  const { key, id } = await params;
  const admin = createAdminClient();
  if (!(await findActiveBroker(admin, key))) return new NextResponse("This link is not active.", { status: 403 });

  let dataUrl: string | null;
  try {
    if (!(await isBrokerListedCar(admin, id))) return new NextResponse("No photo", { status: 404 });
    dataUrl = await fetchPhoto(id);
  } catch {
    return new NextResponse("Stock list unavailable", { status: 502 });
  }
  const match = typeof dataUrl === "string" ? dataUrl.match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i) : null;
  if (!match) return new NextResponse("No photo", { status: 404, headers: { "Cache-Control": "private, max-age=300" } });

  return new NextResponse(new Uint8Array(Buffer.from(match[2], "base64")), {
    headers: { "Content-Type": match[1], "Cache-Control": "private, max-age=3600", "X-Robots-Tag": "noindex" },
  });
}
