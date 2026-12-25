-- Weekly AI seller tips switch from opt-in to opt-out.
-- Additive only. Every existing SellerAiPrefs row gets tipsEmailOptOut = false (not opted out),
-- because the old tipsEmailOptIn = false was the default, not a seller's choice.
-- Sellers with no SellerAiPrefs row are also treated as not opted out.
ALTER TABLE "SellerAiPrefs" ADD COLUMN "tipsEmailOptOut" BOOLEAN NOT NULL DEFAULT false;
