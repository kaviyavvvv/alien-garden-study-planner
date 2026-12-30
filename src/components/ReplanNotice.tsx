import { AlertTriangle, CheckCircle2, X, ArrowUpRight } from 'lucide-react';
import type { OverflowItem, ReplanReport } from '../types';
import type { TranslationKey } from '../lib/i18n';
import { formatHours } from '../lib/scheduler';

interface ReplanNoticeProps {
  report: ReplanReport;
  dailyHours: number;
  onDismiss: () => void;
  onOpenSubjects: () => void;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
}

export function ReplanNotice({
  report,
  dailyHours,
  onDismiss,
  onOpenSubjects,
  t,
}: ReplanNoticeProps) {
  if (report.cannotFit) {
    return (
      <section
        role="alert"
        className="bg-amber-50/90 border border-amber-300/80 rounded-2xl p-4 md:p-5 space-y-4 shadow-xs"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1 min-w-0">
              <h2 className="text-base font-semibold text-slate-900">
                {t('replanCannotFitTitle')}
              </h2>
              <p className="text-sm text-slate-700 leading-relaxed">
                {t('replanCannotFitBody', {
                  needed: formatHours(report.neededHours),
                  available: formatHours(report.availableHours),
                  overflow: formatHours(report.overflowHours),
                  recommended: formatHours(report.recommendedDailyHours),
                })}
              </p>
              {report.usedRevisionDays && (
                <p className="text-xs text-amber-800">{t('replanUsedRevision')}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label={t('dismiss')}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <PriorityList items={report.prioritizeList} t={t} />

        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={onOpenSubjects}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100/80 rounded-lg transition-colors cursor-pointer"
          >
            <span>{t('examSettings')}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      role="status"
      className="bg-emerald-50/90 border border-emerald-200 rounded-2xl p-4 flex items-start justify-between gap-3 shadow-xs"
    >
      <div className="flex items-start gap-3 min-w-0">
        <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <h2 className="text-sm font-semibold text-slate-900">
            {t('replanSuccessTitle')}
          </h2>
          <p className="text-sm text-slate-700">
            {report.movedCount > 0
              ? t('replanSuccessBody', {
                  count: report.movedCount,
                  hours: formatHours(dailyHours),
                })
              : t('replanNoChange')}
          </p>
          {report.usedRevisionDays && (
            <p className="text-xs text-emerald-800">{t('replanUsedRevision')}</p>
          )}
        </div>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={t('dismiss')}
        className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </section>
  );
}

export function PriorityList({
  items,
  t,
}: {
  items: OverflowItem[];
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
}) {
  if (items.length === 0) return null;

  return (
    <div className="pt-2 border-t border-amber-200/80 space-y-2">
      <h3 className="text-xs font-semibold text-slate-800">
        {t('prioritizeHeading')}
      </h3>
      <ol className="divide-y divide-amber-200/60">
        {items.map((item) => {
          const reasonKey: TranslationKey =
            item.reason === 'high_impact'
              ? 'prioritizeHighImpact'
              : item.reason === 'core'
                ? 'prioritizeCore'
                : 'prioritizeQuickWin';
          const diffColor =
            item.difficulty === 'hard'
              ? 'text-red-700'
              : item.difficulty === 'medium'
                ? 'text-amber-800'
                : 'text-emerald-700';

          return (
            <li
              key={item.topicId}
              className="py-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 text-sm"
            >
              <div className="flex items-baseline gap-2.5 min-w-0">
                <span className="font-mono tabular-nums text-xs text-amber-800 w-5 shrink-0">
                  {item.priorityRank}.
                </span>
                <div className="min-w-0">
                  <span className="font-medium text-slate-900">{item.topicTitle}</span>
                  <span className="text-xs text-slate-500 ms-2">
                    {item.subjectName} ·{' '}
                    <span className={diffColor}>{t(item.difficulty)}</span>
                  </span>
                </div>
              </div>
              <div className="text-xs text-slate-600 tabular-nums shrink-0 ps-7 sm:ps-0">
                {t(reasonKey)} · {formatHours(item.remainingHours)} {t('hrsShort')}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
