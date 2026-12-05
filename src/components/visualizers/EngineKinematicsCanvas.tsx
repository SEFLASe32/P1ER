/**
 * Engine cutaway — CAD cross-section, 60fps, viewport-fitted.
 *
 * ── COORDINATE SYSTEM ────────────────────────────────────────────────────────
 * All lengths derive from a single mm-space stack, auto-fitted so the whole
 * assembly (valve-spring tips → sump) always lands inside 12%..88% of height:
 *
 *   headStackMm  = 0.50·bore + 34 + 46      (deck→spring-tip: piston clearance,
 *                                            piston body, spring pack)
 *   totalHeightMm= headStackMm + conrodMm + strokeMm + counterweightRadiusMm
 *   pxPerMm      = (H · 0.76) / totalHeightMm
 *   crankCenterY = H · 0.76     cx = W · 0.5
 *
 * ── KINEMATICS (exact, radians, one origin) ──────────────────────────────────
 *   safeRatio = min(0.85, rMm / max(1, conrodMm))     → NaN impossible
 *   pinX = cx + rPx·sin(θ),  pinY = crankCenterY − rPx·cos(θ)      (θ=0 → TDC)
 *   sinPhi = safeRatio·sin(θ),  cosPhi = √(1 − sinPhi²)
 *   wristX = cx,  wristY = pinY − conrodPx·cosPhi
 *
 * ── LAYER ORDER (back → front) ───────────────────────────────────────────────
 *   1 housing · 2 chamber gas · 3 crankshaft · 4 connecting rod
 *   5 piston+rings · 6 valves+springs+plug · 7 flow FX · 8 HUD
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
      <canvas ref={canvasRef} className="block h-[460px] w-full" />
    </div>
  );
}

/* ==================== Part 2: auto-fitted frame solver ====================== */

interface Frame {
  readonly cx: number;
  readonly crankCenterY: number;
  readonly rPx: number;
  readonly conrodPx: number;
  readonly borePx: number;
  readonly pxPerMm: number;
  readonly deckY: number;
  readonly headTop: number;
  readonly springTop: number;
  readonly pistonCrownH: number;
  readonly wristX: number;
  readonly wristY: number;
  readonly pinX: number;
  readonly pinY: number;
  readonly pistonTop: number;
  readonly crankAngleDeg: number;
  readonly theta: number;
}

/**
 * Single source of truth for every pixel coordinate.
 * Guarantees: no NaN, no clipping, head always above deck, chamber always > 0.
 */
function solveFrame(w: number, h: number, p: EngineKinematicsProps, crankAngleDeg: number): Frame {
  const { geo } = p;

  /* ---------- mm-space inputs, sanitised ---------- */
  const strokeMm = Math.max(1, Number.isFinite(geo.crankRadius) ? geo.crankRadius * 2 : 80);
  const conrodMm = Math.max(1, Number.isFinite(geo.rodLength) ? geo.rodLength : 140);
  const rMm = strokeMm * 0.5;
  // bore recovery: CrankGeometry carries bore/stroke ratio, not the bore itself
  const boreMm = Math.max(40, geo.boreStrokeRatio * strokeMm);

  /* ---------- clamped rod ratio → sqrt() can never see a negative ---------- */
  const safeRatio = Math.min(0.85, rMm / Math.max(1, conrodMm));
  // effective crank throw: honours the clamp so the rod stays EXACTLY rigid
  // even for degenerate r/L > 0.85 geometry
  const rEffMm = safeRatio * conrodMm;

  /* ---------- derive px/mm so the whole stack fits 12%..88% of height ----------
   * above crank centre : 80mm head + 0.51·bore (clearance+crown) + conrod + rEff
   * below crank centre : 1.24·rEff (counterweight sweep)                       */
  const aboveMm = 80 + 0.51 * boreMm + conrodMm + rEffMm;
  const belowMm = 1.24 * rEffMm;
  const pxPerMm = Math.max(
    0.02,
    Math.min(
      (h * 0.62) / Math.max(aboveMm, 1),      // top edge ≈ 14% height (2% margin)
      (h * 0.11) / Math.max(belowMm, 1),      // sump edge ≈ 87% height (1% margin)
      (w * 0.34) / Math.max(boreMm * 1.5, 1), // keep the bore inside the width
    ),
  );

  const cx = w * 0.5;
  const crankCenterY = h * 0.76;

  const rPx = rEffMm * pxPerMm;
  const conrodPx = conrodMm * pxPerMm;
  const borePx = boreMm * 1.5 * pxPerMm;            // drawn oversquare for legibility

  /* ---------- exact slider-crank, radians ---------- */
  const theta = (crankAngleDeg * Math.PI) / 180;
  const pinX = cx + rPx * Math.sin(theta);
  const pinY = crankCenterY - rPx * Math.cos(theta);
  const sinPhi = safeRatio * Math.sin(theta);
  const cosPhi = Math.sqrt(Math.max(0, 1 - sinPhi * sinPhi)); // never NaN
  const wristX = cx;
  const wristY = pinY - conrodPx * cosPhi;

  /* ---------- head sits above the HIGHEST piston position (TDC) ---------- */
  const pistonCrownH = 0.5 * boreMm * pxPerMm;
  const tdcWristY = crankCenterY - rPx - conrodPx;
  const tdcCrownY = tdcWristY - pistonCrownH * 0.66;
  const deckY = tdcCrownY - 0.18 * boreMm * pxPerMm;            // crown-to-deck clearance
  const headTop = deckY - 80 * pxPerMm;
  const springTop = headTop + 6;
  const pistonTop = wristY - pistonCrownH * 0.66;

  return {
    cx, crankCenterY, rPx, conrodPx, borePx, pxPerMm,
    deckY, headTop, springTop, pistonCrownH,
    wristX, wristY, pinX, pinY, pistonTop,
    crankAngleDeg, theta,
  };
}


/** Safe valve lift helper — 0..1, no overflow for any ratio. */
function valveLift(angleDeg: number, openStart: number): number {
  const a = ((angleDeg % 720) + 720) % 720;
  let d = a - openStart;
  if (d < 0) d += 720;
  return d <= 180 ? Math.sin((d / 180) * Math.PI) : 0;
}

/* ==================== Part 3: scene orchestrator =========================== */

interface SceneCtx {
  readonly ctx: CanvasRenderingContext2D;
  readonly w: number;
  readonly h: number;
  readonly f: Frame;
  readonly p: EngineKinematicsProps;
  readonly cycleDeg: number;
  readonly phase: StrokePhase;
  readonly ps: ReturnType<typeof pistonState>;
  readonly timeMs: number;
}

function drawScene(
  ctx: CanvasRenderingContext2D,
  w: number, h: number, timeMs: number,
  p: EngineKinematicsProps,
): void {
  ctx.fillStyle = '#020617';
  ctx.fillRect(0, 0, w, h);
  const vig = ctx.createRadialGradient(w * 0.5, h * 0.55, 40, w * 0.5, h * 0.55, Math.max(w, h) * 0.72);
  vig.addColorStop(0, 'rgba(30,41,59,0.38)');
  vig.addColorStop(1, 'rgba(2,6,23,0)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  const cycleDeg = ((p.cycleDeg % 720) + 720) % 720;
  const phase: StrokePhase = strokePhase(cycleDeg);
  // pistonState folds the angle internally; feed it the 0..360 crank angle
  const crankDeg = cycleDeg % 360;
  const thetaDeg = crankDeg <= 180 ? crankDeg : 360 - crankDeg;
  const ps = pistonState(thetaDeg, p.rpm, p.geo, p.cycle.cylinderSweptCc, p.cycle.clearanceVolumeCc);
  const f = solveFrame(w, h, p, cycleDeg);

  const s: SceneCtx = { ctx, w, h, f, p, cycleDeg, phase, ps, timeMs };

  /* ---- strict back-to-front layer order ---- */
  layerHousing(s);        // 1 block, jackets, ports, sump
  layerChamberGas(s);     // 2 combustion gas fill
  layerCrankshaft(s);     // 3 counterweight + journals
  layerConnectingRod(s);  // 4 I-beam rod  (NEVER occluded)
  layerPiston(s);         // 5 piston, rings, wrist pin
  layerValvetrain(s);     // 6 poppet valves, springs, spark plug
  layerFlowFx(s);         // 7 intake / exhaust / spark particles
  if (p.ignitionOn) layerForceVectors(s);
  layerHud(s);            // 8 telemetry overlays
}

/* =============== Layer 1: housing (block · head · sump) ==================== */

/** CAD section hatching, clipped to a path. */
function hatch(ctx: CanvasRenderingContext2D, path: Path2D, spacing: number): void {
  ctx.save();
  ctx.clip(path);
  ctx.strokeStyle = 'rgba(148,163,184,0.26)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let d = -1400; d < 1400; d += Math.max(spacing, 3)) {
    ctx.moveTo(d - 400, -400);
    ctx.lineTo(d + 400, 1600);
  }
  ctx.stroke();
  ctx.restore();
}

function layerHousing(s: SceneCtx): void {
  const { ctx, f } = s;
  const { cx, crankCenterY, rPx, borePx, deckY, headTop } = f;

  const linerOuter = borePx / 2 + 8;
  const jacketOuter = borePx / 2 + 20;
  const linerBot = crankCenterY - rPx - 6;
  const halfBlock = jacketOuter + 10;

  /* ---------- crankcase sump ---------- */
  const sumpTop = crankCenterY - rPx - 10;
  const sumpBot = crankCenterY + rPx * 1.24;
  const sump = new Path2D();
  sump.moveTo(cx - halfBlock, sumpTop);
  sump.lineTo(cx - halfBlock, crankCenterY + 6);
  sump.quadraticCurveTo(cx - halfBlock, sumpBot, cx - 16, sumpBot);
  sump.lineTo(cx + 16, sumpBot);
  sump.quadraticCurveTo(cx + halfBlock, sumpBot, cx + halfBlock, crankCenterY + 6);
  sump.lineTo(cx + halfBlock, sumpTop);
  sump.closePath();
  const castGrad = ctx.createLinearGradient(cx - halfBlock, 0, cx + halfBlock, 0);
  castGrad.addColorStop(0, '#1b2532');
  castGrad.addColorStop(0.45, '#2b3d52');
  castGrad.addColorStop(1, '#1b2532');
  ctx.fillStyle = castGrad;
  ctx.fill(sump);
  hatch(ctx, sump, 8);
  ctx.strokeStyle = '#3f5674';
  ctx.lineWidth = 2;
  ctx.stroke(sump);

  /* ---------- crank cavity carved out of the sump ---------- */
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(cx, crankCenterY, rPx * 1.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(125,211,252,0.16)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, crankCenterY, rPx * 1.14, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(180,83,9,0.32)';
  ctx.beginPath();
  ctx.ellipse(cx, sumpBot - 7, halfBlock * 0.72, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  /* ---------- water jackets ---------- */
  const coolant = ctx.createLinearGradient(0, deckY, 0, linerBot);
  coolant.addColorStop(0, 'rgba(14,116,144,0.75)');
  coolant.addColorStop(1, 'rgba(8,145,178,0.4)');
  for (const side of [-1, 1] as const) {
    const jx = side === -1 ? cx - jacketOuter : cx + linerOuter;
    ctx.fillStyle = coolant;
    ctx.fillRect(jx, deckY - 2, jacketOuter - linerOuter, Math.max(linerBot - deckY + 4, 4));
    ctx.strokeStyle = 'rgba(103,232,249,0.4)';
    ctx.lineWidth = 1.2;
    const span = Math.max(linerBot - deckY - 12, 30);
    for (let i = 0; i < 4; i++) {
      const yy = deckY + 6 + ((i * (span / 4) + (s.timeMs / 24) % span) % span);
      ctx.beginPath();
      ctx.moveTo(side === -1 ? cx - jacketOuter + 1 : cx + linerOuter + 1, yy);
      ctx.lineTo(side === -1 ? cx - linerOuter - 1 : cx + jacketOuter - 1, yy + 5);
      ctx.stroke();
    }
  }

  /* ---------- cylinder head casting ---------- */
  const head = new Path2D();
  head.rect(cx - jacketOuter - 8, headTop, 2 * (jacketOuter + 8), deckY - headTop);
  const headGrad = ctx.createLinearGradient(0, headTop, 0, deckY);
  headGrad.addColorStop(0, '#22303f');
  headGrad.addColorStop(1, '#2c3d52');
  ctx.fillStyle = headGrad;
  ctx.fill(head);
  hatch(ctx, head, 9);
  ctx.strokeStyle = '#48607f';
  ctx.lineWidth = 2;
  ctx.stroke(head);

  /* ---------- intake (left) & exhaust (right) ports ---------- */
  const portY = headTop + (deckY - headTop) * 0.42;
  ctx.lineCap = 'round';
  for (const side of [-1, 1] as const) {
    const portGrad = ctx.createLinearGradient(
      cx + side * (jacketOuter + 30), portY,
      cx + side * borePx * 0.24, deckY - 4,
    );
    portGrad.addColorStop(0, side === -1 ? 'rgba(8,51,68,0.95)' : 'rgba(69,10,10,0.95)');
    portGrad.addColorStop(1, 'rgba(2,6,23,0.98)');
    ctx.strokeStyle = portGrad;
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.moveTo(cx + side * (jacketOuter + 30), portY);
    ctx.quadraticCurveTo(cx + side * borePx * 0.44, portY + 6, cx + side * borePx * 0.24, deckY - 5);
    ctx.stroke();
    // port wall outline
    ctx.strokeStyle = side === -1 ? 'rgba(34,211,238,0.32)' : 'rgba(248,113,113,0.32)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx + side * (jacketOuter + 30), portY - 7);
    ctx.quadraticCurveTo(cx + side * borePx * 0.44, portY - 1, cx + side * borePx * 0.24, deckY - 12);
    ctx.moveTo(cx + side * (jacketOuter + 30), portY + 7);
    ctx.quadraticCurveTo(cx + side * borePx * 0.44, portY + 13, cx + side * borePx * 0.24, deckY + 1);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';

  /* ---------- cylinder liner walls (cut metal) ---------- */
  const wallGrad = ctx.createLinearGradient(cx - linerOuter, 0, cx + linerOuter, 0);
  wallGrad.addColorStop(0, '#2b3c50');
  wallGrad.addColorStop(0.5, '#41587a');
  wallGrad.addColorStop(1, '#2b3c50');
  for (const side of [-1, 1] as const) {
    const wall = new Path2D();
    wall.rect(
      side === -1 ? cx - linerOuter : cx + borePx / 2,
      deckY,
      linerOuter - borePx / 2,
      Math.max(linerBot - deckY, 8),
    );
    ctx.fillStyle = wallGrad;
    ctx.fill(wall);
    hatch(ctx, wall, 7);
    ctx.strokeStyle = '#5f7ba0';
    ctx.lineWidth = 1.4;
    ctx.stroke(wall);
  }

  /* ---------- honing pattern on the bore face ---------- */
  ctx.strokeStyle = 'rgba(148,163,184,0.2)';
  ctx.lineWidth = 1;
  for (let y = deckY + 6; y < linerBot; y += 10) {
    ctx.beginPath();
    ctx.moveTo(cx - borePx / 2 + 1, y);
    ctx.lineTo(cx - borePx / 2 + 4, y + 7);
    ctx.moveTo(cx + borePx / 2 - 4, y);
    ctx.lineTo(cx + borePx / 2 - 1, y + 7);
    ctx.stroke();
  }

  /* ---------- head gasket seam ---------- */
  ctx.strokeStyle = 'rgba(226,232,240,0.34)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 3]);
  ctx.beginPath();
  ctx.moveTo(cx - jacketOuter - 8, deckY);
  ctx.lineTo(cx + jacketOuter + 8, deckY);
  ctx.stroke();
  ctx.setLineDash([]);
}

/* ==================== Layer 2: combustion chamber gas ====================== */

function layerChamberGas(s: SceneCtx): void {
  const { ctx, f, p, cycleDeg, phase } = s;
  if (!p.ignitionOn) return;

  const top = f.deckY;
  const bottom = Math.max(f.pistonTop, top + 3);
  const height = bottom - top;
  if (height < 1) return;

  const x0 = f.cx - f.borePx / 2 + 2;
  const wd = Math.max(f.borePx - 4, 2);

  if (phase === 'Intake') {
    const g = ctx.createLinearGradient(0, top, 0, bottom);
    g.addColorStop(0, `rgba(6,182,212,${0.10 + 0.16 * p.throttle})`);
    g.addColorStop(1, `rgba(6,182,212,${0.04 + 0.08 * p.throttle})`);
    ctx.fillStyle = g;
    ctx.fillRect(x0, top, wd, height);
  } else if (phase === 'Compression') {
    // cyan → amber as the charge is squeezed
    const k = Math.min(1, Math.max(0, (cycleDeg - 180) / 180));
    const r = Math.round(6 + (245 - 6) * k);
    const g2 = Math.round(182 + (158 - 182) * k);
    const b = Math.round(212 + (11 - 212) * k);
    ctx.fillStyle = `rgba(${r},${g2},${b},${0.09 + 0.24 * k})`;
    ctx.fillRect(x0, top, wd, height);
  } else if (phase === 'Power') {
    // bright white-yellow plasma → deep orange-red as it expands & cools
    const burn = Math.max(0, 1 - (cycleDeg - 360) / 170);
    const rad = Math.max(height, 26);
    const g = ctx.createRadialGradient(f.cx, top + height * 0.28, 2, f.cx, top + height * 0.28, rad);
    g.addColorStop(0, `rgba(255,251,235,${0.95 * burn})`);
    g.addColorStop(0.28, `rgba(253,224,71,${0.85 * burn})`);
    g.addColorStop(0.62, `rgba(249,115,22,${0.6 * burn})`);
    g.addColorStop(1, `rgba(127,29,29,${0.28 * burn})`);
    ctx.fillStyle = g;
    ctx.fillRect(x0, top, wd, height);
  } else {
    // exhaust — grey-orange residual haze
    ctx.fillStyle = `rgba(154,112,92,${0.10 + 0.13 * Math.max(0, 1 - (cycleDeg - 540) / 180)})`;
    ctx.fillRect(x0, top, wd, height);
  }
}

/* ===================== Layer 3: crankshaft & counterweight ================= */

function layerCrankshaft(s: SceneCtx): void {
  const { ctx, f } = s;
  const { cx, crankCenterY, rPx, pinX, pinY, theta } = f;

  // counterweight sector points diametrically opposite the crank pin
  const cwR = rPx * 1.16;
  const cwDir = -Math.PI / 2 - theta + Math.PI; // opposite of pin direction
  ctx.beginPath();
  ctx.moveTo(cx, crankCenterY);
  ctx.arc(cx, crankCenterY, cwR, cwDir - Math.PI / 2.6, cwDir + Math.PI / 2.6);
  ctx.closePath();
  const cw = ctx.createRadialGradient(cx, crankCenterY, 2, cx, crankCenterY, cwR);
  cw.addColorStop(0, '#a16207');
  cw.addColorStop(0.7, '#854d0e');
  cw.addColorStop(1, '#4a2d08');
  ctx.fillStyle = cw;
  ctx.fill();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // machined lightening holes
  ctx.fillStyle = 'rgba(2,6,23,0.5)';
  for (const off of [-0.36, 0.36]) {
    ctx.beginPath();
    ctx.arc(
      cx + Math.cos(cwDir + off) * cwR * 0.62,
      crankCenterY + Math.sin(cwDir + off) * cwR * 0.62,
      rPx * 0.13, 0, Math.PI * 2,
    );
    ctx.fill();
  }

  // crank web: main journal → crank pin
  const web = ctx.createLinearGradient(cx, crankCenterY, pinX, pinY);
  web.addColorStop(0, '#a16207');
  web.addColorStop(0.5, '#facc15');
  web.addColorStop(1, '#eab308');
  ctx.strokeStyle = web;
  ctx.lineWidth = Math.max(rPx * 0.24, 8);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, crankCenterY);
  ctx.lineTo(pinX, pinY);
  ctx.stroke();
  ctx.lineCap = 'butt';

  // main bearing journal
  const mainR = Math.max(rPx * 0.24, 8);
  const main = ctx.createRadialGradient(cx - 2, crankCenterY - 2, 1, cx, crankCenterY, mainR);
  main.addColorStop(0, '#fef9c3');
  main.addColorStop(1, '#a16207');
  ctx.fillStyle = main;
  ctx.beginPath();
  ctx.arc(cx, crankCenterY, mainR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#713f12';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = '#422006';
  ctx.beginPath();
  ctx.arc(cx, crankCenterY, mainR * 0.34, 0, Math.PI * 2);
  ctx.fill();

  // crankpin journal
  const pinR = Math.max(rPx * 0.17, 5);
  const pinG = ctx.createRadialGradient(pinX - 1.5, pinY - 1.5, 1, pinX, pinY, pinR);
  pinG.addColorStop(0, '#fefce8');
  pinG.addColorStop(1, '#ca8a04');
  ctx.fillStyle = pinG;
  ctx.beginPath();
  ctx.arc(pinX, pinY, pinR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#854d0e';
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

/* ======================= Layer 4: connecting rod ========================== */

/**
 * Forged-steel I-beam rod. Local frame is rotated so +x runs wrist → pin,
 * guaranteeing the rod can never detach at any crank angle.
 */
function layerConnectingRod(s: SceneCtx): void {
  const { ctx, f } = s;
  const { wristX, wristY, pinX, pinY, rPx } = f;

  const dx = pinX - wristX;
  const dy = pinY - wristY;
  const len = Math.hypot(dx, dy);
  if (!Number.isFinite(len) || len < 4) return;
  const ang = Math.atan2(dy, dx);

  const smallR = Math.max(rPx * 0.26, 6.5);
  const bigR = Math.max(rPx * 0.42, 10);
  const halfW = Math.max(rPx * 0.13, 3.4);

  ctx.save();
  ctx.translate(wristX, wristY);
  ctx.rotate(ang);

  /* ---- I-beam shank: outer flange ---- */
  const shank = ctx.createLinearGradient(0, -halfW, 0, halfW);
  shank.addColorStop(0, '#475569');
  shank.addColorStop(0.18, '#94a3b8');
  shank.addColorStop(0.5, '#cbd5e1');
  shank.addColorStop(0.82, '#64748b');
  shank.addColorStop(1, '#334155');
  ctx.fillStyle = shank;
  ctx.beginPath();
  ctx.moveTo(smallR * 0.7, -halfW * 0.82);
  ctx.lineTo(len - bigR * 0.7, -halfW * 1.28);
  ctx.lineTo(len - bigR * 0.7, halfW * 1.28);
  ctx.lineTo(smallR * 0.7, halfW * 0.82);
  ctx.closePath();
  ctx.fill();

  /* ---- recessed web (darker channel down the middle) ---- */
  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.moveTo(smallR * 0.9, -halfW * 0.3);
  ctx.lineTo(len - bigR * 0.8, -halfW * 0.46);
  ctx.lineTo(len - bigR * 0.8, halfW * 0.46);
  ctx.lineTo(smallR * 0.9, halfW * 0.3);
  ctx.closePath();
  ctx.fill();

  /* ---- orange stress-highlight edges ---- */
  ctx.strokeStyle = '#f97316';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(smallR * 0.7, -halfW * 0.82);
  ctx.lineTo(len - bigR * 0.7, -halfW * 1.28);
  ctx.moveTo(smallR * 0.7, halfW * 0.82);
  ctx.lineTo(len - bigR * 0.7, halfW * 1.28);
  ctx.stroke();

  /* ---- small-end eye (wrist pin) ---- */
  const eyeG = ctx.createRadialGradient(-smallR * 0.25, -smallR * 0.25, 1, 0, 0, smallR);
  eyeG.addColorStop(0, '#e2e8f0');
  eyeG.addColorStop(0.65, '#94a3b8');
  eyeG.addColorStop(1, '#475569');
  ctx.fillStyle = eyeG;
  ctx.beginPath();
  ctx.arc(0, 0, smallR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  /* ---- big-end bearing cap (crank pin) ---- */
  ctx.save();
  ctx.translate(len, 0);
  const capG = ctx.createRadialGradient(-bigR * 0.28, -bigR * 0.28, 1, 0, 0, bigR);
  capG.addColorStop(0, '#f1f5f9');
  capG.addColorStop(0.6, '#94a3b8');
  capG.addColorStop(1, '#475569');
  ctx.fillStyle = capG;
  ctx.beginPath();
  ctx.arc(0, 0, bigR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // cap parting line + bolts
  ctx.strokeStyle = 'rgba(15,23,42,0.6)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-bigR, 0);
  ctx.lineTo(bigR, 0);
  ctx.stroke();
  ctx.fillStyle = '#e2e8f0';
  for (const by of [-bigR * 0.78, bigR * 0.78]) {
    ctx.beginPath();
    ctx.arc(0, by, Math.max(bigR * 0.16, 1.6), 0, Math.PI * 2);
    ctx.fill();
  }
  // bearing bore seen through the cap (crank pin shows through)
  ctx.fillStyle = '#0b1220';
  ctx.beginPath();
  ctx.arc(0, 0, bigR * 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

/* ======================== Layer 5: piston & rings ========================= */

function layerPiston(s: SceneCtx): void {
  const { ctx, f } = s;
  const { cx, borePx, pistonTop, pistonCrownH, wristY, wristX } = f;

  const left = cx - borePx / 2 + 2;
  const right = cx + borePx / 2 - 2;
  const wd = Math.max(right - left, 4);
  const height = Math.max(pistonCrownH, 18);

  /* ---- metallic body with cylindrical shading ---- */
  const body = ctx.createLinearGradient(left, 0, right, 0);
  body.addColorStop(0, '#3f4c5f');
  body.addColorStop(0.14, '#cbd5e1');
  body.addColorStop(0.34, '#f8fafc');
  body.addColorStop(0.56, '#cbd5e1');
  body.addColorStop(0.82, '#7c8ba1');
  body.addColorStop(1, '#36414f');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(left, pistonTop + height * 0.16);
  ctx.quadraticCurveTo(cx, pistonTop - height * 0.1, right, pistonTop + height * 0.16);
  ctx.lineTo(right, pistonTop + height * 0.9);
  ctx.quadraticCurveTo(right - 3, pistonTop + height, right - 9, pistonTop + height);
  ctx.lineTo(left + 9, pistonTop + height);
  ctx.quadraticCurveTo(left + 3, pistonTop + height, left, pistonTop + height * 0.9);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#8fa0b5';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  /* ---- recessed crown dish ---- */
  ctx.fillStyle = 'rgba(15,23,42,0.3)';
  ctx.beginPath();
  ctx.ellipse(cx, pistonTop + height * 0.16, wd * 0.31, Math.max(height * 0.1, 2), 0, 0, Math.PI * 2);
  ctx.fill();

  /* ---- 3 ring grooves: 2 compression + 1 oil control ---- */
  const ringYs = [
    pistonTop + height * 0.2,
    pistonTop + height * 0.32,
    pistonTop + height * 0.46,
  ];
  ringYs.forEach((ry, i) => {
    ctx.fillStyle = 'rgba(2,6,23,0.62)';
    ctx.fillRect(left + 0.5, ry, wd - 1, Math.max(height * 0.055, 2));
    ctx.fillStyle = i === 2 ? 'rgba(148,163,184,0.95)' : 'rgba(226,232,240,0.98)';
    ctx.fillRect(left + 0.5, ry + 0.5, wd - 1, Math.max(height * 0.03, 1.4));
  });

  /* ---- skirt cutaway ---- */
  ctx.strokeStyle = 'rgba(100,116,139,0.65)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(left + 8, pistonTop + height * 0.62);
  ctx.lineTo(left + 8, pistonTop + height - 1);
  ctx.moveTo(right - 8, pistonTop + height * 0.62);
  ctx.lineTo(right - 8, pistonTop + height - 1);
  ctx.stroke();

  /* ---- wrist pin boss + pin (drawn over the rod's small end) ---- */
  const bossR = Math.max(wd * 0.14, 7);
  const boss = ctx.createRadialGradient(wristX - bossR * 0.3, wristY - bossR * 0.3, 1, wristX, wristY, bossR);
  boss.addColorStop(0, '#cbd5e1');
  boss.addColorStop(0.7, '#7c8ba1');
  boss.addColorStop(1, 'rgba(51,65,85,0.35)');
  ctx.fillStyle = boss;
  ctx.beginPath();
  ctx.arc(wristX, wristY, bossR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(51,65,85,0.8)';
  ctx.lineWidth = 1;
  ctx.stroke();

  const pinR = Math.max(bossR * 0.46, 3);
  const pinG = ctx.createLinearGradient(0, wristY - pinR, 0, wristY + pinR);
  pinG.addColorStop(0, '#f8fafc');
  pinG.addColorStop(0.5, '#94a3b8');
  pinG.addColorStop(1, '#475569');
  ctx.fillStyle = pinG;
  ctx.beginPath();
  ctx.arc(wristX, wristY, pinR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1;
  ctx.stroke();
}

/* ================== Layer 6: valves · springs · spark plug ================= */

function layerValvetrain(s: SceneCtx): void {
  const { f, cycleDeg } = s;
  const seatY = f.deckY;
  const maxLift = Math.min(14, f.pxPerMm * 18);
  const valveX = f.borePx * 0.24;

  // Intake: opens 0°..180° · Exhaust: opens 540°..720°
  const liftIn = valveLift(cycleDeg, 0) * maxLift;
  const liftEx = valveLift(cycleDeg, 540) * maxLift;

  drawPoppetValve(s, f.cx - valveX, seatY, liftIn, '#06b6d4', '#0e7490');
  drawPoppetValve(s, f.cx + valveX, seatY, liftEx, '#f43f5e', '#9f1239');

  drawSparkPlug(s);
}

/**
 * T-shaped poppet valve: stem + tulip head + coiled spring.
 * `lift` pushes the head DOWN into the chamber and compresses the spring.
 */
function drawPoppetValve(
  s: SceneCtx,
  vx: number,
  seatY: number,
  lift: number,
  headColor: string,
  seatColor: string,
): void {
  const { ctx, f } = s;
  const headR = Math.max(f.borePx * 0.11, 5);
  const guideBottom = seatY - 30;          // valve guide exit (fixed in head)
  const stemTopFixed = f.headTop + 5;

  const headY = seatY + lift;
  const stemTop = stemTopFixed + lift;      // whole valve drops by lift

  /* ---- valve guide (fixed) ---- */
  ctx.strokeStyle = 'rgba(71,85,105,0.95)';
  ctx.lineWidth = Math.max(headR * 0.5, 5);
  ctx.beginPath();
  ctx.moveTo(vx, guideBottom);
  ctx.lineTo(vx, guideBottom - 12);
  ctx.stroke();

  /* ---- coiled spring: compresses as lift increases ---- */
  const springTop = stemTop + 3;
  const springBottom = guideBottom - 4;
  const coilSpan = Math.max(springBottom - springTop, 8);
  const coils = 7;
  ctx.strokeStyle = 'rgba(203,213,225,0.85)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  for (let i = 0; i <= coils * 2; i++) {
    const t = i / (coils * 2);
    const yy = springTop + coilSpan * t;
    const xx = vx + (i % 2 === 0 ? -headR * 0.9 : headR * 0.9);
    if (i === 0) ctx.moveTo(xx, yy);
    else ctx.lineTo(xx, yy);
  }
  ctx.stroke();
  // retainer + spring seat
  ctx.fillStyle = 'rgba(148,163,184,0.95)';
  ctx.fillRect(vx - headR, springTop - 2, headR * 2, 2.4);
  ctx.fillRect(vx - headR, springBottom - 1, headR * 2, 2);

  /* ---- valve stem ---- */
  const stemW = Math.max(headR * 0.28, 2);
  const stem = ctx.createLinearGradient(vx - stemW, 0, vx + stemW, 0);
  stem.addColorStop(0, '#64748b');
  stem.addColorStop(0.45, '#e2e8f0');
  stem.addColorStop(1, '#475569');
  ctx.fillStyle = stem;
  ctx.fillRect(vx - stemW, stemTop, stemW * 2, Math.max(headY - headR * 0.35 - stemTop, 4));

  /* ---- tulip / disc head, sealing against the seat ---- */
  const vg = ctx.createLinearGradient(vx - headR, 0, vx + headR, 0);
  vg.addColorStop(0, seatColor);
  vg.addColorStop(0.5, headColor);
  vg.addColorStop(1, seatColor);
  ctx.fillStyle = vg;
  ctx.beginPath();
  ctx.moveTo(vx - headR, headY - headR * 0.45);
  ctx.lineTo(vx + headR, headY - headR * 0.45);
  ctx.lineTo(vx + headR * 0.52, headY + headR * 0.42);
  ctx.lineTo(vx - headR * 0.52, headY + headR * 0.42);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(2,6,23,0.55)';
  ctx.lineWidth = 1;
  ctx.stroke();

  /* ---- valve seat rings in the head deck (fixed) ---- */
  ctx.strokeStyle = seatColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(vx - headR - 2, seatY - 1.5);
  ctx.lineTo(vx - headR * 0.45, seatY + 2.5);
  ctx.moveTo(vx + headR + 2, seatY - 1.5);
  ctx.lineTo(vx + headR * 0.45, seatY + 2.5);
  ctx.stroke();
}

/** Central spark plug / injector between the two valves. */
function drawSparkPlug(s: SceneCtx): void {
  const { ctx, f } = s;
  const px = f.cx;
  const tip = f.deckY - 2;
  const top = f.headTop + 3;

  // threaded body
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(px - 4, tip - (tip - top), 8, tip - top - 6);
  // hex nut
  ctx.fillStyle = '#64748b';
  ctx.fillRect(px - 8, top + 2, 16, 7);
  // ceramic insulator
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(px - 3.5, top - 2, 7, 6);
  // electrode shroud
  ctx.fillStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.moveTo(px - 6, tip - 6);
  ctx.lineTo(px + 6, tip - 6);
  ctx.lineTo(px + 3.5, tip);
  ctx.lineTo(px - 3.5, tip);
  ctx.closePath();
  ctx.fill();
  // electrode + gap
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(px - 1.6, tip);
  ctx.lineTo(px - 2.6, tip + 3);
  ctx.moveTo(px + 1.6, tip);
  ctx.lineTo(px + 2.6, tip + 3);
  ctx.stroke();
}

/* ============== Layer 7: flow FX · spark · force vectors ================== */

function layerFlowFx(s: SceneCtx): void {
  const { ctx, f, cycleDeg, timeMs, p } = s;
  if (!p.ignitionOn) return;
  const t = timeMs / 1000;
  const liftIn = valveLift(cycleDeg, 0);
  const liftEx = valveLift(cycleDeg, 540);

  ctx.save();
  ctx.beginPath();
  ctx.rect(f.cx - f.borePx * 1.2, f.headTop - 10, f.borePx * 2.4, f.crankCenterY - f.headTop + 10);
  ctx.clip();

  /* ---- intake: cyan streamlines rushing past the open valve ---- */
  if (liftIn > 0.04) {
    const vx = f.cx - f.borePx * 0.24;
    for (let i = 0; i < 5; i++) {
      const prog = (t * 0.85 + i / 5) % 1;
      const from = f.headTop + 6;
      const to = Math.max(f.pistonTop - 4, f.deckY + 6);
      const yy = from + (to - from) * prog;
      const sway = Math.sin(prog * Math.PI * 1.4 + i) * f.borePx * 0.07;
      ctx.strokeStyle = `rgba(103,232,249,${0.7 * (1 - prog * 0.55)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(vx + sway * 0.4, Math.max(yy - 10, f.headTop));
      ctx.quadraticCurveTo(vx + sway, yy, f.cx + sway * 1.6, Math.min(yy + 8, f.pistonTop - 3));
      ctx.stroke();
    }
  }

  /* ---- exhaust: orange particles out past the open valve ---- */
  if (liftEx > 0.04) {
    const vx = f.cx + f.borePx * 0.24;
    for (let i = 0; i < 8; i++) {
      const prog = (t * 1.15 + i / 8) % 1;
      const xx = vx + prog * f.borePx * 0.85;
      const yy = f.deckY - 6 - Math.sin(prog * Math.PI) * f.borePx * 0.26 - i * 1.6;
      ctx.fillStyle = `rgba(251,146,60,${0.85 * (1 - prog)})`;
      ctx.beginPath();
      ctx.arc(xx, yy, Math.max(2.6 - prog * 1.6, 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  /* ---- spark kernel straddling TDC (710° → 25°) ---- */
  const d = (cycleDeg - 710 + 720) % 720;
  if (d <= 35) {
    const k = 1 - d / 35;
    const tx = f.cx;
    const ty = f.deckY + 2;
    const rad = 16 * k + 5;
    const g = ctx.createRadialGradient(tx, ty, 0, tx, ty, rad);
    g.addColorStop(0, `rgba(255,255,255,${0.95 * k})`);
    g.addColorStop(0.35, `rgba(253,224,71,${0.85 * k})`);
    g.addColorStop(1, 'rgba(249,115,22,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(tx, ty, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(255,255,255,${k})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(tx - 4, ty);
    ctx.lineTo(tx + 4, ty + 4);
    ctx.stroke();
  }
}

function layerForceVectors(s: SceneCtx): void {
  const { ctx, f, phase, ps, p } = s;
  const gasLoad = (phase === 'Power' ? 1 : phase === 'Compression' ? 0.45 : 0.08) * (0.35 + 0.65 * p.throttle);
  const inertia = Math.min(Math.abs(ps.acceleration) / 20000, 1);
  const lx = f.cx - f.borePx / 2 - 16;
  const rx = f.cx + f.borePx / 2 + 16;
  drawVector(ctx, lx, f.pistonTop + 10, 0, -58 * gasLoad, '#f87171', 'GAS');
  drawVector(ctx, rx, f.pistonTop + f.pistonCrownH - 8, 0, 50 * inertia, '#34d399', 'INERTIA');
}

function drawVector(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, dx: number, dy: number, color: string, label: string,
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
  const hl = 7;
  const a = Math.atan2(dy, dx);
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - hl * Math.cos(a - 0.4), y2 - hl * Math.sin(a - 0.4));
  ctx.lineTo(x2 - hl * Math.cos(a + 0.4), y2 - hl * Math.sin(a + 0.4));
  ctx.closePath();
  ctx.fill();
  ctx.font = '600 9px ui-monospace, monospace';
  ctx.fillText(label, x2 + 6, y2 - 3);
}

/* ========================= Layer 8: HUD overlays ========================== */

const PHASE_START: Record<StrokePhase, number> = { Intake: 0, Compression: 180, Power: 360, Exhaust: 540 };
const PHASE_COLOR: Record<StrokePhase, string> = {
  Intake: 'rgba(34,211,238,0.75)',
  Compression: 'rgba(250,204,21,0.75)',
  Power: 'rgba(251,146,60,0.85)',
  Exhaust: 'rgba(148,163,184,0.65)',
};

function hudPanel(ctx: CanvasRenderingContext2D, x: number, y: number, wd: number, ht: number): void {
  ctx.fillStyle = 'rgba(2,6,23,0.78)';
  ctx.strokeStyle = 'rgba(148,163,184,0.32)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, wd, ht, 6);
  ctx.fill();
  ctx.stroke();
}

function layerHud(s: SceneCtx): void {
  const { ctx, w, h, p, cycleDeg, phase, ps } = s;

  /* ---- top-left telemetry ---- */
  ctx.font = '600 11px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const lines = [
    `CYCLE    ${cycleDeg.toFixed(0).padStart(3, '0')}° / 720°`,
    `STROKE   ${phase.toUpperCase()}`,
    `RPM      ${p.rpm.toFixed(0)}`,
    `PISTON V ${Math.abs(ps.velocity).toFixed(1)} m/s`,
    `PISTON A ${Math.abs(ps.acceleration).toFixed(0)} m/s²`,
    `VOL      ${ps.cylinderVolumeCc.toFixed(0)} cm³`,
  ];
  const lh = 16;
  const panelH = lines.length * lh + 12;
  hudPanel(ctx, 10, 10, 172, panelH);
  ctx.fillStyle = PHASE_COLOR[phase];
  ctx.fillRect(10, 10, 3, panelH);
  lines.forEach((t, i) => {
    ctx.fillStyle = i === 1 ? PHASE_COLOR[phase] : '#94a3b8';
    ctx.fillText(t, 22, 16 + i * lh);
  });

  /* ---- four-stroke phase bar ---- */
  const barW = 172;
  const barY = 12 + panelH;
  (Object.keys(PHASE_START) as StrokePhase[]).forEach((ph) => {
    ctx.fillStyle = ph === phase ? PHASE_COLOR[ph] : 'rgba(148,163,184,0.12)';
    ctx.fillRect(10 + (PHASE_START[ph] / 720) * barW, barY, (180 / 720) * barW, 9);
  });
  ctx.strokeStyle = 'rgba(148,163,184,0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(10, barY, barW, 9);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(10 + (cycleDeg / 720) * barW - 1, barY - 3, 2, 15);

  /* ---- bottom-right geometry card ---- */
  const gpW = 182;
  const gpH = 60;
  const gx = w - gpW - 10;
  const gy = h - gpH - 10;
  hudPanel(ctx, gx, gy, gpW, gpH);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 10px ui-monospace, monospace';
  ctx.fillText(`ROD RATIO λ ${p.geo.rodRatio.toFixed(3)}`, gx + 10, gy + 9);
  ctx.fillText(`MEAN Ps    ${p.geo.meanPistonSpeed.toFixed(1)} m/s`, gx + 10, gy + 25);
  ctx.fillText(`PEAK Ps    ${p.geo.peakPistonSpeed.toFixed(1)} m/s`, gx + 10, gy + 41);

  /* ---- ignition-off veil ---- */
  if (!p.ignitionOn) {
    ctx.fillStyle = 'rgba(2,6,23,0.6)';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#64748b';
    ctx.font = '700 13px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('IGNITION OFF — CRANK MECHANISM FROZEN', w / 2, h / 2);
    ctx.textAlign = 'left';
  }
}











