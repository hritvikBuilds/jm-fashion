"use client";

import { useState, type CSSProperties } from "react";
import { Basket, Loupe, Rail, Riffle } from "@lucasmarkes/hairline/react";

interface FigureWrapperProps {
  plateToken?: string;
  className?: string;
}

const RAW_IDLE_TOKENS = new Set(["rest", "idle", "resting", "none", "default"]);

/**
 * Filters raw Hairline internal state strings ("rest", "01") so mobile shoppers
 * never see bare debug tokens beneath illustrations.
 */
function formatFigureCaption(rawText: string | undefined, fallback: string): string {
  const cleaned = (rawText ?? "").trim();
  if (!cleaned || RAW_IDLE_TOKENS.has(cleaned.toLowerCase())) {
    return fallback;
  }
  if (/^\d{1,2}$/.test(cleaned)) {
    return `Lot ${cleaned.padStart(2, "0")}`;
  }
  return cleaned;
}

function buildHairlineStyle(plateToken: string): CSSProperties {
  return {
    "--hairline-plate": plateToken,
    "--hairline-hi": "var(--ink-espresso)",
    "--hairline-edge": "var(--ink-cocoa)",
    "--hairline-mid": "var(--ink-muted)",
    "--hairline-lo": "var(--accent-blush)",
    "--hairline-stroke": "1.15",
  } as CSSProperties;
}

export function GarmentRailFigure({
  plateToken = "var(--bg-ivory)",
  className = "",
}: FigureWrapperProps) {
  const defaultCaption = "7 hangers · tap or swipe rail";
  const [caption, setCaption] = useState<string>(defaultCaption);

  return (
    <div className={className} style={buildHairlineStyle(plateToken)}>
      <Rail
        intensity={0.95}
        play
        onRead={(text) => setCaption(formatFigureCaption(text, defaultCaption))}
        label="Interactive garment rail with seven hangers that sway as your pointer moves"
      />
      <p className="mt-1 text-center text-xs text-muted tabular-nums">
        {caption}
      </p>
    </div>
  );
}

export function LotBasketFigure({
  plateToken = "var(--bg-sand)",
  className = "",
}: FigureWrapperProps) {
  const defaultCaption = "Tap or tilt to inspect basket";
  const [caption, setCaption] = useState<string>(defaultCaption);

  return (
    <div className={className} style={buildHairlineStyle(plateToken)}>
      <Basket
        intensity={0.9}
        play
        onRead={(text) => setCaption(formatFigureCaption(text, defaultCaption))}
        label="Interactive wire basket responding to your pointer"
      />
      <p className="mt-1.5 text-center text-xs text-muted tabular-nums">
        {caption}
      </p>
    </div>
  );
}

export function QualityLoupeFigure({
  plateToken = "var(--bg-card)",
  className = "",
}: FigureWrapperProps) {
  const defaultCaption = "Drag to inspect fabric weave";
  const [caption, setCaption] = useState<string>(defaultCaption);

  return (
    <div className={className} style={buildHairlineStyle(plateToken)}>
      <Loupe
        intensity={0.9}
        play
        onRead={(text) => setCaption(formatFigureCaption(text, defaultCaption))}
        label="Interactive inspection loupe over ruled cloth lines"
      />
      <p className="mt-1.5 text-center text-xs text-muted tabular-nums">
        {caption}
      </p>
    </div>
  );
}

export function LotRiffleFigure({
  plateToken = "var(--bg-sand)",
  className = "",
}: FigureWrapperProps) {
  const defaultCaption = "Swipe cards to flip through lots";
  const [caption, setCaption] = useState<string>(defaultCaption);

  return (
    <div className={className} style={buildHairlineStyle(plateToken)}>
      <Riffle
        intensity={0.9}
        play
        onRead={(text) => setCaption(formatFigureCaption(text, defaultCaption))}
        label="Interactive tray of garment cards responding to your pointer or arrow keys"
      />
      <p className="mt-1.5 text-center text-xs text-muted tabular-nums">
        {caption}
      </p>
    </div>
  );
}
