-- AlterTable
ALTER TABLE "Profile" ALTER COLUMN "shareNotesWithAI" SET DEFAULT false;
ALTER TABLE "Profile" ADD COLUMN "aiNotesPromptDismissed" BOOLEAN NOT NULL DEFAULT false;

-- Existing profiles never saw the consent question, so their old default (true) is not consent.
UPDATE "Profile" SET "shareNotesWithAI" = false WHERE "shareNotesWithAI" = true;
