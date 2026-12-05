/**
 * MechForge Studio — Core Engineering Type Definitions
 * Strict interfaces for engine specs, kinematics, thermodynamics,
 * turbocharging fluid dynamics and drivetrain dynamics.
 * Zero `any` types — everything is fully typed.
 */

/* ------------------------------ Units / Enums ----------------------------- */

export type StrokeCycle = 'FourStroke';
export type FuelType = 'Gasoline' | 'Diesel' | 'E85' | 'Methanol';
export type IgnitionState = 'off' | 'cranking' | 'running';
export type EngineAspiration = 'NaturallyAspirated' | 'Turbocharged' | 'TwinTurbo';
export type ModuleId = 'kinematics' | 'thermo' | 'turbo' | 'drivetrain';

export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

/* ------------------------------ Engine Config ----------------------------- */

export interface EngineSpec {
  readonly bore: number;            // mm
  readonly stroke: number;          // mm
  readonly conrodLength: number;    // mm, center-to-center
  readonly cylinders: number;
  readonly compressionRatio: number;
  readonly redlineRpm: number;
  readonly idleRpm: number;
  readonly fuel: FuelType;
  readonly aspiration: EngineAspiration;
}

export interface TurboSpec {
  readonly boostPressureRatio: number;
  readonly compressorEfficiency: number;
  readonly intercoolerEffectiveness: number;
  readonly ambientTempC: number;
  readonly shaftSpeedKrpm: number;
}

export interface DrivetrainSpec {
  readonly gearRatios: readonly number[];
  readonly finalDrive: number;
  readonly drivetrainEfficiency: number;
  readonly tireRadius: number;      // m
  readonly vehicleMass: number;     // kg
  readonly dragCoefficient: number;
  readonly frontalArea: number;     // m²
  readonly rollingResistance: number;
}

/* ------------------------------ Engine Preset ----------------------------- */

export interface EnginePreset {
  readonly id: string;
  readonly name: string;
  readonly tagline: string;
  readonly engine: EngineSpec;
  readonly turbo: TurboSpec;
  readonly drivetrain: DrivetrainSpec;
}

/* ------------------------------- Tuning State ----------------------------- */

/** Fully mutable live tuning state driven by the control deck sliders. */
export interface TuningState {
  bore: number;
  stroke: number;
  conrodLength: number;
  cylinders: number;
  compressionRatio: number;
  redlineRpm: number;
  fuel: FuelType;
  aspiration: EngineAspiration;
  boostPressureRatio: number;
  compressorEfficiency: number;
  intercoolerEffectiveness: number;
  ambientTempC: number;
  shaftSpeedKrpm: number;
  gearRatios: number[];
  finalDrive: number;
  drivetrainEfficiency: number;
  tireRadius: number;
  vehicleMass: number;
  dragCoefficient: number;
  frontalArea: number;
  rollingResistance: number;
  /** Master throttle 0..1 */
  throttle: number;
  /** Ignition switch state */
  ignition: IgnitionState;
}

/* ------------------------------- Kinematics ------------------------------- */

export interface CrankGeometry {
  readonly crankRadius: number;      // mm (half stroke)
  readonly rodLength: number;        // mm
  readonly rodRatio: number;         // λ = r / l
  readonly boreStrokeRatio: number;
  readonly meanPistonSpeed: number;  // m/s at redline
  readonly peakPistonSpeed: number;  // m/s
  readonly peakSpeedAngleDeg: number;
}

export interface PistonState {
  readonly theta: number;            // rad, 0 = TDC
  readonly position: number;         // mm from crank center
  readonly displacement: number;     // mm from TDC
  readonly velocity: number;         // m/s (+ = descending)
  readonly acceleration: number;     // m/s²
  readonly cylinderVolumeCc: number; // cm³
  readonly rodAngle: number;         // rad
  readonly rodAngularRatio: number;  // ω_rod / ω_crank
}

/* ----------------------------- Thermodynamics ----------------------------- */

export type CycleKind = 'Otto' | 'Diesel';

export interface CyclePoint extends Vec2 {
  readonly label: string;   // state label '1'..'4'
  readonly process: string; // description of the process
}

export interface CycleResult {
  readonly kind: CycleKind;
  readonly pressure: readonly number[];   // kPa
  readonly volume: readonly number[];     // cm³
  readonly points: readonly CyclePoint[];
  readonly thermalEfficiency: number;     // 0..1
  readonly imep: number;                  // kPa
  readonly bmep: number;                  // kPa
  readonly cycleWorkJ: number;            // J per cylinder-cycle
  readonly indicatedPowerKw: number;
  readonly torqueNm: number;
  readonly volumetricEfficiency: number;  // 0..1
  readonly egtC: number;
  readonly clearanceVolumeCc: number;     // cm³
  readonly cylinderSweptCc: number;       // cm³
  readonly totalDisplacementCc: number;   // cm³
  readonly temperature: readonly number[];// K at each state
  readonly cutoffRatio: number;           // diesel ρ
}

export interface FuelProperties {
  readonly stoichAfr: number;
  readonly heatingValueMjPerKg: number;
  readonly flameTempK: number;
  readonly densityKgPerM3: number;
}

/* ------------------------------ Fluid Dynamics ---------------------------- */

export interface CompressorResult {
  readonly pressureRatio: number;       // P2/P1
  readonly compressorOutletC: number;   // °C
  readonly isentropicOutletC: number;   // °C
  readonly intercoolerOutletC: number;  // °C
  readonly intercoolerDropC: number;    // K
  readonly manifoldPressureKpa: number; // kPa
  readonly manifoldTempK: number;       // K
  readonly compressorPowerKw: number;   // kW
  readonly manifoldDensity: number;     // kg/m³
  readonly mafGps: number;              // g/s
  readonly airflowCfm: number;
  readonly inletFlowM3s: number;        // m³/s
}

/* ------------------------------- Drivetrain ------------------------------- */

export interface GearResult {
  readonly gear: number;          // 1-based
  readonly totalRatio: number;
  readonly speedKmh: number;
  readonly thrustN: number;
  readonly shiftSpeedKmh: number;
}

export interface ResistanceResult {
  readonly dragN: number;
  readonly rollingN: number;
  readonly gradeN: number;
  readonly totalN: number;
  readonly dragPowerKw: number;
  readonly rollingPowerKw: number;
}

export interface AccelerationSample {
  readonly time: number;      // s
  readonly speedKmh: number;
  readonly rpm: number;
  readonly gear: number;      // 1-based
  readonly accelMs2: number;
  readonly distance: number;  // m
}

export interface AccelerationResult {
  readonly samples: readonly AccelerationSample[];
  readonly zeroTo100: number;   // s, Infinity if unreachable
  readonly zeroTo200: number;   // s
  readonly topSpeedKmh: number;
  readonly quarterMile: number; // s
  readonly maxThrustN: number;
}

export interface DynoCurve {
  readonly rpm: readonly number[];
  readonly torqueNm: readonly number[];
  readonly powerKw: readonly number[];
  readonly boostKpa: readonly number[];
  readonly peakTorqueRpm: number;
  readonly peakTorqueNm: number;
  readonly peakPowerRpm: number;
  readonly peakPowerKw: number;
  readonly peakPowerHp: number;
}

