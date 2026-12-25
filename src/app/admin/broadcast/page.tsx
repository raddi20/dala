import type { Metadata } from "next";
import { AdminBroadcast } from "@/components/admin-broadcast";
import { loadBroadcastSelection, recentCampaigns, scheduledCampaigns } from "@/lib/broadcast/campaigns";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Broadcast" };

export const dynamic = "force-dynamic";

export default async function AdminBroadcastPage() {
  const admin = await requireAdmin("/admin/broadcast");
  const selection = await loadBroadcastSelection();
  const initialOverview = {
    eligible: selection.recipients.length,
    scanned: selection.scanned,
    excluded: selection.excluded.length,
    excludedByReason: selection.excludedByReason as Record<string, number>,
    campaigns: await recentCampaigns(),
    scheduled: await scheduledCampaigns(),
  };

  return (
    <div className="mx-auto grid max-w-5xl gap-8 px-4 py-8">
      <section id="broadcast" className="grid gap-3">
        <h2 className="font-serif text-2xl">Broadcast</h2>
        <p className="text-sm text-ink/70">
          Email active users who have not opted out. Send yourself a test first. The broadcast goes out in small batches and can
          be resumed without sending anyone the same email twice.
        </p>
        <AdminBroadcast adminEmail={admin.email} initialOverview={initialOverview} />
      </section>
    </div>
  );
}
