/**
 * Tuning Control Deck — Part 1: shell, slider primitives, bottom end.
 */
import { useMemo } from 'react';
import { Car, SlidersHorizontal, Wind, Wrench } from 'lucide-react';
import type { EngineAspiration, FuelType, TuningState } from '../../types/engineering';

export interface TuningDeckProps {
  readonly tuning: TuningState;
  readonly onChange: (patch: Partial<TuningState>) => void;
  readonly onReset: () => void;
}

interface SliderProps {
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly unit: string;
  readonly onChange: (v: number) => void;
  readonly accent?: string;
  readonly disabled?: boolean;
  readonly hint?: string;
}

function Slider(p: SliderProps): React.JSX.Element {
  return (
    <label className={`block ${p.disabled ? 'opacity-40 pointer-events-none' : ''}`}>
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400" title={p.hint}>
          {p.label}
        </span>
        <span className={`font-mono text-xs font-semibold ${p.accent ?? 'text-slate-200'}`}>
          {p.value.toFixed(p.step < 1 ? (p.step < 0.1 ? 2 : 1) : 0)}
          <span className="ml-0.5 text-[9px] font-normal text-slate-500">{p.unit}</span>
        </span>
      </div>
      <input
        type="range"
        min={p.min}
        max={p.max}
        step={p.step}
        value={p.value}
        onChange={(e) => p.onChange(Number(e.target.value))}
        className="h-1 w-full cursor-pointer accent-orange-500"
      />
    </label>
  );
}

function Section(props: { readonly title: string; readonly icon: React.ReactNode; readonly children: React.ReactNode }): React.JSX.Element {
  return (
    <section className="rounded-xl border border-slate-700/60 bg-slate-900/50 p-3">
      <h3 className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-slate-300">
        <span className="text-orange-400">{props.icon}</span>
        {props.title}
      </h3>
      <div className="space-y-3">{props.children}</div>
    </section>
  );
}

const FUELS: readonly FuelType[] = ['Gasoline', 'Diesel', 'E85', 'Methanol'];
const ASPIRATIONS: readonly { readonly id: EngineAspiration; readonly label: string }[] = [
  { id: 'NaturallyAspirated', label: 'NA' },
  { id: 'Turbocharged', label: 'Turbo' },
  { id: 'TwinTurbo', label: 'Twin-Turbo' },
];

export default function TuningControlDeck(props: TuningDeckProps): React.JSX.Element {
  const { tuning } = props;
  const isNA = tuning.aspiration === 'NaturallyAspirated';

  const gearSliders = useMemo(
    () =>
      tuning.gearRatios.map((gr, i) => (
        <Slider
          key={i}
          label={`Gear ${i + 1}`}
          value={gr}
          min={0.5}
          max={5}
          step={0.01}
          unit=":1"
          accent="text-violet-300"
          onChange={(v) => {
            const next = [...tuning.gearRatios];
            next[i] = v;
            props.onChange({ gearRatios: next });
          }}
        />
      )),
    [tuning.gearRatios, props],
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between px-1">
        <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-slate-200">
          <SlidersHorizontal size={13} className="text-orange-400" />
          Tuning Control Deck
        </h2>
        <button
          type="button"
          onClick={props.onReset}
          className="flex items-center gap-1 rounded-md border border-slate-600/60 px-2 py-1 text-[10px] font-semibold text-slate-400 transition hover:border-orange-500/60 hover:text-orange-300"
        >
          <Wrench size={11} /> Reset Preset
        </button>
      </div>
      <BottomEndSection tuning={tuning} onChange={props.onChange} />
      <FuelInductionSection tuning={tuning} onChange={props.onChange} isNA={isNA} />
      <DrivetrainSection tuning={tuning} onChange={props.onChange} gearSliders={gearSliders} />
    </div>
  );
}

function BottomEndSection(props: { readonly tuning: TuningState; readonly onChange: TuningDeckProps['onChange'] }): React.JSX.Element {
  const { tuning } = props;
  return (
    <Section title="Bottom End" icon={<Car size={13} />}>
      <Slider label="Bore" value={tuning.bore} min={60} max={110} step={0.5} unit="mm" onChange={(bore) => props.onChange({ bore })} />
      <Slider label="Stroke" value={tuning.stroke} min={55} max={115} step={0.5} unit="mm" onChange={(stroke) => props.onChange({ stroke })} />
      <Slider label="Conrod Length" value={tuning.conrodLength} min={90} max={190} step={0.5} unit="mm" onChange={(conrodLength) => props.onChange({ conrodLength })} hint="Center-to-center rod length — sets rod ratio λ" />
      <Slider label="Cylinders" value={tuning.cylinders} min={1} max={12} step={1} unit="cyl" onChange={(cylinders) => props.onChange({ cylinders })} />
      <Slider label="Compression Ratio" value={tuning.compressionRatio} min={7} max={22} step={0.1} unit=":1" accent="text-amber-300" onChange={(compressionRatio) => props.onChange({ compressionRatio })} />
      <Slider label="Redline" value={tuning.redlineRpm} min={4000} max={9000} step={100} unit="rpm" onChange={(redlineRpm) => props.onChange({ redlineRpm })} />
    </Section>
  );
}

// FuelInductionSection and DrivetrainSection in Part 2 (below)

function FuelInductionSection(props: {
  readonly tuning: TuningState;
  readonly onChange: TuningDeckProps['onChange'];
  readonly isNA: boolean;
}): React.JSX.Element {
  const { tuning, isNA } = props;
  return (
    <Section title="Fuel & Induction" icon={<Wind size={13} />}>
      <div>
        <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Fuel</div>
        <div className="grid grid-cols-2 gap-1.5">
          {FUELS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => props.onChange({ fuel: f })}
              className={`rounded-md border px-2 py-1.5 text-[10px] font-semibold transition ${
                tuning.fuel === f
                  ? 'border-orange-500/70 bg-orange-500/15 text-orange-300'
                  : 'border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-500'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>
      <div>
        <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Aspiration</div>
        <div className="grid grid-cols-3 gap-1.5">
          {ASPIRATIONS.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => props.onChange({ aspiration: a.id })}
              className={`rounded-md border px-2 py-1.5 text-[10px] font-semibold transition ${
                tuning.aspiration === a.id
                  ? 'border-cyan-500/70 bg-cyan-500/15 text-cyan-300'
                  : 'border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-500'
              }`}
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>
      <Slider label="Boost Pressure Ratio" value={tuning.boostPressureRatio} min={1} max={4} step={0.05} unit="PR" accent="text-cyan-300" disabled={isNA} onChange={(boostPressureRatio) => props.onChange({ boostPressureRatio })} hint="Compressor pressure ratio P2/P1" />
      <Slider label="Compressor Efficiency" value={tuning.compressorEfficiency * 100} min={40} max={85} step={1} unit="%" accent="text-cyan-300" disabled={isNA} onChange={(v) => props.onChange({ compressorEfficiency: v / 100 })} />
      <Slider label="Intercooler Effectiveness" value={tuning.intercoolerEffectiveness * 100} min={0} max={95} step={1} unit="%" accent="text-cyan-300" disabled={isNA} onChange={(v) => props.onChange({ intercoolerEffectiveness: v / 100 })} />
      <Slider label="Ambient Temp" value={tuning.ambientTempC} min={-20} max={50} step={1} unit="°C" onChange={(ambientTempC) => props.onChange({ ambientTempC })} />
      <Slider label="Turbo Shaft Speed" value={tuning.shaftSpeedKrpm} min={0} max={260} step={5} unit="krpm" accent="text-cyan-300" disabled={isNA} onChange={(shaftSpeedKrpm) => props.onChange({ shaftSpeedKrpm })} />
    </Section>
  );
}

function DrivetrainSection(props: {
  readonly tuning: TuningState;
  readonly onChange: TuningDeckProps['onChange'];
  readonly gearSliders: React.JSX.Element[];
}): React.JSX.Element {
  const { tuning } = props;
  return (
    <Section title="Drivetrain & Vehicle" icon={<Car size={13} />}>
      {props.gearSliders}
      <Slider label="Final Drive" value={tuning.finalDrive} min={2} max={6} step={0.01} unit=":1" accent="text-violet-300" onChange={(finalDrive) => props.onChange({ finalDrive })} />
      <Slider label="Drivetrain Efficiency" value={tuning.drivetrainEfficiency * 100} min={80} max={98} step={0.5} unit="%" onChange={(v) => props.onChange({ drivetrainEfficiency: v / 100 })} />
      <Slider label="Tire Radius" value={tuning.tireRadius * 100} min={22} max={45} step={0.5} unit="cm" onChange={(v) => props.onChange({ tireRadius: v / 100 })} />
      <Slider label="Vehicle Mass" value={tuning.vehicleMass} min={700} max={3000} step={10} unit="kg" accent="text-rose-300" onChange={(vehicleMass) => props.onChange({ vehicleMass })} />
      <Slider label="Drag Coefficient Cd" value={tuning.dragCoefficient} min={0.2} max={0.6} step={0.005} unit="" accent="text-rose-300" onChange={(dragCoefficient) => props.onChange({ dragCoefficient })} />
      <Slider label="Frontal Area" value={tuning.frontalArea} min={1.4} max={3.6} step={0.05} unit="m²" accent="text-rose-300" onChange={(frontalArea) => props.onChange({ frontalArea })} />
      <Slider label="Rolling Resistance Crr" value={tuning.rollingResistance} min={0.006} max={0.03} step={0.001} unit="" accent="text-rose-300" onChange={(rollingResistance) => props.onChange({ rollingResistance })} />
    </Section>
  );
}

