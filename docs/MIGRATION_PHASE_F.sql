-- ─── Localent.ai — Phase F migration ─────────────────────────────────────────
-- Three verticals, properly separated: JOB accepts become hires (no bid, no
-- milestones, no escrow, no pay page), external Tech listings (curated
-- vacancies that redirect to the company's own opening), and JOB-post
-- fields (employment type, work mode, min experience, skills; salary is
-- the post's budget_min/max_cents, annual). No new tables — the hire is
-- Application + JobPost status (hired_talent_id / hired_at on the post).
-- Apply in the Supabase SQL Editor (project localent-ai, ref
-- fkssfdukgofboruzfycj) or via psql against DIRECT_URL — the same pattern
-- as docs/MIGRATION_PHASE_D.sql. Run AFTER the Phase F code deploys (the
-- code reads the new columns with null/false/empty fallbacks for
-- pre-migration rows, and the Prisma adapter hydrates them only once they
-- exist — applying first is also safe).
--
-- Idempotent: the enum value uses a DO block and every ALTER uses
-- IF NOT EXISTS, so re-running is safe. Prisma schema:
-- prisma/schema.prisma (JobStatus.HIRED; JobPost hired_talent_id,
-- hired_at, is_external, external_apply_url, external_company,
-- external_source, employment_type, work_mode, min_experience_years,
-- skills_array).
-- After applying, run `npx prisma generate` (the Vercel postinstall does
-- this on deploy) and `npx prisma validate`.
--
-- NEVER run prisma/seed.ts against production — the demo seed is fictional
-- and would wipe the live tables (it clears before inserting).
--
-- NOTE on existing data: the Phase B test JOB post (fcb54523, ACCEPTED,
-- M1 $1,500 HELD) stays exactly as-is — test data, gated from public.
-- It keeps its ACCEPTED bid + milestones; only NEW JOB accepts hire.

-- 1) HIRED on the job status enum. The DO block keeps re-runs safe.
DO $$ BEGIN
  ALTER TYPE "JobStatus" ADD VALUE IF NOT EXISTS 'HIRED';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 2) Hire record + external-listing flag + JOB-post fields on job_posts.
-- All nullable (or defaulted): a hire exists only on HIRED JOB posts,
-- external fields only on external listings, JOB fields only on JOB
-- posts. Pre-Phase-F rows read back as no hire, not external, no JOB
-- fields — the same backfills the code uses.
ALTER TABLE job_posts
  ADD COLUMN IF NOT EXISTS hired_talent_id UUID REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS hired_at TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS is_external BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS external_apply_url TEXT,
  ADD COLUMN IF NOT EXISTS external_company TEXT,
  ADD COLUMN IF NOT EXISTS external_source TEXT,
  ADD COLUMN IF NOT EXISTS employment_type TEXT,
  ADD COLUMN IF NOT EXISTS work_mode TEXT,
  ADD COLUMN IF NOT EXISTS min_experience_years INT,
  ADD COLUMN IF NOT EXISTS skills_array TEXT[] NOT NULL DEFAULT '{}';

-- 3) Indexes for the queries Phase F adds: Tech search includes external
-- listings (is_external) and the hire lookup reads hired_talent_id.
CREATE INDEX IF NOT EXISTS job_posts_is_external_idx ON job_posts (is_external);
CREATE INDEX IF NOT EXISTS job_posts_hired_talent_idx ON job_posts (hired_talent_id);

-- 4) Verify after applying (expect on a fresh apply: no HIRED rows yet,
-- no external rows yet, every skills_array empty unless a JOB post set
-- one — the demo seed's job-dev-hire is the only seeded row with JOB
-- fields, and it lives in demo data, not production):
--    SELECT status, count(*) FROM job_posts GROUP BY status;
--    SELECT count(*) FROM job_posts WHERE is_external;
--    SELECT count(*) FROM job_posts WHERE hired_talent_id IS NOT NULL;
--    SELECT count(*) FROM job_posts WHERE skills_array <> '{}';
