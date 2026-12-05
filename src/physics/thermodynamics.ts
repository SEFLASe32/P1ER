/**
 * Air-standard thermodynamic cycles — Part 1: fuel data & state helpers.
 * Pressures in kPa, volumes in cm³, temperatures in K.
 */
import type { CycleKind, EngineSpec, FuelProperties, FuelType } from '../types/engineering';

export const GAMMA_AIR = 1.34;     // hot-air ratio (post-combustion effective)
export const GAMMA_COLD = 1.4;     // cold-air standard
export const R_AIR = 0.287;        // kJ/(kg·K)
export const CP_AIR = 1.005;       // kJ/(kg·K)
export const P_AMBIENT = 101.325;  // kPa
export const T_AMBIENT = 293.15;   // K

const FUELS: Readonly<Record<FuelType, FuelProperties>> = {
  Gasoline: { stoichAfr: 14.7, heatingValueMjPerKg: 44.0, flameTempK: 2470, densityKgPerM3: 745 },
  Diesel:   { stoichAfr: 14.5, heatingValueMjPerKg: 42.6, flameTempK: 2320, densityKgPerM3: 840 },
  E85:      { stoichAfr:  9.8, heatingValueMjPerKg: 29.2, flameTempK: 2310, densityKgPerM3: 785 },
  Methanol: { stoichAfr:  6.4, heatingValueMjPerKg: 19.9, flameTempK: 2150, densityKgPerM3: 792 },
};

export function fuelProperties(fuel: FuelType): FuelProperties {
  return FUELS[fuel];
}

/** Displacement per cylinder in cm³ from bore/stroke (mm). */
export function cylinderSweptCc(bore: number, stroke: number): number {
  const areaCm2 = Math.PI * Math.pow(bore / 20, 2);
  return areaCm2 * (stroke / 10);
}

/** Clearance volume from compression ratio: Vc = Vd/(CR−1). */
export function clearanceCc(sweptCc: number, compressionRatio: number): number {
  return sweptCc / Math.max(compressionRatio - 1, 1.01);
}

/** Auto-select the air-standard cycle from fuel type. */
export function cycleKindFor(spec: EngineSpec): CycleKind {
  return spec.fuel === 'Diesel' ? 'Diesel' : 'Otto';
}

/** BMEP (kPa) from brake torque (N·m) and total displacement (cm³), 4-stroke. */
export function bmepFromTorque(torqueNm: number, displacementCc: number): number {
  return (4 * Math.PI * torqueNm * 1000) / displacementCc;
}


/* ----------------- Part 2: full air-standard cycle solution ---------------- */

import type { CyclePoint, CycleResult, TurboSpec } from '../types/engineering';

/**
 * Full air-standard cycle evaluation at the current operating point.
 * @param rpm          engine speed
 * @param throttle     0..1 (scales load / fueling)
 * @param manifoldKpa  absolute manifold pressure
 * @param manifoldK    manifold temperature in K
 */
export function evaluateCycle(
  spec: EngineSpec,
  _turbo: TurboSpec,
  rpm: number,
  throttle: number,
  manifoldKpa: number,
  manifoldK: number,
): CycleResult {
  const kind = cycleKindFor(spec);
  const gamma = kind === 'Diesel' ? GAMMA_COLD : GAMMA_AIR;
  const swept = cylinderSweptCc(spec.bore, spec.stroke);
  const vClear = clearanceCc(swept, spec.compressionRatio);
  const v1 = swept + vClear;
  const cr = spec.compressionRatio;

  // State 1: start of compression (throttled manifold, residual dilution at low load)
  const p1 = Math.max(manifoldKpa * (0.9 + 0.1 * throttle), 25);
  const t1 = manifoldK * (1 + 0.06 * (1 - throttle));

  // State 2: isentropic compression
  const p2 = p1 * Math.pow(cr, gamma);
  const t2 = t1 * Math.pow(cr, gamma - 1);

  const fuel = fuelProperties(spec.fuel);
  const lambdaAfr = 0.86 + 0.35 * throttle; // relative AFR — richer at WOT
  const afr = fuel.stoichAfr * lambdaAfr;

  // State 3: combustion, flame-temperature limited, load/boost dependent
  const boostDensityFactor = Math.min(manifoldKpa / P_AMBIENT, 2.6);
  const t3max = fuel.flameTempK * (0.55 + 0.45 * throttle) * Math.pow(boostDensityFactor, 0.32);
  const t3 = Math.max(t2 + (t3max - t2) * (0.62 + 0.3 * throttle), t2 + 220);

  const points: CyclePoint[] = [];
  const pressure: number[] = [];
  const volume: number[] = [];
  const temperature: number[] = [];

  let cutoffRatio = 1;

  if (kind === 'Otto') {
    const p3 = p2 * (t3 / t2);
    points.push(
      { x: v1, y: p1, label: '1', process: 'Start of compression (intake valve closes)' },
      { x: vClear, y: p2, label: '2', process: 'Isentropic compression' },
      { x: vClear, y: p3, label: '3', process: 'Constant-volume combustion' },
    );
    pressure.push(p1, p2, p3);
    volume.push(v1, vClear, vClear);
    temperature.push(t1, t2, t3);
  } else {
    // Diesel: constant-pressure combustion over cutoff ratio ρ
    const rho = Math.min(
      1.05 + 2.2 * throttle * Math.max(0.25, 1 / (cr * 0.14)) * (manifoldKpa / P_AMBIENT) * 0.6,
      3.2,
    );
    cutoffRatio = rho;
    const v3 = vClear * rho;
    const t3d = t2 * rho;                     // constant pressure: T3/T2 = ρ
    const t3mix = t3d + (t3 - t3d) * 0.35;    // blend toward flame-limited temp
    points.push(
      { x: v1, y: p1, label: '1', process: 'Start of compression' },
      { x: vClear, y: p2, label: '2', process: 'Isentropic compression' },
      { x: v3, y: p2, label: '3', process: `Constant-pressure combustion (cutoff ρ = ${rho.toFixed(2)})` },
    );
    pressure.push(p1, p2, p2);
    volume.push(v1, vClear, v3);
    temperature.push(t1, t2, t3mix);
  }

  // 3→4 isentropic expansion back to v1
  const lastP = pressure[pressure.length - 1] as number;
  const lastV = volume[volume.length - 1] as number;
  const lastT = temperature[temperature.length - 1] as number;
  const expandRatio = v1 / lastV;
  const p4 = lastP * Math.pow(expandRatio, gamma);
  const t4 = lastT * Math.pow(expandRatio, gamma - 1);
  points.push({ x: v1, y: p4, label: '4', process: 'Isentropic expansion (power stroke)' });
  pressure.push(p4);
  volume.push(v1);
  temperature.push(t4);

  // Air-standard efficiency (with cutoff term for diesel)
  const rho = cutoffRatio;
  const thermalEfficiency =
    kind === 'Otto'
      ? 1 - 1 / Math.pow(cr, gamma - 1)
      : 1 - (1 / Math.pow(cr, gamma - 1)) * ((Math.pow(rho, gamma) - 1) / (gamma * (rho - 1) || 1));

  // Net indicated work per cylinder per cycle via MEP integration (kPa·cm³ = J)
  const pMEP =
    kind === 'Otto'
      ? imepOtto(p1, t1, cr, gamma, t3 / t2)
      : imepDiesel(p1, t1, cr, gamma, rho);
  const cycleWorkJ = (pMEP * v1) / 1000;

  // Indicated power: work/cyl × cycles/s × cylinders (4-stroke: rpm/120)
  const cyclesPerSec = rpm / 120;
  const indicatedPowerKw = (cycleWorkJ * cyclesPerSec * spec.cylinders) / 1000;

  // Mechanical efficiency: rises with load, falls slightly with speed
  const mechEff = Math.min(0.9, 0.62 + 0.25 * throttle - (rpm / spec.redlineRpm) * 0.06);
  const brakePowerKw = indicatedPowerKw * mechEff;
  const torqueNm = (brakePowerKw * 9549) / Math.max(rpm, 1);

  const totalDisp = swept * spec.cylinders;
  const bmepKpa = bmepFromTorque(torqueNm, totalDisp);
  const imep = bmepKpa / Math.max(mechEff, 0.3);

  // Volumetric efficiency: Mach-index (choke) limited + load dependent
  const meanPistonSpeed = (spec.stroke / 1000) * (rpm / 60) * 2;
  const veChoke = Math.exp(-Math.pow(meanPistonSpeed / 26, 2.4));
  const ve = Math.max(0.35, Math.min(0.98, (0.72 + 0.25 * throttle) * veChoke + 0.28));

  // EGT: strong function of load, mixture and boost
  const egtC = Math.min(
    1150,
    (kind === 'Diesel' ? 520 : 640) +
      480 * throttle * (afr < fuel.stoichAfr ? 1.18 : 0.92) -
      cr * 6 +
      boostDensityFactor * 60,
  );

  return {
    kind, pressure, volume, points, temperature,
    thermalEfficiency,
    imep,
    bmep: bmepKpa,
    cycleWorkJ,
    indicatedPowerKw,
    torqueNm,
    volumetricEfficiency: ve,
    egtC,
    clearanceVolumeCc: vClear,
    cylinderSweptCc: swept,
    totalDisplacementCc: totalDisp,
    cutoffRatio: rho,
  };
}

/** Torque (N·m) from BMEP (kPa) and displacement (cm³), 4-stroke. */
export function torqueFromBmep(bmepKpa: number, displacementCc: number): number {
  return (bmepKpa * displacementCc) / (2 * Math.PI * 1000);
}

/** Ideal Otto IMEP (kPa) from intake state, CR and heat-addition ratio. */
function imepOtto(p1: number, t1: number, cr: number, gamma: number, tRatio: number): number {
  const t2 = t1 * Math.pow(cr, gamma - 1);
  const qIn = (R_AIR / (gamma - 1)) * t2 * (tRatio - 1); // cv·(T3−T2), kJ/kg
  const eff = 1 - 1 / Math.pow(cr, gamma - 1);
  const vSpec = ((R_AIR * t1) / p1) * (1 - 1 / cr); // m³/kg
  return (qIn * eff) / Math.max(vSpec, 1e-4); // kPa
}

/** Ideal Diesel IMEP (kPa) from intake state, CR and cutoff ratio. */
function imepDiesel(p1: number, t1: number, cr: number, gamma: number, rho: number): number {
  const t2 = t1 * Math.pow(cr, gamma - 1);
  const cp = (gamma * R_AIR) / (gamma - 1);
  const qIn = cp * t2 * (rho - 1); // cp·(T3−T2), kJ/kg
  const eff =
    1 - (1 / Math.pow(cr, gamma - 1)) * ((Math.pow(rho, gamma) - 1) / (gamma * (rho - 1) || 1));
  const vSpec = ((R_AIR * t1) / p1) * (1 - 1 / cr);
  return (qIn * eff) / Math.max(vSpec, 1e-4);
}

