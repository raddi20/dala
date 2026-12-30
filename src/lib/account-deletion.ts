import { prisma } from "@/lib/prisma";
import { lockAccount } from "@/lib/account-lock";
import { hashSubject } from "@/lib/rate-limit";
import { broadcastEmailHash, normalizeBroadcastAddress } from "@/lib/broadcast/unsubscribe";

/**
 * Permanently deletes one account and its email records in a single transaction.
 * Existing foreign keys remove the user's shop, listings, follows, and other related rows.
 * Tables without a foreign key are cleaned explicitly, so deploying needs no new constraint
 * and never removes existing orphan rows automatically.
 *
 * Trusted server/operator use only. Callers must authorize and verify the deletion request.
 */
export async function deleteUserAccount(userId: string) {
  if (!userId) throw new Error("A user id is required.");
  return prisma.$transaction(
    async (tx) => {
      await lockAccount(tx, userId);
      const user = await tx.user.findUnique({ where: { id: userId }, select: { id: true, email: true } });
      if (!user) return { deleted: false as const };
      const email = normalizeBroadcastAddress(user.email);
      const addresses = [...new Set([email, user.email])];
      const emailHash = broadcastEmailHash(email);

      const tips = await tx.sellerTip.deleteMany({ where: { userId } });

      // Also remove orphaned recipient copies of this address, without touching another existing account's rows.
      const sameAddress = await tx.broadcastRecipient.findMany({
        where: { email: { in: addresses }, userId: { not: userId } },
        select: { id: true, userId: true },
      });
      const otherIds = [...new Set(sameAddress.map((r) => r.userId))];
      const existing = otherIds.length
        ? new Set((await tx.user.findMany({ where: { id: { in: otherIds } }, select: { id: true } })).map((u) => u.id))
        : new Set<string>();
      const orphanIds = sameAddress.filter((r) => !existing.has(r.userId)).map((r) => r.id);
      const affected = await tx.broadcastRecipient.findMany({
        where: { OR: [{ userId }, ...(orphanIds.length ? [{ id: { in: orphanIds } }] : [])] },
        select: { campaignId: true },
        distinct: ["campaignId"],
      });
      const recipients = await tx.broadcastRecipient.deleteMany({
        where: { OR: [{ userId }, ...(orphanIds.length ? [{ id: { in: orphanIds } }] : [])] },
      });

      const prefs = await tx.sellerAiPrefs.deleteMany({ where: { userId } });
      const broadcastOptOuts = await tx.broadcastOptOut.deleteMany({
        where: { OR: [{ userId }, { emailHash }] },
      });
      const resets = await tx.passwordResetToken.deleteMany({ where: { userId } });
      const waitlistRows = await tx.diasporaWaitlist.findMany({ select: { id: true, email: true } });
      const waitlistIds = waitlistRows.filter((r) => normalizeBroadcastAddress(r.email) === email).map((r) => r.id);
      const waitlist = waitlistIds.length
        ? await tx.diasporaWaitlist.deleteMany({ where: { id: { in: waitlistIds } } })
        : { count: 0 };

      const resetsHashes = addresses.map((a) => "password_reset_email:" + hashSubject(a) + ":");
      const resetLimits = await tx.rateLimitBucket.deleteMany({
        where: { OR: resetsHashes.map((prefix) => ({ key: { startsWith: prefix } })) },
      });

      // Keep shared campaigns for their other recipients, but remove the deleted admin's identity.
      await tx.broadcastCampaign.updateMany({
        where: { OR: [{ createdById: userId }, { createdByEmail: { in: addresses }, createdById: "" }] },
        data: { createdById: "", createdByEmail: "" },
      });
      const otherCampaigns = await tx.broadcastCampaign.findMany({
        where: { createdByEmail: { in: addresses }, createdById: { not: "" } },
        select: { id: true, createdById: true },
      });
      for (const c of otherCampaigns) {
        const creator = await tx.user.findUnique({ where: { id: c.createdById }, select: { id: true } });
        if (!creator) {
          await tx.broadcastCampaign.update({ where: { id: c.id }, data: { createdById: "", createdByEmail: "" } });
        }
      }

      // AI listing drafts are described by the privacy policy as kept while the account is in use.
      await tx.aiListingDraft.deleteMany({ where: { userId } });

      // Existing cascades remove Storefront (visibility and thank-you email fields) and ShopFollow.
      await tx.user.delete({ where: { id: userId } });

      for (const { campaignId } of affected) {
        const grouped = await tx.broadcastRecipient.groupBy({
          by: ["status"],
          where: { campaignId },
          _count: { _all: true },
        });
        const count = (status: string) => grouped.find((g) => g.status === status)?._count._all ?? 0;
        const total = grouped.reduce((sum, g) => sum + g._count._all, 0);
        const campaign = await tx.broadcastCampaign.findUnique({
          where: { id: campaignId },
          select: { status: true, startedAt: true },
        });
        if (!campaign) continue;
        const finish =
          campaign.status === "SENDING" &&
          campaign.startedAt !== null &&
          count("PENDING") === 0 &&
          count("SENDING") === 0;
        await tx.broadcastCampaign.update({
          where: { id: campaignId },
          data: {
            totalRecipients: total,
            sentCount: count("SENT"),
            failedCount: count("FAILED"),
            ...(finish ? { status: "COMPLETED", completedAt: new Date() } : {}),
          },
        });
      }

      return {
        deleted: true as const,
        removed: {
          sellerTips: tips.count,
          broadcastRecipients: recipients.count,
          sellerAiPrefs: prefs.count,
          broadcastOptOuts: broadcastOptOuts.count,
          passwordResetTokens: resets.count,
          waitlist: waitlist.count,
          passwordResetLimits: resetLimits.count,
        },
      };
    },
    { timeout: 30000 },
  );
}
