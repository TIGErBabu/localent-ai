-- ─── Localent.ai — Phase B migration ────────────────────────────────────────
-- Job types (GIG / CONTRACT / JOB), talent applications, and fixed-price
-- service packages. Apply in the Supabase SQL Editor (project localent-ai,
-- ref fkssfdukgofboruzfycj) or via psql against DIRECT_URL — the same
-- pattern as docs/MIGRATION_INITIAL.sql and docs/MIGRATION_PHASE_A.sql.
-- Run AFTER the Phase B code deploys (the code reads `type` with a GIG
-- fallback for pre-migration rows, and the Prisma adapter hydrates the
-- new tables only once they exist — applying first is also safe).
--
-- Idempotent: every CREATE uses IF NOT EXISTS and every index uses
-- IF NOT EXISTS, so re-running is safe. Prisma schema:
-- prisma/schema.prisma (JobType + ApplicationStatus enums; JobPost.type;
-- models Application, ServicePackage).
-- After applying, run `npx prisma generate` (the Vercel postinstall does
-- this on deploy) and `npx prisma validate`.
--
-- NEVER run prisma/seed.ts against production — the demo seed is fictional
-- and would wipe the live tables (it clears before inserting).

-- 1) New enums. DO blocks keep re-runs safe.
DO $$ BEGIN
  CREATE TYPE "JobType" AS ENUM ('GIG', 'CONTRACT', 'JOB');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "ApplicationStatus" AS ENUM ('PENDING', 'SHORTLISTED', 'ACCEPTED', 'DECLINED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 2) Job type on existing posts. Every pre-Phase-B post is a GIG post
-- (one-off home task answered by pro bids) — the DEFAULT makes the
-- backfill exact, and the column is NOT NULL from the start.
ALTER TABLE job_posts
  ADD COLUMN IF NOT EXISTS type "JobType" NOT NULL DEFAULT 'GIG';
CREATE INDEX IF NOT EXISTS job_posts_status_type_idx ON job_posts (status, type);

-- 3) Talent applications (one per job+talent). Accepting one creates a
-- real ACCEPTED Bid for the talent (app code, lib/phase-b.ts) — the
-- escrow/milestone money path is never bent around application data.
-- The resume is NOT copied here: the employer reads it from the talent's
-- talent_profiles row at view time. Uniqueness is enforced by the
-- constraint below AND in app code (submitApplicationInStore).
CREATE TABLE IF NOT EXISTS applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES job_posts(id) ON DELETE CASCADE,
  talent_id UUID NOT NULL REFERENCES users(id),
  cover_note TEXT NOT NULL,
  proposed_amount_cents INTEGER, -- nullable: "interested, discuss pay"
  status "ApplicationStatus" NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT applications_one_per_job_talent UNIQUE (job_id, talent_id)
);
CREATE INDEX IF NOT EXISTS applications_job_status_idx ON applications (job_id, status);
CREATE INDEX IF NOT EXISTS applications_talent_idx ON applications (talent_id);

-- 4) Fixed-price service packages (pro-only in Phase B). Templates, not
-- jobs: "Book now" creates a GIG JobPost at fixed_price_cents plus an
-- auto-ACCEPTED Bid from the owner (app code, lib/phase-b.ts). The
-- category allowlist (plumbing / cleaning / handyman — simple,
-- predictable jobs only) is enforced in app code, not here.
CREATE TABLE IF NOT EXISTS service_packages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id),
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  fixed_price_cents INTEGER NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS service_packages_category_active_idx ON service_packages (category, active);
CREATE INDEX IF NOT EXISTS service_packages_owner_idx ON service_packages (owner_id);

-- 5) Verify after applying (expect: 0 rows in the two new tables until
--    the first real application / package; every job_posts.type = 'GIG'
--    until the first JOB/CONTRACT post):
--    SELECT type, count(*) FROM job_posts GROUP BY type;
--    SELECT count(*) FROM applications;
--    SELECT count(*) FROM service_packages;
