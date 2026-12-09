-- AlterTable: first time the referred user reached each funnel step
ALTER TABLE "UserReferral"
    ADD COLUMN "registeredAt" TIMESTAMP(3),
    ADD COLUMN "saveDialogAt" TIMESTAMP(3),
    ADD COLUMN "dashboardAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "ReferralVisit" (
    "id" TEXT NOT NULL,
    "source" TEXT,
    "utmSource" TEXT,
    "utmCampaign" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReferralVisit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReferralVisit_source_createdAt_idx" ON "ReferralVisit"("source", "createdAt");

-- CreateIndex
CREATE INDEX "ReferralVisit_utmSource_utmCampaign_idx" ON "ReferralVisit"("utmSource", "utmCampaign");
