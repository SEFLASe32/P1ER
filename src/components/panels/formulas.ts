/**
 * Builds the live Formula Inspector entries from current simulation state — Part 1.
 * Each entry: symbolic LaTeX, variable glossary, substituted numbers, result.
 */
import type { FormulaEntry } from './FormulaInspector';
import type { CycleResult, CrankGeometry, CompressorResult, DynoCurve, TuningState } from '../../types/engineering';

export interface FormulaContext {
  readonly tuning: TuningState;
  readonly cycle: CycleResult;
  readonly comp: CompressorResult;
  readonly geo: CrankGeometry;
  readonly dyno: DynoCurve;
  readonly rpm: number;
  readonly speedKmh: number;
}

export function buildFormulaEntries(c: FormulaContext): readonly FormulaEntry[] {
  const { tuning, cycle, geo } = c;
  const r = tuning.stroke / 2;
  const l = tuning.conrodLength;
  const dispL = cycle.totalDisplacementCc / 1000;
  const meanPs = (2 * (tuning.stroke / 1000) * c.rpm) / 60;
  const firstGear = tuning.gearRatios[0] ?? 3;
  const firstSpeed = ((tuning.redlineRpm / (firstGear * tuning.finalDrive)) / 60) * 2 * Math.PI * tuning.tireRadius * 3.6;
  const peakThrust = (c.dyno.peakTorqueNm * firstGear * tuning.finalDrive * tuning.drivetrainEfficiency) / tuning.tireRadius;
  const v = Math.max(c.speedKmh / 3.6, 0.01);
  const fd = 0.5 * 1.225 * tuning.dragCoefficient * tuning.frontalArea * v * v;
  const frr = tuning.rollingResistance * tuning.vehicleMass * 9.81;

  const entries: FormulaEntry[] = [
    {
      id: 'displacement',
      title: 'Engine Displacement',
      latex: 'V_d = \\frac{\\pi B^2}{4}\\cdot S\\cdot N',
      variables: [
        { sym: 'B', def: 'cylinder bore (mm)' },
        { sym: 'S', def: 'piston stroke (mm)' },
        { sym: 'N', def: 'number of cylinders' },
      ],
      substitution: `V_d = π·${tuning.bore.toFixed(1)}²/4 × ${tuning.stroke.toFixed(1)} × ${tuning.cylinders} = ${cycle.cylinderSweptCc.toFixed(1)} cm³/cyl`,
      result: `= ${dispL.toFixed(3)} L total displacement`,
      accent: 'bg-orange-500/10 text-orange-300',
    },
    {
      id: 'rodratio',
      title: 'Rod Ratio & Piston Speed',
      latex: '\\lambda = r/l,\\qquad \\bar{c}_p = 2\\,S\\,n',
      variables: [
        { sym: 'λ', def: 'rod ratio (crank radius / rod length)' },
        { sym: 'r', def: 'crank radius = S/2 (mm)' },
        { sym: 'l', def: 'conrod length (mm)' },
        { sym: 'c̄ₚ', def: 'mean piston speed (m/s)' },
      ],
      substitution: `λ = ${r.toFixed(1)}/${l.toFixed(1)} = ${geo.rodRatio.toFixed(3)}   ·   c̄ₚ = 2×${(tuning.stroke / 1000).toFixed(3)}×${(c.rpm / 60).toFixed(1)} = ${meanPs.toFixed(2)} m/s`,
      result: `peak piston speed ${geo.peakPistonSpeed.toFixed(1)} m/s @ ${geo.peakSpeedAngleDeg.toFixed(0)}° ATDC`,
    },
    {
      id: 'cycle-eff',
      title: cycle.kind === 'Otto' ? 'Otto Cycle Thermal Efficiency' : 'Diesel Cycle Thermal Efficiency',
      latex:
        cycle.kind === 'Otto'
          ? '\\eta_{th} = 1 - \\frac{1}{r^{\\gamma-1}}'
          : '\\eta_{th} = 1 - \\frac{1}{r^{\\gamma-1}}\\cdot\\frac{\\rho^{\\gamma} - 1}{\\gamma(\\rho - 1)}',
      variables: [
        { sym: 'r', def: 'compression ratio' },
        { sym: 'γ', def: 'ratio of specific heats (1.34 hot / 1.40 cold air)' },
        { sym: 'ρ', def: 'cutoff ratio (diesel only)' },
      ],
      substitution:
        cycle.kind === 'Otto'
          ? `η = 1 − 1/${tuning.compressionRatio.toFixed(1)}^0.34`
          : `η = 1 − 1/${tuning.compressionRatio.toFixed(1)}^0.4 × (${cycle.cutoffRatio.toFixed(2)}^1.4−1)/(1.4×${(cycle.cutoffRatio - 1).toFixed(2)})`,
      result: `= ${(cycle.thermalEfficiency * 100).toFixed(1)} % air-standard efficiency`,
    },
    {
      id: 'compression',
      title: 'Isentropic Compression (1→2)',
      latex: 'p_2 = p_1\\, r^{\\gamma},\\qquad T_2 = T_1\\, r^{\\gamma-1}',
      variables: [
        { sym: 'p₁', def: 'manifold pressure at intake-valve close (kPa)' },
        { sym: 'T₁', def: 'charge temperature at IV close (K)' },
        { sym: 'γ', def: 'polytropic exponent' },
      ],
      substitution: `p₂ = ${(cycle.points[0]?.y ?? 100).toFixed(1)} × ${tuning.compressionRatio.toFixed(1)}^${cycle.kind === 'Otto' ? '1.34' : '1.4'} = ${(cycle.pressure[1] ?? 0).toFixed(0)} kPa   ·   T₂ = ${(cycle.temperature[1] ?? 0).toFixed(0)} K`,
      result: `peak cycle pressure p₃ ≈ ${(cycle.pressure[2] ?? 0).toFixed(0)} kPa`,
    },
  ];
  return entries.concat(buildFormulaEntriesPart2(c, { dispL, meanPs, firstGear, firstSpeed, peakThrust, fd, frr }));
}

// Part 2 builder appended below

function buildFormulaEntriesPart2(
  c: FormulaContext,
  d: { readonly dispL: number; readonly meanPs: number; readonly firstGear: number; readonly firstSpeed: number; readonly peakThrust: number; readonly fd: number; readonly frr: number },
): readonly FormulaEntry[] {
  const { tuning, cycle, comp } = c;
  return [
    {
      id: 'bmep',
      title: 'Brake Mean Effective Pressure',
      latex: 'BMEP = \\frac{2\\pi\\, T_b}{V_d}\\cdot n_c,\\qquad P = \\frac{2\\pi T_b N}{60}',
      variables: [
        { sym: 'T_b', def: 'brake torque (N·m)' },
        { sym: 'n_c', def: 'cycles per rev (½ for 4-stroke)' },
        { sym: 'V_d', def: 'displacement (m³)' },
        { sym: 'N', def: 'engine speed (rpm)' },
      ],
      substitution: `BMEP = 2π×${cycle.torqueNm.toFixed(1)}×0.5/${d.dispL.toFixed(3)}e-3 = ${cycle.bmep.toFixed(0)} kPa   ·   IMEP ${cycle.imep.toFixed(0)} kPa`,
      result: `P_ind ≈ ${cycle.indicatedPowerKw.toFixed(1)} kW @ ${c.rpm.toFixed(0)} rpm · W_cyc ${cycle.cycleWorkJ.toFixed(1)} J/cyl`,
      accent: 'bg-sky-500/10 text-sky-300',
    },
    {
      id: 'volumetric',
      title: 'Volumetric Efficiency & EGT',
      latex: '\\eta_v = \\frac{\\dot m_{air}}{\\rho_{man} V_d N/120},\\qquad EGT = f(load,\\ \\phi)',
      variables: [
        { sym: 'η_v', def: 'cylinder breathing efficiency' },
        { sym: 'ρ_man', def: 'manifold air density (kg/m³)' },
        { sym: 'φ', def: 'fuel/air equivalence ratio' },
      ],
      substitution: `η_v ≈ ${(cycle.volumetricEfficiency * 100).toFixed(0)} % @ ${c.rpm.toFixed(0)} rpm   ·   ρ_man = ${comp.manifoldDensity.toFixed(2)} kg/m³`,
      result: `EGT ≈ ${cycle.egtC.toFixed(0)} °C`,
    },
    {
      id: 'turbo',
      title: 'Compressor Outlet Temperature',
      latex: 'T_{2s} = T_1\\left(\\tfrac{p_2}{p_1}\\right)^{\\frac{\\gamma-1}{\\gamma}},\\quad T_2 = T_1 + \\frac{T_{2s}-T_1}{\\eta_c}',
      variables: [
        { sym: 'T₁', def: 'ambient inlet temperature (K)' },
        { sym: 'PR', def: 'compressor pressure ratio p₂/p₁' },
        { sym: 'η_c', def: 'compressor isentropic efficiency' },
        { sym: 'ε_ic', def: 'intercooler effectiveness' },
      ],
      substitution: `T₂ₛ = ${(tuning.ambientTempC + 273.15).toFixed(0)}×${comp.pressureRatio.toFixed(2)}^0.286 = ${(comp.isentropicOutletC + 273.15).toFixed(0)} K → T₂ = ${(comp.compressorOutletC + 273.15).toFixed(0)} K @ η_c=${(tuning.compressorEfficiency * 100).toFixed(0)}%`,
      result: `after IC: ${comp.intercoolerOutletC.toFixed(0)} °C (−${comp.intercoolerDropC.toFixed(0)} K, ε=${(tuning.intercoolerEffectiveness * 100).toFixed(0)}%)`,
    },
    {
      id: 'maf',
      title: 'Mass Air Flow',
      latex: '\\dot m_{air} = \\eta_v\\, \\rho_{man}\\, V_d\\, \\frac{N}{120},\\qquad CFM = 2118.9\\,\\dot V',
      variables: [
        { sym: 'ṁ', def: 'mass air flow (kg/s)' },
        { sym: 'ρ_man', def: 'manifold density (kg/m³)' },
        { sym: 'N/120', def: 'intake cycles per second (4-stroke)' },
      ],
      substitution: `ṁ = ${comp.mafGps.toFixed(0)} g/s = ${(comp.mafGps / 1000).toFixed(3)} kg/s @ ${c.rpm.toFixed(0)} rpm`,
      result: `${comp.airflowCfm.toFixed(0)} SCFM · compressor drive ${comp.compressorPowerKw.toFixed(2)} kW`,
    },
    {
      id: 'gearspeed',
      title: 'Gear Speed & Wheel Thrust',
      latex: 'v = \\frac{N}{60\\, g_i\\, g_f}\\, 2\\pi r_w,\\qquad F_w = \\frac{T_e\\, g_i\\, g_f\\, \\eta_{dt}}{r_w}',
      variables: [
        { sym: 'gᵢ', def: 'gear ratio' },
        { sym: 'g_f', def: 'final drive ratio' },
        { sym: 'r_w', def: 'tire rolling radius (m)' },
        { sym: 'η_dt', def: 'drivetrain efficiency' },
      ],
      substitution: `1st: ${d.firstGear.toFixed(2)}×${tuning.finalDrive.toFixed(2)} = ${(d.firstGear * tuning.finalDrive).toFixed(2)}:1 → v@redline ${d.firstSpeed.toFixed(0)} km/h`,
      result: `peak wheel thrust ≈ ${d.peakThrust.toFixed(0)} N (1st gear)`,
    },
    {
      id: 'drag',
      title: 'Aerodynamic Drag & Rolling Resistance',
      latex: 'F_D = \\tfrac{1}{2}\\rho\\, C_d A_f v^2,\\qquad F_{rr} = C_{rr} m g',
      variables: [
        { sym: 'ρ', def: 'air density (1.225 kg/m³)' },
        { sym: 'C_d', def: 'drag coefficient' },
        { sym: 'A_f', def: 'frontal area (m²)' },
        { sym: 'C_rr', def: 'rolling resistance coefficient' },
      ],
      substitution: `F_D = 0.5×1.225×${tuning.dragCoefficient.toFixed(3)}×${tuning.frontalArea.toFixed(2)}×${(c.speedKmh / 3.6).toFixed(1)}² = ${d.fd.toFixed(0)} N   ·   F_rr = ${d.frr.toFixed(0)} N`,
      result: `total road load @ ${c.speedKmh.toFixed(0)} km/h: ${(d.fd + d.frr).toFixed(0)} N`,
      accent: 'bg-violet-500/10 text-violet-300',
    },
  ];
}

