/**
 * Turbocharging fluid dynamics: pressure ratio, compressor outlet temperature
 * (isentropic + efficiency), intercooler heat rejection, manifold conditions,
 * compressor drive power and mass-air-flow.
 */
import type { CompressorResult, EngineSpec, TurboSpec } from '../types/engineering';
import { P_AMBIENT, cylinderSweptCc, fuelProperties } from './thermodynamics';

const GAMMA = 1.4;
const CP_AIR = 1.005; // kJ/(kg·K)

/**
 * Complete turbo air-path solution at the current operating point.
 * @param rpm      engine speed
 * @param throttle 0..1
 */
export function solveCompressor(
  spec: EngineSpec,
  turbo: TurboSpec,
  rpm: number,
  throttle: number,
): CompressorResult {
  const isNA = spec.aspiration === 'NaturallyAspirated';
  // Effective PR: requested boost scaled by throttle & turbo spool model
  const spool = spoolFactor(turbo.shaftSpeedKrpm, spec, rpm, throttle);
  const targetPr = isNA ? 1 : 1 + (turbo.boostPressureRatio - 1) * spool;
  const pressureRatio = isNA ? 1 : Math.max(1, targetPr);

  const pAmbKpa = P_AMBIENT;
  const tAmbC = turbo.ambientTempC;
  const tAmbK = tAmbC + 273.15;

  // Isentropic outlet temperature: T2s = T1 · PR^((γ−1)/γ)
  const t2sK = tAmbK * Math.pow(pressureRatio, (GAMMA - 1) / GAMMA);
  // Real outlet with compressor efficiency: T2 = T1 + (T2s − T1)/ηc
  const eff = Math.max(0.4, Math.min(0.82, turbo.compressorEfficiency));
  const t2K = tAmbK + (t2sK - tAmbK) / eff;

  const isentropicOutletC = t2sK - 273.15;
  const compressorOutletC = t2K - 273.15;

  // Intercooler: T3 = T2 − ε·(T2 − T_amb)
  const icEff = Math.max(0, Math.min(0.95, turbo.intercoolerEffectiveness));
  const intercoolerOutletC = compressorOutletC - icEff * (compressorOutletC - tAmbC);
  const intercoolerDropC = compressorOutletC - intercoolerOutletC;

  // Pressure drop across IC ~ 1.5–4 kPa scaled with PR²
  const icDropKpa = isNA ? 0 : 1.2 + 1.8 * Math.pow(pressureRatio - 1, 1.6);
  const manifoldPressureKpa = isNA
    ? pAmbKpa * (0.42 + 0.58 * throttle) * 0.985
    : Math.max(pAmbKpa * 0.4, pAmbKpa * pressureRatio - icDropKpa) * (0.75 + 0.25 * throttle);
  const manifoldTempK = (isNA ? tAmbK : intercoolerOutletC + 273.15) * (1 + 0.05 * (1 - throttle));

  // Compressor isentropic power: ṁ·cp·T1·(PR^a −1)
  const swept = cylinderSweptCc(spec.bore, spec.stroke);
  const totalCc = swept * spec.cylinders;
  const ve = 0.82; // nominal for flow calc — cycle VE handled in thermo module
  const cyclesPerSec = rpm / 120;
  const mafKgps = isNA
    ? (totalCc / 1e6) * cyclesPerSec * ve * 1.184 * (0.4 + 0.6 * throttle)
    : (totalCc / 1e6) * cyclesPerSec * ve * manifoldDensityOf(manifoldPressureKpa, manifoldTempK) * (0.4 + 0.6 * throttle);
  const mafGps = mafKgps * 1000;

  const compressorPowerKw = isNA
    ? 0
    : mafKgps * CP_AIR * tAmbK * (Math.pow(pressureRatio, (GAMMA - 1) / GAMMA) - 1);

  const manifoldDensity = manifoldDensityOf(manifoldPressureKpa, manifoldTempK);
  const inletFlowM3s = mafKgps / manifoldDensity;
  const airflowCfm = inletFlowM3s * 2118.88;

  return {
    pressureRatio,
    compressorOutletC,
    isentropicOutletC,
    intercoolerOutletC,
    intercoolerDropC,
    manifoldPressureKpa,
    manifoldTempK,
    compressorPowerKw,
    manifoldDensity,
    mafGps,
    airflowCfm,
    inletFlowM3s,
  };
}

function manifoldDensityOf(pKpa: number, tK: number): number {
  return pKpa / (0.287 * tK);
}

/** Turbo spool model: 0..1 factor from shaft speed, engine flow demand and throttle. */
function spoolFactor(shaftKrpm: number, spec: EngineSpec, rpm: number, throttle: number): number {
  const engineSpeedFrac = Math.min(rpm / spec.redlineRpm, 1);
  // Spool threshold: turbos come alive above ~35% rated shaft speed
  const shaftFrac = Math.min(shaftKrpm / 220, 1.25);
  const spool = Math.max(0, Math.min(1, (shaftFrac - 0.28) / 0.45));
  return spool * (0.35 + 0.65 * engineSpeedFrac) * (0.3 + 0.7 * throttle);
}

/** Stoichiometric air mass flow for the current MAF (g/s) — used by AFR & EGT displays. */
export function fuelFlowGps(mafGps: number, fuel: EngineSpec['fuel'], lambda: number): number {
  const stoich = fuelProperties(fuel).stoichAfr;
  return mafGps / (stoich * lambda);
}
