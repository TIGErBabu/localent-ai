-- ─── Localent.ai — add website to company profiles (fixes round) ─────────────
-- A signed-up pro had nowhere to list their own website; the field is
-- nullable and renders on cards + the storefront only when set.
--
-- HOW TO RUN: apply in the Supabase SQL Editor (project localent-ai) AFTER
-- the matching code push is live — the Prisma client must know the column.
-- Idempotent only in the sense that it is a single additive column; do NOT
-- re-run blindly (it errors if the column already exists — check first).
ALTER TABLE company_profiles ADD COLUMN website text;
