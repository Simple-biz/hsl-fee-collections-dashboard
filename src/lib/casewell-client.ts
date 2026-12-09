// Casewell SSD Case Management API client — server-side only.
// API key must live in CASEWELL_API_KEY env var and must never reach the browser.

const BASE_URL = "https://ssd-api.simple.biz";

function apiKey(): string {
  const key = process.env.CASEWELL_API_KEY;
  if (!key) throw new Error("CASEWELL_API_KEY is not set");
  return key;
}

function headers(): HeadersInit {
  return { "X-API-KEY": apiKey(), "Content-Type": "application/json" };
}

async function request<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: headers(),
    signal: signal ?? AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    throw new Error(`Casewell API error: ${res.status} ${path}`);
  }
  return res.json() as Promise<T>;
}

// ============================================================================
// Raw API types
// ============================================================================

// List endpoint items are richer than the detail endpoint for clinical fields.
// Always prefer these for case import; use CasewellClientDetail for admin-only
// lookups (roster, invalid_ssn, probe counts, etc.).
export interface CasewellListItem {
  id: number;
  claimant_name: string;
  first_name: string;
  last_name: string;
  ssn_last4: string | null;
  legacy_client_id: number | null;
  claimant_phone: string | null;
  claimant_phone_kind: string | null;
  claimant_phone_state: string | null;
  level: string | null;
  claim_type: string | null;
  last_change_date: string | null;
  alleged_onset_date: string | null;
  application_date: string | null;
  last_insured_date: string | null;
  dob: string | null;
  case_document_count: number;
  exhibit_count: number;
  multimedia_count: number;
  source: string | null;
  scraped_at: string | null;
  ssa_account_id: number | null;
  ssa_account_name: string | null;
  appointed_accounts: { id: number; name: string; is_primary: boolean }[];
  full_ssn_set: boolean;
  assigned_user_id: number | null;
  assigned_user_name: string | null;
  assigned_user_org_roles: string | null;
  status: string | null;
  status_date: string | null;
  office: string | null;
  t2_decision: string | null;
  t16_decision: string | null;
  is_expedited: boolean;
  closure_date: string | null;
  hearing_schedule_date: string | null;
  phm_status: string | null;
  phm_detail: string | null;
  phm_flags: string | null;
  hearing_held_date: string | null;
  hearing_time: string | null;
  hearing_timezone: string | null;
  receipt_date: string | null;
  first_date_assigned: string | null;
  request_date: string | null;
  case_file_appeal_requests: unknown[];
  case_file_ac_denials: unknown[];
  on_roster: boolean;
  case_state: "open" | "closed" | null;
  docs_last_added: string | null;
  created_at: string;
  updated_at: string;
}

export interface CasewellClientList {
  items: CasewellListItem[];
  next_cursor: string | null;
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  prev_cursor: string | null;
  decision_summary: unknown | null;
}

// Detail endpoint — administrative info; missing decisions, hearing dates, closure_date.
// Use for roster/validity checks, not for import.
export interface CasewellClientDetail {
  id: number;
  ere_customer_id: number | null;
  legacy_client_id: number | null;
  claimant_name: string;
  first_name: string;
  last_name: string;
  ssn_last4: string | null;
  claimant_phone: string | null;
  claimant_phone_kind: string | null;
  claimant_phone_state: string | null;
  level: string | null;
  claim_type: string | null;
  status_date: string | null;
  last_change_date: string | null;
  last_insured_date: string | null;
  alleged_onset_date: string | null;
  application_date: string | null;
  dob: string | null;
  case_document_count: number;
  exhibit_count: number;
  multimedia_count: number;
  source: string | null;
  ssa_account_id: number | null;
  ssa_account_name: string | null;
  appointed_accounts: { id: number; name: string; is_primary: boolean }[];
  full_ssn_set: boolean;
  probe_opens_left_today: number | null;
  assigned_user_id: number | null;
  assigned_user_name: string | null;
  on_roster: boolean;
  roster_checked_at: string | null;
  invalid_ssn: boolean;
  ssn_invalid_at: string | null;
  refusal_reason: string | null;
  is_stub: boolean;
  created_at: string;
  updated_at: string;
}

// ============================================================================
// Normalized parsed shape — built from a CasewellListItem
// ============================================================================

export interface CasewellParsedCase {
  casewellId: number;
  legacyClientId: number | null;
  firstName: string;
  lastName: string;
  last4Ssn: string;
  dob: string | null;
  claimType: "T2" | "T16" | "T2_T16";
  claimTypeRaw: string;
  level: string;
  status: string | null;
  statusDate: string | null;
  office: string | null;
  applicationDate: string | null;
  allegedOnsetDate: string | null;
  lastInsuredDate: string | null;
  closureDate: string | null;
  receiptDate: string | null;
  firstDateAssigned: string | null;
  hearingScheduleDate: string | null;
  hearingHeldDate: string | null;
  hearingTimezone: string | null;
  t2Decision: string | null;
  t16Decision: string | null;
  caseState: "open" | "closed" | null;
  isExpedited: boolean;
  phone: string | null;
  phoneKind: string | null;
  // Computed decision flags
  isFavorable: boolean;
  favorableTypes: string[];
  isUnfavorable: boolean;
  decisionPending: boolean;
}

// ============================================================================
// Parse helpers
// ============================================================================

const normalizeClaimType = (raw: string | null): "T2" | "T16" | "T2_T16" => {
  const s = (raw || "").toUpperCase();
  const hasT2 = s.includes("T2");
  const hasT16 = s.includes("T16");
  if (hasT2 && hasT16) return "T2_T16";
  if (hasT16) return "T16";
  return "T2";
};

const isFav = (d: string | null): boolean => {
  if (!d) return false;
  const s = d.toLowerCase();
  return s.includes("favorable") && !s.includes("unfavorable");
};

const isUnfav = (d: string | null): boolean =>
  !!d && d.toLowerCase().includes("unfavorable");

const hasDecision = (d: string | null): boolean => !!d?.trim();

export const parseCasewellListItem = (item: CasewellListItem): CasewellParsedCase => {
  const claimType = normalizeClaimType(item.claim_type);
  const t2Fav = isFav(item.t2_decision);
  const t16Fav = isFav(item.t16_decision);
  const t2Unfav = isUnfav(item.t2_decision);
  const t16Unfav = isUnfav(item.t16_decision);
  const t2HasDec = hasDecision(item.t2_decision);
  const t16HasDec = hasDecision(item.t16_decision);

  const favorableTypes: string[] = [];
  if (t2Fav) favorableTypes.push("T2");
  if (t16Fav) favorableTypes.push("T16");

  const anyFavorable = t2Fav || t16Fav;
  const anyUnfavorable =
    (t2Unfav && !t16Fav) || (t16Unfav && !t2Fav) || (t2Unfav && t16Unfav);
  const pending =
    (!t2HasDec && claimType !== "T16") || (!t16HasDec && claimType !== "T2");

  return {
    casewellId: item.id,
    legacyClientId: item.legacy_client_id,
    firstName: item.first_name || "",
    lastName: item.last_name || "",
    last4Ssn: (item.ssn_last4 || "").replace(/\D/g, "").slice(-4),
    dob: item.dob || null,
    claimType,
    claimTypeRaw: item.claim_type || "",
    level: item.level || "Hearing",
    status: item.status || null,
    statusDate: item.status_date || null,
    office: item.office || null,
    applicationDate: item.application_date || null,
    allegedOnsetDate: item.alleged_onset_date || null,
    lastInsuredDate: item.last_insured_date || null,
    closureDate: item.closure_date || null,
    receiptDate: item.receipt_date || null,
    firstDateAssigned: item.first_date_assigned || null,
    hearingScheduleDate: item.hearing_schedule_date || null,
    hearingHeldDate: item.hearing_held_date || null,
    hearingTimezone: item.hearing_timezone || null,
    t2Decision: item.t2_decision || null,
    t16Decision: item.t16_decision || null,
    caseState: (item.case_state as "open" | "closed") || null,
    isExpedited: item.is_expedited || false,
    phone: item.claimant_phone || null,
    phoneKind: item.claimant_phone_kind || null,
    isFavorable: anyFavorable,
    favorableTypes,
    isUnfavorable: anyUnfavorable && !anyFavorable,
    decisionPending: pending && !anyFavorable && !anyUnfavorable,
  };
};

// ============================================================================
// API methods
// ============================================================================

/** Search clients by claimant name. Pages through results with cursor. */
export async function searchClients(
  query: string,
  opts: { pageSize?: number; cursor?: string; signal?: AbortSignal } = {},
): Promise<CasewellClientList> {
  const params = new URLSearchParams({ search: query });
  if (opts.pageSize) params.set("page_size", String(opts.pageSize));
  if (opts.cursor) params.set("next_cursor", opts.cursor);
  return request<CasewellClientList>(`/api/clients?${params}`, opts.signal);
}

/** Get administrative detail for one Casewell case.
 *  Note: this endpoint omits decisions, hearing dates and closure_date.
 *  Use searchClients + parseCasewellListItem for import data. */
export async function getClient(
  id: string,
  signal?: AbortSignal,
): Promise<CasewellClientDetail> {
  return request<CasewellClientDetail>(`/api/clients/${id}`, signal);
}

/**
 * Resolve any number of Chronicle (legacy) client ids into Casewell case ids.
 * Automatically chunks into ≤200-id batches (the API's per-call ceiling).
 * Returns a map from legacy_client_id → Casewell id (as string); unmatched ids are absent.
 */
export async function getClientsByLegacyId(
  legacyIds: number[],
  signal?: AbortSignal,
): Promise<Map<number, string>> {
  if (legacyIds.length === 0) return new Map();

  const CHUNK_SIZE = 200;
  const map = new Map<number, string>();

  for (let i = 0; i < legacyIds.length; i += CHUNK_SIZE) {
    const chunk = legacyIds.slice(i, i + CHUNK_SIZE);
    const params = new URLSearchParams({ ids: chunk.join(",") });
    const res = await request<{
      items: { legacy_client_id: number; client_id: number }[];
      not_found: number[];
    }>(`/api/clients/by-legacy-id?${params}`, signal);
    if (!Array.isArray(res.items)) {
      throw new Error(
        "Casewell by-legacy-id: unexpected response shape (missing items array)",
      );
    }
    for (const row of res.items) {
      map.set(row.legacy_client_id, String(row.client_id));
    }
  }

  return map;
}
