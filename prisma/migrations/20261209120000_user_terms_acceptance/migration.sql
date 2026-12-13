-- AlterTable: when and on which versions the user accepted the terms and the privacy policy at signup
ALTER TABLE "User"
    ADD COLUMN "termsAcceptedAt" TIMESTAMP(3),
    ADD COLUMN "termsVersion" TEXT,
    ADD COLUMN "privacyVersion" TEXT,
    ADD COLUMN "reminderEmailsConsentAt" TIMESTAMP(3),
    ADD COLUMN "reminderEmailsUnsubAt" TIMESTAMP(3),
    ADD COLUMN "reminderUnsubToken" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "User_reminderUnsubToken_key" ON "User"("reminderUnsubToken");
