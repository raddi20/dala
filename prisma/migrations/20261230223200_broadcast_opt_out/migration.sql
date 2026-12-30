-- Dedicated broadcast opt-out. Additive only; no existing rows are changed.
CREATE TABLE "BroadcastOptOut" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL DEFAULT '',
    "emailHash" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "BroadcastOptOut_userId_idx" ON "BroadcastOptOut"("userId");
CREATE INDEX "BroadcastOptOut_emailHash_idx" ON "BroadcastOptOut"("emailHash");
CREATE INDEX "BroadcastRecipient_userId_idx" ON "BroadcastRecipient"("userId");
