-- AlterTable: newest changelog entry the user closed in the "what's new" popup
ALTER TABLE "User" ADD COLUMN "lastSeenChangelogKey" INTEGER;

-- CreateTable
CREATE TABLE "ChangelogEntry" (
    "version" TEXT NOT NULL,
    "sortKey" INTEGER NOT NULL,
    "itemsHe" TEXT[],
    "itemsEn" TEXT[],
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChangelogEntry_pkey" PRIMARY KEY ("version")
);

-- CreateIndex
CREATE UNIQUE INDEX "ChangelogEntry_sortKey_key" ON "ChangelogEntry"("sortKey");
