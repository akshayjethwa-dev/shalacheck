"use client";

import { useState } from "react";
import { ChevronDown, ClipboardPaste } from "lucide-react";
import {
  FACT_FIELD_META_MAP,
  parsePastedFactsBlock,
} from "@/lib/schemas/school-facts-editor";
import type { SchoolFactFieldKey } from "@/types";

interface FactsPastePanelProps {
  onApplyParsed: (
    matched: Partial<Record<SchoolFactFieldKey, string>>
  ) => void;
}

export function FactsPastePanel({ onApplyParsed }: FactsPastePanelProps) {
  const [rawText, setRawText] = useState("");
  const [feedback, setFeedback] = useState<{
    appliedCount: number;
    appliedLabels: string[];
    unmatched: string[];
  } | null>(null);

  const handleApply = () => {
    const result = parsePastedFactsBlock(rawText);
    const keys = Object.keys(result.matched) as SchoolFactFieldKey[];
    if (keys.length > 0) {
      onApplyParsed(result.matched);
    }
    setFeedback({
      appliedCount: keys.length,
      appliedLabels: keys.map((k) => FACT_FIELD_META_MAP[k]?.label ?? k),
      unmatched: result.unmatchedLines,
    });
  };

  return (
    <details className="group rounded-lg border border-border bg-card">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-3.5 text-sm font-medium text-foreground">
        <span className="inline-flex items-center gap-2">
          <ClipboardPaste
            className="h-4 w-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <span>Paste facts block (optional quick fill)</span>
        </span>
        <ChevronDown
          className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <div className="border-t border-border px-5 py-4 space-y-3">
        <p className="text-xs text-muted-foreground">
          Paste <code className="font-mono">Key: Value</code> or tab-separated
          spreadsheet rows (one field per line). Unmentioned fields are left
          unchanged, and nothing is saved until you click Save.
        </p>
        <textarea
          rows={5}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder={`Enrolment: 1240\nTeachers: 52\nCampus area: 8094 sq m\nLibrary: Yes\nCCTV: Yes\nActivities: sports, music, robotics`}
          className="w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-xs"
        />
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!rawText.trim()}
            onClick={handleApply}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
          >
            Apply to editor fields
          </button>
          {rawText && (
            <button
              type="button"
              onClick={() => {
                setRawText("");
                setFeedback(null);
              }}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              Clear pasted text
            </button>
          )}
        </div>

        {feedback && (
          <div className="space-y-1 rounded-md border border-border bg-muted/20 px-3 py-2 text-xs">
            <p className="text-foreground">
              {feedback.appliedCount > 0 ? (
                <>
                  Applied {feedback.appliedCount} field
                  {feedback.appliedCount === 1 ? "" : "s"}:{" "}
                  <span className="font-medium">
                    {feedback.appliedLabels.join(", ")}
                  </span>
                </>
              ) : (
                "No recognized fields found in the pasted text."
              )}
            </p>
            {feedback.unmatched.length > 0 && (
              <p className="text-amber-800">
                Ignored unrecognized lines: {feedback.unmatched.join(" · ")}
              </p>
            )}
          </div>
        )}
      </div>
    </details>
  );
}
