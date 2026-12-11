"use client";

import { useEffect, useMemo, useState } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Switch } from "@astryxdesign/core/Switch";
import { TextInput } from "@astryxdesign/core/TextInput";
import {
  Bot,
  Camera,
  Check,
  RotateCcw,
  Sparkles,
  SpellCheck,
  Wand2,
} from "lucide-react";
import { prepareImageDataUrlForBot } from "@/lib/admin-image-client";
import { analyzeAndFixText, type WritingIssue } from "@/lib/writing-guard";

const AUTO_CORRECT_STORAGE_KEY = "jm_admin_bot_autocorrect_permission";

export interface BotWatchedFields {
  name: string;
  fabric: string;
  color: string;
  badge_label: string;
  description: string;
}

interface AdminBotAssistantProps {
  fields: BotWatchedFields;
  onApplyFields: (updates: Partial<BotWatchedFields>) => void;
  images: string[];
  context: {
    gender: string;
    category: string;
    selling_price?: number;
    sizes: string[];
  };
  autoCorrectEnabled: boolean;
  onAutoCorrectChange: (allowed: boolean) => void;
  undoSnapshot: Partial<BotWatchedFields> | null;
  onUndoLastFix: () => void;
  onRecordAutoFix?: (prev: Partial<BotWatchedFields>) => void;
}

interface SuggestResult {
  usedAi: boolean;
  visionAnalyzed: boolean;
  notice?: string;
  headlineSuggestion: string;
  fabricSuggestion: string;
  colorSuggestion: string;
  badgeSuggestion: string;
  descriptions: Array<{ label: string; text: string }>;
}

const PROMPT_SHORTCUTS = [
  "Soft daily cotton, casual office & college wear",
  "Fresh wholesale festive collection, bright finish",
  "Stretch comfort fit, durable everyday wash",
  "Budget wholesale-lot deal, few sizes left",
] as const;

export function readStoredAutoCorrectPermission(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(AUTO_CORRECT_STORAGE_KEY) === "granted";
  } catch {
    return false;
  }
}

export function saveAutoCorrectPermission(allowed: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      AUTO_CORRECT_STORAGE_KEY,
      allowed ? "granted" : "denied"
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function AdminBotAssistant({
  fields,
  onApplyFields,
  images,
  context,
  autoCorrectEnabled,
  onAutoCorrectChange,
  undoSnapshot,
  onUndoLastFix,
  onRecordAutoFix,
}: AdminBotAssistantProps) {
  const [promptText, setPromptText] = useState("");
  const [busyMode, setBusyMode] = useState<
    null | "proofread" | "vision" | "prompt"
  >(null);
  const [botError, setBotError] = useState<string | null>(null);
  const [botNotice, setBotNotice] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<SuggestResult | null>(null);
  const [appliedDescIdx, setAppliedDescIdx] = useState<number | null>(null);

  // Instant real-time grammar & spelling scan across monitored fields
  const liveAnalysis = useMemo(() => {
    const nameCheck = analyzeAndFixText(fields.name, "name", "Item name");
    const colorCheck = analyzeAndFixText(fields.color, "color", "Color");
    const badgeCheck = analyzeAndFixText(fields.badge_label, "badge", "Tag");
    const descCheck = analyzeAndFixText(
      fields.description,
      "description",
      "Description"
    );

    const issues: WritingIssue[] = [
      ...nameCheck.issues,
      ...colorCheck.issues,
      ...badgeCheck.issues,
      ...descCheck.issues,
    ];

    const updates: Partial<BotWatchedFields> = {};
    if (nameCheck.changed) updates.name = nameCheck.corrected;
    if (colorCheck.changed) updates.color = colorCheck.corrected;
    if (badgeCheck.changed) updates.badge_label = badgeCheck.corrected;
    if (descCheck.changed) updates.description = descCheck.corrected;

    return {
      issues,
      updates,
      hasPendingFixes: Object.keys(updates).length > 0,
    };
  }, [fields.name, fields.color, fields.badge_label, fields.description]);

  // Apply automatic correction cleanly after brief pause ONLY when permission is granted
  useEffect(() => {
    if (!autoCorrectEnabled || !liveAnalysis.hasPendingFixes) return;

    const timer = window.setTimeout(() => {
      onRecordAutoFix?.({
        name: fields.name,
        color: fields.color,
        badge_label: fields.badge_label,
        description: fields.description,
      });
      onApplyFields(liveAnalysis.updates);
      setBotNotice(
        `Auto-corrected ${liveAnalysis.issues.length} ${
          liveAnalysis.issues.length === 1 ? "mistake" : "mistakes"
        }.`
      );
    }, 1100);

    return () => window.clearTimeout(timer);
  }, [
    autoCorrectEnabled,
    liveAnalysis,
    fields.name,
    fields.color,
    fields.badge_label,
    fields.description,
    onApplyFields,
    onRecordAutoFix,
  ]);

  const handlePermissionToggle = (granted: boolean) => {
    saveAutoCorrectPermission(granted);
    onAutoCorrectChange(granted);
    if (granted && liveAnalysis.hasPendingFixes) {
      onRecordAutoFix?.({
        name: fields.name,
        color: fields.color,
        badge_label: fields.badge_label,
        description: fields.description,
      });
      onApplyFields(liveAnalysis.updates);
      setBotNotice("Permission granted — spelling & grammar fixes applied.");
    }
  };

  const handleApplyQuickFixes = () => {
    if (!liveAnalysis.hasPendingFixes) return;
    onRecordAutoFix?.({
      name: fields.name,
      color: fields.color,
      badge_label: fields.badge_label,
      description: fields.description,
    });
    onApplyFields(liveAnalysis.updates);
    setBotNotice(
      `Fixed ${liveAnalysis.issues.length} spelling/grammar ${
        liveAnalysis.issues.length === 1 ? "issue" : "issues"
      }.`
    );
  };

  const handleDeepGrammarCheck = async () => {
    setBotError(null);
    setBotNotice(null);
    setBusyMode("proofread");

    try {
      const res = await fetch("/api/admin/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "proofread",
          fields: {
            name: fields.name,
            fabric: fields.fabric,
            color: fields.color,
            badge_label: fields.badge_label,
            description: fields.description,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Could not check grammar right now.");
      }

      const updates: Partial<BotWatchedFields> = {};
      for (const key of [
        "name",
        "fabric",
        "color",
        "badge_label",
        "description",
      ] as const) {
        const entry = json.results?.[key];
        if (entry?.changed && typeof entry.corrected === "string") {
          updates[key] = entry.corrected;
        }
      }

      if (Object.keys(updates).length === 0) {
        setBotNotice("Everything reads cleanly — no grammar or spelling errors found.");
      } else {
        onRecordAutoFix?.({
          name: fields.name,
          fabric: fields.fabric,
          color: fields.color,
          badge_label: fields.badge_label,
          description: fields.description,
        });
        onApplyFields(updates);
        setBotNotice(
          json.summaryNotes?.[0] || "Polished grammar & spelling across your listing."
        );
      }
    } catch (err) {
      setBotError(
        err instanceof Error ? err.message : "Failed to run grammar check."
      );
    } finally {
      setBusyMode(null);
    }
  };

  const handleGenerateSuggestions = async (source: "vision" | "prompt") => {
    setBotError(null);
    setBotNotice(null);
    setAppliedDescIdx(null);

    if (source === "vision" && images.length === 0) {
      setBotError("Upload or snap at least 1 garment photo first so the bot can inspect it.");
      return;
    }
    if (source === "prompt" && !promptText.trim() && !fields.name.trim()) {
      setBotError("Type a short prompt (or garment name) so the bot knows what to write.");
      return;
    }

    setBusyMode(source);
    try {
      const preparedImages: string[] = [];
      if (source === "vision" || images.length > 0) {
        for (const img of images.slice(0, 2)) {
          const encoded = await prepareImageDataUrlForBot(img);
          if (encoded) preparedImages.push(encoded);
        }
      }

      const res = await fetch("/api/admin/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "suggest",
          prompt: promptText.trim(),
          images: source === "vision" ? preparedImages : [],
          context: {
            name: fields.name,
            gender: context.gender,
            category: context.category,
            fabric: fields.fabric,
            color: fields.color,
            selling_price: context.selling_price,
            sizes: context.sizes,
          },
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Could not generate suggestions.");
      }

      setSuggestions({
        usedAi: Boolean(json.usedAi),
        visionAnalyzed: Boolean(json.visionAnalyzed),
        notice: json.notice,
        headlineSuggestion: json.headlineSuggestion || "",
        fabricSuggestion: json.fabricSuggestion || "",
        colorSuggestion: json.colorSuggestion || "",
        badgeSuggestion: json.badgeSuggestion || "",
        descriptions: Array.isArray(json.descriptions) ? json.descriptions : [],
      });
    } catch (err) {
      setBotError(
        err instanceof Error ? err.message : "Failed to generate description."
      );
    } finally {
      setBusyMode(null);
    }
  };

  return (
    <section
      aria-label="JM Fashion AI Writing and Photo Assistant"
      className="rounded-2xl border border-espresso/18 bg-sand/70 p-4 sm:p-5 space-y-4"
    >
      {/* Header + Auto-Correct Permission Switch */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-espresso text-ivory flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5 shrink-0" strokeWidth={1.6} />
          </div>
          <div className="min-w-0">
            <h2 className="font-serif text-lg font-semibold text-espresso leading-tight">
              JM Smart Listing Bot
            </h2>
            <p className="text-xs text-cocoa">
              Monitors spelling &amp; grammar, and suggests descriptions from photos or your prompt.
            </p>
          </div>
        </div>

        <div className="shrink-0">
          <Switch
            label="Auto-correct with permission"
            value={autoCorrectEnabled}
            onChange={handlePermissionToggle}
            size="sm"
          />
        </div>
      </div>

      {/* Real-time Spelling & Grammar Monitor Box */}
      <div className="rounded-xl bg-card border border-espresso/12 p-3 sm:p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-espresso">
            <SpellCheck className="w-4 h-4 text-caramel shrink-0" strokeWidth={1.6} />
            {liveAnalysis.hasPendingFixes ? (
              <span className="text-terracotta">
                {liveAnalysis.issues.length} spelling / grammar{" "}
                {liveAnalysis.issues.length === 1 ? "fix" : "fixes"} suggested
              </span>
            ) : (
              <span className="text-sage">Spelling &amp; grammar look clean</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {undoSnapshot && (
              <button
                type="button"
                onClick={() => {
                  onUndoLastFix();
                  setBotNotice("Reverted previous auto-correction.");
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sand text-espresso text-xs font-medium hover:bg-blush transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" strokeWidth={1.6} />
                <span>Undo fix</span>
              </button>
            )}

            {liveAnalysis.hasPendingFixes && (
              <Button
                label="Fix now"
                variant="primary"
                size="sm"
                onClick={handleApplyQuickFixes}
              />
            )}

            <Button
              label={busyMode === "proofread" ? "Checking" : "Deep AI check"}
              variant="secondary"
              size="sm"
              isLoading={busyMode === "proofread"}
              isDisabled={busyMode !== null}
              onClick={handleDeepGrammarCheck}
            />
          </div>
        </div>

        {liveAnalysis.hasPendingFixes && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {liveAnalysis.issues.slice(0, 4).map((issue, idx) => (
              <span
                key={`${issue.original}-${idx}`}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-ivory border border-espresso/12 text-[11px] text-cocoa"
              >
                <span className="line-through text-terracotta">{issue.original}</span>
                <span>→</span>
                <strong className="text-espresso">{issue.replacement}</strong>
              </span>
            ))}
          </div>
        )}

        {!autoCorrectEnabled && liveAnalysis.hasPendingFixes && (
          <p className="text-[11px] text-muted">
            Permission is currently OFF — tap <strong>Fix now</strong> or switch on{" "}
            <strong>Auto-correct with permission</strong> above.
          </p>
        )}
      </div>

      {/* Status Messages */}
      {botNotice && <Banner status="success" title={botNotice} />}
      {botError && <Banner status="error" title={botError} />}

      {/* Description Generator from Uploaded Pictures or Admin Prompt */}
      <div className="rounded-xl bg-card border border-espresso/12 p-3 sm:p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
          <div className="flex-1 min-w-0">
            <TextInput
              label="Prompt for the bot (optional if photo is uploaded)"
              value={promptText}
              onChange={setPromptText}
              placeholder="e.g. Navy cotton shirt, soft summer wear, office ready"
              hasClear
              width="100%"
            />
          </div>
        </div>

        {/* Quick Tap Prompt Chips */}
        <div className="flex flex-wrap gap-1.5">
          {PROMPT_SHORTCUTS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setPromptText(preset)}
              className="px-2.5 py-1 rounded-md bg-ivory hover:bg-blush border border-espresso/12 text-[11px] text-cocoa hover:text-espresso transition-colors text-left"
            >
              {preset}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <Button
            label={
              busyMode === "vision"
                ? "Reading photo..."
                : `Suggest from photo${images.length > 0 ? ` (${images.length})` : ""}`
            }
            variant="primary"
            size="md"
            isLoading={busyMode === "vision"}
            isDisabled={busyMode !== null}
            onClick={() => handleGenerateSuggestions("vision")}
            icon={<Camera className="w-4 h-4 shrink-0" strokeWidth={1.6} />}
          />

          <Button
            label={
              busyMode === "prompt" ? "Writing..." : "Suggest from prompt"
            }
            variant="secondary"
            size="md"
            isLoading={busyMode === "prompt"}
            isDisabled={busyMode !== null}
            onClick={() => handleGenerateSuggestions("prompt")}
            icon={<Wand2 className="w-4 h-4 shrink-0" strokeWidth={1.6} />}
          />
        </div>

        {/* Bot Suggestions Results */}
        {suggestions && (
          <div className="pt-3 border-t border-espresso/10 space-y-3">
            {suggestions.notice && (
              <p className="text-xs text-cocoa bg-sand/70 rounded-lg px-3 py-2 border border-espresso/10">
                {suggestions.notice}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 font-semibold text-espresso">
                <Sparkles className="w-3.5 h-3.5 text-caramel shrink-0" strokeWidth={1.6} />
                <span>
                  {suggestions.visionAnalyzed
                    ? "Suggested from your photo:"
                    : "Suggested copy options:"}
                </span>
              </span>

              {suggestions.headlineSuggestion && (
                <button
                  type="button"
                  onClick={() =>
                    onApplyFields({
                      name: suggestions.headlineSuggestion,
                      color: suggestions.colorSuggestion || fields.color,
                      badge_label:
                        suggestions.badgeSuggestion || fields.badge_label,
                    })
                  }
                  className="px-2.5 py-1 rounded-lg bg-ivory border border-espresso/20 text-[11px] font-medium text-espresso hover:bg-espresso hover:text-ivory transition-colors"
                >
                  Use title &amp; tag ({suggestions.headlineSuggestion.slice(0, 28)})
                </button>
              )}
            </div>

            <div className="space-y-2">
              {suggestions.descriptions.map((option, idx) => {
                const isApplied = appliedDescIdx === idx;
                return (
                  <div
                    key={`${option.label}-${idx}`}
                    className={`rounded-xl border p-3 space-y-2 transition-colors ${
                      isApplied
                        ? "bg-blush/50 border-espresso"
                        : "bg-ivory border-espresso/14"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-caramel uppercase tracking-wide">
                        {option.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onRecordAutoFix?.({ description: fields.description });
                          onApplyFields({ description: option.text });
                          setAppliedDescIdx(idx);
                          setBotNotice(`Applied "${option.label}" description.`);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-espresso text-ivory text-xs font-medium hover:bg-espresso-hover transition-colors"
                      >
                        {isApplied ? (
                          <>
                            <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={1.6} />
                            <span>Applied</span>
                          </>
                        ) : (
                          <span>Use this text</span>
                        )}
                      </button>
                    </div>
                    <p className="text-xs sm:text-sm text-espresso leading-relaxed">
                      {option.text}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
