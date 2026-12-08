import type { ReactNode } from 'react';

interface StatCardProps {
  label: string;
  value: string | number;
  helper?: string;
  icon?: ReactNode;
  accent?: 'neutral' | 'emerald' | 'amber' | 'red' | 'sky';
}

export function StatCard({ label, value, helper, icon, accent = 'neutral' }: StatCardProps) {
  const iconTone =
    accent === 'emerald'
      ? 'text-emerald-700 bg-emerald-50 dark:text-emerald-400 dark:bg-emerald-950/60'
      : accent === 'amber'
        ? 'text-amber-700 bg-amber-50 dark:text-amber-400 dark:bg-amber-950/60'
        : accent === 'red'
          ? 'text-red-700 bg-red-50 dark:text-red-400 dark:bg-red-950/60'
          : accent === 'sky'
            ? 'text-sky-700 bg-sky-50 dark:text-sky-400 dark:bg-sky-950/60'
            : 'text-slate-700 bg-slate-100 dark:text-slate-300 dark:bg-slate-800';

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">{label}</p>
        <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
          {value}
        </p>
        {helper && (
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">{helper}</p>
        )}
      </div>
      {icon && <div className={`p-2.5 rounded-lg shrink-0 ${iconTone}`}>{icon}</div>}
    </div>
  );
}
