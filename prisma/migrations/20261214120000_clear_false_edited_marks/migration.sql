-- updatedAt was written on creation and on every view, share and reply, so
-- posts and replies showed as edited. Real edits cannot be told apart from that
UPDATE "Post" SET "updatedAt" = NULL WHERE "updatedAt" IS NOT NULL;
UPDATE "Reply" SET "updatedAt" = NULL WHERE "updatedAt" IS NOT NULL;
