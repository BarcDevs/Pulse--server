-- CreateTable
CREATE TABLE "PostRiskAssessment" (
    "postId" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "flagged" BOOLEAN,
    "model" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "checkedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PostRiskAssessment_pkey" PRIMARY KEY ("postId")
);

-- AddForeignKey
ALTER TABLE "PostRiskAssessment" ADD CONSTRAINT "PostRiskAssessment_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;
