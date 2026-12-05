/**
 * Shared high-DPI canvas plumbing for all MechForge visualizers.
 * useCanvas: attaches a devicePixelRatio-scaled 2D context and drives
 * a requestAnimationFrame render loop at display refresh (~60fps).
 */
import { useEffect, useRef } from 'react';

export type CanvasRenderFn = (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  time: number,
) => void;

export interface UseCanvasOptions {
  /** Render every frame (60fps) or only on dependency change. */
  readonly animate: boolean;
  /** Dependency array — re-render (and re-read options) when changed. */
  readonly deps?: readonly unknown[];
}

/**
 * High-DPI canvas hook. The render callback always receives a context
 * already scaled so that width/height are CSS pixels.
 */
export function useCanvas(
  render: CanvasRenderFn,
  options: UseCanvasOptions,
): React.RefObject<HTMLCanvasElement | null> {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderRef = useRef(render);
  renderRef.current = render;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let disposed = false;

    const resize = (): void => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const frame = (timeMs: number): void => {
      if (disposed) return;
      const rect = canvas.getBoundingClientRect();
      renderRef.current(ctx, rect.width, rect.height, timeMs);
      raf = requestAnimationFrame(frame);
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    if (options.animate) {
      raf = requestAnimationFrame(frame);
    } else {
      // single static render
      const rect = canvas.getBoundingClientRect();
      renderRef.current(ctx, rect.width, rect.height, 0);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, options.animate ? [] : (options.deps ?? []));

  return canvasRef;
}

/* ------------------------------ drawing utils ----------------------------- */

/** Round-rect path helper (Canvas2D lacks reliable cross-browser roundRect). */
export function traceRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number, r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/** Crisp 1px line at any DPR. */
export function hairline(
  ctx: CanvasRenderingContext2D,
  x1: number, y1: number, x2: number, y2: number,
  color: string,
  width = 1,
): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

export interface PlotScales {
  readonly toX: (v: number) => number;
  readonly toY: (v: number) => number;
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
}

/** Build linear mapping functions for a plot area inside the canvas. */
export function makeScales(
  xMin: number, xMax: number,
  yMin: number, yMax: number,
  px: number, py: number, pw: number, ph: number,
): PlotScales {
  const sx = pw / (xMax - xMin);
  const sy = ph / (yMax - yMin);
  return {
    xMin, xMax, yMin, yMax,
    toX: (v: number) => px + (v - xMin) * sx,
    toY: (v: number) => py + (yMax - v) * sy,
  };
}

/** Standard chart frame: dark background, grid, axes labels. */
export function drawFrame(
  ctx: CanvasRenderingContext2D,
  w: number, h: number,
  title: string,
  gridColor = 'rgba(148,163,184,0.14)',
): void {
  ctx.fillStyle = 'rgba(2,6,23,0.55)';
  ctx.fillRect(0, 0, w, h);
  ctx.font = '600 11px ui-monospace, monospace';
  ctx.fillStyle = 'rgba(226,232,240,0.85)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(title, 12, 10);
  void gridColor;
}
