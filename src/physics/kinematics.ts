/**
 * Slider-crank kinematics — Part 1: geometry.
 *   x(θ) = r·cosθ + √(l² − r²·sin²θ)   (piston pin height above crank center)
 */
import type { CrankGeometry, EngineSpec } from '../types/engineering';

/** v(θ)/(r·ω) shape factor — exact derivative magnitude of the position expression. */
export function speedFactor(theta: number, lambda: number): number {
  const s = Math.sin(theta);
  const c = Math.cos(theta);
  const root = Math.sqrt(1 - lambda * lambda * s * s);
  return Math.abs(s * (1 + (lambda * c) / root));
}

/** Numerically locate the crank angle (0..π/2 rad) of peak piston speed. */
function findPeakSpeedAngle(lambda: number): number {
  let best = 0;
  let bestVal = -1;
  for (let i = 0; i <= 900; i++) {
    const theta = (i / 900) * (Math.PI / 2);
    const v = speedFactor(theta, lambda);
    if (v > bestVal) { bestVal = v; best = theta; }
  }
  return best;
}

/** Build derived crank geometry from engine spec. */
export function crankGeometry(spec: EngineSpec): CrankGeometry {
  const r = spec.stroke / 2;
  const l = spec.conrodLength;
  const lambda = r / l;
  const n = spec.redlineRpm / 60;
  const peakAngle = findPeakSpeedAngle(lambda);
  const peakFactor = speedFactor(peakAngle, lambda);
  const meanPistonSpeed = 2 * (r / 1000) * n;
  // v is expressed per unit r·ω; the per-rev mean of |v| is (2/π)·r·ω,
  // so peak/mean = peakFactor / (2/π) = peakFactor · π/2
  return {
    crankRadius: r,
    rodLength: l,
    rodRatio: lambda,
    boreStrokeRatio: spec.bore / spec.stroke,
    meanPistonSpeed,
    peakPistonSpeed: meanPistonSpeed * peakFactor * (Math.PI / 2),
    peakSpeedAngleDeg: (peakAngle * 180) / Math.PI,
  };
}


/* ------------------- Part 2: instantaneous piston state -------------------- */

import type { PistonState } from '../types/engineering';

/**
 * Complete instantaneous piston state.
 * @param thetaDeg crank angle in degrees, 0 = TDC firing
 * @param rpm      crankshaft speed — magnitude only, used for velocity/accel
 */
export function pistonState(
  thetaDeg: number,
  rpm: number,
  geo: CrankGeometry,
  cylinderSweptCc: number,
  clearanceCc: number,
): PistonState {
  const theta = (thetaDeg * Math.PI) / 180;
  const { crankRadius: r, rodRatio: lambda } = geo;
  const s = Math.sin(theta);
  const c = Math.cos(theta);
  const root = Math.sqrt(1 - lambda * lambda * s * s);

  const position = r * (c + root);                                  // mm from crank center
  const displacement = r * (1 - c + (1 - root));                    // mm from TDC
  const omega = (rpm * 2 * Math.PI) / 60;                           // rad/s
  // Exact derivative: v = r·ω·(sinθ + λ·sin2θ / (2·root))
  const velocity = (r / 1000) * omega * (s + (lambda * s * c) / root);
  // Exact second derivative via chain rule on x(θ)
  const dRoot = (-lambda * lambda * s * c) / root;
  const dv = c + (lambda * ((c * c - s * s) * root - s * c * dRoot)) / (root * root);
  const acceleration = (r / 1000) * omega * omega * dv;

  const strokeMm = 2 * r;
  const areaCm2 = cylinderSweptCc / (strokeMm / 10);
  const volumeCc = clearanceCc + areaCm2 * (displacement / 10);

  return {
    theta,
    position,
    displacement,
    velocity,
    acceleration,
    cylinderVolumeCc: volumeCc,
    rodAngle: Math.asin(lambda * s),
    rodAngularRatio: (lambda * c) / root,
  };
}

/** Normalize any angle into [0, 720) for a four-stroke display. */
export function wrapFourStroke(deg: number): number {
  const wrapped = deg % 720;
  return wrapped < 0 ? wrapped + 720 : wrapped;
}

export type StrokePhase = 'Intake' | 'Compression' | 'Power' | 'Exhaust';

/** Four-stroke phase for a cylinder at a given 0..720° cycle angle. */
export function strokePhase(cycleDeg: number): StrokePhase {
  const d = ((cycleDeg % 720) + 720) % 720;
  if (d < 180) return 'Intake';
  if (d < 360) return 'Compression';
  if (d < 540) return 'Power';
  return 'Exhaust';
}
