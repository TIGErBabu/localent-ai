-- ─── Localent.ai — Supabase Storage bucket for talent resumes (Phase A) ───
-- The app uploads resumes through the Storage REST API with the
-- SERVICE-ROLE key (server-side only, lib/storage.ts), so no public access
-- is needed and no RLS policy on storage.objects is required for the app
-- itself — the service role bypasses RLS. This file only creates the
-- private bucket; run it in the Supabase SQL Editor (project localent-ai)
-- or create the bucket in Dashboard → Storage → New bucket (name "resumes",
-- Private) instead — either path works.
--
-- If bucket creation is blocked, set SUPABASE_RESUMES_BUCKET=portfolios in
-- Vercel instead: resume paths are then stored under a "resumes/" prefix
-- inside the existing private "portfolios" bucket and the same code works
-- unchanged. Do NOT point it at a public bucket — resumes are private.

INSERT INTO storage.buckets (id, name, public)
VALUES ('resumes', 'resumes', false)
ON CONFLICT (id) DO NOTHING;

-- Verify: SELECT id, name, public FROM storage.buckets WHERE id = 'resumes';
--
-- Vercel env vars the app needs for live uploads (Production):
--   NEXT_PUBLIC_SUPABASE_URL=https://fkssfdukgofboruzfycj.supabase.co
--   SUPABASE_SERVICE_ROLE_KEY=<service-role key from Supabase Dashboard → Settings → API>
--   SUPABASE_RESUMES_BUCKET=resumes        (optional; "resumes" is the default)
-- Without these, uploads return a demo:// placeholder key and the profile
-- records the file name only — nothing breaks, nothing is stored.
