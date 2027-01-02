-- Add archived flag to foods so users can hide foods from pickers
ALTER TABLE "foods" ADD COLUMN IF NOT EXISTS "archived" boolean NOT NULL DEFAULT false;
