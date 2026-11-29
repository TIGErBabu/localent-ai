-- ─── Localent.ai — Phase A migration ────────────────────────────────────────
-- Talent accounts + profiles, Gainesville directory listings, directory
-- claims. Apply in the Supabase SQL Editor (project localent-ai, ref
-- fkssfdukgofboruzfycj) or via psql against DIRECT_URL — the same pattern
-- as docs/MIGRATION_INITIAL.sql. Run BEFORE docs/SEED_DIRECTORY_GAINESVILLE.sql.
--
-- ORDER MATTERS: `ALTER TYPE ... ADD VALUE` cannot run inside a transaction
-- block, so run statement 1 on its own first (or run the whole file with
-- the editor's "Run" per statement). The remaining statements are plain
-- DDL and may run together. Idempotent: every CREATE uses IF NOT EXISTS
-- and every index uses IF NOT EXISTS, so re-running is safe.
-- Prisma schema: prisma/schema.prisma (models TalentProfile,
-- DirectoryListing, DirectoryClaim; Role.TALENT; ClaimStatus;
-- DirectoryClaimStatus). After applying, run `npx prisma generate` (the
-- Vercel postinstall does this on deploy) and `npx prisma validate`.

-- 1) New role value for individual talent accounts. Must NOT be inside a
--    transaction block (Postgres forbids ALTER TYPE ... ADD VALUE there).
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'TALENT';

-- 2) New enums for the directory.
DO $$ BEGIN
  CREATE TYPE "ClaimStatus" AS ENUM ('UNCLAIMED', 'PENDING', 'CLAIMED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "DirectoryClaimStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 3) Talent profiles (one per TALENT user; job-agnostic).
CREATE TABLE IF NOT EXISTS talent_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  headline TEXT,
  bio TEXT,
  skills_array TEXT[] NOT NULL DEFAULT '{}',
  categories TEXT[] NOT NULL DEFAULT '{}',
  years_experience INTEGER NOT NULL DEFAULT 0,
  service_radius_miles INTEGER NOT NULL DEFAULT 25,
  location_lat DECIMAL(10,7) NOT NULL,
  location_lng DECIMAL(10,7) NOT NULL,
  location_label TEXT NOT NULL,
  resume_storage_key TEXT,
  resume_file_name TEXT,
  resume_uploaded_at TIMESTAMPTZ(6),
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS talent_profiles_categories_idx ON talent_profiles USING GIN (categories);

-- 4) Directory listings (public listings, NOT member accounts).
CREATE TABLE IF NOT EXISTS directory_listings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  phone TEXT,
  address TEXT,
  area TEXT,
  city TEXT NOT NULL DEFAULT 'Gainesville',
  state TEXT NOT NULL DEFAULT 'FL',
  website TEXT,
  source TEXT,
  source_url TEXT,
  location_lat DECIMAL(10,7),
  location_lng DECIMAL(10,7),
  claimed BOOLEAN NOT NULL DEFAULT false,
  claim_status "ClaimStatus" NOT NULL DEFAULT 'UNCLAIMED',
  claimed_by_user_id UUID REFERENCES users(id),
  claimed_at TIMESTAMPTZ(6),
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS directory_listings_category_claimed_idx ON directory_listings (category, claimed);

-- 5) Directory claims (owner asks to claim a listing; admin reviews).
CREATE TABLE IF NOT EXISTS directory_claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id UUID NOT NULL REFERENCES directory_listings(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note TEXT,
  status "DirectoryClaimStatus" NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMPTZ(6),
  reviewed_by_admin_id UUID
);
CREATE INDEX IF NOT EXISTS directory_claims_listing_status_idx ON directory_claims (listing_id, status);

-- Verify:
--   SELECT count(*) FROM talent_profiles;
--   SELECT count(*) FROM directory_listings;
--   SELECT count(*) FROM directory_claims;
--   SELECT enumlabel FROM pg_enum WHERE enumtypid = 'Role'::regtype;
