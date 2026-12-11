"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  analyzeAndFixText,
  type CheckedFieldKind,
  type WritingAnalysis,
  type WritingIssue,
} from "@/lib/writing-guard";

export const AUTOCORRECT_STORAGE_KEY = "jm_admin_bot_autocorrect_permission";
const PERMISSION_EVENT = "jm-autocorrect-pref-changed";

export interface MonitoredFieldConfig {
  value: string;
  kind: CheckedFieldKind;
  label: string;
}

export interface MergedFieldStatus {
  key: string;
  label: string;
  analysis: WritingAnalysis;
  source: "local" | "dictionary" | "ai";
  undoOriginal: string | null;
}

export function readStoredAutoCorrectPermission(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(AUTOCORRECT_STORAGE_KEY) === "granted";
  } catch {
    return false;
  }
}

export function saveAutoCorrectPermission(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(AUTOCORRECT_STORAGE_KEY, enabled ? "granted" : "manual");
    window.dispatchEvent(new CustomEvent(PERMISSION_EVENT, { detail: enabled }));
  } catch {
    // Ignore storage errors in restricted webviews
  }
}

function subscribePermissionStore(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handleStorage = (e: StorageEvent) => {
    if (e.key === AUTOCORRECT_STORAGE_KEY) onStoreChange();
  };
  window.addEventListener(PERMISSION_EVENT, onStoreChange);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(PERMISSION_EVENT, onStoreChange);
    window.removeEventListener("storage", handleStorage);
  };
}

interface UseWritingMonitorOptions {
  fields: Record<string, MonitoredFieldConfig>;
  onApplyUpdates: (updates: Record<string, string>) => void;
  /** Debounce for full server Hunspell / AI proofread after typing pauses (ms) */
  proofreadDebounceMs?: number;
  /** Delay after typing pauses before auto-correct applies when permission is granted (ms) */
  autoCorrectDelayMs?: number;
}

export function useWritingMonitor({
  fields,
  onApplyUpdates,
  proofreadDebounceMs = 450,
  autoCorrectDelayMs = 900,
}: UseWritingMonitorOptions) {
  const autoCorrectEnabled = useSyncExternalStore(
    subscribePermissionStore,
    readStoredAutoCorrectPermission,
    () => false
  );

  const [serverResults, setServerResults] = useState<
    Record<string, { analysis: WritingAnalysis; source: "dictionary" | "ai" }>
  >({});
  const [isChecking, setIsChecking] = useState(false);
  const [aiChecking, setAiChecking] = useState(false);
  const [summaryNote, setSummaryNote] = useState<string>("");
  const [lastProvider, setLastProvider] = useState<string>("client-writing-guard");
  const [undoByField, setUndoByField] = useState<Record<string, string>>({});
  const [lastBatchUndo, setLastBatchUndo] = useState<Record<string, string> | null>(null);

  const latestFieldsRef = useRef(fields);
  const onApplyUpdatesRef = useRef(onApplyUpdates);
  const lastTypedAtRef = useRef<number>(0);
  const suppressedAutoRef = useRef<Record<string, string>>({});
  const lastAppliedTargetRef = useRef<Record<string, string>>({});

  useEffect(() => {
    latestFieldsRef.current = fields;
    onApplyUpdatesRef.current = onApplyUpdates;
  });

  const setAutoCorrectEnabled = useCallback((next: boolean) => {
    saveAutoCorrectPermission(next);
  }, []);

  // Deterministic primitive signature of monitored values to stabilize effects
  const valuesSignature = useMemo(
    () =>
      Object.entries(fields)
        .map(([key, cfg]) => `${key}\u0001${cfg.kind}\u0001${cfg.value}`)
        .join("\u0002"),
    [fields]
  );

  // Clear suppressed marker once user edits a field away from its undone string
  useEffect(() => {
    const current = latestFieldsRef.current;
    for (const [key, cfg] of Object.entries(current)) {
      const suppressed = suppressedAutoRef.current[key];
      if (suppressed !== undefined && suppressed !== cfg.value) {
        delete suppressedAutoRef.current[key];
      }
      const lastTarget = lastAppliedTargetRef.current[key];
      if (lastTarget !== undefined && lastTarget !== cfg.value) {
        delete lastAppliedTargetRef.current[key];
      }
    }
  }, [valuesSignature]);

  // 0ms client rule engine across every monitored field
  const localAnalyses = useMemo(() => {
    const out: Record<string, WritingAnalysis> = {};
    for (const [key, cfg] of Object.entries(fields)) {
      out[key] = analyzeAndFixText(cfg.value, cfg.kind, cfg.label);
    }
    return out;
  }, [fields]);

  const callProofreadApi = useCallback(
    async (
      snapshot: Record<string, string>,
      signal?: AbortSignal
    ): Promise<{
      provider: string;
      usedAi: boolean;
      summaryNotes: string[];
      results: Record<string, WritingAnalysis>;
    } | null> => {
      const payloadFields: Record<string, string> = {};
      for (const [key, val] of Object.entries(snapshot)) {
        if (typeof val === "string" && val.trim()) {
          payloadFields[key] = val;
        }
      }
      if (Object.keys(payloadFields).length === 0) return null;

      const res = await fetch("/api/admin/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal,
        body: JSON.stringify({
          mode: "proofread",
          fields: payloadFields,
        }),
      });
      if (!res.ok) return null;
      const json = (await res.json()) as {
        ok?: boolean;
        usedAi?: boolean;
        provider?: string;
        results?: Record<string, WritingAnalysis>;
        summaryNotes?: string[];
      };
      if (!json?.ok || !json.results) return null;
      return {
        provider: json.provider || "hunspell-retail-guard",
        usedAi: Boolean(json.usedAi),
        summaryNotes: Array.isArray(json.summaryNotes) ? json.summaryNotes : [],
        results: json.results,
      };
    },
    []
  );

  // Automatic background full-dictionary proofread on typing pause
  useEffect(() => {
    const current = latestFieldsRef.current;
    const nonEmptyEntries = Object.entries(current).filter(
      ([, cfg]) => cfg.value.trim().length > 0
    );

    if (nonEmptyEntries.length === 0) {
      const timer = window.setTimeout(() => {
        setServerResults({});
        setIsChecking(false);
      }, 0);
      return () => window.clearTimeout(timer);
    }

    lastTypedAtRef.current = Date.now();

    const needsServerCheck = nonEmptyEntries.some(([key, cfg]) => {
      const cached = serverResults[key];
      return !cached || cached.analysis.original !== cfg.value;
    });

    if (!needsServerCheck) {
      const timer = window.setTimeout(() => setIsChecking(false), 0);
      return () => window.clearTimeout(timer);
    }

    const startTimer = window.setTimeout(() => setIsChecking(true), 0);
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      const snapshot: Record<string, string> = {};
      for (const [key, cfg] of Object.entries(latestFieldsRef.current)) {
        if (cfg.value.trim()) snapshot[key] = cfg.value;
      }

      try {
        const data = await callProofreadApi(snapshot, controller.signal);
        if (!data || controller.signal.aborted) {
          setIsChecking(false);
          return;
        }

        const source: "dictionary" | "ai" = data.usedAi ? "ai" : "dictionary";
        setLastProvider(data.provider);
        setServerResults((prev) => {
          const next = { ...prev };
          for (const [key, analysis] of Object.entries(data.results)) {
            if (latestFieldsRef.current[key]?.value === snapshot[key]) {
              next[key] = {
                analysis: {
                  ...analysis,
                  issues: analysis.issues.map((issue) => ({
                    ...issue,
                    field: latestFieldsRef.current[key]?.label || issue.field || key,
                  })),
                },
                source,
              };
            }
          }
          for (const key of Object.keys(next)) {
            if (!latestFieldsRef.current[key]?.value.trim()) {
              delete next[key];
            }
          }
          return next;
        });
      } catch {
        // Network abort or offline: instant local checks still stay active
      } finally {
        if (!controller.signal.aborted) {
          setIsChecking(false);
        }
      }
    }, proofreadDebounceMs);

    return () => {
      window.clearTimeout(startTimer);
      window.clearTimeout(timer);
      controller.abort();
    };
    // Intentionally omit `serverResults` so caching server results doesn't re-schedule
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valuesSignature, proofreadDebounceMs, callProofreadApi]);

  // Merge instant local analysis with full server dictionary/AI analysis when matching current text
  const fieldStatuses = useMemo(() => {
    const out: Record<string, MergedFieldStatus> = {};
    for (const [key, cfg] of Object.entries(fields)) {
      const cached = serverResults[key];
      const useCached = Boolean(cached && cached.analysis.original === cfg.value);
      const savedUndo = undoByField[key];
      const hasValidUndo =
        savedUndo !== undefined &&
        cfg.value.trim().length > 0 &&
        savedUndo !== cfg.value;
      out[key] = {
        key,
        label: cfg.label,
        analysis: useCached ? cached.analysis : localAnalyses[key],
        source: useCached ? cached.source : "local",
        undoOriginal: hasValidUndo ? savedUndo : null,
      };
    }
    return out;
  }, [fields, localAnalyses, serverResults, undoByField]);

  const allIssues = useMemo<WritingIssue[]>(() => {
    const list: WritingIssue[] = [];
    for (const status of Object.values(fieldStatuses)) {
      list.push(...status.analysis.issues);
    }
    return list;
  }, [fieldStatuses]);

  const pendingFixUpdates = useMemo(() => {
    const updates: Record<string, string> = {};
    for (const [key, status] of Object.entries(fieldStatuses)) {
      if (status.analysis.changed && status.analysis.corrected.trim()) {
        updates[key] = status.analysis.corrected;
      }
    }
    return updates;
  }, [fieldStatuses]);

  const pendingFieldCount = Object.keys(pendingFixUpdates).length;

  const applyUpdatesWithUndo = useCallback((updates: Record<string, string>) => {
    const current = latestFieldsRef.current;
    const validUpdates: Record<string, string> = {};
    const undoRecords: Record<string, string> = {};

    for (const [key, corrected] of Object.entries(updates)) {
      const prevVal = current[key]?.value;
      if (typeof prevVal === "string" && prevVal !== corrected) {
        validUpdates[key] = corrected;
        undoRecords[key] = prevVal;
        lastAppliedTargetRef.current[key] = corrected;
      }
    }

    if (Object.keys(validUpdates).length === 0) return false;

    setUndoByField((prev) => ({ ...prev, ...undoRecords }));
    setLastBatchUndo(undoRecords);
    onApplyUpdatesRef.current(validUpdates);
    return true;
  }, []);

  const applyFieldFix = useCallback(
    (fieldKey: string) => {
      const target = pendingFixUpdates[fieldKey];
      if (!target) return false;
      const applied = applyUpdatesWithUndo({ [fieldKey]: target });
      if (applied) {
        setSummaryNote(`Fixed ${latestFieldsRef.current[fieldKey]?.label || fieldKey}.`);
      }
      return applied;
    },
    [pendingFixUpdates, applyUpdatesWithUndo]
  );

  const applyAllFixes = useCallback(() => {
    if (pendingFieldCount === 0) return false;
    const applied = applyUpdatesWithUndo(pendingFixUpdates);
    if (applied) {
      setSummaryNote(
        `Applied ${pendingFieldCount} ${pendingFieldCount === 1 ? "field fix" : "field fixes"}.`
      );
    }
    return applied;
  }, [pendingFieldCount, pendingFixUpdates, applyUpdatesWithUndo]);

  const undoFieldFix = useCallback(
    (fieldKey: string) => {
      const prevVal = undoByField[fieldKey];
      if (typeof prevVal !== "string") return;
      suppressedAutoRef.current[fieldKey] = prevVal;
      onApplyUpdatesRef.current({ [fieldKey]: prevVal });
      setUndoByField((prev) => {
        const next = { ...prev };
        delete next[fieldKey];
        return next;
      });
      setSummaryNote(
        `Restored original text for ${latestFieldsRef.current[fieldKey]?.label || fieldKey}.`
      );
    },
    [undoByField]
  );

  const undoLastBatch = useCallback(() => {
    if (!lastBatchUndo) return;
    const restore: Record<string, string> = {};
    for (const [key, val] of Object.entries(lastBatchUndo)) {
      suppressedAutoRef.current[key] = val;
      restore[key] = val;
    }
    onApplyUpdatesRef.current(restore);
    setUndoByField((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(restore)) {
        delete next[key];
      }
      return next;
    });
    setLastBatchUndo(null);
    setSummaryNote("Reverted last bot correction.");
  }, [lastBatchUndo]);

  const pendingFixesSignature = useMemo(
    () =>
      Object.entries(pendingFixUpdates)
        .map(([k, v]) => `${k}=${v}`)
        .join("|"),
    [pendingFixUpdates]
  );

  // Permission-based auto-correct: waits until typing pauses AND full dictionary check has settled
  useEffect(() => {
    if (!autoCorrectEnabled || !pendingFixesSignature || isChecking) return;

    const elapsed = Date.now() - lastTypedAtRef.current;
    const waitMs = Math.max(120, autoCorrectDelayMs - elapsed);

    const timer = window.setTimeout(() => {
      const toApply: Record<string, string> = {};
      for (const [key, val] of Object.entries(pendingFixUpdates)) {
        const curVal = latestFieldsRef.current[key]?.value;
        if (
          curVal &&
          curVal !== val &&
          suppressedAutoRef.current[key] !== curVal &&
          lastAppliedTargetRef.current[key] !== val
        ) {
          toApply[key] = val;
        }
      }
      if (Object.keys(toApply).length > 0) {
        const applied = applyUpdatesWithUndo(toApply);
        if (applied) {
          const count = Object.keys(toApply).length;
          setSummaryNote(
            `Auto-corrected ${count} ${count === 1 ? "text box" : "text boxes"}.`
          );
        }
      }
    }, waitMs);

    return () => window.clearTimeout(timer);
  }, [
    autoCorrectEnabled,
    pendingFixesSignature,
    isChecking,
    autoCorrectDelayMs,
    pendingFixUpdates,
    applyUpdatesWithUndo,
  ]);

  // Explicit user-triggered Deep Proofread & Check
  const runDeepCheck = useCallback(async () => {
    const snapshot: Record<string, string> = {};
    for (const [key, cfg] of Object.entries(latestFieldsRef.current)) {
      if (cfg.value.trim()) snapshot[key] = cfg.value;
    }
    if (Object.keys(snapshot).length === 0) {
      setSummaryNote("Type in any text box first so the bot can proofread it.");
      return;
    }

    setAiChecking(true);
    setSummaryNote("");
    try {
      const data = await callProofreadApi(snapshot);
      if (!data) {
        if (pendingFieldCount > 0) {
          setSummaryNote("Prepared local fixes — tap Fix on any highlighted box or Fix All.");
        } else {
          setSummaryNote("All monitored text boxes look accurate.");
        }
        return;
      }

      const source: "dictionary" | "ai" = data.usedAi ? "ai" : "dictionary";
      setLastProvider(data.provider);

      const serverUpdates: Record<string, string> = {};
      setServerResults((prev) => {
        const next = { ...prev };
        for (const [key, analysis] of Object.entries(data.results)) {
          if (latestFieldsRef.current[key]?.value === snapshot[key]) {
            next[key] = {
              analysis: {
                ...analysis,
                issues: analysis.issues.map((issue) => ({
                  ...issue,
                  field: latestFieldsRef.current[key]?.label || issue.field || key,
                })),
              },
              source,
            };
            if (analysis.changed && analysis.corrected.trim()) {
              serverUpdates[key] = analysis.corrected;
            }
          }
        }
        return next;
      });

      if (autoCorrectEnabled && Object.keys(serverUpdates).length > 0) {
        applyUpdatesWithUndo(serverUpdates);
        setSummaryNote(
          data.usedAi
            ? "Auto-corrected all text boxes with AI + dictionary check."
            : "Auto-corrected all text boxes using the full dictionary check."
        );
      } else {
        setSummaryNote(
          data.summaryNotes[0] ||
            (Object.keys(serverUpdates).length > 0
              ? "Found fixes ready to apply across your text boxes."
              : "All text boxes look clear and well-written.")
        );
      }
    } catch {
      setSummaryNote("Offline check completed; tap Fix where highlighted.");
    } finally {
      setAiChecking(false);
    }
  }, [callProofreadApi, autoCorrectEnabled, applyUpdatesWithUndo, pendingFieldCount]);

  return {
    autoCorrectEnabled,
    setAutoCorrectEnabled,
    fieldStatuses,
    allIssues,
    pendingFixUpdates,
    pendingFieldCount,
    isChecking,
    aiChecking,
    summaryNote,
    lastProvider,
    lastBatchUndo,
    applyFieldFix,
    applyAllFixes,
    undoFieldFix,
    undoLastBatch,
    runDeepCheck,
  };
}
