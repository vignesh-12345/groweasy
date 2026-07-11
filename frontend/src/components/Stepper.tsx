import { Check } from 'lucide-react';
import clsx from 'clsx';

const STEPS = ['Upload', 'Preview', 'Import', 'Results'] as const;
export type StepIndex = 0 | 1 | 2 | 3;

export function Stepper({ current }: { current: StepIndex }) {
  return (
    <ol className="flex flex-wrap items-center gap-2">
      {STEPS.map((label, i) => {
        const state = i < current ? 'done' : i === current ? 'active' : 'upcoming';
        return (
          <li key={label} className="flex items-center gap-2">
            <div
              className={clsx(
                'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-medium transition',
                state === 'done' && 'bg-ember-500 text-white',
                state === 'active' && 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900',
                state === 'upcoming' && 'bg-zinc-100 text-zinc-400 dark:bg-zinc-800 dark:text-zinc-600'
              )}
            >
              {state === 'done' ? <Check className="h-3.5 w-3.5" /> : i + 1}
            </div>
            <span
              className={clsx(
                'text-xs font-medium',
                state === 'upcoming' ? 'text-zinc-400 dark:text-zinc-600' : 'text-zinc-700 dark:text-zinc-300'
              )}
            >
              {label}
            </span>
            {i < STEPS.length - 1 && <div className="mx-1 h-px w-6 bg-zinc-200 dark:bg-zinc-800" />}
          </li>
        );
      })}
    </ol>
  );
}
