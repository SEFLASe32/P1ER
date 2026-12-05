/**
 * MechForge Studio — root application shell (Part 1: state & simulation loop).
 * Wires presets → tuning state → physics engines → visualizers & panels.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import 'katex/dist/katex.min.css';
import type { DrivetrainSpec, EnginePreset, ModuleId, TuningState } from './types/engineering';
import type { FormulaEntry } from './components/panels/FormulaInspector';
import { PRESETS } from './physics/presets';
import { crankGeometry, pistonState, wrapFourStroke } from './physics/kinematics';
import { evaluateCycle } from './physics/thermodynamics';
import { solveCompressor } from './physics/fluidDynamics';
import { buildDynoCurve, rpmForSpeed, simulateAcceleration, speedForRpm, torqueAnchor } from './physics/drivetrain';
import TopTelemetryBar from './components/layout/TopTelemetryBar';
import ModuleTabs from './components/layout/ModuleTabs';
import EngineKinematicsCanvas from './components/visualizers/EngineKinematicsCanvas';
import PVDiagramCanvas from './components/visualizers/PVDiagramCanvas';
import DynoAndGearChart from './components/visualizers/DynoAndGearChart';
import TurboFlowCanvas from './components/visualizers/TurboFlowCanvas';
import TuningControlDeck from './components/panels/TuningControlDeck';
import FormulaInspector from './components/panels/FormulaInspector';
import { buildFormulaEntries } from './components/panels/formulas';

function presetToTuning(p: EnginePreset, throttle = 0.2): TuningState {
  return {
    bore: p.engine.bore,
    stroke: p.engine.stroke,
    conrodLength: p.engine.conrodLength,
    cylinders: p.engine.cylinders,
    compressionRatio: p.engine.compressionRatio,
    redlineRpm: p.engine.redlineRpm,
    fuel: p.engine.fuel,
    aspiration: p.engine.aspiration,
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
    throttle,
    ignition: 'off',
  };
}

export default function App(): React.JSX.Element {
  const [presetId, setPresetId] = useState(PRESETS[0]?.id ?? 'eco12-na');
  const preset = useMemo(() => PRESETS.find((p) => p.id === presetId) ?? PRESETS[0]!, [presetId]);

  const [tuning, setTuning] = useState<TuningState>(() => presetToTuning(PRESETS[0]!));
  const [activeModule, setActiveModule] = useState<ModuleId>('kinematics');

  // Live vehicle state (mutated by sim loop, mirrored into React at ~15 Hz)
  const [runtime, setRuntime] = useState({ rpm: 0, speedKmh: 0, gear: 1 });
  const [cycleDeg, setCycleDeg] = useState(0);
  const runtimeRef = useRef({ rpm: 0, speedKmh: 0, gear: 0 });
  const crankRef = useRef(0);
  const tuningRef = useRef(tuning);
  tuningRef.current = tuning;

  const selectPreset = useCallback((id: string) => {
    const p = PRESETS.find((x) => x.id === id);
    if (!p) return;
    setPresetId(id);
    setTuning((prev) => ({ ...presetToTuning(p), throttle: prev.throttle, ignition: prev.ignition }));
  }, []);

  const patchTuning = useCallback((patch: Partial<TuningState>) => {
    setTuning((prev) => ({ ...prev, ...patch }));
  }, []);

  const toggleIgnition = useCallback(() => {
    setTuning((prev) => {
      const next: TuningState['ignition'] = prev.ignition === 'off' ? 'running' : 'off';
      if (next === 'off') {
        runtimeRef.current = { rpm: 0, speedKmh: 0, gear: 0 };
        crankRef.current = 0;
      } else {
        runtimeRef.current = { rpm: 900, speedKmh: 0, gear: 0 };
      }
      return { ...prev, ignition: next };
    });
  }, []);

  /* ------------------------ live simulation loop ------------------------ */
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let lastPush = 0;
    const dt = 1 / 60;

    const tick = (now: number): void => {
      raf = requestAnimationFrame(tick);
      const t = tuningRef.current;
      const elapsed = Math.min((now - last) / 1000, 0.1);
      last = now;

      if (t.ignition === 'running') {
        const st = runtimeRef.current;
        const anchor = torqueAnchor(t);
        const liveDyno = buildDynoCurve(
          { ...t, idleRpm: 900 }, t,
          anchor.peakTorqueNm * Math.max(t.throttle, 0.05),
          anchor.peakTorqueRpm,
        );
        const idx = Math.max(0, Math.min(liveDyno.torqueNm.length - 1, Math.round((st.rpm - 600) / 100)));
        const crankTorque = liveDyno.torqueNm[idx] ?? 0;
        const gr = t.gearRatios[st.gear] ?? 3;
        const thrust = (crankTorque * gr * t.finalDrive * t.drivetrainEfficiency) / t.tireRadius;
        const drag = 0.5 * 1.225 * t.dragCoefficient * t.frontalArea * Math.pow(st.speedKmh / 3.6, 2);
        const roll = t.rollingResistance * t.vehicleMass * 9.81;
        const a = (thrust - drag - roll) / t.vehicleMass;
        st.speedKmh = Math.max(0, st.speedKmh + a * dt * 3.6);
        st.rpm = Math.max(900, Math.min(t.redlineRpm + 50, rpmForSpeed({ ...t }, st.gear, st.speedKmh)));

        // auto up/down shift
        const topGear = t.gearRatios.length - 1;
        if (st.rpm >= t.redlineRpm - 60 && st.gear < topGear) st.gear += 1;
        else if (st.gear > 0 && rpmForSpeed({ ...t }, st.gear, st.speedKmh) < 1100) st.gear -= 1;

        crankRef.current = wrapFourStroke(crankRef.current + (st.rpm / 60) * 360 * elapsed * 2);
      }

      if (now - lastPush > 66) {
        lastPush = now;
        const st = runtimeRef.current;
        setRuntime({ rpm: st.rpm, speedKmh: st.speedKmh, gear: st.gear + 1 });
        setCycleDeg(crankRef.current);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Part 3 (render) appended below

  /* ------------------------- physics evaluation ------------------------- */
  const engineSpec = useMemo(
    () => ({
      bore: tuning.bore,
      stroke: tuning.stroke,
      conrodLength: tuning.conrodLength,
      cylinders: tuning.cylinders,
      compressionRatio: tuning.compressionRatio,
      redlineRpm: tuning.redlineRpm,
      idleRpm: 900,
      fuel: tuning.fuel,
      aspiration: tuning.aspiration,
    }),
    [tuning.bore, tuning.stroke, tuning.conrodLength, tuning.cylinders, tuning.compressionRatio, tuning.redlineRpm, tuning.fuel, tuning.aspiration],
  );

  const geo = useMemo(() => crankGeometry(engineSpec), [engineSpec]);

  const drivetrainSpec = useMemo(
    () => ({
      gearRatios: tuning.gearRatios,
      finalDrive: tuning.finalDrive,
      drivetrainEfficiency: tuning.drivetrainEfficiency,
      tireRadius: tuning.tireRadius,
      vehicleMass: tuning.vehicleMass,
      dragCoefficient: tuning.dragCoefficient,
      frontalArea: tuning.frontalArea,
      rollingResistance: tuning.rollingResistance,
    }),
    [tuning.gearRatios, tuning.finalDrive, tuning.drivetrainEfficiency, tuning.tireRadius, tuning.vehicleMass, tuning.dragCoefficient, tuning.frontalArea, tuning.rollingResistance],
  );

  const comp = useMemo(
    () => solveCompressor(engineSpec, tuning, Math.max(runtime.rpm, 900), tuning.throttle),
    [engineSpec, tuning, runtime.rpm],
  );

  const cycle = useMemo(
    () => evaluateCycle(engineSpec, tuning, Math.max(runtime.rpm, 900), tuning.throttle, comp.manifoldPressureKpa, comp.manifoldTempK),
    [engineSpec, tuning, runtime.rpm, comp.manifoldPressureKpa, comp.manifoldTempK],
  );

  const dyno = useMemo(() => {
    const anchor = torqueAnchor(tuning);
    return buildDynoCurve(engineSpec, tuning, anchor.peakTorqueNm, anchor.peakTorqueRpm);
  }, [engineSpec, tuning]);

  const accel = useMemo(() => simulateAcceleration(tuning, dyno), [tuning, dyno]);

  const ps = useMemo(
    () =>
      pistonState(
        (cycleDeg % 360) <= 180 ? cycleDeg % 360 : 360 - (cycleDeg % 360),
        Math.max(runtime.rpm, 900),
        geo,
        cycle.cylinderSweptCc,
        cycle.clearanceVolumeCc,
      ),
    [cycleDeg, runtime.rpm, geo, cycle.cylinderSweptCc, cycle.clearanceVolumeCc],
  );

  const formulas = useMemo(
    () =>
      buildFormulaEntries({
        tuning, cycle, comp, geo, dyno,
        rpm: Math.max(runtime.rpm, 900),
        speedKmh: runtime.speedKmh,
      }),
    [tuning, cycle, comp, geo, dyno, runtime.rpm, runtime.speedKmh],
  );

  const running = tuning.ignition === 'running';
  const liveIdx = Math.max(0, Math.min(dyno.torqueNm.length - 1, Math.round((runtime.rpm - 600) / 100)));

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200">
      <TopTelemetryBar
        presets={PRESETS}
        presetId={presetId}
        onSelectPreset={selectPreset}
        tuning={tuning}
        onThrottle={(v) => patchTuning({ throttle: v })}
        onToggleIgnition={toggleIgnition}
        rpm={runtime.rpm}
        speedKmh={runtime.speedKmh}
        powerKw={((dyno.torqueNm[liveIdx] ?? 0) * runtime.rpm) / 9549}
      />
      <MainLayout
        activeModule={activeModule}
        setActiveModule={setActiveModule}
        preset={preset}
        tuning={tuning}
        patchTuning={patchTuning}
        selectPreset={selectPreset}
        presetId={presetId}
        geo={geo}
        cycle={cycle}
        drivetrainSpec={drivetrainSpec}
        dyno={dyno}
        accel={accel}
        comp={comp}
        currentVolumeCc={ps.cylinderVolumeCc}
        formulas={formulas}
        runtime={runtime}
        cycleDeg={cycleDeg}
        running={running}
      />
      <footer className="border-t border-slate-800/60 px-4 py-3 text-center font-mono text-[10px] uppercase tracking-widest text-slate-600">
        MechForge Studio — real-time mechanical simulation · canvas engines @ devicePixelRatio · air-standard modeling
      </footer>
    </div>
  );
}

/* ------------------------- Part 3: main layout ----------------------------- */

interface MainLayoutProps {
  readonly activeModule: ModuleId;
  readonly setActiveModule: (m: ModuleId) => void;
  readonly preset: EnginePreset;
  readonly tuning: TuningState;
  readonly patchTuning: (patch: Partial<TuningState>) => void;
  readonly selectPreset: (id: string) => void;
  readonly presetId: string;
  readonly geo: ReturnType<typeof crankGeometry>;
  readonly cycle: ReturnType<typeof evaluateCycle>;
  readonly drivetrainSpec: DrivetrainSpec;
  readonly dyno: ReturnType<typeof buildDynoCurve>;
  readonly accel: ReturnType<typeof simulateAcceleration>;
  readonly comp: ReturnType<typeof solveCompressor>;
  readonly currentVolumeCc: number;
  readonly formulas: readonly FormulaEntry[];
  readonly runtime: { readonly rpm: number; readonly speedKmh: number; readonly gear: number };
  readonly cycleDeg: number;
  readonly running: boolean;
}

function MainLayout(p: MainLayoutProps): React.JSX.Element {
  return (
    <main className="mx-auto max-w-[1700px] px-4 py-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <ModuleTabs active={p.activeModule} onChange={p.setActiveModule} />
        <div className="flex items-center gap-4 font-mono text-[10px] uppercase tracking-widest text-slate-500">
          <span>{p.preset.tagline}</span>
          <span className="text-orange-400">G{p.runtime.gear}</span>
          <span>{p.cycle.kind} · {p.cycle.totalDisplacementCc.toFixed(0)} cc</span>
          <span>{p.dyno.peakPowerHp.toFixed(0)} hp / {p.dyno.peakTorqueNm.toFixed(0)} N·m</span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[280px_1fr_320px]">
        {/* Left: tuning deck */}
        <div className="order-2 xl:order-1">
          <TuningControlDeck tuning={p.tuning} onChange={p.patchTuning} onReset={() => p.selectPreset(p.presetId)} />
        </div>

        {/* Center: visualizers */}
        <div className="order-1 space-y-4 xl:order-2">
          {p.activeModule === 'kinematics' && (
            <>
              <EngineKinematicsCanvas
                geo={p.geo}
                cycle={p.cycle}
                rpm={Math.max(p.runtime.rpm, 900)}
                cycleDeg={p.cycleDeg}
                ignitionOn={p.running}
                throttle={p.tuning.throttle}
              />
              <DynoAndGearChart
                dyno={p.dyno}
                drivetrain={p.drivetrainSpec}
                redlineRpm={p.tuning.redlineRpm}
                accel={p.accel}
                liveRpm={p.runtime.rpm}
                liveGear={p.runtime.gear}
                liveSpeedKmh={p.runtime.speedKmh}
              />
            </>
          )}
          {p.activeModule === 'thermo' && (
            <>
              <PVDiagramCanvas
                cycle={p.cycle}
                rpm={Math.max(p.runtime.rpm, 900)}
                currentVolumeCc={p.currentVolumeCc}
                manifoldKpa={p.comp.manifoldPressureKpa}
              />
              <DynoAndGearChart
                dyno={p.dyno}
                drivetrain={p.drivetrainSpec}
                redlineRpm={p.tuning.redlineRpm}
                accel={p.accel}
                liveRpm={p.runtime.rpm}
                liveGear={p.runtime.gear}
                liveSpeedKmh={p.runtime.speedKmh}
              />
            </>
          )}
          {p.activeModule === 'turbo' && (
            <TurboFlowCanvas
              result={p.comp}
              turbo={p.tuning}
              isBoosted={p.tuning.aspiration !== 'NaturallyAspirated'}
              throttle={p.tuning.throttle}
              rpm={Math.max(p.runtime.rpm, 900)}
              egtC={p.cycle.egtC}
            />
          )}
          {p.activeModule === 'drivetrain' && (
            <DynoAndGearChart
              dyno={p.dyno}
              drivetrain={p.drivetrainSpec}
              redlineRpm={p.tuning.redlineRpm}
              accel={p.accel}
              liveRpm={p.runtime.rpm}
              liveGear={p.runtime.gear}
              liveSpeedKmh={p.runtime.speedKmh}
            />
          )}

          {/* gear speed strip */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {p.tuning.gearRatios.map((gr, i) => {
              const speed = speedForRpm(p.drivetrainSpec, i, p.tuning.redlineRpm);
              const active = p.runtime.gear === i + 1 && p.running;
              return (
                <div
                  key={i}
                  className={`rounded-lg border px-3 py-2 font-mono text-xs transition ${
                    active
                      ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-300'
                      : 'border-slate-700/60 bg-slate-900/50 text-slate-400'
                  }`}
                >
                  <div className="text-[9px] uppercase tracking-widest text-slate-500">Gear {i + 1}</div>
                  <div className="text-sm font-semibold">{gr.toFixed(2)}:1</div>
                  <div className="text-[10px] text-slate-500">{speed.toFixed(0)} km/h @ redline</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: formula inspector */}
        <div className="order-3">
          <FormulaInspector entries={p.formulas} />
        </div>
      </div>
    </main>
  );
}



