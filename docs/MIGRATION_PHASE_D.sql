-- ─── Localent.ai — Phase D migration ────────────────────────────────────────
-- Contracts + searchable talent database: availability on talent profiles,
-- contract terms on CONTRACT posts, and the contracts + talent_invitations
-- tables. Apply in the Supabase SQL Editor (project localent-ai, ref
-- fkssfdukgofboruzfycj) or via psql against DIRECT_URL — the same pattern
-- as docs/MIGRATION_PHASE_A.sql, docs/MIGRATION_PHASE_B.sql and
-- docs/MIGRATION_PHASE_C.sql. Run AFTER the Phase D code deploys (the code
-- reads `availability` with an AVAILABLE fallback and `contractTerms`
-- with a null fallback for pre-migration rows, and the Prisma adapter
-- hydrates the new columns only once they exist — applying first is also
-- safe).
--
-- Idempotent: every enum creation uses a DO block and every ALTER/TABLE/
-- INDEX uses IF NOT EXISTS, so re-running is safe. Prisma schema:
-- prisma/schema.prisma (AvailabilityStatus, RateType, ContractStatus,
-- InvitationStatus enums; TalentProfile.availability; JobPost contract
-- columns; Contract; TalentInvitation).
-- After applying, run `npx prisma generate` (the Vercel postinstall does
-- this on deploy) and `npx prisma validate`.
--
-- NEVER run prisma/seed.ts against production — the demo seed is fictional
-- and would wipe the live tables (it clears before inserting).

-- 1) New enums. DO blocks keep re-runs safe.
DO $$ BEGIN
  CREATE TYPE "AvailabilityStatus" AS ENUM ('AVAILABLE', 'ENGAGED', 'NOT_LOOKING');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "RateType" AS ENUM ('FIXED', 'MONTHLY');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "ContractStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'TERMINATED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "InvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 2) Availability on talent profiles. Every pre-Phase-D profile was
-- listed as available, so AVAILABLE is the safe backfill — the DEFAULT
-- makes it exact, and the column is NOT NULL from the start.
ALTER TABLE talent_profiles
  ADD COLUMN IF NOT EXISTS availability "AvailabilityStatus" NOT NULL DEFAULT 'AVAILABLE';

-- 3) Contract terms on posts. All columns nullable: terms are meaningful
-- only when type = 'CONTRACT', and even there every field is optional
-- (a poster may leave duration / rate / start open). renewal defaults
-- false. Pre-Phase-D rows and every non-CONTRACT post read back as
-- contractTerms = null.
ALTER TABLE job_posts
  ADD COLUMN IF NOT EXISTS contract_duration_weeks INT,
  ADD COLUMN IF NOT EXISTS contract_rate_type "RateType",
  ADD COLUMN IF NOT EXISTS contract_rate_amount_cents INT,
  ADD COLUMN IF NOT EXISTS contract_start_date DATE,
  ADD COLUMN IF NOT EXISTS contract_renewal BOOLEAN NOT NULL DEFAULT false;

-- 4) Contracts. One per CONTRACT post (job_id UNIQUE): created on
-- acceptance, terms snapshotted from the post, amount_cents = the
-- accepted bid total (the escrowed first-period value). A contract
-- moves to COMPLETED when its job completes, or TERMINATED when either
-- party ends it early or a dispute refunds it.
CREATE TABLE IF NOT EXISTS contracts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL UNIQUE REFERENCES job_posts(id) ON DELETE CASCADE,
  employer_id UUID NOT NULL REFERENCES users(id),
  worker_id UUID NOT NULL REFERENCES users(id),
  duration_weeks INT,
  rate_type "RateType",
  rate_amount_cents INT,
  amount_cents INT NOT NULL,
  start_date DATE,
  renewal BOOLEAN NOT NULL DEFAULT false,
  status "ContractStatus" NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ(6)
);
CREATE INDEX IF NOT EXISTS contracts_employer_status_idx ON contracts (employer_id, status);
CREATE INDEX IF NOT EXISTS contracts_worker_status_idx ON contracts (worker_id, status);

-- 5) Talent invitations. One per job+talent: an employer invites a talent
-- to one of their OPEN JOB/CONTRACT posts. Accepting creates a normal
-- Application; declining closes the invite.
CREATE TABLE IF NOT EXISTS talent_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES job_posts(id) ON DELETE CASCADE,
  talent_id UUID NOT NULL REFERENCES users(id),
  employer_id UUID NOT NULL REFERENCES users(id),
  status "InvitationStatus" NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT talent_invitations_job_talent_unique UNIQUE (job_id, talent_id)
);
CREATE INDEX IF NOT EXISTS talent_invitations_talent_status_idx ON talent_invitations (talent_id, status);
CREATE INDEX IF NOT EXISTS talent_invitations_job_status_idx ON talent_invitations (job_id, status);

-- 6) Verify after applying (expect on a fresh apply: availability
--    AVAILABLE on every talent row; all contract columns NULL / false;
--    contracts and talent_invitations both empty):
--    SELECT availability, count(*) FROM talent_profiles GROUP BY availability;
--    SELECT count(*) FROM job_posts WHERE contract_duration_weeks IS NOT NULL OR contract_rate_type IS NOT NULL OR contract_rate_amount_cents IS NOT NULL OR contract_start_date IS NOT NULL OR contract_renewal;
--    SELECT count(*) FROM contracts;
--    SELECT count(*) FROM talent_invitations;
