import { requireSalesStaff } from "@/lib/auth";
import { TopNav } from "@/components/TopNav";
import { fetchStockBoardVehicles } from "@/lib/stockBoard";
import { fetchQuickReplyJobs, fetchSentPlates } from "@/lib/quickReplyJobs";
import { CarPhotosApp } from "@/components/carPhotos/CarPhotosApp";

export default async function CarPhotosPage() {
  const { profile, supabase } = await requireSalesStaff();

  const [mainVehicles, cashVehicles, jobs, sentPlates] = await Promise.all([
    fetchStockBoardVehicles(),
    // the cash board is a bonus here: if it can't be read, the main board's cars still show
    fetchStockBoardVehicles("cash").catch(() => []),
    fetchQuickReplyJobs(supabase),
    fetchSentPlates(supabase),
  ]);
  const vehicles = [
    ...mainVehicles.map((v) => ({ ...v, board: "main" as const })),
    ...cashVehicles.map((v) => ({ ...v, board: "cash" as const })),
  ];

  return (
    <>
      <TopNav staffName={profile.full_name} role={profile.role} breadcrumb={["Car Photos"]} />
      <CarPhotosApp
        vehicles={vehicles.filter((v) => v.status !== "sold")}
        initialJobs={jobs}
        sentPlates={sentPlates}
      />
    </>
  );
}
