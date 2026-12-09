import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  searchClients,
  parseCasewellListItem,
} from "@/lib/casewell-client";
import { requirePageAccess, guardStatus } from "@/lib/auth-helpers";

// POST /api/casewell/search
// Body: { query: string, pageSize?: number, cursor?: string }
// Returns up to pageSize CasewellParsedCase results.

const bodySchema = z.object({
  query: z.string().trim().min(2, "Query must be at least 2 characters"),
  pageSize: z.number().int().min(1).max(100).optional(),
  cursor: z.string().optional(),
});

export const POST = async (req: NextRequest) => {
  try {
    const guard = await requirePageAccess("chronicle");
    if (!guard.ok) {
      return NextResponse.json(
        { error: guard.error },
        { status: guardStatus(guard.error) },
      );
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = bodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request body", issues: parsed.error.issues },
        { status: 400 },
      );
    }

    const apiKey = process.env.CASEWELL_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "CASEWELL_API_KEY is not configured" },
        { status: 503 },
      );
    }

    const { query, pageSize = 20, cursor } = parsed.data;
    const raw = await searchClients(query, { pageSize, cursor });

    return NextResponse.json({
      status: "ok",
      total: raw.total,
      totalPages: raw.total_pages,
      nextCursor: raw.next_cursor,
      prevCursor: raw.prev_cursor,
      results: raw.items.map(parseCasewellListItem),
    });
  } catch (error) {
    console.error("POST /api/casewell/search error:", error);
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 },
    );
  }
};
