"use client";

import type { MergedFieldStatus } from "@/hooks/useWritingMonitor";

interface FieldMonitorHintProps {
  status?: MergedFieldStatus;
  isChecking?: boolean;
  autoCorrectEnabled?: boolean;
  onApplyFix?: () => void;
  onUndoFix?: () => void;
}

/**
 * Compact per-field spelling & grammar status bar rendered directly under any monitored admin input.
 */
export function FieldMonitorHint({
  status,
  isChecking = false,
  autoCorrectEnabled = false,
  onApplyFix,
  onUndoFix,
}: FieldMonitorHintProps) {
  if (!status) return null;

  const { analysis, undoOriginal } = status;
  const hasText = analysis.original.trim().length > 0;

  if (analysis.changed) {
    const issueCount = Math.max(1, analysis.issues.length);
    return (
      <div
        role="status"
        aria-live="polite"
        className="mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50/95 px-2.5 py-1.5 text-xs text-amber-950 shadow-2xs"
      >
        <div className="min-w-0 flex-1">
          <span className="font-semibold text-amber-900">
            Bot ({issueCount} {issueCount === 1 ? "fix" : "fixes"}):
          </span>{" "}
          <span className="font-medium break-words text-amber-950">
            &ldquo;{analysis.corrected}&rdquo;
          </span>
          {autoCorrectEnabled ? (
            <span className="ml-1.5 text-[11px] text-amber-800">(auto-fixing…)</span>
          ) : null}
        </div>
        {onApplyFix ? (
          <button
            type="button"
            onClick={onApplyFix}
            className="shrink-0 rounded-lg bg-[#4A3728] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-[#3A291D]"
          >
            Fix
          </button>
        ) : null}
      </div>
    );
  }

  if (undoOriginal !== null) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/90 px-2.5 py-1.5 text-xs text-emerald-950"
      >
        <span className="min-w-0 flex-1 font-medium">
          Bot corrected this field
        </span>
        {onUndoFix ? (
          <button
            type="button"
            onClick={onUndoFix}
            className="shrink-0 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100"
          >
            Undo
          </button>
        ) : null}
      </div>
    );
  }

  if (isChecking && hasText) {
    return (
      <p className="mt-1 text-[11px] text-[#7A6252]">
        Bot checking spelling &amp; grammar…
      </p>
    );
  }

  return null;
}
