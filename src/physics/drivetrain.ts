/**
 * Vehicle drivetrain dynamics — Part 1: gears, forces, torque curve model.
 * Forces in newtons, speeds in km/h (converted internally), masses in kg.
 */
import type {
  DynoCurve, DrivetrainSpec, EngineSpec, GearResult, ResistanceResult, TuningState,
} from '../types/engineering';
import { P_AMBIENT } from './thermodynamics';

export const KMH_PER_MS = 3.6;
const RHO_AIR = 1.225; // kg/m³ at sea level, 15 °C
const G = 9.81;

/** Vehicle speed (km/h) in a gear at a given rpm. */
export function speedForRpm(spec: DrivetrainSpec, gearIndex: number, rpm: number): number {
  const gr = spec.gearRatios[gearIndex] ?? 3.0;
  return (rpm / (gr * spec.finalDrive) / 60) * 2 * Math.PI * spec.tireRadius * KMH_PER_MS;
}

/** Engine rpm in a gear at a given vehicle speed. */
export function rpmForSpeed(spec: DrivetrainSpec, gearIndex: number, speedKmh: number): number {
  const gr = spec.gearRatios[gearIndex] ?? 3.0;
  const wheelRps = (speedKmh / KMH_PER_MS) / (2 * Math.PI * spec.tireRadius);
  return wheelRps * gr * spec.finalDrive * 60;
}

/** Per-gear solution at a given rpm & crank torque. */
export function solveGear(
  spec: DrivetrainSpec,
  gearIndex: number,
  rpm: number,
  crankTorqueNm: number,
): GearResult {
  const gearRatio = spec.gearRatios[gearIndex] ?? 3.0;
  const totalRatio = gearRatio * spec.finalDrive;
  const speedKmh = speedForRpm(spec, gearIndex, rpm);
  const wheelTorque = crankTorqueNm * totalRatio * spec.drivetrainEfficiency;
  const thrustN = wheelTorque / spec.tireRadius;
  return { gear: gearIndex + 1, totalRatio, speedKmh, thrustN, shiftSpeedKmh: 0 };
}

/** Road-load resistance at a given speed on flat ground. */
export function resistances(spec: DrivetrainSpec, speedKmh: number): ResistanceResult {
  const v = speedKmh / KMH_PER_MS;
  const dragN = 0.5 * RHO_AIR * spec.dragCoefficient * spec.frontalArea * v * v;
  const rollingN = spec.rollingResistance * spec.vehicleMass * G;
  return {
    dragN,
    rollingN,
    gradeN: 0,
    totalN: dragN + rollingN,
    dragPowerKw: (dragN * v) / 1000,
    rollingPowerKw: (rollingN * v) / 1000,
  };
}

/** Peak torque anchor used to seed the dyno model — from displacement, CR & boost. */
export function torqueAnchor(tuning: TuningState): { peakTorqueNm: number; peakTorqueRpm: number } {
  const displacementL = (Math.PI * Math.pow(tuning.bore / 20, 2) * (tuning.stroke / 10) * tuning.cylinders) / 1000;
  const isDiesel = tuning.fuel === 'Diesel';
  const baseBmepBar = isDiesel ? 11 : 11; // reference BMEP at peak torque
  const boostMult = tuning.aspiration === 'NaturallyAspirated' ? 1 : 1 + (tuning.boostPressureRatio - 1) * 0.88;
  const crMult = 0.88 + (tuning.compressionRatio - 8) * 0.018;
  const peakTorqueNm = (baseBmepBar * 100 * displacementL) / (4 * Math.PI) * boostMult * crMult;
  const peakTorqueRpm = isDiesel
    ? Math.min(2600 + tuning.redlineRpm * 0.12, tuning.redlineRpm * 0.5)
    : Math.min(2600 + tuning.redlineRpm * 0.18, tuning.redlineRpm * 0.62);
  return { peakTorqueNm, peakTorqueRpm };
}

/**
 * Torque curve model: NA torque hump vs turbo boost build, throttle-scaled.
 * Sampled every `stepRpm` from 600 rpm to redline.
 */
export function buildDynoCurve(
  spec: EngineSpec,
  tuning: TuningState,
  peakTorqueNm: number,
  peakTorqueRpm: number,
  stepRpm = 100,
): DynoCurve {
  const rpm: number[] = [];
  const torqueNm: number[] = [];
  const powerKw: number[] = [];
  const boostKpa: number[] = [];

  const isBoosted = spec.aspiration !== 'NaturallyAspirated';
  const boostMaxKpa = tuning.boostPressureRatio * P_AMBIENT - P_AMBIENT;

  for (let r = 600; r <= spec.redlineRpm; r += stepRpm) {
    const frac = r / spec.redlineRpm;
    let tq: number;
    let boost: number;
    if (isBoosted) {
      const spool = Math.min(1, Math.max(0, (frac - 0.22) / 0.3));
      const taper = 1 - 0.22 * Math.pow(Math.max(0, frac - 0.72) / 0.28, 2);
      boost = boostMaxKpa * spool * taper * tuning.throttle;
      const densityFactor = 1 + (boost / P_AMBIENT) * 0.92;
      const naShape = 0.62 + 0.38 * Math.sin(Math.PI * Math.min(frac / 0.85, 1));
      tq = peakTorqueNm * densityFactor * naShape * (1 - 0.12 * Math.pow(Math.max(0, frac - 0.8) / 0.2, 2));
    } else {
      boost = 0;
      const shape =
        0.55 +
        0.45 * Math.exp(-Math.pow((r - peakTorqueRpm) / (spec.redlineRpm * 0.42), 2)) -
        0.18 * Math.pow(Math.max(0, frac - 0.82) / 0.18, 2);
      tq = peakTorqueNm * Math.min(shape, 1.02);
    }
    tq = Math.max(tq, 4);
    rpm.push(r);
    torqueNm.push(tq);
    powerKw.push((tq * r) / 9549);
    boostKpa.push(boost);
  }

  let peakTorqueIdx = 0;
  let peakPowerIdx = 0;
  torqueNm.forEach((t, i) => { if (t > (torqueNm[peakTorqueIdx] as number)) peakTorqueIdx = i; });
  powerKw.forEach((p, i) => { if (p > (powerKw[peakPowerIdx] as number)) peakPowerIdx = i; });

  const peakPowerKw = powerKw[peakPowerIdx] as number;
  return {
    rpm, torqueNm, powerKw, boostKpa,
    peakTorqueRpm: rpm[peakTorqueIdx] as number,
    peakTorqueNm: torqueNm[peakTorqueIdx] as number,
    peakPowerRpm: rpm[peakPowerIdx] as number,
    peakPowerKw,
    peakPowerHp: peakPowerKw * 1.34102,
  };
}

/* ------------- Part 2: acceleration simulation & top speed ----------------- */

import type { AccelerationResult, AccelerationSample } from '../types/engineering';

/**
 * Full longitudinal acceleration simulation with automatic shifting at redline,
 * traction-limited launch, and road-load integration (explicit Euler, 20 ms).
 */
export function simulateAcceleration(
  tuning: TuningState,
  dyno: DynoCurve,
  maxSeconds = 40,
): AccelerationResult {
  const spec: DrivetrainSpec = {
    gearRatios: tuning.gearRatios,
    finalDrive: tuning.finalDrive,
    drivetrainEfficiency: tuning.drivetrainEfficiency,
    tireRadius: tuning.tireRadius,
    vehicleMass: tuning.vehicleMass,
    dragCoefficient: tuning.dragCoefficient,
    frontalArea: tuning.frontalArea,
    rollingResistance: tuning.rollingResistance,
  };
  const dt = 0.02;
  const samples: AccelerationSample[] = [];
  let speedKmh = 0;
  let gear = 0; // 0-based index
  let rpm = 900;
  let distance = 0;
  let zeroTo100 = Infinity;
  let zeroTo200 = Infinity;
  let quarterMile = Infinity;
  let maxThrust = 0;

  const torqueAt = (r: number): number => {
    const idx = Math.min(dyno.rpm.length - 1, Math.max(0, Math.round((r - 600) / 100)));
    return dyno.torqueNm[idx] ?? dyno.peakTorqueNm;
  };

  for (let t = 0; t < maxSeconds; t += dt) {
    // Shift up at redline (except in top gear)
    if (gear < tuning.gearRatios.length - 1 && rpm >= tuning.redlineRpm - 40) {
      gear += 1;
      rpm = Math.max(1000, rpmForSpeed(spec, gear, speedKmh));
    }
    const wheelTorque =
      torqueAt(rpm) * (tuning.gearRatios[gear] ?? 3) * tuning.finalDrive * tuning.drivetrainEfficiency;
    const thrust = wheelTorque / tuning.tireRadius;

    // Traction limit: μ·load on driven axle (55% static + transfer under accel)
    const mu = 1.05;
    const maxTraction = mu * tuning.vehicleMass * G * 0.58;
    const effectiveThrust = Math.min(thrust, maxTraction);
    maxThrust = Math.max(maxThrust, effectiveThrust);

    const res = resistances(spec, speedKmh);
    const a = (effectiveThrust - res.totalN) / tuning.vehicleMass;
    speedKmh = Math.max(0, speedKmh + a * dt * KMH_PER_MS);
    distance += (speedKmh / KMH_PER_MS) * dt;
    rpm = Math.max(900, rpmForSpeed(spec, gear, speedKmh));

    if (speedKmh >= 100 && zeroTo100 === Infinity) zeroTo100 = t;
    if (speedKmh >= 200 && zeroTo200 === Infinity) zeroTo200 = t;
    if (distance >= 402.3 && quarterMile === Infinity) quarterMile = t;

    if (t % 0.1 < dt) {
      samples.push({ time: t, speedKmh, rpm, gear: gear + 1, accelMs2: a, distance });
    }
    // Terminate at (aero-limited) top speed
    if (a < 0.008 && speedKmh > 30 && t > 3) break;
  }

  const topSpeedKmh = estimateTopSpeed(spec, dyno);
  return { samples, zeroTo100, zeroTo200, topSpeedKmh, quarterMile, maxThrustN: maxThrust };
}

/** Iteratively solve road-load = available wheel power at peak power. */
function estimateTopSpeed(spec: DrivetrainSpec, dyno: DynoCurve): number {
  const powerKw = dyno.peakPowerKw * spec.drivetrainEfficiency;
  let lo = 0;
  let hi = 500;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    const v = mid / KMH_PER_MS;
    const dragN = 0.5 * RHO_AIR * spec.dragCoefficient * spec.frontalArea * v * v;
    const rollN = spec.rollingResistance * spec.vehicleMass * G;
    const needKw = ((dragN + rollN) * v) / 1000;
    if (needKw < powerKw) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}
