/** Physics sanity check — run via: npx esbuild scripts/physicsCheck.ts --bundle --platform=node --outfile=/tmp/physcheck.js && node /tmp/physcheck.js */
import { PRESETS } from '../src/physics/presets';
import { crankGeometry, pistonState } from '../src/physics/kinematics';
import { evaluateCycle, cylinderSweptCc, clearanceCc } from '../src/physics/thermodynamics';
import { solveCompressor } from '../src/physics/fluidDynamics';
import { buildDynoCurve, simulateAcceleration, speedForRpm, torqueAnchor } from '../src/physics/drivetrain';
import type { TuningState } from '../src/types/engineering';

let failures = 0;
function check(name: string, cond: boolean, detail: string): void {
  if (!cond) failures++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}  ${detail}`);
}

for (const p of PRESETS) {
  const tuning: TuningState = {
    ...p.engine, idleRpm: p.engine.idleRpm,
    boostPressureRatio: p.turbo.boostPressureRatio,
    compressorEfficiency: p.turbo.compressorEfficiency,
    intercoolerEffectiveness: p.turbo.intercoolerEffectiveness,
    ambientTempC: p.turbo.ambientTempC,
    shaftSpeedKrpm: p.turbo.shaftSpeedKrpm,
    gearRatios: [...p.drivetrain.gearRatios],
    finalDrive: p.drivetrain.finalDrive,
    drivetrainEfficiency: p.drivetrain.drivetrainEfficiency,
    tireRadius: p.drivetrain.tireRadius,
    vehicleMass: p.drivetrain.vehicleMass,
    dragCoefficient: p.drivetrain.dragCoefficient,
    frontalArea: p.drivetrain.frontalArea,
    rollingResistance: p.drivetrain.rollingResistance,
    throttle: 1, ignition: 'running',
  } as TuningState;

  const geo = crankGeometry(p.engine);
  const swept = cylinderSweptCc(p.engine.bore, p.engine.stroke);
  const vClear = clearanceCc(swept, p.engine.compressionRatio);
  const comp = solveCompressor(p.engine, p.turbo, p.engine.redlineRpm * 0.6, 1);
  const cycle = evaluateCycle(p.engine, p.turbo, p.engine.redlineRpm * 0.6, 1, comp.manifoldPressureKpa, comp.manifoldTempK);
  const anchor = torqueAnchor(tuning);
  const dyno = buildDynoCurve(p.engine, tuning, anchor.peakTorqueNm, anchor.peakTorqueRpm);
  const accel = simulateAcceleration(tuning, dyno);

  console.log(`\n=== ${p.name} ===`);
  check('displacement', Math.abs(swept * p.engine.cylinders - (p.engine.bore ** 2 * Math.PI / 4) * (p.engine.stroke / 1000) * p.engine.cylinders) < 0.01, `${(swept * p.engine.cylinders / 1000).toFixed(2)} L`);
  check('CR consistent', Math.abs((swept + vClear) / vClear - p.engine.compressionRatio) < 0.02, `CR=${((swept + vClear) / vClear).toFixed(2)}`);
  check('piston TDC displacement=0', Math.abs(pistonState(0, 3000, geo, swept, vClear).displacement) < 1e-9, 'x(0°)=0');
  check('piston BDC displacement=stroke', Math.abs(pistonState(180, 3000, geo, swept, vClear).displacement - p.engine.stroke) < 1e-9, `x(180°)=${pistonState(180, 3000, geo, swept, vClear).displacement.toFixed(3)}`);
  check('rod ratio sane', geo.rodRatio > 0.25 && geo.rodRatio < 0.45, `λ=${geo.rodRatio.toFixed(3)}`);
  check('peak speed factor ~1.6', geo.peakPistonSpeed / geo.meanPistonSpeed > 1.5 && geo.peakPistonSpeed / geo.meanPistonSpeed < 1.75, `ratio=${(geo.peakPistonSpeed / geo.meanPistonSpeed).toFixed(2)}`);
  check('efficiency 20-65%', cycle.thermalEfficiency > 0.2 && cycle.thermalEfficiency < 0.65, `η=${(cycle.thermalEfficiency * 100).toFixed(1)}%`);
  check('BMEP 500-2500 kPa', cycle.bmep > 500 && cycle.bmep < 2500, `BMEP=${cycle.bmep.toFixed(0)} kPa`);
  check('EGT sane', cycle.egtC > 400 && cycle.egtC < 1150, `EGT=${cycle.egtC.toFixed(0)}°C`);
  if (p.engine.aspiration !== 'NaturallyAspirated') {
    check('boost PR > 1.1', comp.pressureRatio > 1.1, `PR=${comp.pressureRatio.toFixed(2)}`);
    check('compressor heats air', comp.compressorOutletC > p.turbo.ambientTempC + 10, `T2=${comp.compressorOutletC.toFixed(0)}°C`);
    check('IC cools charge', comp.intercoolerOutletC < comp.compressorOutletC, `T3=${comp.intercoolerOutletC.toFixed(0)}°C`);
    check('MAF positive', comp.mafGps > 10, `MAF=${comp.mafGps.toFixed(0)} g/s`);
  }
  check('power 20-700 kW', dyno.peakPowerKw > 20 && dyno.peakPowerKw < 700, `${(dyno.peakPowerKw * 1.341).toFixed(0)} hp`);
  check('top gear speed < 400', speedForRpm(p.drivetrain, p.drivetrain.gearRatios.length - 1, p.engine.redlineRpm) < 400, `${speedForRpm(p.drivetrain, p.drivetrain.gearRatios.length - 1, p.engine.redlineRpm).toFixed(0)} km/h`);
  check('0-100 < 20s', accel.zeroTo100 < 20, `${Number.isFinite(accel.zeroTo100) ? accel.zeroTo100.toFixed(2) : '—'} s`);
  check('top speed 100-420', accel.topSpeedKmh > 100 && accel.topSpeedKmh < 420, `${accel.topSpeedKmh.toFixed(0)} km/h`);
  check('quarter mile 8-30s', accel.quarterMile > 8 && accel.quarterMile < 30, `${Number.isFinite(accel.quarterMile) ? accel.quarterMile.toFixed(2) : '—'} s`);
}

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECKS FAILED`);
process.exit(failures === 0 ? 0 : 1);
