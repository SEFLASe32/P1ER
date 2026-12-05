/**
 * Dyno & drivetrain chart — Part 1: component shell.
 * Torque/HP curves + per-gear wheel thrust vs speed + 0-100 trace.
 */
import { useRef } from 'react';
import { useCanvas, drawFrame } from '../canvas/useCanvas';
import type { AccelerationResult, DrivetrainSpec, DynoCurve } from '../../types/engineering';
import { speedForRpm as speedForRpmFn } from '../../physics/drivetrain';

export interface DynoChartProps {
  readonly dyno: DynoCurve;
  readonly drivetrain: DrivetrainSpec;
  readonly redlineRpm: number;
  readonly accel: AccelerationResult;
  readonly liveRpm: number;
  readonly liveGear: number;
  readonly liveSpeedKmh: number;
  readonly gearSpeedsKmh?: readonly number[];
}
void speedForRpmFn;

export default function DynoAndGearChart(props: DynoChartProps): React.JSX.Element {
  const ref = useRef(props);
  ref.current = props;

  const canvasRef = useCanvas(
    (ctx, w, h, time) => drawDyno(ctx, w, h, time, ref.current),
    { animate: true },
  );

  return (
    <div className="overflow-hidden rounded-xl border border-slate-700/60 bg-slate-950">
      <canvas ref={canvasRef} className="block h-[400px] w-full" />
    </div>
  );
}

// drawDyno renderer in Part 2 (below)

/* -------------------------- Part 2: chart renderer -------------------------- */

function drawDyno(
  ctx: CanvasRenderingContext2D,
  w: number, h: number, time: number,
  p: DynoChartProps,
): void {
  drawFrame(ctx, w, h, 'DYNO CURVES · WHEEL THRUST · SPEED vs RPM');
  const padL = 58, padR = 58, padT = 34, padB = 44;
  const pw = w - padL - padR;
  const ph = h - padT - padB;

  const { dyno, drivetrain } = p;
  const rpmMin = 600;
  const rpmMax = Math.max(p.redlineRpm, dyno.peakPowerRpm + 200);
  const yMaxTorque = Math.max(...dyno.torqueNm) * 1.15;
  const yMaxPowerKw = Math.max(...dyno.powerKw) * 1.15;
  const maxGear = Math.max(...drivetrain.gearRatios);
  const yMaxThrust =
    ((Math.max(...dyno.torqueNm) * maxGear * drivetrain.finalDrive * drivetrain.drivetrainEfficiency) /
      drivetrain.tireRadius) * 1.1;

  const toX = (rpm: number): number => padL + ((rpm - rpmMin) / (rpmMax - rpmMin)) * pw;
  const torqueAt = (r: number): number =>
    dyno.torqueNm[Math.max(0, Math.min(dyno.torqueNm.length - 1, Math.round((r - 600) / 100)))] ?? 0;

  // ---- grid ----
  ctx.font = '9px ui-monospace, monospace';
  ctx.strokeStyle = 'rgba(148,163,184,0.1)';
  ctx.fillStyle = 'rgba(148,163,184,0.55)';
  for (let i = 0; i <= 6; i++) {
    const x = padL + (pw / 6) * i;
    ctx.beginPath();
    ctx.moveTo(x, padT);
    ctx.lineTo(x, padT + ph);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillText(`${(rpmMin + ((rpmMax - rpmMin) / 6) * (i / 1000)).toFixed(1)}k`, x, h - padB + 14);
  }
  ctx.textAlign = 'right';
  for (let i = 0; i <= 5; i++) {
    const y = padT + ph - (ph / 5) * i;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(padL + pw, y);
    ctx.stroke();
    ctx.fillText(`${((yMaxTorque / 5) * i).toFixed(0)}`, padL - 6, y + 3);
  }
  ctx.textAlign = 'center';
  ctx.fillText('Engine Speed (rpm)', padL + pw / 2, h - padB + 30);
  ctx.save();
  ctx.translate(13, padT + ph / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('Torque (N·m) / Thrust (N)', 0, 0);
  ctx.restore();

  // ---- per-gear wheel thrust curves ----
  ctx.lineWidth = 1;
  drivetrain.gearRatios.forEach((gr, gi) => {
    const totalRatio = gr * drivetrain.finalDrive;
    ctx.strokeStyle = `rgba(167,139,250,${0.8 - gi * 0.09})`;
    ctx.beginPath();
    let started = false;
    for (let r = 1000; r <= p.redlineRpm; r += 100) {
      const thrust = (torqueAt(r) * totalRatio * drivetrain.drivetrainEfficiency) / drivetrain.tireRadius;
      const x = toX(r);
      const y = padT + ph - (thrust / yMaxThrust) * ph;
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    }
    ctx.stroke();
  });

  // ---- torque & power curves ----
  const strokeCurve = (values: readonly number[], yMax: number, color: string): void => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    dyno.rpm.forEach((r, i) => {
      const x = toX(r);
      const y = padT + ph - ((values[i] ?? 0) / yMax) * ph;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
  };
  strokeCurve(dyno.torqueNm, yMaxTorque, '#fb923c');
  strokeCurve(dyno.powerKw, yMaxPowerKw, '#38bdf8');
  void yMaxPowerKw;
  void time;

  drawMarkers(ctx, p, toX, padT, ph, yMaxTorque, yMaxPowerKw, w);
  drawLegend(ctx, w, padR, padT, dyno, drivetrain);
  drawPerfStrip(ctx, p, padL, padT + ph);
}

function drawMarkers(
  ctx: CanvasRenderingContext2D,
  p: DynoChartProps,
  toX: (rpm: number) => number,
  padT: number, ph: number,
  yMaxTorque: number, yMaxPowerKw: number,
  w: number,
): void {
  const marker = (rpmVal: number, val: number, yMax: number, color: string, label: string): void => {
    const x = toX(rpmVal);
    const y = padT + ph - (val / yMax) * ph;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, padT + ph);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '700 9px ui-monospace, monospace';
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.fillText(label, x, y - 10);
  };
  marker(p.dyno.peakTorqueRpm, p.dyno.peakTorqueNm, yMaxTorque, '#fb923c', 'PEAK TQ');
  marker(p.dyno.peakPowerRpm, p.dyno.peakPowerKw, yMaxPowerKw, '#38bdf8', 'PEAK PWR');

  const rlX = toX(p.redlineRpm);
  ctx.strokeStyle = 'rgba(248,113,113,0.7)';
  ctx.setLineDash([5, 4]);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(rlX, padT);
  ctx.lineTo(rlX, padT + ph);
  ctx.stroke();
  ctx.setLineDash([]);

  // live operating marker
  if (p.liveRpm >= 600 && p.liveRpm <= Math.max(p.redlineRpm, p.dyno.peakPowerRpm + 200)) {
    const idx = Math.max(0, Math.min(p.dyno.torqueNm.length - 1, Math.round((p.liveRpm - 600) / 100)));
    const tq = p.dyno.torqueNm[idx] ?? 0;
    const x = toX(p.liveRpm);
    const y = padT + ph - (tq / yMaxTorque) * ph;
    ctx.fillStyle = '#34d399';
    ctx.beginPath();
    ctx.arc(x, y, 5 + Math.sin(Date.now() / 150) * 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(52,211,153,0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, padT);
    ctx.lineTo(x, padT + ph);
    ctx.stroke();
    ctx.font = '700 10px ui-monospace, monospace';
    ctx.fillStyle = '#34d399';
    ctx.textAlign = x > w - 140 ? 'right' : 'left';
    ctx.fillText(`G${p.liveGear} · ${p.liveSpeedKmh.toFixed(0)} km/h`, x + (x > w - 140 ? -8 : 8), padT + 8);
  }
}

function drawLegend(
  ctx: CanvasRenderingContext2D, w: number, padR: number, padT: number,
  dyno: DynoCurve, drivetrain: DrivetrainSpec,
): void {
  ctx.font = '700 9px ui-monospace, monospace';
  ctx.textAlign = 'right';
  const legend: readonly [string, string][] = [
    [`TORQUE ${dyno.peakTorqueNm.toFixed(0)} N·m @ ${dyno.peakTorqueRpm}`, '#fb923c'],
    [`POWER ${dyno.peakPowerHp.toFixed(0)} hp @ ${dyno.peakPowerRpm}`, '#38bdf8'],
    [`WHEEL THRUST (1..${drivetrain.gearRatios.length})`, '#a78bfa'],
  ];
  legend.forEach(([label, color], i) => {
    const y = padT + 8 + i * 13;
    ctx.fillStyle = color;
    ctx.fillRect(w - padR - 170, y, 8, 8);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(label, w - padR - 6, y + 1);
  });
}

function drawPerfStrip(
  ctx: CanvasRenderingContext2D, p: DynoChartProps, padL: number, bottomY: number,
): void {
  const fmt = (t: number): string => (Number.isFinite(t) ? `${t.toFixed(2)} s` : '—');
  ctx.font = '600 10px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(15,23,42,0.85)';
  ctx.fillRect(padL, bottomY - 58, 224, 52);
  ctx.strokeStyle = 'rgba(148,163,184,0.3)';
  ctx.strokeRect(padL, bottomY - 58, 224, 52);
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(`0–100: ${fmt(p.accel.zeroTo100)}`, padL + 8, bottomY - 50);
  ctx.fillText(`0–200: ${fmt(p.accel.zeroTo200)}`, padL + 8, bottomY - 36);
  ctx.fillText(`¼ MI : ${fmt(p.accel.quarterMile)}`, padL + 8, bottomY - 22);
  ctx.fillText(`VMAX : ${p.accel.topSpeedKmh.toFixed(0)} km/h`, padL + 116, bottomY - 50);
  ctx.fillText(`FMAX : ${p.accel.maxThrustN.toFixed(0)} N`, padL + 116, bottomY - 36);
}


