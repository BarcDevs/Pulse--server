-- AlterTable
ALTER TABLE "Profile" ALTER COLUMN "shareNotesWithAI" SET DEFAULT false;
ALTER TABLE "Profile" ADD COLUMN "aiNotesPromptDismissed" BOOLEAN NOT NULL DEFAULT false;
