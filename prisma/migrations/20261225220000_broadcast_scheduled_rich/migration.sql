-- Scheduled and rich-template admin broadcasts. Additive only.
-- Existing campaigns get templateKey = 'plain' and no scheduledFor, so they behave exactly as before.
-- New status values (SCHEDULED, CANCELED) need no schema change because status is TEXT.
-- Local `npm run db:setup` applies this file (SQLite).
-- The Vercel build applies the same shape with `prisma db push` from schema.prisma.

ALTER TABLE "BroadcastCampaign" ADD COLUMN "templateKey" TEXT NOT NULL DEFAULT 'plain';
ALTER TABLE "BroadcastCampaign" ADD COLUMN "scheduledFor" DATETIME;
ALTER TABLE "BroadcastCampaign" ADD COLUMN "canceledAt" DATETIME;

CREATE INDEX "BroadcastCampaign_status_scheduledFor_idx" ON "BroadcastCampaign"("status", "scheduledFor");
