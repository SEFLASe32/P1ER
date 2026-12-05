/**
 * Animated turbo air path — Part 1: component shell.
 * Intake → compressor → intercooler → manifold with live pressure &
 * temperature visualization, compressor wheel spinning at shaft speed.
 */
import { useRef } from 'react';
import { useCanvas } from '../canvas/useCanvas';
import type { CompressorResult, TurboSpec } from '../../types/engineering';

export interface TurboFlowProps {
  readonly result: CompressorResult;
  readonly turbo: TurboSpec;
  readonly isBoosted: boolean;
  readonly throttle: number;
  readonly rpm: number;
  readonly egtC: number;
}

export default function TurboFlowCanvas(props: TurboFlowProps): React.JSX.Element {
  const ref = useRef(props);
  ref.current = props;

  const canvasRef = useCanvas(
    (ctx, w, h, time) => drawTurbo(ctx, w, h, time, ref.current),
    { animate: true },
  );

  return (
    <div className="overflow-hidden rounded-xl border border-slate-700/60 bg-slate-950">
      <canvas ref={canvasRef} className="block h-[380px] w-full" />
    </div>
  );
}

// drawTurbo renderer in Part 2 (below)

/* --------------------------- Part 2: flow renderer -------------------------- */

function drawTurbo(
  ctx: CanvasRenderingContext2D,
  w: number, h: number, time: number,
  p: TurboFlowProps,
): void {
  ctx.fillStyle = '#020617';
  ctx.fillRect(0, 0, w, h);

  const filter = { x: w * 0.08, y: h * 0.24, r: 22 };
  const compressor = { x: w * 0.3, y: h * 0.4, r: 38 };
  const intercooler = { x: w * 0.56, y: h * 0.26, r: 26 };
  const throttle = { x: w * 0.72, y: h * 0.48, r: 15 };
  const manifold = { x: w * 0.86, y: h * 0.34, r: 22 };
  const turbine = { x: w * 0.3, y: h * 0.76, r: 30 };
  const engine = { x: w * 0.62, y: h * 0.78, r: 32 };

  const flow = (p.rpm / 6000) * (0.4 + 0.6 * p.throttle);
  const t = time / 1000;
  const speedPx = 50 + flow * 150;

  const tempColor = (tC: number): string => {
    const f = Math.min(Math.max((tC - 15) / 180, 0), 1);
    return `rgb(${Math.round(56 + 199 * f)},${Math.round(189 - 100 * f)},${Math.round(248 - 200 * f)})`;
  };

  // ---- ducts with animated flow ----
  const duct = (a: { x: number; y: number }, b: { x: number; y: number }, tempC: number, rate: number): void => {
    ctx.strokeStyle = tempColor(tempC);
    ctx.lineWidth = 8;
    ctx.globalAlpha = 0.3;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 12]);
    ctx.lineDashOffset = -t * rate;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  };

  duct(filter, compressor, p.turbo.ambientTempC, speedPx);
  duct(compressor, intercooler, p.result.compressorOutletC, speedPx);
  duct(intercooler, throttle, p.result.intercoolerOutletC, speedPx);
  duct(throttle, manifold, p.result.intercoolerOutletC, speedPx * (0.3 + 0.7 * p.throttle));
  duct(manifold, engine, p.result.intercoolerOutletC, speedPx);

  // exhaust path
  ctx.strokeStyle = 'rgba(239,68,68,0.85)';
  ctx.lineWidth = 8;
  ctx.globalAlpha = 0.28;
  ctx.beginPath();
  ctx.moveTo(engine.x, engine.y);
  ctx.lineTo(turbine.x, turbine.y);
  ctx.stroke();
  ctx.globalAlpha = 0.9;
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 12]);
  ctx.lineDashOffset = -t * (40 + p.egtC * 0.35);
  ctx.beginPath();
  ctx.moveTo(engine.x, engine.y);
  ctx.lineTo(turbine.x, turbine.y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;

  // shaft
  if (p.isBoosted) {
    ctx.strokeStyle = 'rgba(250,204,21,0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(compressor.x, compressor.y);
    ctx.lineTo(turbine.x, turbine.y);
    ctx.stroke();
  }
  void flow;
  drawNodes(ctx, p, h, { filter, compressor, intercooler, throttle, manifold, turbine, engine }, t, tempColor);
}

/* ------------------- Part 3: nodes, wheels, telemetry ---------------------- */

interface TurboNode { x: number; y: number; r: number }
interface NodeSet {
  readonly filter: TurboNode;
  readonly compressor: TurboNode;
  readonly intercooler: TurboNode;
  readonly throttle: TurboNode;
  readonly manifold: TurboNode;
  readonly turbine: TurboNode;
  readonly engine: TurboNode;
}

function drawNodes(
  ctx: CanvasRenderingContext2D,
  p: TurboFlowProps,
  h: number,
  n: NodeSet,
  t: number,
  tempColor: (tC: number) => string,
): void {
  // spinning wheels
  const spin = p.isBoosted ? t * p.turbo.shaftSpeedKrpm * 1.2 : 0;
  ctx.save();
  ctx.translate(n.compressor.x, n.compressor.y);
  ctx.rotate(spin);
  drawWheelBlades(ctx, n.compressor.r - 4, '#fb923c');
  ctx.restore();
  ctx.save();
  ctx.translate(n.turbine.x, n.turbine.y);
  ctx.rotate(-spin * 0.9);
  drawWheelBlades(ctx, n.turbine.r - 4, '#f87171');
  ctx.restore();

  // housings
  const housing = (node: TurboNode, color: string): void => {
    ctx.fillStyle = 'rgba(15,23,42,0.55)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(node.x, node.y, node.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  };
  housing(n.compressor, '#fb923c');
  housing(n.turbine, '#f87171');
  housing(n.filter, '#64748b');
  housing(n.manifold, '#34d399');

  // throttle plate
  ctx.fillStyle = p.throttle > 0.05 ? '#fbbf24' : '#475569';
  ctx.save();
  ctx.translate(n.throttle.x, n.throttle.y);
  ctx.rotate((0.15 + 1.1 * (1 - p.throttle)) * (Math.PI / 2));
  ctx.fillRect(-12, -2, 24, 4);
  ctx.restore();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(n.throttle.x, n.throttle.y, 15, 0, Math.PI * 2);
  ctx.stroke();

  // intercooler core
  ctx.fillStyle = 'rgba(56,189,248,0.15)';
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(n.intercooler.x - 36, n.intercooler.y - 22, 72, 44, 6);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(56,189,248,0.5)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 5; i++) {
    const y = n.intercooler.y - 16 + i * 8;
    ctx.beginPath();
    ctx.moveTo(n.intercooler.x - 32, y);
    ctx.lineTo(n.intercooler.x + 32, y);
    ctx.stroke();
  }

  // engine block glyph
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  ctx.strokeRect(n.engine.x - 24, n.engine.y - 16, 48, 32);
  for (let i = 0; i < 3; i++) {
    ctx.strokeRect(n.engine.x - 18 + i * 14, n.engine.y - 10, 8, 20);
  }

  // labels
  ctx.font = '700 10px ui-monospace, monospace';
  ctx.textAlign = 'center';
  const label = (node: TurboNode, name: string, value: string, color: string): void => {
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(name, node.x, node.y - node.r - 12);
    ctx.fillStyle = color;
    ctx.fillText(value, node.x, node.y + node.r + 16);
  };
  label(n.filter, 'INTAKE', `${p.turbo.ambientTempC.toFixed(0)}°C · 1.00 bar`, '#94a3b8');
  label(n.compressor, 'COMPRESSOR', `${p.result.pressureRatio.toFixed(2)} PR → ${p.result.compressorOutletC.toFixed(0)}°C`, tempColor(p.result.compressorOutletC));
  label(n.intercooler, 'INTERCOOLER', `Δ−${p.result.intercoolerDropC.toFixed(0)}K → ${p.result.intercoolerOutletC.toFixed(0)}°C`, tempColor(p.result.intercoolerOutletC));
  label(n.throttle, 'THROTTLE', `${(p.throttle * 100).toFixed(0)}% open`, '#fbbf24');
  label(n.manifold, 'MANIFOLD', `${p.result.manifoldPressureKpa.toFixed(0)} kPa · ${p.result.manifoldDensity.toFixed(2)} kg/m³`, '#34d399');
  label(n.turbine, 'TURBINE', p.isBoosted ? `${p.turbo.shaftSpeedKrpm.toFixed(0)} krpm · ${p.result.compressorPowerKw.toFixed(1)} kW` : 'N/A', '#f87171');
  label(n.engine, 'ENGINE', `${p.rpm.toFixed(0)} rpm · EGT ${p.egtC.toFixed(0)}°C`, '#cbd5e1');

  drawSummary(ctx, p, t);

  if (!p.isBoosted) {
    ctx.fillStyle = 'rgba(2,6,23,0.45)';
    ctx.fillRect(0, 0, 10000, 10000);
    ctx.fillStyle = '#64748b';
    ctx.font = '700 13px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('NATURALLY ASPIRATED — TURBO AIR PATH IDLE', n.compressor.x + 220, h / 2);
  }
}

function drawSummary(ctx: CanvasRenderingContext2D, p: TurboFlowProps, t: number): void {
  ctx.font = '600 10px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(15,23,42,0.9)';
  ctx.fillRect(14, 14, 216, 84);
  ctx.strokeStyle = 'rgba(148,163,184,0.35)';
  ctx.strokeRect(14, 14, 216, 84);
  const rows: readonly [string, string, string][] = [
    ['MAF', `${p.result.mafGps.toFixed(0)} g/s`, `(${p.result.airflowCfm.toFixed(0)} cfm)`],
    ['P2/T2', `${p.result.manifoldPressureKpa.toFixed(0)} kPa`, `${p.result.intercoolerOutletC.toFixed(0)} °C`],
    ['η_c', `${(p.turbo.compressorEfficiency * 100).toFixed(0)} %`, `T2s ${p.result.isentropicOutletC.toFixed(0)}°C`],
    ['Pwr_c', `${p.result.compressorPowerKw.toFixed(2)} kW`, `T1 ${p.turbo.ambientTempC.toFixed(0)}°C`],
  ];
  rows.forEach(([k, v, extra], i) => {
    const y = 30 + i * 17;
    ctx.fillStyle = '#64748b';
    ctx.fillText(k, 24, y);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(v, 76, y);
    ctx.fillStyle = '#64748b';
    ctx.fillText(extra, 148, y);
  });
  void t;
}

function drawWheelBlades(ctx: CanvasRenderingContext2D, r: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(Math.cos(a + 0.5) * r * 0.5, Math.sin(a + 0.5) * r * 0.5, Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2);
  ctx.stroke();
}


