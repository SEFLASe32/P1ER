/**
 * 60fps animated engine cutaway: crankshaft, conrod, piston, valves,
 * combustion flash and live force vectors — Part 1 (component + setup).
 */
import { useRef } from 'react';
import { pistonState, strokePhase, type StrokePhase } from '../../physics/kinematics';
import type { CycleResult, CrankGeometry } from '../../types/engineering';
import { useCanvas } from '../canvas/useCanvas';

export interface EngineKinematicsProps {
  readonly geo: CrankGeometry;
  readonly cycle: CycleResult;
  readonly rpm: number;
  readonly cycleDeg: number;          // 0..720 live crank cycle angle
  readonly ignitionOn: boolean;
  readonly throttle: number;
}

export default function EngineKinematicsCanvas(props: EngineKinematicsProps): React.JSX.Element {
  const renderRef = useRef(props);
  renderRef.current = props;

  const canvasRef = useCanvas(
    (ctx, w, h, timeMs) => drawScene(ctx, w, h, timeMs, renderRef.current),
    { animate: true },
  );

  return (
    <div className="overflow-hidden rounded-xl border border-slate-700/60 bg-slate-950">
      <canvas ref={canvasRef} className="block h-[420px] w-full" />
    </div>
  );
}

/* ------------------ Part 2: render loop (mechanism) ------------------------ */

const C = {
  bg: '#020617',
  blockEdge: '#475569',
  piston: '#cbd5e1',
  pistonEdge: '#94a3b8',
  rod: '#f97316',
  crank: '#facc15',
  pin: '#0f172a',
  valveIn: '#22d3ee',
  valveEx: '#f87171',
  vector: '#34d399',
  text: '#94a3b8',
} as const;

function drawScene(
  ctx: CanvasRenderingContext2D,
  w: number, h: number, timeMs: number,
  p: EngineKinematicsProps,
): void {
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, w, h);

  const cx = w * 0.42;
  const crankY = h * 0.78;
  const scale = Math.min((h * 0.52) / (p.geo.rodLength + p.geo.crankRadius), 1.35);
  const mm = (v: number): number => v * scale;

  const cycleDeg = ((p.cycleDeg % 720) + 720) % 720;
  const crankDeg = cycleDeg % 360;
  const phase: StrokePhase = strokePhase(cycleDeg);
  const thetaDeg = crankDeg <= 180 ? crankDeg : 360 - crankDeg;
  const th = (thetaDeg * Math.PI) / 180;
  const ps = pistonState(thetaDeg, p.rpm, p.geo, p.cycle.cylinderSweptCc, p.cycle.clearanceVolumeCc);

  const crankR = mm(p.geo.crankRadius);
  const rodL = mm(p.geo.rodLength);
  const borePx = mm(2 * p.geo.crankRadius);
  const wristY = crankY - (crankR * Math.cos(th) + rodL * Math.sqrt(1 - Math.pow((crankR / rodL) * Math.sin(th), 2)));

  /* ---------------------------- cylinder block ---------------------------- */
  const deckY = crankY - rodL - crankR - 14;
  ctx.fillStyle = 'rgba(30,41,59,0.85)';
  ctx.strokeStyle = C.blockEdge;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.rect(cx - borePx / 2 - 10, deckY - 12, borePx + 20, crankY - deckY + 20);
  ctx.fill();
  ctx.stroke();

  // coolant jackets
  ctx.strokeStyle = 'rgba(34,211,238,0.22)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(cx - borePx / 2 - 19, deckY + 12);
  ctx.lineTo(cx - borePx / 2 - 19, crankY - crankR - 18);
  ctx.moveTo(cx + borePx / 2 + 19, deckY + 12);
  ctx.lineTo(cx + borePx / 2 + 19, crankY - crankR - 18);
  ctx.stroke();

  /* -------------------------------- valves -------------------------------- */
  const liftIn = liftProfile(((cycleDeg + 350) % 720) / 180);
  const liftEx = liftProfile((cycleDeg - 530) / 180);
  drawValve(ctx, cx - borePx / 2 + 6, deckY + 2, liftIn, C.valveIn);
  drawValve(ctx, cx + borePx / 2 - 6, deckY + 2, liftEx, C.valveEx);

  /* --------------------------- combustion flash --------------------------- */
  const chamberTop = deckY + 4;
  const chamberH = Math.max(wristY - chamberTop, 2);
  if (p.ignitionOn && phase === 'Power' && cycleDeg < 560) {
    const burn = Math.max(0, 1 - (cycleDeg - 360) / 90);
    const grad = ctx.createRadialGradient(cx, chamberTop + chamberH * 0.4, 2, cx, chamberTop + chamberH * 0.4, Math.max(chamberH, 20));
    grad.addColorStop(0, `rgba(254,240,138,${0.95 * burn})`);
    grad.addColorStop(0.35, `rgba(251,146,60,${0.75 * burn})`);
    grad.addColorStop(1, 'rgba(239,68,68,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - borePx / 2, chamberTop, borePx, chamberH);
  } else if (p.ignitionOn && phase === 'Intake') {
    ctx.fillStyle = `rgba(34,211,238,${0.06 + 0.09 * p.throttle})`;
    ctx.fillRect(cx - borePx / 2, chamberTop, borePx, chamberH);
  } else if (p.ignitionOn && phase === 'Compression') {
    ctx.fillStyle = `rgba(250,204,21,${0.03 + (0.05 * (cycleDeg - 180)) / 180})`;
    ctx.fillRect(cx - borePx / 2, chamberTop, borePx, chamberH);
  }
  void borePx;

  /* -------------------------------- piston --------------------------------- */
  const pistonH = Math.max(borePx * 0.42, 22);
  const pistonTop = wristY - pistonH * 0.62;
  ctx.fillStyle = C.piston;
  ctx.strokeStyle = C.pistonEdge;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.rect(cx - borePx / 2 + 2, pistonTop, borePx - 4, pistonH);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(15,23,42,0.65)';
  ctx.lineWidth = 1;
  for (let i = 1; i <= 3; i++) {
    const ry = pistonTop + (pistonH / 4) * i;
    ctx.beginPath();
    ctx.moveTo(cx - borePx / 2 + 2, ry);
    ctx.lineTo(cx + borePx / 2 - 2, ry);
    ctx.stroke();
  }
  ctx.fillStyle = C.pin;
  ctx.beginPath();
  ctx.arc(cx, wristY, 4.5, 0, Math.PI * 2);
  ctx.fill();

  /* -------------------------- conrod & crankshaft -------------------------- */
  const crankX = cx + crankR * Math.sin(th);
  const crankCy = crankY - crankR * Math.cos(th);
  const ang = Math.atan2(crankCy - wristY, crankX - cx);

  ctx.save();
  ctx.translate(cx, wristY);
  ctx.rotate(ang);
  const rodLen = Math.hypot(crankX - cx, crankCy - wristY);
  const rodGrad = ctx.createLinearGradient(-4, 0, 4, 0);
  rodGrad.addColorStop(0, '#c2410c');
  rodGrad.addColorStop(0.5, C.rod);
  rodGrad.addColorStop(1, '#c2410c');
  ctx.fillStyle = rodGrad;
  ctx.beginPath();
  ctx.moveTo(-4.5, 0);
  ctx.lineTo(4.5, 0);
  ctx.lineTo(3, rodLen);
  ctx.lineTo(-3, rodLen);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = C.crank;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(cx, crankY);
  ctx.lineTo(crankX, crankCy);
  ctx.stroke();
  ctx.fillStyle = 'rgba(250,204,21,0.85)';
  ctx.beginPath();
  ctx.moveTo(cx, crankY);
  ctx.arc(cx, crankY, crankR * 0.72, ang + Math.PI / 2 + Math.PI, ang + Math.PI / 2 + Math.PI * 2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.arc(cx, crankY, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C.crank;
  ctx.beginPath();
  ctx.arc(crankX, crankCy, 5, 0, Math.PI * 2);
  ctx.fill();

  /* ---------------------------- force vectors ----------------------------- */
  if (p.ignitionOn) {
    const gasLoad = (phase === 'Power' ? 1 : phase === 'Compression' ? 0.45 : 0.08) * (0.35 + 0.65 * p.throttle);
    const inertia = Math.min(Math.abs(ps.acceleration) / 20000, 1);
    drawVector(ctx, cx, pistonTop, 0, -70 * gasLoad, '#f87171', 'GAS');
    drawVector(ctx, cx, pistonTop + pistonH, 0, 60 * inertia, C.vector, 'INERTIA');
  }
  drawOverlays(ctx, w, h, p, cycleDeg, phase, ps.velocity, ps.acceleration, ps.cylinderVolumeCc);
  void timeMs;
}

/* ------------------ Part 3: overlays & force vectors ----------------------- */

function drawOverlays(
  ctx: CanvasRenderingContext2D,
  w: number, h: number,
  p: EngineKinematicsProps,
  cycleDeg: number, phase: StrokePhase,
  vMs: number, aMs2: number, volCc: number,
): void {
  ctx.font = '600 11px ui-monospace, monospace';
  ctx.fillStyle = C.text;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const lines = [
    `CYCLE  ${cycleDeg.toFixed(0).padStart(3, '0')}° / 720°`,
    `STROKE ${phase.toUpperCase()}`,
    `RPM    ${p.rpm.toFixed(0)}`,
    `PISTON V ${Math.abs(vMs).toFixed(1)} m/s`,
    `PISTON A ${Math.abs(aMs2).toFixed(0)} m/s²`,
    `VOL    ${volCc.toFixed(0)} cm³`,
  ];
  lines.forEach((s, i) => ctx.fillText(s, 14, 34 + i * 16));

  // four-stroke phase bar
  const barW = 150;
  const barX = 14;
  const barY = 34 + lines.length * 16 + 8;
  const phaseStart: Record<StrokePhase, number> = { Intake: 0, Compression: 180, Power: 360, Exhaust: 540 };
  const colors: Record<StrokePhase, string> = {
    Intake: 'rgba(34,211,238,0.55)',
    Compression: 'rgba(250,204,21,0.55)',
    Power: 'rgba(251,146,60,0.65)',
    Exhaust: 'rgba(148,163,184,0.45)',
  };
  (Object.keys(phaseStart) as StrokePhase[]).forEach((ph2) => {
    ctx.fillStyle = ph2 === phase ? colors[ph2] : 'rgba(148,163,184,0.12)';
    ctx.fillRect(barX + (phaseStart[ph2] / 720) * barW, barY + 1, (180 / 720) * barW, 8);
  });
  ctx.strokeStyle = 'rgba(148,163,184,0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(barX, barY, barW, 10);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(barX + (cycleDeg / 720) * barW - 1, barY - 2, 2, 14);

  // geometry summary (bottom right)
  const gx = w - 168;
  const gy = h - 64;
  ctx.fillStyle = 'rgba(15,23,42,0.8)';
  ctx.fillRect(gx - 10, gy - 10, 158, 56);
  ctx.strokeStyle = 'rgba(148,163,184,0.3)';
  ctx.strokeRect(gx - 10, gy - 10, 158, 56);
  ctx.fillStyle = C.text;
  ctx.fillText(`ROD RATIO λ = ${p.geo.rodRatio.toFixed(3)}`, gx, gy);
  ctx.fillText(`MEAN Ps ${p.geo.meanPistonSpeed.toFixed(1)} m/s`, gx, gy + 16);
  ctx.fillText(`PEAK Ps ${p.geo.peakPistonSpeed.toFixed(1)} m/s @ ${p.geo.peakSpeedAngleDeg.toFixed(0)}°`, gx, gy + 32);

  if (!p.ignitionOn) {
    ctx.fillStyle = 'rgba(2,6,23,0.55)';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#64748b';
    ctx.font = '700 13px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('IGNITION OFF — CRANK MECHANISM FROZEN', w / 2, h / 2 - 40);
    ctx.textAlign = 'left';
  }
}

function drawVector(
  ctx: CanvasRenderingContext2D,
  x: number, y: number,
  dx: number, dy: number,
  color: string, label: string,
): void {
  if (Math.abs(dy) < 4) return;
  const x2 = x + dx;
  const y2 = y + dy;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  const headLen = 7;
  const a = Math.atan2(dy, dx);
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - headLen * Math.cos(a - 0.4), y2 - headLen * Math.sin(a - 0.4));
  ctx.lineTo(x2 - headLen * Math.cos(a + 0.4), y2 - headLen * Math.sin(a + 0.4));
  ctx.closePath();
  ctx.fill();
  ctx.font = '600 9px ui-monospace, monospace';
  ctx.fillText(label, x2 + 5, y2 - 3);
}

function drawValve(
  ctx: CanvasRenderingContext2D, vx: number, vy0: number, lift: number, color: string,
): void {
  const vy = vy0 + 2 + lift * 11;
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(vx, vy - 34);
  ctx.lineTo(vx, vy);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(vx - 9, vy);
  ctx.lineTo(vx + 9, vy);
  ctx.lineTo(vx, vy + 6);
  ctx.closePath();
  ctx.fill();
}

/** Normalized valve lift over one stroke (x in 0..1 → lift 0..1). */
function liftProfile(x: number): number {
  return x < 0 || x > 1 ? 0 : Math.sin(Math.PI * x);
}

