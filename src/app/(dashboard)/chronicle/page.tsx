"use client";

import { useState } from "react";
import { ChroniclePull } from "@/components/chronicle/ChroniclePull";
import { CasewellPull } from "@/components/chronicle/CasewellPull";

type Tab = "casewell" | "chronicle";

export default function ChroniclePage() {
  const [tab, setTab] = useState<Tab>("casewell");

  return (
    <div className="space-y-4">
      <div className="flex gap-1 p-1 rounded-lg bg-neutral-100 dark:bg-neutral-800/60 w-fit">
        {(["casewell", "chronicle"] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`h-8 px-4 rounded-md text-xs font-semibold transition-colors ${
              tab === t
                ? "bg-white dark:bg-neutral-700 shadow-sm text-neutral-900 dark:text-neutral-100"
                : "text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
            }`}
          >
            {t === "casewell" ? "Casewell" : "Chronicle (legacy)"}
          </button>
        ))}
      </div>

      {tab === "casewell" ? <CasewellPull /> : <ChroniclePull />}
    </div>
  );
}
