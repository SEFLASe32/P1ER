/**
 * Live Engineering Formula Inspector — renders each governing equation
 * as KaTeX, then shows the real-time substituted numbers and result.
 */
import { useMemo } from 'react';
import katex from 'katex';
import { Sigma } from 'lucide-react';

export interface FormulaEntry {
  readonly id: string;
  readonly title: string;
  /** LaTeX of the symbolic formula */
  readonly latex: string;
  /** Human-readable variable definitions */
  readonly variables: readonly { readonly sym: string; readonly def: string }[];
  /** Symbolic substitution string with live numbers (plain text w/ unicode) */
  readonly substitution: string;
  /** Final result line */
  readonly result: string;
  readonly accent?: string;
}

export interface FormulaInspectorProps {
  readonly entries: readonly FormulaEntry[];
}

function Tex(props: { readonly latex: string; readonly display?: boolean }): React.JSX.Element {
  const html = useMemo(
    () =>
      katex.renderToString(props.latex, {
        displayMode: props.display ?? false,
        throwOnError: false,
        output: 'html',
      }),
    [props.latex, props.display],
  );
  // KaTeX HTML is generated locally from a trusted static string — no user input.
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

function FormulaCard(props: { readonly entry: FormulaEntry }): React.JSX.Element {
  const { entry } = props;
  return (
    <article className="rounded-xl border border-slate-700/60 bg-slate-900/60 p-3">
      <header className="mb-2 flex items-center gap-2">
        <Sigma size={13} className="text-emerald-400" />
        <h4 className="text-[11px] font-bold uppercase tracking-widest text-slate-200">{entry.title}</h4>
      </header>
      <div className="overflow-x-auto rounded-lg bg-slate-950/70 px-3 py-2 text-slate-100">
        <Tex latex={entry.latex} display />
      </div>
      <dl className="mt-2 space-y-0.5">
        {entry.variables.map((v) => (
          <div key={v.sym} className="flex gap-2 text-[10px] leading-snug">
            <dt className="w-16 shrink-0 font-mono text-orange-300">{v.sym}</dt>
            <dd className="text-slate-500">{v.def}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-2 rounded-lg border border-slate-700/50 bg-slate-950/50 px-3 py-1.5 font-mono text-[10px] leading-relaxed text-cyan-200">
        {entry.substitution}
      </div>
      <div className={`mt-1.5 rounded-lg px-3 py-1.5 font-mono text-xs font-bold ${entry.accent ?? 'bg-emerald-500/10 text-emerald-300'}`}>
        {entry.result}
      </div>
    </article>
  );
}

export default function FormulaInspector(props: FormulaInspectorProps): React.JSX.Element {
  return (
    <aside className="space-y-3">
      <h2 className="flex items-center gap-2 px-1 text-xs font-bold uppercase tracking-widest text-slate-200">
        <Sigma size={13} className="text-emerald-400" />
        Formula Inspector
      </h2>
      {props.entries.map((e) => (
        <FormulaCard key={e.id} entry={e} />
      ))}
    </aside>
  );
}
