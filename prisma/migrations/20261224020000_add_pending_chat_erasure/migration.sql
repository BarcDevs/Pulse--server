CREATE TABLE "PendingChatErasure" (
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PendingChatErasure_pkey" PRIMARY KEY ("userId")
);
