/**
 * Global telemetry header: preset selector, ignition switch, master throttle,
 * live RPM / speed readouts.
 */
import { Cpu, Activity, Gauge, Power, Settings2, Zap } from 'lucide-react';
import type { EnginePreset, TuningState } from '../../types/engineering';

interface TopTelemetryBarProps {
  readonly presets: readonly EnginePreset[];
  readonly presetId: string;
  readonly onSelectPreset: (id: string) => void;
  readonly tuning: TuningState;
  readonly onThrottle: (v: number) => void;
  readonly onToggleIgnition: () => void;
  readonly rpm: number;
  readonly speedKmh: number;
  readonly powerKw: number;
}

function Readout(props: {
  readonly label: string;
  readonly value: string;
  readonly unit: string;
  readonly accent: string;
  readonly icon: React.ReactNode;
}): React.JSX.Element {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-slate-700/60 bg-slate-900/70 px-3 py-1.5">
      <span className={props.accent}>{props.icon}</span>
      <div className="leading-tight">
        <div className="text-[9px] font-medium uppercase tracking-widest text-slate-500">
          {props.label}
        </div>
        <div className="font-mono text-sm font-semibold text-slate-100">
          {props.value}
          <span className="ml-1 text-[10px] font-normal text-slate-400">{props.unit}</span>
        </div>
      </div>
    </div>
  );
}

export default function TopTelemetryBar(props: TopTelemetryBarProps): React.JSX.Element {
  const { tuning } = props;
  const running = tuning.ignition === 'running';

  return (
    <header className="sticky top-0 z-20 border-b border-slate-700/60 bg-slate-950/90 backdrop-blur">
      <div className="mx-auto flex max-w-[1700px] flex-wrap items-center gap-3 px-4 py-2.5">
        {/* Brand */}
        <div className="flex items-center gap-2 pr-2">
          <div className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-orange-500 to-red-600 shadow-lg shadow-orange-900/40">
            <Cpu className="h-4.5 w-4.5 text-white" size={18} />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-bold tracking-wide text-slate-100">
              MECH<span className="text-orange-400">FORGE</span>
            </div>
            <div className="text-[9px] font-medium uppercase tracking-[0.2em] text-slate-500">
              Simulation Studio
            </div>
          </div>
        </div>

        {/* Preset selector */}
        <label className="flex items-center gap-2 rounded-lg border border-slate-700/60 bg-slate-900/70 px-2.5 py-1.5">
          <Settings2 size={14} className="text-slate-500" />
          <select
            className="max-w-[190px] bg-transparent font-mono text-xs text-slate-200 outline-none"
            value={props.presetId}
            onChange={(e) => props.onSelectPreset(e.target.value)}
          >
            {props.presets.map((p) => (
              <option key={p.id} value={p.id} className="bg-slate-900">
                {p.name}
              </option>
            ))}
          </select>
        </label>

        {/* Ignition */}
        <button
          type="button"
          onClick={props.onToggleIgnition}
          className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 font-mono text-xs font-semibold uppercase tracking-wider transition-all ${
            running
              ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.25)]'
              : 'border-slate-600/60 bg-slate-900/70 text-slate-400 hover:border-slate-500'
          }`}
        >
          <Power size={14} className={running ? 'animate-pulse' : ''} />
          {running ? 'IGN ON' : 'IGN OFF'}
        </button>

        {/* Master throttle */}
        <div className="flex min-w-[170px] flex-1 items-center gap-2 rounded-lg border border-slate-700/60 bg-slate-900/70 px-3 py-1.5">
          <Gauge size={14} className="shrink-0 text-orange-400" />
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(tuning.throttle * 100)}
            onChange={(e) => props.onThrottle(Number(e.target.value) / 100)}
            className="h-1 w-full accent-orange-500"
            aria-label="Master throttle"
          />
          <span className="w-12 shrink-0 text-right font-mono text-xs text-orange-300">
            {Math.round(tuning.throttle * 100)}%
          </span>
        </div>

        {/* Live readouts */}
        <Readout
          label="Engine"
          value={props.rpm.toFixed(0)}
          unit="rpm"
          accent={props.rpm > tuning.redlineRpm * 0.92 ? 'text-red-400' : 'text-cyan-400'}
          icon={<Activity size={14} />}
        />
        <Readout
          label="Vehicle"
          value={props.speedKmh.toFixed(0)}
          unit="km/h"
          accent="text-violet-400"
          icon={<Zap size={14} />}
        />
        <Readout
          label="Power"
          value={(props.powerKw * 1.341).toFixed(0)}
          unit="hp"
          accent="text-amber-400"
          icon={<Gauge size={14} />}
        />
      </div>
    </header>
  );
}
