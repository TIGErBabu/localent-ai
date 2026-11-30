// ─── Supabase Storage adapter (Phase A: talent resumes) ─────────────────────
// Resumes are private files: they live in a PRIVATE Supabase Storage bucket
// and are served only through short-lived signed URLs after an ownership
// check (owner or admin — see app/api/talent/resume/route.ts). The DB keeps
// only the storage key + file metadata, never the file itself.
//
// Bucket: SUPABASE_RESUMES_BUCKET (default "resumes"). The bucket must exist
// before live uploads work — create it once in the Supabase dashboard
// (Storage → New bucket → private) or run docs/STORAGE_RESUMES_SETUP.sql.
// If bucket creation is blocked, point SUPABASE_RESUMES_BUCKET at the
// existing "portfolios" bucket instead: resume paths are then stored under
// a "resumes/" prefix inside it, so the same code works unchanged.
//
// Env-gated like the Stripe/Twilio adapters (lib/adapters.ts): with NO
// Supabase env configured, uploads return a clearly-labeled demo
// placeholder key and nothing leaves the server. With
// NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY present, the SAME
// functions execute the real Storage REST calls. The service-role key is
// server-only and must never be exposed to the browser.

export const RESUME_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
export const RESUME_ALLOWED_MIME = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];
export const RESUME_ALLOWED_EXT = ["pdf", "doc", "docx"];

export function resumesBucket(): string {
  return process.env.SUPABASE_RESUMES_BUCKET ?? "resumes";
}

function supabaseUrl(): string | null {
  return process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? null;
}

function serviceRoleKey(): string | null {
  return process.env.SUPABASE_SERVICE_ROLE_KEY ?? null;
}

export function storageConfigured(): boolean {
  return !!supabaseUrl() && !!serviceRoleKey();
}

/** Storage path for a user's resume. Prefixed when sharing the portfolios bucket. */
export function resumeStoragePath(userId: string, fileName: string): string {
  const safe = fileName
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(-80) || "resume";
  const base = `${userId}/${Date.now()}-${safe}`;
  return resumesBucket() === "portfolios" ? `resumes/${base}` : base;
}

/** Opaque storage key stored on TalentProfile (scheme://bucket/path). */
export function resumeStorageKey(path: string): string {
  return `storage://${resumesBucket()}/${path}`;
}

/** Parse a storage:// key back into bucket + path. Returns null for demo:// keys. */
export function parseStorageKey(
  key: string,
): { bucket: string; path: string } | null {
  const m = /^storage:\/\/([^/]+)\/(.+)$/.exec(key);
  if (!m) return null;
  return { bucket: m[1], path: m[2] };
}

/** Resume keys are storage:// keys — same parser, kept for callers. */
export function parseResumeStorageKey(
  key: string,
): { bucket: string; path: string } | null {
  return parseStorageKey(key);
}

/** Server-side file validation. Returns an error message, or null when valid. */
export function validateResumeFile(file: {
  name: string;
  type: string;
  size: number;
}): string | null {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!RESUME_ALLOWED_EXT.includes(ext)) {
    return "Resume must be a PDF, DOC or DOCX file.";
  }
  if (file.type && !RESUME_ALLOWED_MIME.includes(file.type)) {
    return "Resume must be a PDF, DOC or DOCX file.";
  }
  if (file.size <= 0) return "That file looks empty.";
  if (file.size > RESUME_MAX_BYTES) {
    return "Resume must be 5 MB or smaller.";
  }
  return null;
}

export interface ResumeUploadResult {
  mode: "demo" | "live";
  storageKey: string;
}

/**
 * Upload a validated resume file. Demo (no Supabase env): returns a
 * demo:// placeholder key — the profile records the file name, no bytes
 * leave the server. Live: uploads the bytes to the private bucket via
 * the Storage REST API (service-role key, server-side only).
 */
export async function uploadResume(
  userId: string,
  file: File,
): Promise<ResumeUploadResult> {
  const path = resumeStoragePath(userId, file.name);
  const base = supabaseUrl();
  const key = serviceRoleKey();
  if (!base || !key) {
    return { mode: "demo", storageKey: `demo://resumes/${path}` };
  }
  const url = `${base.replace(/\/$/, "")}/storage/v1/object/${resumesBucket()}/${path}`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": file.type || "application/octet-stream",
      "x-upsert": "true",
    },
    body: Buffer.from(await file.arrayBuffer()),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `Supabase Storage upload failed (${res.status}): ${body.slice(0, 200)}`,
    );
  }
  return { mode: "live", storageKey: resumeStorageKey(path) };
}

/**
 * Short-lived signed download URL for a stored resume. Returns null in
 * demo mode (placeholder keys have no bytes to serve) and when the key
 * cannot be parsed.
 */
export async function getResumeSignedUrl(
  storageKey: string,
  expiresInSeconds = 3600,
): Promise<string | null> {
  const parsed = parseResumeStorageKey(storageKey);
  const base = supabaseUrl();
  const key = serviceRoleKey();
  if (!parsed || !base || !key) return null;
  const url = `${base.replace(/\/$/, "")}/storage/v1/object/sign/${parsed.bucket}/${parsed.path}`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ expiresIn: expiresInSeconds }),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { signedURL?: string };
  if (!data.signedURL) return null;
  return `${base.replace(/\/$/, "")}${data.signedURL}`;
}

/** Best-effort delete of a stored resume file. Never throws. */
export async function deleteResumeFile(storageKey: string): Promise<void> {
  const parsed = parseResumeStorageKey(storageKey);
  const base = supabaseUrl();
  const key = serviceRoleKey();
  if (!parsed || !base || !key) return;
  try {
    await fetch(
      `${base.replace(/\/$/, "")}/storage/v1/object/${parsed.bucket}/${parsed.path}`,
      {
        method: "DELETE",
        headers: { apikey: key, Authorization: `Bearer ${key}` },
      },
    );
  } catch (e) {
    console.error("[localent] deleteResumeFile failed", e);
  }
}

// ─── Job evidence photos (before/after) ──────────────────────────────────────
// Same pattern as resumes: real bytes go to a PRIVATE Supabase Storage
// bucket (job-images — it already exists), the DB keeps only the storage
// key, and with no Supabase env configured the upload returns a clearly-
// labeled demo:// placeholder key and nothing leaves the server. Before
// this, addEvidenceAction recorded a placeholder row with NO file at all —
// the "+ Before photo" buttons submitted jobId + kind only, so no photo
// was ever stored and the talent could not see whether anything had
// registered (observed live 2026-11-29: the buttons reloaded the page and
// the completion request then failed on missing evidence).
import type { EvidenceKind } from "./types";

export const EVIDENCE_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
export const EVIDENCE_ALLOWED_MIME = ["image/jpeg", "image/png", "image/webp"];
export const EVIDENCE_ALLOWED_EXT = ["jpg", "jpeg", "png", "webp"];

export function evidenceBucket(): string {
  return process.env.SUPABASE_JOB_IMAGES_BUCKET ?? "job-images";
}

/** Storage path for an evidence photo. One row per upload (re-uploads add a new row; the gate only needs one of each kind). */
export function evidenceStoragePath(jobId: string, kind: EvidenceKind, fileName: string): string {
  const safe = fileName
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(-80) || "photo";
  return `${jobId}/${kind.toLowerCase()}-${Date.now()}-${safe}`;
}

/** Opaque storage key stored on JobEvidence (scheme://bucket/path). */
export function evidenceStorageKey(path: string): string {
  return `storage://${evidenceBucket()}/${path}`;
}

/** Server-side file validation. Returns an error message, or null when valid. */
export function validateEvidenceFile(file: {
  name: string;
  type: string;
  size: number;
}): string | null {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!EVIDENCE_ALLOWED_EXT.includes(ext)) {
    return "Photo must be a JPG, PNG or WebP file.";
  }
  if (file.type && !EVIDENCE_ALLOWED_MIME.includes(file.type)) {
    return "Photo must be a JPG, PNG or WebP file.";
  }
  if (file.size <= 0) return "That file looks empty.";
  if (file.size > EVIDENCE_MAX_BYTES) {
    return "Photo must be 5 MB or smaller.";
  }
  return null;
}

export interface EvidenceUploadResult {
  mode: "demo" | "live";
  storageKey: string;
}

/**
 * Upload a validated evidence photo. Demo (no Supabase env): returns a
 * demo:// placeholder key — the row records the file name, no bytes
 * leave the server. Live: uploads the bytes to the private job-images
 * bucket via the Storage REST API (service-role key, server-side only).
 */
export async function uploadEvidence(
  jobId: string,
  kind: EvidenceKind,
  file: File,
): Promise<EvidenceUploadResult> {
  const path = evidenceStoragePath(jobId, kind, file.name);
  const base = supabaseUrl();
  const key = serviceRoleKey();
  if (!base || !key) {
    return { mode: "demo", storageKey: `demo://evidence/${path}` };
  }
  const url = `${base.replace(/\/$/, "")}/storage/v1/object/${evidenceBucket()}/${path}`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": file.type || "application/octet-stream",
      "x-upsert": "true",
    },
    body: Buffer.from(await file.arrayBuffer()),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `Supabase Storage upload failed (${res.status}): ${body.slice(0, 200)}`,
    );
  }
  return { mode: "live", storageKey: evidenceStorageKey(path) };
}
