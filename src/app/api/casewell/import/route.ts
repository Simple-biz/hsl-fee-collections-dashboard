import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { cases, feeRecords, activityLog, userDetails } from "@/lib/db/schema";
import {
  requirePageAccess,
  requireCapability,
  guardStatus,
} from "@/lib/auth-helpers";
import { logEvent, classifyError, correlationId } from "@/lib/telemetry";
import {
  resolveDecisionOutcome,
  buildClaimTypeArray,
  countPdfFields,
} from "@/lib/import/chronicle-import-mapper";

// Casewell level strings → the DB's KNOWN_LEVELS enum set.
const LEVEL_MAP: Record<string, string> = {
  initial: "INITIAL",
  reconsideration: "RECON",
  recon: "RECON",
  hearing: "HEARING",
  "appeals council": "AC",
  ac: "AC",
  federal: "FEDERAL_COURT",
};

const normalizeLevelWon = (level: string): string => {
  const key = (level || "").toLowerCase().trim();
  for (const [fragment, mapped] of Object.entries(LEVEL_MAP)) {
    if (key.includes(fragment)) return mapped;
  }
  return "HEARING"; // safe default
};

// PDF fields schema — same as the Chronicle import route.
const pdfFieldsSchema = z.object({
  fullSsn: z.string().nullable().optional(),
  dob: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  primaryDiagnosis: z.string().nullable().optional(),
  primaryDiagnosisCode: z.string().nullable().optional(),
  secondaryDiagnosis: z.string().nullable().optional(),
  secondaryDiagnosisCode: z.string().nullable().optional(),
  allegations: z.string().nullable().optional(),
  dateLastInsured: z.string().nullable().optional(),
  blindDli: z.string().nullable().optional(),
  feeMethod: z.enum(["fee_agreement", "fee_petition"]).nullable().optional(),
  feeCapAtSigning: z.number().nullable().optional(),
  feeAgreementDate: z.string().nullable().optional(),
  firmName: z.string().nullable().optional(),
  firmEin: z.string().nullable().optional(),
  hearingOffice: z.string().nullable().optional(),
  representatives: z
    .array(z.object({ name: z.string(), repId: z.string().nullable() }))
    .nullable()
    .optional(),
  decisionHistory: z
    .array(
      z.object({
        level: z.string(),
        claimType: z.string(),
        result: z.string(),
        date: z.string().nullable(),
      }),
    )
    .nullable()
    .optional(),
});

const importCaseSchema = z.object({
  casewellId: z.number().int().positive(),
  legacyClientId: z.number().int().positive().nullable().optional(),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  last4Ssn: z.string(),
  claimType: z.enum(["T2", "T16", "T2_T16"]),
  level: z.string(),
  statusDate: z.string().nullable(),
  t2Decision: z.string().nullable(),
  t16Decision: z.string().nullable(),
  favorableTypes: z.array(z.string()),
  office: z.string().nullable().optional(),
  dob: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
});

const bodySchema = z.object({
  cases: z.array(importCaseSchema).min(1),
  pdfFields: pdfFieldsSchema.nullable().optional(),
});

type PdfFields = z.infer<typeof pdfFieldsSchema>;

// POST /api/casewell/import
export const POST = async (req: NextRequest) => {
  const cid = correlationId(req);
  const start = Date.now();
  try {
    const guard = await requirePageAccess("chronicle");
    if (!guard.ok) {
      return NextResponse.json(
        { error: guard.error },
        { status: guardStatus(guard.error) },
      );
    }

    const rawBody = await req.json().catch(() => null);
    const parsedBody = bodySchema.safeParse(rawBody);
    if (!parsedBody.success) {
      return NextResponse.json(
        { error: "Invalid request body", issues: parsedBody.error.issues },
        { status: 400 },
      );
    }

    const importCases = parsedBody.data.cases;
    const pdfFields: PdfFields | null = parsedBody.data.pdfFields ?? null;

    const hasPiiFields =
      pdfFields != null &&
      (pdfFields.fullSsn != null ||
        pdfFields.dob != null ||
        pdfFields.email != null ||
        pdfFields.phone != null ||
        pdfFields.primaryDiagnosis != null ||
        pdfFields.primaryDiagnosisCode != null ||
        pdfFields.secondaryDiagnosis != null ||
        pdfFields.secondaryDiagnosisCode != null ||
        pdfFields.allegations != null ||
        pdfFields.blindDli != null ||
        pdfFields.dateLastInsured != null);

    if (hasPiiFields) {
      const piiGuard = await requireCapability("case.editPii");
      if (!piiGuard.ok) {
        return NextResponse.json(
          { error: "Insufficient permissions to import PII fields" },
          { status: 403 },
        );
      }
    }

    const imported: { casewellId: number; name: string }[] = [];
    const errors: { name: string; error: string }[] = [];

    for (const c of importCases) {
      try {
        const t2Dec = resolveDecisionOutcome(c.t2Decision);
        const t16Dec = resolveDecisionOutcome(c.t16Decision);
        const levelWon = normalizeLevelWon(c.level);
        const claimTypeArray = buildClaimTypeArray(c.claimType);

        const caseInsert: typeof cases.$inferInsert = {
          clientId: c.casewellId,
          firstName: c.firstName,
          lastName: c.lastName,
          last4Ssn: c.last4Ssn.replace(/\D/g, "").slice(-4),
          claimType: claimTypeArray,
          claimTypeLabel: c.claimType,
          levelWon,
          t2Decision: t2Dec,
          t16Decision: t16Dec,
          approvalDate: c.statusDate || null,
          officeWithJurisdiction: c.office || null,
        };

        // Casewell provides DOB and phone directly — no PDF needed for these.
        if (c.dob) caseInsert.dob = c.dob;

        if (pdfFields) {
          if (pdfFields.fullSsn !== undefined) caseInsert.fullSsn = pdfFields.fullSsn;
          if (pdfFields.dob !== undefined) caseInsert.dob = pdfFields.dob;
          if (pdfFields.email !== undefined) caseInsert.email = pdfFields.email;
          if (pdfFields.phone !== undefined) caseInsert.phone = pdfFields.phone;
          if (pdfFields.primaryDiagnosis !== undefined)
            caseInsert.primaryDiagnosis = pdfFields.primaryDiagnosis;
          if (pdfFields.primaryDiagnosisCode !== undefined)
            caseInsert.primaryDiagnosisCode = pdfFields.primaryDiagnosisCode;
          if (pdfFields.secondaryDiagnosis !== undefined)
            caseInsert.secondaryDiagnosis = pdfFields.secondaryDiagnosis;
          if (pdfFields.secondaryDiagnosisCode !== undefined)
            caseInsert.secondaryDiagnosisCode = pdfFields.secondaryDiagnosisCode;
          if (pdfFields.allegations !== undefined)
            caseInsert.allegations = pdfFields.allegations;
          if (pdfFields.dateLastInsured !== undefined)
            caseInsert.lastInsured = pdfFields.dateLastInsured;
          if (pdfFields.blindDli !== undefined) caseInsert.blindDli = pdfFields.blindDli;
          if (pdfFields.firmName !== undefined) caseInsert.firmName = pdfFields.firmName;
          if (pdfFields.firmEin !== undefined) caseInsert.firmEin = pdfFields.firmEin;
          if (pdfFields.hearingOffice !== undefined)
            caseInsert.hearingOffice = pdfFields.hearingOffice;
          if (pdfFields.representatives != null)
            caseInsert.representatives = pdfFields.representatives;
          if (pdfFields.decisionHistory != null)
            caseInsert.decisionHistory = pdfFields.decisionHistory;
        }

        const feeMethod = pdfFields?.feeMethod ?? "fee_agreement";
        const feeCap = pdfFields?.feeCapAtSigning ?? 9200;
        const pdfFieldNames = countPdfFields(pdfFields);
        const pdfNote =
          pdfFieldNames.length > 0
            ? ` PDF fields imported: ${pdfFieldNames.length}.`
            : "";

        await db.transaction(async (tx) => {
          await tx.insert(cases).values(caseInsert);

          await tx.insert(feeRecords).values({
            caseId: c.casewellId,
            assignedTo: null,
            winSheetStatus: "not_started",
            feeMethod,
            applicableFeeCap: String(feeCap),
            feeComputed: false,
          });

          // Store the Casewell ID and phone in user_details.
          const udInsert: typeof userDetails.$inferInsert = {
            caseId: c.casewellId,
            casewellId: String(c.casewellId),
          };
          if (c.legacyClientId != null)
            udInsert.chronicleId = c.legacyClientId;
          if (c.phone) udInsert.cellPhone = c.phone;
          await tx.insert(userDetails).values(udInsert);

          await tx.insert(activityLog).values({
            caseId: c.casewellId,
            message: `Imported from Casewell (${c.level}). Favorable: ${c.favorableTypes.join(", ") || "none"}.${pdfNote}`,
            createdBy: "System",
          });
        });

        imported.push({ casewellId: c.casewellId, name: `${c.lastName}, ${c.firstName}` });
      } catch (err) {
        errors.push({
          name: `${c.lastName}, ${c.firstName}`,
          error: (err as Error).message,
        });
      }
    }

    logEvent({
      correlationId: cid,
      route: "/api/casewell/import",
      operation: "casewell.import",
      integration: "casewell",
      durationMs: Date.now() - start,
      outcome: errors.length > 0 ? "partial" : "success",
      counts: {
        attempted: importCases.length,
        succeeded: imported.length,
        failed: errors.length,
      },
    });

    return NextResponse.json({
      status: "ok",
      imported: imported.length,
      errors: errors.length,
      details: { imported, errors },
    });
  } catch (error) {
    logEvent({
      correlationId: cid,
      route: "/api/casewell/import",
      operation: "casewell.import",
      integration: "casewell",
      durationMs: Date.now() - start,
      outcome: classifyError(error),
      serverError: error instanceof Error ? error.message : String(error),
      serverStack: error instanceof Error ? error.stack : undefined,
    });
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : String(error),
        correlationId: cid,
      },
      { status: 500 },
    );
  }
};
