-- AlterTable: when and on which version the user accepted the terms and privacy policy at signup
ALTER TABLE "User"
    ADD COLUMN "termsAcceptedAt" TIMESTAMP(3),
    ADD COLUMN "termsVersion" TEXT;
