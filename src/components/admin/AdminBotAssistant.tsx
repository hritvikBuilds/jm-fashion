"use client";

import { useState } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Switch } from "@astryxdesign/core/Switch";
import { TextInput } from "@astryxdesign/core/TextInput";
import {
  Bot,
  Camera,
  Check,
  Loader2,
  RotateCcw,
  Sparkles,
  SpellCheck,
  Wand2,
} from "lucide-react";
import { FieldMonitorHint } from "@/components/admin/FieldMonitorHint";
import type { useWritingMonitor } from "@/hooks/useWritingMonitor";
import { prepareImageDataUrlForBot } from "@/lib/admin-image-client";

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
  promptText: string;
  onPromptChange: (value: string) => void;
  monitor: ReturnType<typeof useWritingMonitor>;
  images: string[];
  context: {
    gender: string;
    category: string;
    selling_price?: number;
    sizes: string[];
  };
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

export function AdminBotAssistant({
  fields,
  onApplyFields,
  promptText,
  onPromptChange,
  monitor,
  images,
  context,
}: AdminBotAssistantProps) {
  const [suggestMode, setSuggestMode] = useState<null | "vision" | "prompt">(null);
  const [botError, setBotError] = useState<string | null>(null);
  const [botNotice, setBotNotice] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<SuggestResult | null>(null);
  const [appliedDescIdx, setAppliedDescIdx] = useState<number | null>(null);

  const hasAnyActiveText = Boolean(
    fields.name.trim() ||
      fields.color.trim() ||
      fields.badge_label.trim() ||
      fields.description.trim() ||
      promptText.trim()
  );

  const handlePermissionToggle = (granted: boolean) => {
    monitor.setAutoCorrectEnabled(granted);
    setBotError(null);
    if (granted) {
      if (monitor.pendingFieldCount > 0) {
        monitor.applyAllFixes();
        setBotNotice("Permission granted — auto-corrected spelling & grammar.");
      } else {
        setBotNotice("Auto-correct permission enabled for all text boxes.");
      }
    } else {
      setBotNotice(
        "Auto-correct turned off — mistakes are still highlighted with 1-tap Fix buttons."
      );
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

    setSuggestMode(source);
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
      setSuggestMode(null);
    }
  };

  const activeBannerSuccess = botNotice || monitor.summaryNote;
  const issueCount = Math.max(monitor.allIssues.length, monitor.pendingFieldCount);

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
              Monitors spelling &amp; grammar in every text box, auto-fixes with your permission, and writes descriptions from photos or prompts.
            </p>
          </div>
        </div>

        <div className="shrink-0">
          <Switch
            label="Auto-correct with permission"
            value={monitor.autoCorrectEnabled}
            onChange={handlePermissionToggle}
            size="sm"
          />
        </div>
      </div>

      {/* Real-time Multi-Field Spelling & Grammar Monitor Box */}
      <div className="rounded-xl bg-card border border-espresso/12 p-3 sm:p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-espresso min-w-0">
            {monitor.isChecking || monitor.aiChecking ? (
              <>
                <Loader2 className="w-4 h-4 text-caramel animate-spin shrink-0" strokeWidth={1.8} />
                <span className="text-cocoa">
                  Checking all text boxes against full dictionary…
                </span>
              </>
            ) : monitor.pendingFieldCount > 0 ? (
              <>
                <SpellCheck className="w-4 h-4 text-terracotta shrink-0" strokeWidth={1.6} />
                <span className="text-terracotta">
                  {issueCount} {issueCount === 1 ? "mistake" : "mistakes"} across{" "}
                  {monitor.pendingFieldCount}{" "}
                  {monitor.pendingFieldCount === 1 ? "text box" : "text boxes"}
                </span>
              </>
            ) : hasAnyActiveText ? (
              <>
                <SpellCheck className="w-4 h-4 text-sage shrink-0" strokeWidth={1.6} />
                <span className="text-sage">
                  All active text boxes checked — no spelling or grammar errors
                </span>
              </>
            ) : (
              <>
                <SpellCheck className="w-4 h-4 text-caramel shrink-0" strokeWidth={1.6} />
                <span className="text-cocoa">
                  Live monitor ready across Item name, Color, Tag, Prompt &amp; Description
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {monitor.lastBatchUndo && (
              <button
                type="button"
                onClick={() => {
                  monitor.undoLastBatch();
                  setBotNotice(null);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sand text-espresso text-xs font-medium hover:bg-blush transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" strokeWidth={1.6} />
                <span>Undo fix</span>
              </button>
            )}

            {monitor.pendingFieldCount > 0 && (
              <Button
                label={`Fix all (${monitor.pendingFieldCount})`}
                variant="primary"
                size="sm"
                onClick={() => {
                  setBotNotice(null);
                  monitor.applyAllFixes();
                }}
              />
            )}

            <Button
              label={monitor.aiChecking ? "Checking" : "Deep AI check"}
              variant="secondary"
              size="sm"
              isLoading={monitor.aiChecking}
              isDisabled={suggestMode !== null || monitor.aiChecking}
              onClick={() => {
                setBotNotice(null);
                setBotError(null);
                void monitor.runDeepCheck();
              }}
            />
          </div>
        </div>

        {monitor.pendingFieldCount > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {monitor.allIssues.slice(0, 6).map((issue, idx) => (
              <span
                key={`${issue.field || "field"}-${issue.original}-${idx}`}
                className="inline-flex flex-wrap items-center gap-1 px-2 py-0.5 rounded-md bg-ivory border border-espresso/12 text-[11px] text-cocoa"
              >
                {issue.field ? (
                  <strong className="text-caramel">{issue.field}:</strong>
                ) : null}
                <span className="line-through text-terracotta">{issue.original}</span>
                <span>→</span>
                <strong className="text-espresso">{issue.replacement}</strong>
              </span>
            ))}
          </div>
        )}

        {!monitor.autoCorrectEnabled && monitor.pendingFieldCount > 0 && (
          <p className="text-[11px] text-muted">
            Permission is OFF — tap <strong>Fix</strong> under any highlighted box, tap{" "}
            <strong>Fix all</strong>, or toggle <strong>Auto-correct with permission</strong> above.
          </p>
        )}
      </div>

      {/* Status Messages */}
      {activeBannerSuccess && <Banner status="success" title={activeBannerSuccess} />}
      {botError && <Banner status="error" title={botError} />}

      {/* Description Generator from Uploaded Pictures or Admin Prompt */}
      <div className="rounded-xl bg-card border border-espresso/12 p-3 sm:p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
          <div className="flex-1 min-w-0">
            <TextInput
              label="Prompt for the bot (optional if photo is uploaded)"
              value={promptText}
              onChange={onPromptChange}
              placeholder="e.g. Navy cotton shirt, soft summer wear, office ready"
              hasClear
              width="100%"
            />
            <FieldMonitorHint
              status={monitor.fieldStatuses.prompt}
              isChecking={monitor.isChecking}
              autoCorrectEnabled={monitor.autoCorrectEnabled}
              onApplyFix={() => monitor.applyFieldFix("prompt")}
              onUndoFix={() => monitor.undoFieldFix("prompt")}
            />
          </div>
        </div>

        {/* Quick Tap Prompt Chips */}
        <div className="flex flex-wrap gap-1.5">
          {PROMPT_SHORTCUTS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => onPromptChange(preset)}
              className="px-2.5 py-1 rounded-md bg-ivory hover:bg-blush border border-espresso/12 text-[11px] text-cocoa hover:text-espresso transition-colors text-left"
            >
              {preset}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <Button
            label={
              suggestMode === "vision"
                ? "Reading photo..."
                : `Suggest from photo${images.length > 0 ? ` (${images.length})` : ""}`
            }
            variant="primary"
            size="md"
            isLoading={suggestMode === "vision"}
            isDisabled={suggestMode !== null}
            onClick={() => handleGenerateSuggestions("vision")}
            icon={<Camera className="w-4 h-4 shrink-0" strokeWidth={1.6} />}
          />

          <Button
            label={suggestMode === "prompt" ? "Writing..." : "Suggest from prompt"}
            variant="secondary"
            size="md"
            isLoading={suggestMode === "prompt"}
            isDisabled={suggestMode !== null}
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
                      badge_label: suggestions.badgeSuggestion || fields.badge_label,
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
