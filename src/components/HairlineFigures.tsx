"use client";

import { useState, type CSSProperties } from "react";
import { Basket, Loupe, Rail, Riffle } from "@lucasmarkes/hairline/react";

interface FigureWrapperProps {
  plateToken?: string;
  className?: string;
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
  const [caption, setCaption] = useState<string>("7 hangers on rail");

  return (
    <div className={className} style={buildHairlineStyle(plateToken)}>
      <Rail
        intensity={0.95}
        play
        onRead={(text) => {
          if (text) setCaption(text);
        }}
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
  const [caption, setCaption] = useState<string>("Tilt basket with cursor");

  return (
    <div className={className} style={buildHairlineStyle(plateToken)}>
      <Basket
        intensity={0.9}
        play
        onRead={(text) => {
          if (text) setCaption(text);
        }}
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
  const [caption, setCaption] = useState<string>("Move pointer to inspect weave");

  return (
    <div className={className} style={buildHairlineStyle(plateToken)}>
      <Loupe
        intensity={0.9}
        play
        onRead={(text) => {
          if (text) setCaption(text);
        }}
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
  const [caption, setCaption] = useState<string>("Brush cards to flip through lots");

  return (
    <div className={className} style={buildHairlineStyle(plateToken)}>
      <Riffle
        intensity={0.9}
        play
        onRead={(text) => {
          if (text) setCaption(text);
        }}
        label="Interactive tray of garment cards responding to your pointer or arrow keys"
      />
      <p className="mt-1.5 text-center text-xs text-muted tabular-nums">
        {caption}
      </p>
    </div>
  );
}
