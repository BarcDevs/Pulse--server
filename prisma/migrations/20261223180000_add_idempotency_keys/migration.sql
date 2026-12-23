CREATE TABLE "IdempotencyKey" (
    "scope" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "key" VARCHAR(64) NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "resourceId" TEXT,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IdempotencyKey_pkey" PRIMARY KEY ("scope","operation","key")
);

CREATE INDEX "IdempotencyKey_createdAt_idx" ON "IdempotencyKey"("createdAt");

CREATE INDEX "IdempotencyKey_userId_idx" ON "IdempotencyKey"("userId");

ALTER TABLE "IdempotencyKey" ADD CONSTRAINT "IdempotencyKey_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SupportTicket" ADD COLUMN "emailedAt" TIMESTAMP(3);
