// ─── Localent.ai — Gainesville directory seed (Phase A, scripted) ───────────
// Upserts the 40 real public listings in data/directory-gainesville.json
// into directory_listings, keyed by slug. Same rows as
// docs/SEED_DIRECTORY_GAINESVILLE.sql (the SQL-Editor path); use whichever
// fits the run — never both against the same DB without checking counts.
//
//   DATABASE_URL=postgresql://... npx tsx scripts/seed-directory.ts
//
// Requires the Phase A migration (docs/MIGRATION_PHASE_A.sql) already
// applied. Idempotent: re-running updates rows whose slug already exists.
// NEVER point this at a database holding fictional demo data expectations —
// these are REAL businesses; the demo seed (lib/seed.ts) is separate.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createPrismaClient } from "../lib/prisma-mapping";

interface DirectoryRow {
  businessName: string;
  category: string;
  phone: string | null;
  address: string | null;
  area: string | null;
  city: string;
  state: string;
  website: string | null;
  source: string;
  sourceUrl: string;
  locationLat: number | null;
  locationLng: number | null;
}

function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set — point it at the target Postgres database before seeding.");
  }
  const rows = JSON.parse(
    readFileSync(join(__dirname, "..", "data", "directory-gainesville.json"), "utf8"),
  ) as DirectoryRow[];
  const client = await createPrismaClient();
  try {
    let created = 0;
    let updated = 0;
    for (const r of rows) {
      const slug = slugify(r.businessName);
      const data = {
        businessName: r.businessName,
        slug,
        category: r.category,
        phone: r.phone,
        address: r.address,
        area: r.area,
        city: r.city,
        state: r.state,
        website: r.website,
        source: r.source,
        sourceUrl: r.sourceUrl,
        locationLat: r.locationLat,
        locationLng: r.locationLng,
        claimed: false,
        claimStatus: "UNCLAIMED" as const,
      };
      const existing = await client.directoryListing.findMany();
      if (existing.some((x) => String(x.slug) === slug)) {
        await client.directoryListing.upsert({
          where: { slug },
          create: data,
          update: data,
        });
        updated++;
      } else {
        await client.directoryListing.create({ data });
        created++;
      }
    }
    console.log(`[localent] Directory seed complete: ${created} created, ${updated} updated (${rows.length} rows).`);
  } finally {
    await client.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error("[localent] Directory seed failed:", err);
  process.exit(1);
});
