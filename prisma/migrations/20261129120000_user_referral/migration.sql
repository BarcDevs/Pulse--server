-- CreateTable
CREATE TABLE "UserReferral" (
    "userId" TEXT NOT NULL,
    "source" TEXT,
    "utmSource" TEXT,
    "utmCampaign" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserReferral_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE INDEX "UserReferral_source_idx" ON "UserReferral"("source");

-- CreateIndex
CREATE INDEX "UserReferral_utmSource_utmCampaign_idx" ON "UserReferral"("utmSource", "utmCampaign");

-- AddForeignKey
ALTER TABLE "UserReferral" ADD CONSTRAINT "UserReferral_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
