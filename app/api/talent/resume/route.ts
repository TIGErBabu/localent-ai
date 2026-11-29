import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/session";
import { adapter, talentProfileByUserId } from "@/lib/store";
import { getResumeSignedUrl } from "@/lib/storage";

// Resume download: owner or admin only, via a short-lived signed URL.
// Demo mode: placeholder keys have no bytes to serve — the route says so
// instead of pretending a file exists.
export async function GET(req: NextRequest) {
  await adapter.ensureReady();
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const userId = req.nextUrl.searchParams.get("userId");
  if (!userId) return NextResponse.json({ error: "Missing userId." }, { status: 400 });
  if (user.id !== userId && user.role !== "ADMIN") {
    return NextResponse.json({ error: "Resumes are private to their owner." }, { status: 403 });
  }
  const profile = talentProfileByUserId(userId);
  if (!profile?.resumeStorageKey) {
    return NextResponse.json({ error: "No resume on file." }, { status: 404 });
  }
  if (profile.resumeStorageKey.startsWith("demo://")) {
    return NextResponse.json(
      {
        mode: "demo",
        fileName: profile.resumeFileName,
        storageKey: profile.resumeStorageKey,
        note: "Demo placeholder — no file bytes are stored in demo mode.",
      },
      { status: 200 },
    );
  }
  const url = await getResumeSignedUrl(profile.resumeStorageKey);
  if (!url) {
    return NextResponse.json(
      { error: "Could not generate a download link. Check the resumes storage bucket configuration." },
      { status: 503 },
    );
  }
  return NextResponse.redirect(url);
}
