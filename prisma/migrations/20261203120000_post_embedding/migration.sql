-- pgvector: stores the post vectors used by the forum recommendations
CREATE EXTENSION IF NOT EXISTS vector;

-- CreateTable
CREATE TABLE "PostEmbedding" (
    "postId" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "chunkIndex" INTEGER NOT NULL,
    "contentHash" TEXT NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL,
    "embedding" vector(1024) NOT NULL,

    CONSTRAINT "PostEmbedding_pkey" PRIMARY KEY ("postId","model","chunkIndex")
);

-- AddForeignKey
ALTER TABLE "PostEmbedding" ADD CONSTRAINT "PostEmbedding_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

