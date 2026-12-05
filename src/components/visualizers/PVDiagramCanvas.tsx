/**
 * Real-time Pressure–Volume diagram — Part 1: component shell.
 */
import { useMemo, useRef } from 'react';
import { useCanvas, hairline, drawFrame } from '../canvas/useCanvas';

export interface PVDiagramProps {
  readonly cycle: import('../../types/engineering').CycleResult;
  readonly rpm: number;
  readonly currentVolumeCc: number;
  readonly manifoldKpa: number;
}

interface PathPt { v: number; p: number }

export default function PVDiagramCanvas(props: PVDiagramProps): React.JSX.Element {
  const ref = useRef(props);
  ref.current = props;

  const path = useMemo<PathPt[]>(() => {
    const pts: PathPt[] = [];
    const { pressure, volume, kind } = ref.current.cycle;
    if (pressure.length < 4 || volume.length < 4) return pts;
    const [p1, p2, p3] = pressure as [number, number, number];
    const [v1, v2, v3] = volume as [number, number, number];
    const g = kind === 'Diesel' ? 1.4 : 1.34;
    for (let i = 0; i <= 40; i++) {
      const v = v1 + ((v2 - v1) * i) / 40;
      pts.push({ v, p: p1 * Math.pow(v1 / v, g) });
    }
    if (kind === 'Otto') {
      pts.push({ v: v2, p: p3 });
      const vStart = v2;
      for (let i = 0; i <= 40; i++) {
        const v = vStart + ((v1 - vStart) * i) / 40;
        pts.push({ v, p: p3 * Math.pow(vStart / v, g) });
      }
    } else {
      for (let i = 0; i <= 20; i++) pts.push({ v: v2 + ((v3 - v2) * i) / 20, p: p2 });
      const vStart = v3;
      for (let i = 0; i <= 40; i++) {
        const v = vStart + ((v1 - vStart) * i) / 40;
        pts.push({ v, p: p2 * Math.pow(vStart / v, g) });
      }
    }
    return pts;
  }, [props.cycle]);

  const canvasRef = useCanvas(
    (ctx, w, h, time) => drawPv(ctx, w, h, time, ref.current, path),
    { animate: true },
  );

  return (
    <div className="overflow-hidden rounded-xl border border-slate-700/60 bg-slate-950">
      <canvas ref={canvasRef} className="block h-[380px] w-full" />
    </div>
  );
}

// drawPv implemented in Part 2 below (appended at end of file)

/* ----------------------- Part 2: P-V renderer ------------------------------ */

function drawPv(
  ctx: CanvasRenderingContext2D,
  w: number, h: number, time: number,
  props: PVDiagramProps,
  path: readonly PathPt[],
): void {
  drawFrame(ctx, w, h, 'P–V INDICATOR DIAGRAM — AIR STANDARD CYCLE');
  const padL = 62, padR = 16, padT = 34, padB = 42;
  const pw = w - padL - padR;
  const ph = h - padT - padB;
  const cycle = props.cycle;

  const vMax = Math.max(...path.map((q) => q.v), 1) * 1.06;
  const pMax = Math.max(...path.map((q) => q.p), 100) * 1.1;
  const toX = (v: number): number => padL + (v / vMax) * pw;
  const toY = (p: number): number => padT + ph - (p / pMax) * ph;

  // grid + axis labels
  ctx.font = '9px ui-monospace, monospace';
  ctx.fillStyle = 'rgba(148,163,184,0.5)';
  ctx.textAlign = 'right';
  for (let i = 0; i <= 5; i++) {
    const pv = (pMax / 5) * i;
    const y = toY(pv);
    hairline(ctx, padL, y, w - padR, y, 'rgba(148,163,184,0.1)');
    ctx.fillText(`${pv.toFixed(0)} kPa`, padL - 6, y - 3);
  }
  ctx.textAlign = 'center';
  for (let i = 0; i <= 5; i++) {
    const vv = (vMax / 5) * i;
    const x = toX(vv);
    hairline(ctx, x, padT, x, h - padB, 'rgba(148,163,184,0.1)');
    ctx.fillText(`${vv.toFixed(0)}`, x, h - padB + 12);
  }
  ctx.fillText('Volume (cm³)', padL + pw / 2, h - padB + 26);
  ctx.save();
  ctx.translate(14, padT + ph / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('Cylinder Pressure (kPa)', 0, 0);
  ctx.restore();

  // shaded net-work area
  if (path.length > 2) {
    ctx.beginPath();
    path.forEach((q, i) => (i === 0 ? ctx.moveTo(toX(q.v), toY(q.p)) : ctx.lineTo(toX(q.v), toY(q.p))));
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, padT, 0, padT + ph);
    grad.addColorStop(0, 'rgba(251,146,60,0.28)');
    grad.addColorStop(1, 'rgba(56,189,248,0.12)');
    ctx.fillStyle = grad;
    ctx.fill();
  }

  // cycle path
  ctx.strokeStyle = '#fb923c';
  ctx.lineWidth = 2;
  ctx.beginPath();
  path.forEach((q, i) => (i === 0 ? ctx.moveTo(toX(q.v), toY(q.p)) : ctx.lineTo(toX(q.v), toY(q.p))));
  ctx.stroke();

  // state point markers
  cycle.points.forEach((pt, i) => {
    const x = toX(pt.x);
    const y = toY(pt.y);
    ctx.fillStyle = i === 2 ? '#f87171' : '#38bdf8';
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '700 11px ui-monospace, monospace';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(pt.label, x + 7, y - 10);
  });

  // live operating point (pulsing) — polytropic interpolation from state 1
  const v = Math.max(props.currentVolumeCc, vMax * 0.02);
  const vRef = cycle.points[0]?.x ?? vMax;
  const pRef = cycle.pressure[0] ?? 100;
  const liveP = pRef * Math.pow(vRef / v, 1.3);
  ctx.strokeStyle = 'rgba(52,211,153,0.7)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(toX(v), toY(liveP), 6 + Math.sin(time / 180) * 1.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#34d399';
  ctx.beginPath();
  ctx.arc(toX(v), toY(liveP), 3, 0, Math.PI * 2);
  ctx.fill();

  // readouts
  ctx.font = '600 10px ui-monospace, monospace';
  ctx.fillStyle = '#94a3b8';
  ctx.textAlign = 'right';
  const lines = [
    `η_th  ${(cycle.thermalEfficiency * 100).toFixed(1)} %`,
    `IMEP  ${cycle.imep.toFixed(0)} kPa`,
    `BMEP  ${cycle.bmep.toFixed(0)} kPa`,
    `W_cyc ${cycle.cycleWorkJ.toFixed(1)} J`,
    `${cycle.kind.toUpperCase()} · ${((cycle.clearanceVolumeCc + cycle.cylinderSweptCc) / cycle.clearanceVolumeCc).toFixed(1)}:1 CR`,
    `Manifold ${props.manifoldKpa.toFixed(0)} kPa @ ${props.rpm.toFixed(0)} rpm`,
  ];
  lines.forEach((s, i) => ctx.fillText(s, w - 16, padT + 4 + i * 15));
}

