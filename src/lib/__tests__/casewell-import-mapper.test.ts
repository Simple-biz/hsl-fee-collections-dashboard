import { describe, it, expect } from "vitest";

// normalizeLevelWon is private to the route, so we reproduce and test the logic.
// These tests serve as a contract: if the LEVEL_MAP changes, these tests must update too.
const LEVEL_MAP: Record<string, string> = {
  initial: "INITIAL",
  reconsideration: "RECON",
  recon: "RECON",
  hearing: "HEARING",
  "appeals council": "AC",
  ac: "AC",
  federal: "FEDERAL_COURT",
};

function normalizeLevelWon(level: string): string {
  const key = (level || "").toLowerCase().trim();
  for (const [fragment, mapped] of Object.entries(LEVEL_MAP)) {
    if (key.includes(fragment)) return mapped;
  }
  return "HEARING";
}

describe("normalizeLevelWon (Casewell route)", () => {
  it("maps Hearing", () => {
    expect(normalizeLevelWon("Hearing")).toBe("HEARING");
    expect(normalizeLevelWon("hearing")).toBe("HEARING");
  });

  it("maps Reconsideration", () => {
    expect(normalizeLevelWon("Reconsideration")).toBe("RECON");
  });

  it("maps recon shorthand", () => {
    expect(normalizeLevelWon("RECON")).toBe("RECON");
  });

  it("maps Initial", () => {
    expect(normalizeLevelWon("Initial")).toBe("INITIAL");
  });

  it("maps Appeals Council", () => {
    expect(normalizeLevelWon("Appeals Council")).toBe("AC");
  });

  it("maps AC shorthand", () => {
    expect(normalizeLevelWon("AC")).toBe("AC");
  });

  it("maps Federal (Federal Court)", () => {
    expect(normalizeLevelWon("Federal")).toBe("FEDERAL_COURT");
    expect(normalizeLevelWon("Federal Court")).toBe("FEDERAL_COURT");
  });

  it("falls back to HEARING for unrecognized strings", () => {
    expect(normalizeLevelWon("Unknown Stage")).toBe("HEARING");
    expect(normalizeLevelWon("")).toBe("HEARING");
  });

  it("is case-insensitive", () => {
    expect(normalizeLevelWon("RECONSIDERATION")).toBe("RECON");
    expect(normalizeLevelWon("APPEALS COUNCIL")).toBe("AC");
  });
});
