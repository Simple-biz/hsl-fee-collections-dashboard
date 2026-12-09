"use client";

import { useState } from "react";
import { useTheme } from "next-themes";
import {
  Download,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Clock,
  ArrowRight,
  Database,
  Search,
  User,
  MapPin,
  Calendar,
  Scale,
  Phone,
} from "lucide-react";
import { themeClasses } from "@/lib/theme-classes";
import { fmtClaim, fmtDate } from "@/lib/formatters";
import type { CasewellParsedCase } from "@/lib/casewell-client";

interface SearchResponse {
  status: string;
  total: number;
  totalPages: number;
  nextCursor: string | null;
  prevCursor: string | null;
  results: CasewellParsedCase[];
}

interface ImportResponse {
  status: string;
  imported: number;
  errors: number;
  details: {
    imported: { casewellId: number; name: string }[];
    errors: { name: string; error: string }[];
  };
}

export const CasewellPull = () => {
  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  const t = themeClasses(dark);

  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [results, setResults] = useState<CasewellParsedCase[] | null>(null);
  const [total, setTotal] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);

  const [selected, setSelected] = useState<CasewellParsedCase | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<string | null>(null);
  const [importedIds, setImportedIds] = useState<Set<number>>(new Set());

  const handleSearch = async (cursor?: string) => {
    if (!query.trim()) return;
    setSearching(true);
    setSearchError(null);
    if (!cursor) {
      setResults(null);
      setSelected(null);
      setImportResult(null);
      setImportError(null);
    }

    const controller = new AbortController();
    try {
      const res = await fetch("/api/casewell/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: query.trim(), pageSize: 20, cursor }),
        signal: controller.signal,
      });
      const data: SearchResponse = await res.json();
      if (!res.ok) throw new Error((data as { error?: string }).error || "Search failed");
      setResults(cursor ? (prev) => [...(prev ?? []), ...data.results] : data.results);
      setTotal(data.total);
      setNextCursor(data.nextCursor);
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setSearchError((err as Error).message);
      }
    } finally {
      setSearching(false);
    }

    return () => controller.abort();
  };

  const handleSelect = (c: CasewellParsedCase) => {
    setSelected(c);
    setImportResult(null);
    setImportError(null);
  };

  const handleImport = async () => {
    if (!selected) return;
    setImporting(true);
    setImportError(null);

    const controller = new AbortController();
    try {
      const res = await fetch("/api/casewell/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cases: [selected] }),
        signal: controller.signal,
      });
      const data: ImportResponse = await res.json();
      if (!res.ok) throw new Error((data as { error?: string }).error || "Import failed");

      if (data.errors > 0) {
        throw new Error(data.details.errors[0]?.error || "Import failed");
      }

      setImportedIds((prev) => new Set([...prev, selected.casewellId]));
      setImportResult(
        `Imported ${selected.lastName}, ${selected.firstName} (Casewell #${selected.casewellId}).`,
      );
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setImportError((err as Error).message);
      }
    } finally {
      setImporting(false);
    }
  };

  const decisionBadge = (label: string, decision: string | null) => {
    if (!decision)
      return (
        <div
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs ${dark ? "bg-neutral-800/60 text-neutral-500" : "bg-neutral-50 text-neutral-400"}`}
        >
          <span className="font-medium">{label}:</span>
          <span>N/A</span>
        </div>
      );
    const lower = decision.toLowerCase();
    const fav = lower.includes("favorable") && !lower.includes("unfavorable");
    const unfav = lower.includes("unfavorable");
    return (
      <div
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium ${
          fav
            ? dark
              ? "bg-emerald-900/30 text-emerald-400"
              : "bg-emerald-50 text-emerald-700"
            : unfav
              ? dark
                ? "bg-red-900/30 text-red-400"
                : "bg-red-50 text-red-700"
              : dark
                ? "bg-neutral-800/60 text-neutral-400"
                : "bg-neutral-100 text-neutral-600"
        }`}
      >
        {fav ? (
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        ) : unfav ? (
          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        <span>{label}:</span>
        <span>{decision}</span>
      </div>
    );
  };

  const infoRow = (Icon: React.ElementType, label: string, value: string | null) => (
    <div className="flex items-center gap-2">
      <Icon className={`h-3.5 w-3.5 ${t.textMuted} shrink-0`} aria-hidden="true" />
      <span className={`text-[13px] ${t.textMuted} w-28 shrink-0`}>{label}</span>
      <span className={`text-[14px] ${t.text}`}>{value || "—"}</span>
    </div>
  );

  const alreadyImported = selected != null && importedIds.has(selected.casewellId);

  return (
    <div className="space-y-4">
      {/* Search bar */}
      <div className={`rounded-xl border ${t.card}`}>
        <div className="p-4 md:p-5">
          <div className="flex items-center gap-3 mb-3">
            <div
              className={`w-10 h-10 rounded-lg flex items-center justify-center ${dark ? "bg-indigo-900/40" : "bg-indigo-50"}`}
            >
              <Database
                className={`h-5 w-5 ${dark ? "text-indigo-400" : "text-indigo-600"}`}
                aria-hidden="true"
              />
            </div>
            <div>
              <h3 className={`text-sm font-bold ${t.text}`}>Casewell Lookup</h3>
              <p className={`text-[13px] ${t.textMuted} mt-0.5`}>
                Search by claimant name to find and import cases
              </p>
            </div>
          </div>

          <div className="flex gap-2">
            <div className="flex-1 relative">
              <Search
                className={`absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 ${t.textMuted}`}
                aria-hidden="true"
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                placeholder="Enter claimant name (e.g. Smith, Ashley)"
                className={`w-full h-9 pl-9 pr-3 rounded-lg border text-sm outline-none ${t.inputBg}`}
              />
            </div>
            <button
              onClick={() => handleSearch()}
              disabled={searching || !query.trim()}
              className={`h-9 px-4 rounded-lg text-xs font-semibold flex items-center gap-2 ${t.ctaBtn} disabled:opacity-40`}
            >
              {searching ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {searching ? "Searching..." : "Search"}
            </button>
          </div>
        </div>
      </div>

      {/* Search error */}
      {searchError && (
        <div
          role="alert"
          className={`rounded-xl border p-3 flex items-center gap-2.5 ${dark ? "bg-red-900/20 border-red-800 text-red-400" : "bg-red-50 border-red-200 text-red-700"}`}
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="text-sm">{searchError}</span>
        </div>
      )}

      {/* Results table */}
      {results != null && results.length > 0 && (
        <div className={`rounded-xl border overflow-hidden ${t.card}`}>
          <div className={`px-4 py-3 border-b ${t.borderLight} flex items-center justify-between`}>
            <h4 className={`text-xs font-semibold ${t.text}`}>
              {total} result{total === 1 ? "" : "s"}
            </h4>
            {results.length < total && (
              <span className={`text-[12px] ${t.textMuted}`}>
                showing {results.length} of {total}
              </span>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-[14px]">
              <thead>
                <tr className={`text-left border-b ${t.borderLight}`}>
                  <th className={`py-2 px-4 font-medium text-[12px] ${t.textMuted}`}>ID</th>
                  <th className={`py-2 px-3 font-medium text-[12px] ${t.textMuted}`}>Name</th>
                  <th className={`py-2 px-3 font-medium text-[12px] ${t.textMuted}`}>SSN4</th>
                  <th className={`py-2 px-3 font-medium text-[12px] ${t.textMuted}`}>Claim</th>
                  <th className={`py-2 px-3 font-medium text-[12px] ${t.textMuted}`}>Level</th>
                  <th className={`py-2 px-3 font-medium text-[12px] ${t.textMuted}`}>Decision</th>
                  <th className={`py-2 px-3 font-medium text-[12px] ${t.textMuted}`}>Status Date</th>
                  <th className="py-2 px-3"></th>
                </tr>
              </thead>
              <tbody>
                {results.map((r) => {
                  const isSelected = selected?.casewellId === r.casewellId;
                  const isImported = importedIds.has(r.casewellId);
                  const decisionLabel = r.isFavorable
                    ? `Favorable (${r.favorableTypes.join("+")})`
                    : r.isUnfavorable
                      ? "Unfavorable"
                      : r.decisionPending
                        ? "Pending"
                        : "—";

                  return (
                    <tr
                      key={r.casewellId}
                      onClick={() => handleSelect(r)}
                      className={`border-t cursor-pointer transition-colors ${
                        dark ? "border-neutral-800" : "border-neutral-100"
                      } ${
                        isSelected
                          ? dark
                            ? "bg-indigo-900/20"
                            : "bg-indigo-50/60"
                          : dark
                            ? "hover:bg-neutral-800/40"
                            : "hover:bg-neutral-50"
                      }`}
                    >
                      <td className={`py-2 px-4 font-mono text-[13px] ${t.textMuted}`}>
                        {r.casewellId}
                      </td>
                      <td className={`py-2 px-3 font-medium ${t.text}`}>
                        {r.lastName}, {r.firstName}
                      </td>
                      <td className={`py-2 px-3 ${t.textSub}`}>{r.last4Ssn || "—"}</td>
                      <td className={`py-2 px-3 ${t.textSub}`}>{fmtClaim(r.claimType)}</td>
                      <td className={`py-2 px-3 ${t.textSub}`}>{r.level || "—"}</td>
                      <td className={`py-2 px-3`}>
                        <span
                          className={`text-[12px] font-medium ${
                            r.isFavorable
                              ? dark
                                ? "text-emerald-400"
                                : "text-emerald-700"
                              : r.isUnfavorable
                                ? dark
                                  ? "text-red-400"
                                  : "text-red-700"
                                : t.textMuted
                          }`}
                        >
                          {decisionLabel}
                        </span>
                      </td>
                      <td className={`py-2 px-3 ${t.textSub}`}>
                        {r.statusDate ? fmtDate(r.statusDate) : "—"}
                      </td>
                      <td className="py-2 px-3">
                        {isImported ? (
                          <span
                            className={`text-[12px] px-1.5 py-0.5 rounded font-medium ${dark ? "bg-blue-900/30 text-blue-400" : "bg-blue-50 text-blue-600"}`}
                          >
                            Imported
                          </span>
                        ) : (
                          <ArrowRight
                            className={`h-3.5 w-3.5 ${isSelected ? (dark ? "text-indigo-400" : "text-indigo-600") : t.textMuted}`}
                            aria-hidden="true"
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {nextCursor && (
            <div className={`px-4 py-3 border-t ${t.borderLight} flex justify-center`}>
              <button
                onClick={() => handleSearch(nextCursor)}
                disabled={searching}
                className={`h-8 px-4 rounded-lg text-xs font-semibold flex items-center gap-2 ${t.outlineBtn} disabled:opacity-40`}
              >
                {searching ? (
                  <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="h-3 w-3" aria-hidden="true" />
                )}
                Load more
              </button>
            </div>
          )}
        </div>
      )}

      {results != null && results.length === 0 && !searchError && (
        <p className={`text-[14px] ${t.textMuted} px-1`}>No cases matched.</p>
      )}

      {/* Selected case detail */}
      {selected && (
        <div className={`rounded-xl border overflow-hidden ${t.card}`}>
          {/* Decision banner */}
          <div
            className={`px-4 py-3 flex items-center justify-between ${
              selected.isFavorable
                ? dark
                  ? "bg-emerald-900/20 border-b border-emerald-800/50"
                  : "bg-emerald-50 border-b border-emerald-200"
                : selected.isUnfavorable
                  ? dark
                    ? "bg-red-900/20 border-b border-red-800/50"
                    : "bg-red-50 border-b border-red-200"
                  : dark
                    ? "bg-amber-900/20 border-b border-amber-800/50"
                    : "bg-amber-50 border-b border-amber-200"
            }`}
          >
            <div className="flex items-center gap-2.5">
              {selected.isFavorable ? (
                <CheckCircle2
                  className={`h-5 w-5 ${dark ? "text-emerald-400" : "text-emerald-600"}`}
                  aria-hidden="true"
                />
              ) : selected.isUnfavorable ? (
                <XCircle
                  className={`h-5 w-5 ${dark ? "text-red-400" : "text-red-600"}`}
                  aria-hidden="true"
                />
              ) : (
                <Clock
                  className={`h-5 w-5 ${dark ? "text-amber-400" : "text-amber-600"}`}
                  aria-hidden="true"
                />
              )}
              <div>
                <span className={`text-sm font-bold ${t.text}`}>
                  {selected.isFavorable
                    ? "Favorable Decision"
                    : selected.isUnfavorable
                      ? "Unfavorable Decision"
                      : "Decision Pending"}
                </span>
                {selected.isFavorable && (
                  <span
                    className={`ml-2 text-xs ${dark ? "text-emerald-400" : "text-emerald-600"}`}
                  >
                    ({selected.favorableTypes.join(" + ")})
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {alreadyImported ? (
                <span
                  className={`text-[12px] font-semibold px-2 py-1 rounded ${dark ? "bg-blue-900/40 text-blue-400" : "bg-blue-100 text-blue-700"}`}
                >
                  Imported #{selected.casewellId}
                </span>
              ) : selected.isFavorable ? (
                <button
                  onClick={handleImport}
                  disabled={importing}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${t.ctaBtn} disabled:opacity-50`}
                >
                  {importing ? (
                    <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />
                  ) : (
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  )}
                  {importing ? "Importing..." : "Import to Dashboard"}
                </button>
              ) : null}
            </div>
          </div>

          {/* Import feedback */}
          {importResult && (
            <div
              className={`mx-4 mt-3 rounded-lg border p-2.5 flex items-center gap-2 text-xs ${dark ? "bg-emerald-900/20 border-emerald-800 text-emerald-400" : "bg-emerald-50 border-emerald-200 text-emerald-700"}`}
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {importResult}
            </div>
          )}
          {importError && (
            <div
              role="alert"
              className={`mx-4 mt-3 rounded-lg border p-2.5 flex items-center gap-2 text-xs ${dark ? "bg-red-900/20 border-red-800 text-red-400" : "bg-red-50 border-red-200 text-red-700"}`}
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {importError}
            </div>
          )}

          {/* Info grid */}
          <div className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-3">
              <p className={`text-[12px] font-semibold uppercase tracking-wider ${t.textMuted}`}>
                Client Information
              </p>
              {infoRow(User, "Name", `${selected.lastName}, ${selected.firstName}`)}
              {infoRow(Database, "Casewell ID", String(selected.casewellId))}
              {selected.legacyClientId != null &&
                infoRow(Database, "Chronicle ID", String(selected.legacyClientId))}
              {infoRow(User, "Last 4 SSN", selected.last4Ssn || null)}
              {infoRow(Calendar, "DOB", selected.dob ? fmtDate(selected.dob) : null)}
              {infoRow(MapPin, "Office", selected.office)}
              {infoRow(
                Phone,
                "Phone",
                selected.phone
                  ? `${selected.phone}${selected.phoneKind ? ` (${selected.phoneKind})` : ""}`
                  : null,
              )}

              <div className="pt-2">
                <p
                  className={`text-[12px] font-semibold uppercase tracking-wider ${t.textMuted} mb-2`}
                >
                  Claim Details
                </p>
                {infoRow(Scale, "Claim Type", fmtClaim(selected.claimType))}
                {infoRow(Scale, "Level", selected.level)}
                {infoRow(Scale, "Status", selected.status)}
                {infoRow(
                  Calendar,
                  "Status Date",
                  selected.statusDate ? fmtDate(selected.statusDate) : null,
                )}
                {infoRow(
                  Scale,
                  "Case State",
                  selected.caseState
                    ? selected.caseState.charAt(0).toUpperCase() + selected.caseState.slice(1)
                    : null,
                )}
              </div>
            </div>

            <div className="space-y-3">
              <p className={`text-[12px] font-semibold uppercase tracking-wider ${t.textMuted}`}>
                Decisions
              </p>
              <div className="flex flex-col gap-2">
                {decisionBadge("T2", selected.t2Decision)}
                {decisionBadge("T16", selected.t16Decision)}
              </div>

              <div className="pt-2">
                <p
                  className={`text-[12px] font-semibold uppercase tracking-wider ${t.textMuted} mb-2`}
                >
                  Key Dates
                </p>
                {infoRow(
                  Calendar,
                  "Application",
                  selected.applicationDate ? fmtDate(selected.applicationDate) : null,
                )}
                {infoRow(
                  Calendar,
                  "Alleged Onset",
                  selected.allegedOnsetDate ? fmtDate(selected.allegedOnsetDate) : null,
                )}
                {infoRow(
                  Calendar,
                  "Hearing Scheduled",
                  selected.hearingScheduleDate ? fmtDate(selected.hearingScheduleDate) : null,
                )}
                {infoRow(
                  Calendar,
                  "Hearing Held",
                  selected.hearingHeldDate ? fmtDate(selected.hearingHeldDate) : null,
                )}
                {infoRow(
                  Calendar,
                  "Closure Date",
                  selected.closureDate ? fmtDate(selected.closureDate) : null,
                )}
                {infoRow(
                  Calendar,
                  "Receipt Date",
                  selected.receiptDate ? fmtDate(selected.receiptDate) : null,
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Empty state */}
      {results == null && !searching && (
        <div className={`rounded-xl border p-12 text-center ${t.card}`}>
          <Database className={`h-10 w-10 mx-auto ${t.textMuted} mb-3`} aria-hidden="true" />
          <p className={`text-sm font-semibold ${t.text}`}>Look up a case from Casewell</p>
          <p className={`text-xs ${t.textMuted} mt-1 max-w-md mx-auto`}>
            Search by claimant name above. Favorable cases can be imported
            directly into the dashboard.
          </p>
        </div>
      )}
    </div>
  );
};
