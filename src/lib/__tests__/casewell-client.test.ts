import { describe, it, expect } from "vitest";
import { parseCasewellListItem } from "../casewell-client";
import type { CasewellListItem } from "../casewell-client";

function base(overrides: Partial<CasewellListItem> = {}): CasewellListItem {
  return {
    id: 1001,
    claimant_name: "Smith, Ashley",
    first_name: "Ashley",
    last_name: "Smith",
    ssn_last4: "5678",
    legacy_client_id: 42,
    claimant_phone: "5055551234",
    claimant_phone_kind: "cell",
    claimant_phone_state: null,
    level: "Hearing",
    claim_type: "T2",
    last_change_date: null,
    alleged_onset_date: "2020-01-01",
    application_date: "2020-03-15",
    last_insured_date: "2026-12-31",
    dob: "1975-04-20",
    case_document_count: 5,
    exhibit_count: 2,
    multimedia_count: 0,
    source: null,
    scraped_at: null,
    ssa_account_id: null,
    ssa_account_name: null,
    appointed_accounts: [],
    full_ssn_set: true,
    assigned_user_id: null,
    assigned_user_name: null,
    assigned_user_org_roles: null,
    status: "Active",
    status_date: "2024-06-01",
    office: "Albuquerque",
    t2_decision: "Fully Favorable",
    t16_decision: null,
    is_expedited: false,
    closure_date: null,
    hearing_schedule_date: "2024-07-15",
    phm_status: null,
    phm_detail: null,
    phm_flags: null,
    hearing_held_date: null,
    hearing_time: null,
    hearing_timezone: null,
    receipt_date: null,
    first_date_assigned: null,
    request_date: null,
    case_file_appeal_requests: [],
    case_file_ac_denials: [],
    on_roster: true,
    case_state: "open",
    docs_last_added: null,
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-06-01T00:00:00Z",
    ...overrides,
  };
}

describe("parseCasewellListItem", () => {
  it("maps scalar fields correctly", () => {
    const result = parseCasewellListItem(base());
    expect(result.casewellId).toBe(1001);
    expect(result.legacyClientId).toBe(42);
    expect(result.firstName).toBe("Ashley");
    expect(result.lastName).toBe("Smith");
    expect(result.last4Ssn).toBe("5678");
    expect(result.dob).toBe("1975-04-20");
    expect(result.phone).toBe("5055551234");
    expect(result.phoneKind).toBe("cell");
    expect(result.office).toBe("Albuquerque");
    expect(result.caseState).toBe("open");
    expect(result.level).toBe("Hearing");
  });

  describe("claim type normalization", () => {
    it("maps T2 raw string", () => {
      expect(parseCasewellListItem(base({ claim_type: "T2" })).claimType).toBe("T2");
    });

    it("maps T16 raw string", () => {
      expect(parseCasewellListItem(base({ claim_type: "T16" })).claimType).toBe("T16");
    });

    it("maps concurrent T2/T16 raw string", () => {
      expect(parseCasewellListItem(base({ claim_type: "T2/T16" })).claimType).toBe("T2_T16");
    });

    it("defaults null claim_type to T2", () => {
      expect(parseCasewellListItem(base({ claim_type: null })).claimType).toBe("T2");
    });
  });

  describe("decision flags — T2 only", () => {
    it("fully favorable T2", () => {
      const r = parseCasewellListItem(
        base({ claim_type: "T2", t2_decision: "Fully Favorable", t16_decision: null }),
      );
      expect(r.isFavorable).toBe(true);
      expect(r.isUnfavorable).toBe(false);
      expect(r.decisionPending).toBe(false);
      expect(r.favorableTypes).toEqual(["T2"]);
    });

    it("unfavorable T2 is not misread as favorable", () => {
      const r = parseCasewellListItem(
        base({ claim_type: "T2", t2_decision: "Unfavorable Decision", t16_decision: null }),
      );
      expect(r.isFavorable).toBe(false);
      expect(r.isUnfavorable).toBe(true);
    });

    it("pending T2 (no decision)", () => {
      const r = parseCasewellListItem(
        base({ claim_type: "T2", t2_decision: null, t16_decision: null }),
      );
      expect(r.isFavorable).toBe(false);
      expect(r.isUnfavorable).toBe(false);
      expect(r.decisionPending).toBe(true);
    });
  });

  describe("decision flags — T16 only", () => {
    it("favorable T16", () => {
      const r = parseCasewellListItem(
        base({ claim_type: "T16", t2_decision: null, t16_decision: "Favorable" }),
      );
      expect(r.isFavorable).toBe(true);
      expect(r.favorableTypes).toEqual(["T16"]);
    });
  });

  describe("decision flags — concurrent T2/T16", () => {
    it("both favorable", () => {
      const r = parseCasewellListItem(
        base({ claim_type: "T2/T16", t2_decision: "Favorable", t16_decision: "Favorable" }),
      );
      expect(r.isFavorable).toBe(true);
      expect(r.favorableTypes).toEqual(["T2", "T16"]);
      expect(r.isUnfavorable).toBe(false);
    });

    it("T2 favorable, T16 unfavorable — still marked favorable", () => {
      const r = parseCasewellListItem(
        base({ claim_type: "T2/T16", t2_decision: "Favorable", t16_decision: "Unfavorable" }),
      );
      expect(r.isFavorable).toBe(true);
      expect(r.isUnfavorable).toBe(false);
    });

    it("both unfavorable", () => {
      const r = parseCasewellListItem(
        base({ claim_type: "T2/T16", t2_decision: "Unfavorable", t16_decision: "Unfavorable" }),
      );
      expect(r.isFavorable).toBe(false);
      expect(r.isUnfavorable).toBe(true);
    });
  });

  it("strips non-digits from ssn_last4", () => {
    const r = parseCasewellListItem(base({ ssn_last4: "XXX-5678" }));
    expect(r.last4Ssn).toBe("5678");
  });

  it("falls back to empty string for missing ssn_last4", () => {
    const r = parseCasewellListItem(base({ ssn_last4: null }));
    expect(r.last4Ssn).toBe("");
  });

  it("defaults level to Hearing when null", () => {
    const r = parseCasewellListItem(base({ level: null }));
    expect(r.level).toBe("Hearing");
  });

  it("preserves null optional fields", () => {
    const r = parseCasewellListItem(
      base({
        closure_date: null,
        receipt_date: null,
        hearing_schedule_date: null,
        hearing_held_date: null,
        claimant_phone: null,
        office: null,
        dob: null,
      }),
    );
    expect(r.closureDate).toBeNull();
    expect(r.receiptDate).toBeNull();
    expect(r.hearingScheduleDate).toBeNull();
    expect(r.hearingHeldDate).toBeNull();
    expect(r.phone).toBeNull();
    expect(r.office).toBeNull();
    expect(r.dob).toBeNull();
  });
});
