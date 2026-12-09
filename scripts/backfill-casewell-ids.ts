/**
 * Backfill casewell_id on userDetails rows that have a chronicle_id but no casewell_id.
 *
 * Uses the Casewell by-legacy-id endpoint to resolve Chronicle client IDs in bulk.
 * Safe to re-run — only updates rows that are still missing a casewell_id.
 *
 * Usage:
 *   npm run db:migrate  # make sure schema is up to date
 *   dotenv -e .env.local -- npx tsx scripts/backfill-casewell-ids.ts
 *
 * Flags:
 *   --dry-run   Print what would be updated without writing to the DB
 */
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { isNull, isNotNull, inArray } from "drizzle-orm";
import { userDetails } from "../src/lib/db/schema";

const DRY_RUN = process.argv.includes("--dry-run");

async function fetchCasewellIdsByLegacyId(
  legacyIds: number[],
): Promise<Map<number, string>> {
  const apiKey = process.env.CASEWELL_API_KEY;
  if (!apiKey) throw new Error("CASEWELL_API_KEY is not set");

  const CHUNK_SIZE = 200;
  const map = new Map<number, string>();

  for (let i = 0; i < legacyIds.length; i += CHUNK_SIZE) {
    const chunk = legacyIds.slice(i, i + CHUNK_SIZE);
    const params = new URLSearchParams({ ids: chunk.join(",") });
    const res = await fetch(`https://ssd-api.simple.biz/api/clients/by-legacy-id?${params}`, {
      headers: { "X-API-KEY": apiKey, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      throw new Error(`Casewell API error: ${res.status} (chunk starting at ${i})`);
    }
    const data = (await res.json()) as {
      items: { legacy_client_id: number; client_id: number }[];
      not_found: number[];
    };
    if (!Array.isArray(data.items)) {
      throw new Error("Casewell by-legacy-id: unexpected response shape (missing items)");
    }
    for (const row of data.items) {
      map.set(row.legacy_client_id, String(row.client_id));
    }
    console.log(
      `  chunk ${Math.floor(i / CHUNK_SIZE) + 1}: ${data.items.length} resolved, ${data.not_found.length} not found`,
    );
  }

  return map;
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("DATABASE_URL is not set.");
    process.exit(1);
  }

  if (DRY_RUN) console.log("[DRY RUN] No writes will occur.\n");

  const client = postgres(connectionString, { max: 1, prepare: false });
  const db = drizzle(client);

  // Find all userDetails rows that have a chronicleId but no casewellId.
  const rows = await db
    .select({ caseId: userDetails.caseId, chronicleId: userDetails.chronicleId })
    .from(userDetails)
    .where(
      isNull(userDetails.casewellId) && isNotNull(userDetails.chronicleId),
    );

  if (rows.length === 0) {
    console.log("All userDetails rows already have a casewell_id. Nothing to backfill.");
    await client.end();
    return;
  }

  console.log(`Found ${rows.length} row(s) with chronicle_id but no casewell_id.`);

  const legacyIds = rows
    .map((r) => r.chronicleId)
    .filter((id): id is number => id != null);

  if (legacyIds.length === 0) {
    console.log("No numeric chronicle IDs found — nothing to look up.");
    await client.end();
    return;
  }

  console.log(`Resolving ${legacyIds.length} Chronicle IDs via Casewell API...`);
  const idMap = await fetchCasewellIdsByLegacyId(legacyIds);
  console.log(`Resolved ${idMap.size} of ${legacyIds.length} IDs.\n`);

  let updated = 0;
  let skipped = 0;

  for (const row of rows) {
    if (row.chronicleId == null) continue;
    const casewellId = idMap.get(row.chronicleId);
    if (!casewellId) {
      console.log(`  SKIP case ${row.caseId} — Chronicle ID ${row.chronicleId} not found in Casewell`);
      skipped++;
      continue;
    }

    if (DRY_RUN) {
      console.log(`  WOULD UPDATE case ${row.caseId}: chronicleId=${row.chronicleId} → casewellId=${casewellId}`);
    } else {
      await db
        .update(userDetails)
        .set({ casewellId })
        .where(inArray(userDetails.caseId, [row.caseId!]));
      console.log(`  UPDATED case ${row.caseId}: casewellId=${casewellId}`);
    }
    updated++;
  }

  console.log(
    `\nDone. ${updated} row(s) ${DRY_RUN ? "would be" : ""} updated, ${skipped} skipped (not found in Casewell).`,
  );

  await client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
