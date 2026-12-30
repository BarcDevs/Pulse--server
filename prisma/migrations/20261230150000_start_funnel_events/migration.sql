-- CreateTable: anonymous steps reached on the guest page /start
CREATE TABLE "StartFunnelEvent" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "source" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StartFunnelEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StartFunnelEvent_createdAt_idx" ON "StartFunnelEvent"("createdAt");
