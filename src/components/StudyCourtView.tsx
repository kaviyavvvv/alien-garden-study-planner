import { AlertCircle, AlertTriangle, Gavel, Loader2, RefreshCw, Upload } from 'lucide-react';
import type { CourtVerdict, StudyConfig, Subject } from '../types';
import type { TranslationKey } from '../lib/i18n';
import { computeCourtTotals, formatHours } from '../lib/scheduler';

interface StudyCourtViewProps {
  config: StudyConfig;
  argumentsMap: Record<string, string>;
  isLoadingArgs: boolean;
  argsError: string | null;
  onGenerateArguments: () => void;
  onSetVerdict: (subjectId: string, topicId: string, verdict: CourtVerdict) => void;
  onDeliverVerdict: () => void;
  onOpenUploadPortions?: () => void;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
}

export function StudyCourtView({
  config,
  argumentsMap,
  isLoadingArgs,
  argsError,
  onGenerateArguments,
  onSetVerdict,
  onDeliverVerdict,
  onOpenUploadPortions,
  t,
}: StudyCourtViewProps) {
  const unfinished: Array<{ subject: Subject; topic: Subject['topics'][number] }> = [];
  for (const subject of config.subjects) {
    for (const topic of subject.topics) {
      // Unfinished topics = not yet marked completed
      if (!topic.completed) {
        unfinished.push({ subject, topic });
      }
    }
  }

  const totals = computeCourtTotals(config.subjects, config);

  return (
    <div className="space-y-6">
      {/* Summary & Verdict Bar */}
      <section className="ag-card p-5 md:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 max-w-2xl">
            <h2 className="text-xl font-bold text-[#163020]">{t('courtTitle')}</h2>
            <p className="text-sm text-[#3B5242] leading-relaxed">
              {t('courtSubtitle')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenUploadPortions && (
              <button
                type="button"
                onClick={onOpenUploadPortions}
                className="ag-btn inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-semibold text-emerald-900 bg-amber-100/80 hover:bg-amber-200/80 border border-amber-300/60 rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{t('uploadPortionsShort')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onGenerateArguments}
              disabled={isLoadingArgs || unfinished.length === 0}
              className="ag-btn inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 text-xs font-semibold text-[#1F3A26] bg-white hover:bg-amber-50/70 border border-amber-200/90 rounded-xl whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              {isLoadingArgs ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5 text-emerald-700" />
              )}
              <span>{isLoadingArgs ? t('courtArgumentLoading') : t('generateArguments')}</span>
            </button>
          </div>
        </div>

        {/* Code-calculated hours & marks at risk */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
          <div className="space-y-0.5">
            <p className="text-xs text-slate-500">{t('chosenHoursLabel')}</p>
            <p
              className={`text-2xl font-semibold font-mono tabular-nums ${
                totals.overBudget ? 'text-red-700' : 'text-slate-900'
              }`}
            >
              {formatHours(totals.chosenHours)}{' '}
              <span className="text-sm font-sans font-normal text-slate-500">
                {t('hrsShort')}
              </span>
            </p>
          </div>
          <div className="space-y-0.5">
            <p className="text-xs text-slate-500">{t('availableHoursLabel')}</p>
            <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {formatHours(totals.availableStudyHours)}{' '}
              <span className="text-sm font-sans font-normal text-slate-500">
                {t('hrsShort')}
              </span>
            </p>
          </div>
          <div className="space-y-0.5">
            <p className="text-xs text-slate-500">{t('marksAtRiskLabel')}</p>
            <p
              className={`text-2xl font-semibold font-mono tabular-nums ${
                totals.marksAtRisk > 0 ? 'text-amber-700' : 'text-emerald-700'
              }`}
            >
              {totals.marksAtRisk}
              <span className="text-sm font-sans font-normal text-slate-500">
                {' '}/ {totals.totalMarks}
              </span>
            </p>
          </div>
        </div>

        {totals.overBudget && (
          <div
            role="alert"
            className="flex items-start gap-2.5 px-4 py-3 text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-xl"
          >
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              {t('courtOverBudget', { overflow: formatHours(totals.overflowHours) })}
            </span>
          </div>
        )}

        {argsError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-xl"
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
              <span>{argsError}</span>
            </span>
            <button
              type="button"
              onClick={onGenerateArguments}
              disabled={isLoadingArgs}
              className="min-h-[34px] px-3 py-1 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer shrink-0"
            >
              {t('retry')}
            </button>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onDeliverVerdict}
            disabled={config.subjects.every((s) => s.topics.length === 0)}
            className="ag-btn inline-flex items-center justify-center gap-2 min-h-[46px] px-6 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-2xl shadow-xs cursor-pointer disabled:opacity-50"
          >
            <Gavel className="w-4 h-4" />
            <span>{t('deliverVerdict')}</span>
          </button>
        </div>
      </section>

      {/* Character Cards for Each Unfinished Topic */}
      {unfinished.length === 0 ? (
        <div className="ag-card p-8 text-center text-sm text-[#3B5242]">
          {t('courtEmpty')}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {unfinished.map(({ subject, topic }) => {
            const arg = argumentsMap[topic.id];
            const skimHours = Math.max(0.5, Math.round((topic.hoursNeeded / 2) * 2) / 2);
            const effectiveHrs =
              topic.verdict === 'skip'
                ? 0
                : topic.verdict === 'skim'
                  ? skimHours
                  : topic.hoursNeeded;
            const topicRisk =
              topic.verdict === 'skip'
                ? topic.marks
                : topic.verdict === 'skim'
                  ? Math.round((topic.marks / 2) * 10) / 10
                  : 0;

            return (
              <article
                key={topic.id}
                className="ag-card p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="space-y-1">
                    <h3 className="text-base font-bold text-[#163020]">
                      {topic.title}
                    </h3>
                    <p className="text-xs text-[#4C6352] flex flex-wrap items-center gap-x-1.5 tabular-nums">
                      <span className="text-[#163020] font-semibold">{subject.name}</span>
                      <span aria-hidden="true">·</span>
                      <span>{topic.marks} {t('marksLabel').toLowerCase()}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{formatHours(topic.hoursNeeded)} {t('hrsShort')}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-semibold ${
                          topic.confidence === 'low'
                            ? 'text-red-700'
                            : topic.confidence === 'high'
                              ? 'text-emerald-700'
                              : 'text-amber-800'
                        }`}
                      >
                        {t(topic.confidence)} {t('confidenceLabel').toLowerCase()}
                      </span>
                    </p>
                  </div>

                  {/* Two-line Gemini Argument */}
                  <div className="bg-[#FFFBF0] border border-amber-200/70 rounded-xl px-3.5 py-2.5 text-sm text-[#1F3A26] leading-relaxed whitespace-pre-line min-h-[58px] flex items-center">
                    {isLoadingArgs && !arg ? (
                      <span className="inline-flex items-center gap-2 text-xs text-[#4C6352]">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                        {t('courtArgumentLoading')}
                      </span>
                    ) : arg ? (
                      <span>{arg}</span>
                    ) : (
                      <button
                        type="button"
                        onClick={onGenerateArguments}
                        className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                      >
                        {t('generateArguments')}
                      </button>
                    )}
                  </div>
                </div>

                {/* Verdict Controls */}
                <div className="space-y-2 pt-2 border-t border-amber-100">
                  <div className="grid grid-cols-3 gap-1.5 p-1 bg-amber-100/65 rounded-xl">
                    {(
                      [
                        { id: 'study', label: t('verdictStudy'), active: 'bg-white text-emerald-800 shadow-xs' },
                        { id: 'skim', label: t('verdictSkim'), active: 'bg-white text-amber-800 shadow-xs' },
                        { id: 'skip', label: t('verdictSkip'), active: 'bg-white text-red-700 shadow-xs' },
                      ] as const
                    ).map((btn) => {
                      const active = topic.verdict === btn.id;
                      return (
                        <button
                          key={btn.id}
                          type="button"
                          onClick={() => onSetVerdict(subject.id, topic.id, btn.id)}
                          className={`ag-btn min-h-[38px] px-2 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                            active ? btn.active : 'text-[#4C6352] hover:text-[#163020]'
                          }`}
                        >
                          {btn.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-slate-500 flex items-center justify-between tabular-nums px-0.5">
                    <span>
                      {formatHours(effectiveHrs)} {t('hrsShort')}
                    </span>
                    <span>
                      {topicRisk > 0 ? `~${topicRisk} marks at risk` : '0 marks at risk'}
                    </span>
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
