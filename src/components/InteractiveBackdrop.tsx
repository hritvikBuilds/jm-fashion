"use client";

import { useEffect, useRef } from "react";

interface Ripple {
  x: number;
  y: number;
  radius: number;
  alpha: number;
}

interface TouchPulse {
  x: number;
  y: number;
  strength: number;
}

/**
 * Interactive cursor- and touch-reactive cotton weave field.
 * Desktop pointers gently orient weave threads; mobile taps trigger stitched ripples
 * and attraction waves, while scrolling adds a subtle linen shimmer.
 */
export function InteractiveBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (motionQuery.matches) return;

    let rafId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const pointer = {
      x: -9999,
      y: -9999,
      tx: -9999,
      ty: -9999,
      active: false,
    };

    const ripples: Ripple[] = [];
    let touchPulse: TouchPulse | null = null;
    let scrollEnergy = 0;
    let lastScrollY = window.scrollY;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const onPointerMove = (e: PointerEvent) => {
      pointer.tx = e.clientX;
      pointer.ty = e.clientY;
      if (!pointer.active) {
        pointer.x = e.clientX;
        pointer.y = e.clientY;
        pointer.active = true;
      }
    };

    const onPointerLeave = () => {
      pointer.active = false;
      pointer.tx = -9999;
      pointer.ty = -9999;
    };

    const onPointerDown = (e: PointerEvent) => {
      ripples.push({
        x: e.clientX,
        y: e.clientY,
        radius: 12,
        alpha: 0.34,
      });
      if (ripples.length > 5) ripples.shift();

      if (e.pointerType !== "mouse") {
        touchPulse = { x: e.clientX, y: e.clientY, strength: 1 };
      }
    };

    const onScroll = () => {
      const delta = Math.abs(window.scrollY - lastScrollY);
      lastScrollY = window.scrollY;
      scrollEnergy = Math.min(1, scrollEnergy + delta / 140);
    };

    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerLeave);
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });

    const spacing = width < 640 ? 38 : 44;
    const influenceRadius = width < 640 ? 150 : 175;
    let phase = 0;

    const render = () => {
      if (!document.hidden) {
        ctx.clearRect(0, 0, width, height);
        phase += 0.025;
        scrollEnergy *= 0.92;

        if (pointer.active) {
          pointer.x += (pointer.tx - pointer.x) * 0.16;
          pointer.y += (pointer.ty - pointer.y) * 0.16;
        }

        if (touchPulse) {
          touchPulse.strength *= 0.94;
          if (touchPulse.strength <= 0.03) {
            touchPulse = null;
          }
        }

        const focusX = touchPulse ? touchPulse.x : pointer.x;
        const focusY = touchPulse ? touchPulse.y : pointer.y;
        const focusWeight = touchPulse
          ? touchPulse.strength
          : pointer.active
          ? 1
          : 0;

        for (let x = spacing / 2; x < width; x += spacing) {
          for (let y = spacing / 2; y < height; y += spacing) {
            const dx = focusX - x;
            const dy = focusY - y;
            const dist = Math.hypot(dx, dy);

            const scrollWave =
              scrollEnergy > 0.02
                ? Math.sin(y * 0.015 + phase * 2) * scrollEnergy * 0.45
                : 0;
            let angle = Math.PI / 4 + scrollWave;
            let len = 5 + scrollEnergy * 3;
            let alpha = 0.08 + scrollEnergy * 0.08;
            let useWarmAccent = scrollEnergy > 0.4;

            if (focusWeight > 0 && dist < influenceRadius) {
              const strength = (1 - dist / influenceRadius) * focusWeight;
              angle = Math.atan2(dy, dx);
              len = 5 + strength * 10;
              alpha = Math.max(alpha, 0.08 + strength * 0.36);
              useWarmAccent = useWarmAccent || strength > 0.32;
            }

            const cos = Math.cos(angle) * len * 0.5;
            const sin = Math.sin(angle) * len * 0.5;

            ctx.beginPath();
            ctx.moveTo(x - cos, y - sin);
            ctx.lineTo(x + cos, y + sin);
            ctx.strokeStyle = useWarmAccent
              ? `rgba(140, 89, 39, ${alpha.toFixed(3)})`
              : `rgba(61, 37, 22, ${alpha.toFixed(3)})`;
            ctx.lineWidth = useWarmAccent ? 1.45 : 1;
            ctx.lineCap = "round";
            ctx.stroke();
          }
        }

        for (let i = ripples.length - 1; i >= 0; i--) {
          const r = ripples[i];
          r.radius += 3.8;
          r.alpha *= 0.94;

          if (r.alpha <= 0.015) {
            ripples.splice(i, 1);
            continue;
          }

          ctx.beginPath();
          ctx.setLineDash([4, 5]);
          ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(164, 74, 63, ${r.alpha.toFixed(3)})`;
          ctx.lineWidth = 1.3;
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0"
    />
  );
}
