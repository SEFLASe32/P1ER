/**
 * Module navigation between the 4 engineering workspaces.
 */
import { Cog, Flame, Gauge, Wind } from 'lucide-react';
import type { ModuleId } from '../../types/engineering';

const MODULES: readonly { readonly id: ModuleId; readonly label: string; readonly icon: React.ReactNode }[] = [
  { id: 'kinematics', label: 'Engine Kinematics', icon: <Cog size={14} /> },
  { id: 'thermo', label: 'Thermodynamic Cycle', icon: <Flame size={14} /> },
  { id: 'turbo', label: 'Turbo Air Path', icon: <Wind size={14} /> },
  { id: 'drivetrain', label: 'Drivetrain Dynamics', icon: <Gauge size={14} /> },
];

interface ModuleTabsProps {
  readonly active: ModuleId;
  readonly onChange: (id: ModuleId) => void;
}

export default function ModuleTabs(props: ModuleTabsProps): React.JSX.Element {
  return (
    <nav className="flex flex-wrap gap-1.5 rounded-xl border border-slate-700/60 bg-slate-900/60 p-1.5">
      {MODULES.map((m) => {
        const active = m.id === props.active;
        return (
          <button
            key={m.id}
            type="button"
            onClick={() => props.onChange(m.id)}
            className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold tracking-wide transition-all ${
              active
                ? 'bg-gradient-to-b from-orange-500 to-orange-600 text-white shadow-md shadow-orange-900/40'
                : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
            }`}
          >
            {m.icon}
            {m.label}
          </button>
        );
      })}
    </nav>
  );
}
