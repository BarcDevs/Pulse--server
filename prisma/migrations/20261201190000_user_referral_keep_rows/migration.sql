-- A referral row is never deleted: it gets its own id, and its user link becomes
-- nullable with ON DELETE SET NULL (it was the primary key with ON DELETE CASCADE).

-- DropForeignKey
ALTER TABLE "UserReferral" DROP CONSTRAINT "UserReferral_userId_fkey";

-- DropPrimaryKey
ALTER TABLE "UserReferral" DROP CONSTRAINT "UserReferral_pkey";

-- AlterTable: existing rows get a generated id before it becomes the key
ALTER TABLE "UserReferral" ADD COLUMN "id" TEXT;
UPDATE "UserReferral" SET "id" = gen_random_uuid()::text WHERE "id" IS NULL;
ALTER TABLE "UserReferral" ALTER COLUMN "id" SET NOT NULL;
ALTER TABLE "UserReferral" ADD CONSTRAINT "UserReferral_pkey" PRIMARY KEY ("id");
ALTER TABLE "UserReferral" ALTER COLUMN "userId" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "UserReferral_userId_key" ON "UserReferral"("userId");

-- AddForeignKey
ALTER TABLE "UserReferral" ADD CONSTRAINT "UserReferral_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
