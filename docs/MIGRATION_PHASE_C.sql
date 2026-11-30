-- ─── Localent.ai — Phase C migration ────────────────────────────────────────
-- Open gigs: risk level on GIG posts (SIMPLE = open to anyone, LICENSED =
-- verified pros only). Apply in the Supabase SQL Editor (project localent-ai,
-- ref fkssfdukgofboruzfycj) or via psql against DIRECT_URL — the same
-- pattern as docs/MIGRATION_PHASE_A.sql and docs/MIGRATION_PHASE_B.sql.
-- Run AFTER the Phase C code deploys (the code reads `risk_level` with a
-- LICENSED fallback for pre-migration rows, and the Prisma adapter
-- hydrates the new column only once it exists — applying first is also safe).
--
-- Idempotent: the enum creation uses a DO block and every ALTER/INDEX
-- uses IF NOT EXISTS, so re-running is safe. Prisma schema:
-- prisma/schema.prisma (RiskLevel enum; JobPost.riskLevel).
-- After applying, run `npx prisma generate` (the Vercel postinstall does
-- this on deploy) and `npx prisma validate`.
--
-- NEVER run prisma/seed.ts against production — the demo seed is fictional
-- and would wipe the live tables (it clears before inserting).
--
-- No new tables: the trust ladder is computed from completed jobs +
-- reviews + disputes (lib/phase-c.ts computeLadderState), so no ladder
-- state is stored anywhere.

-- 1) New enum. DO block keeps re-runs safe.
DO $$ BEGIN
  CREATE TYPE "RiskLevel" AS ENUM ('SIMPLE', 'LICENSED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 2) Risk level on existing posts. Every pre-Phase-C GIG post was answered
-- by pro bids only, so LICENSED is the safe backfill — the DEFAULT makes
-- it exact, and the column is NOT NULL from the start. (Non-GIG posts
-- carry the field too but never use it.)
ALTER TABLE job_posts
  ADD COLUMN IF NOT EXISTS risk_level "RiskLevel" NOT NULL DEFAULT 'LICENSED';
CREATE INDEX IF NOT EXISTS job_posts_status_type_risk_idx ON job_posts (status, type, risk_level);

-- 3) Verify after applying (expect: every existing row LICENSED until the
--    first SIMPLE gig is posted; 0 SIMPLE rows on a fresh apply):
--    SELECT risk_level, type, count(*) FROM job_posts GROUP BY risk_level, type;
--    SELECT count(*) FROM job_posts WHERE risk_level = 'SIMPLE';
