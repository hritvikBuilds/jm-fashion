"use client";

import { useState, type ReactNode } from "react";

interface TiltSurfaceProps {
  children: ReactNode;
  className?: string;
  maxTilt?: number;
}

/**
 * Pointer-driven 3D tilt on desktop + tactile subtle press response on touchscreens,
 * respecting prefers-reduced-motion.
 */
export function TiltSurface({
  children,
  className = "",
  maxTilt = 6,
}: TiltSurfaceProps) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, active: false, pressed: false });

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;

    setTilt({
      rx: Number((-py * maxTilt * 2).toFixed(2)),
      ry: Number((px * maxTilt * 2).toFixed(2)),
      active: true,
      pressed: false,
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setTilt({ rx: -1.5, ry: 0, active: true, pressed: true });
  };

  const reset = () => {
    setTilt({ rx: 0, ry: 0, active: false, pressed: false });
  };

  const transform = tilt.pressed
    ? "perspective(950px) scale(0.985) rotateX(-1.5deg)"
    : tilt.active
    ? `perspective(950px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) translateZ(6px)`
    : "perspective(950px) rotateX(0deg) rotateY(0deg) translateZ(0px)";

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerDown={handlePointerDown}
      onPointerUp={reset}
      onPointerCancel={reset}
      onPointerLeave={reset}
      style={{ transform }}
      className={`transition-transform duration-150 ease-out will-change-transform ${className}`}
    >
      {children}
    </div>
  );
}
