import { useMemo, useState } from 'react';
import {
  Check,
  X,
  RotateCcw,
  Lightbulb,
  Loader2,
  RefreshCw,
  AlertCircle,
  BookOpen,
} from 'lucide-react';
import type { DayPlan, Difficulty, ScheduledTask, TaskStatus } from '../types';
import type { TranslationKey } from '../lib/i18n';
import { formatHours, getTodayStr, parseLocalDate } from '../lib/scheduler';

type StatusFilter = 'all' | 'pending' | 'done' | 'missed';

interface TimetableViewProps {
  days: DayPlan[];
  dailyHours: number;
  locale: string;
  tipsMap: Record<string, string>;
  loadingTipDates: Set<string>;
  isLoadingAllTips: boolean;
  tipError: string | null;
  onUpdateTaskStatus: (dayDate: string, taskId: string, status: TaskStatus) => void;
  onGenerateAllTips: () => void;
  onRefreshDayTip: (dayDate: string) => void;
  onOpenSubjects: () => void;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
}

function formatDisplayDate(dateStr: string, locale: string): string {
  try {
    const dt = parseLocalDate(dateStr);
    return new Intl.DateTimeFormat(locale, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    }).format(dt);
  } catch {
    return dateStr;
  }
}

function formatShortDay(dateStr: string, locale: string): { weekday: string; dayNum: string } {
  try {
    const dt = parseLocalDate(dateStr);
    return {
      weekday: new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(dt),
      dayNum: new Intl.DateTimeFormat(locale, { day: 'numeric' }).format(dt),
    };
  } catch {
    return { weekday: '', dayNum: dateStr.slice(-2) };
  }
}

export function TimetableView({
  days,
  dailyHours,
  locale,
  tipsMap,
  loadingTipDates,
  isLoadingAllTips,
  tipError,
  onUpdateTaskStatus,
  onGenerateAllTips,
  onRefreshDayTip,
  onOpenSubjects,
  t,
}: TimetableViewProps) {
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const today = getTodayStr();

  const visibleDays = useMemo(() => {
    const byDay = selectedDay ? days.filter((d) => d.date === selectedDay) : days;
    if (filter === 'all') return byDay;
    return byDay
      .map((d) => ({
        ...d,
        tasks: d.tasks.filter((task) => task.status === filter),
      }))
      .filter((d) => d.tasks.length > 0);
  }, [days, filter, selectedDay]);

  if (days.length === 0) {
    return (
      <div className="ag-card p-8 md:p-12 text-center space-y-4">
        <BookOpen className="w-9 h-9 text-emerald-600 mx-auto" />
        <div className="space-y-1 max-w-md mx-auto">
          <h2 className="text-xl font-bold text-[#163020]">{t('emptyTimetableTitle')}</h2>
          <p className="text-sm text-[#3B5242]">{t('emptyTimetableBody')}</p>
        </div>
        <button
          type="button"
          onClick={onOpenSubjects}
          className="ag-btn inline-flex items-center justify-center min-h-[46px] px-5 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-2xl shadow-xs cursor-pointer"
        >
          {t('navSubjects')}
        </button>
      </div>
    );
  }

  const filterButtons: Array<{ id: StatusFilter; label: string }> = [
    { id: 'all', label: t('allDays') },
    { id: 'pending', label: t('filterPending') },
    { id: 'done', label: t('filterDone') },
    { id: 'missed', label: t('filterMissed') },
  ];

  const difficultyTextColor: Record<Difficulty, string> = {
    hard: 'text-red-700',
    medium: 'text-amber-800',
    easy: 'text-emerald-700',
  };

  return (
    <div className="space-y-5">
      {/* Horizontal Day Scroller */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 md:mx-0 md:px-0">
        <button
          type="button"
          onClick={() => setSelectedDay(null)}
          className={`ag-btn min-h-[54px] px-4 py-2 rounded-2xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer border ${
            selectedDay === null
              ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
              : 'bg-white/92 text-[#1F3A26] border-amber-200/80 hover:border-amber-300'
          }`}
        >
          {t('allDays')}
        </button>

        {days.map((day) => {
          const { weekday, dayNum } = formatShortDay(day.date, locale);
          const isSelected = selectedDay === day.date;
          const isToday = day.date === today;
          const hasMissed = day.tasks.some((tk) => tk.status === 'missed');
          const allDone =
            day.tasks.length > 0 && day.tasks.every((tk) => tk.status === 'done');

          return (
            <button
              key={day.date}
              type="button"
              onClick={() => setSelectedDay(isSelected ? null : day.date)}
              className={`ag-btn min-w-[62px] min-h-[54px] px-2.5 py-1.5 rounded-2xl flex flex-col items-center justify-center shrink-0 cursor-pointer border ${
                isSelected
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                  : day.isRevision
                    ? 'bg-amber-50/90 text-[#163020] border-amber-300/80 hover:border-amber-400'
                    : 'bg-white/92 text-[#163020] border-amber-200/80 hover:border-emerald-300'
              }`}
            >
              <span
                className={`text-[11px] leading-tight ${
                  isSelected
                    ? 'text-emerald-100'
                    : isToday
                      ? 'text-emerald-700 font-bold'
                      : 'text-[#4C6352]'
                }`}
              >
                {weekday}
              </span>
              <span className="text-sm font-semibold tabular-nums leading-tight mt-0.5">
                {dayNum}
              </span>
              <span
                className={`text-[10px] leading-tight mt-0.5 ${
                  isSelected
                    ? 'text-slate-300'
                    : hasMissed
                      ? 'text-red-700 font-medium'
                      : allDone
                        ? 'text-emerald-700 font-medium'
                        : day.isRevision
                          ? 'text-amber-800'
                          : 'text-slate-400'
                }`}
              >
                {hasMissed
                  ? t('markMissed')
                  : allDone
                    ? t('markDone')
                    : day.isRevision
                      ? t('revisionTag')
                      : `${t('dayLabel', { day: day.dayNumber })}`}
              </span>
            </button>
          );
        })}
      </div>

      {/* Controls row: Segmented status filter + Get daily tips */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-amber-100/75 rounded-xl self-start overflow-x-auto max-w-full">
          {filterButtons.map((btn) => {
            const active = filter === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => setFilter(btn.id)}
                className={`min-h-[34px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white text-[#163020] shadow-xs'
                    : 'text-[#4C6352] hover:text-[#163020]'
                }`}
              >
                {btn.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onGenerateAllTips}
          disabled={isLoadingAllTips}
          className="ag-btn inline-flex items-center justify-center sm:justify-start gap-2 min-h-[40px] px-4 py-2 text-xs font-semibold text-[#1F3A26] bg-white/95 border border-amber-200/90 hover:bg-amber-50 rounded-xl whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
        >
          {isLoadingAllTips ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
          ) : (
            <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
          )}
          <span>{isLoadingAllTips ? t('generatingTips') : t('generateTips')}</span>
        </button>
      </div>

      {tipError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-xl"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            <span>
              {t('tipErrorPrefix')} {tipError}
            </span>
          </div>
          <button
            type="button"
            onClick={onGenerateAllTips}
            disabled={isLoadingAllTips}
            className="min-h-[34px] px-3 py-1 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer shrink-0 disabled:opacity-50"
          >
            {t('retry')}
          </button>
        </div>
      )}

      {/* Day-by-Day Cards */}
      {visibleDays.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
          {t('noTasksMatch')}
        </div>
      ) : (
        <div className="space-y-4">
          {visibleDays.map((day) => {
            const usedHours = day.tasks.reduce((sum, tk) => sum + tk.hours, 0);
            const isToday = day.date === today;
            const tip = tipsMap[day.date];
            const isTipLoading = loadingTipDates.has(day.date);

            return (
              <section
                key={day.date}
                className={`rounded-3xl border overflow-hidden shadow-[0_8px_26px_-18px_rgba(22,65,36,0.2)] ${
                  day.isRevision
                    ? 'bg-[#FFFBF0]/95 border-amber-300/80'
                    : 'bg-white/94 border-amber-200/70'
                }`}
              >
                {/* Day Header */}
                <div className="px-4 md:px-5 py-3.5 border-b border-slate-200/70 flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0">
                    <h2 className="text-base font-semibold text-slate-900">
                      {t('dayLabel', { day: day.dayNumber })}
                    </h2>
                    <span className="text-sm text-slate-500">
                      {formatDisplayDate(day.date, locale)}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span
                      className={`text-xs font-medium ${
                        day.isRevision
                          ? 'text-amber-800'
                          : isToday
                            ? 'text-blue-700'
                            : 'text-slate-500'
                      }`}
                    >
                      {day.isRevision
                        ? t('revisionDay')
                        : isToday
                          ? t('today')
                          : t('studyDay')}
                    </span>
                  </div>

                  <span className="font-mono tabular-nums text-xs text-slate-600 shrink-0">
                    {t('hoursOfMax', {
                      used: formatHours(usedHours),
                      max: formatHours(dailyHours),
                    })}
                  </span>
                </div>

                {/* Daily Gemini Study Tip Strip */}
                <div className="px-4 md:px-5 py-2.5 bg-[#FFFBF0]/90 border-b border-amber-100/80 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Lightbulb className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                    <div className="text-xs leading-relaxed text-[#2A4732] min-w-0">
                      <span className="font-bold text-[#163020] me-1.5">
                        {t('studyTip')}:
                      </span>
                      {isTipLoading ? (
                        <span className="inline-flex items-center gap-1.5 text-[#4C6352]">
                          <Loader2 className="w-3 h-3 animate-spin text-emerald-600" />
                          {t('generatingTips')}
                        </span>
                      ) : tip ? (
                        <span>{tip}</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onRefreshDayTip(day.date)}
                          className="text-emerald-700 font-semibold hover:underline cursor-pointer text-start"
                        >
                          {t('tipEmpty')}
                        </button>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRefreshDayTip(day.date)}
                    disabled={isTipLoading}
                    aria-label={t('refreshTip')}
                    title={t('refreshTip')}
                    className="min-h-[32px] min-w-[32px] flex items-center justify-center text-slate-400 hover:text-slate-800 rounded-md transition-colors shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isTipLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                {/* Tasks List */}
                {day.tasks.length === 0 ? (
                  <p className="px-4 md:px-5 py-6 text-sm text-slate-500">
                    {t('noTasksDay')}
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {day.tasks.map((task: ScheduledTask) => {
                      const isDone = task.status === 'done';
                      const isMissed = task.status === 'missed';

                      return (
                        <li
                          key={task.id}
                          className={`px-4 md:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 transition-colors ${
                            isDone
                              ? 'bg-emerald-50/40'
                              : isMissed
                                ? 'bg-red-50/45'
                                : 'hover:bg-slate-50/60'
                          }`}
                        >
                          <div className="min-w-0 space-y-1">
                            <p
                              className={`text-sm md:text-[15px] font-medium leading-snug ${
                                isDone
                                  ? 'text-slate-500 line-through'
                                  : 'text-slate-900'
                              }`}
                            >
                              {task.topicTitle}
                            </p>
                            {/* Zero-pill clean inline metadata */}
                            <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                              <span className="text-slate-700 font-medium">{task.subjectName}</span>
                              <span aria-hidden="true">·</span>
                              <span className={`font-medium ${difficultyTextColor[task.difficulty]}`}>
                                {t(task.difficulty)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                {formatHours(task.hours)}{' '}
                                {task.hours === 1 ? t('hrShort') : t('hrsShort')}
                              </span>
                              {task.partIndex && task.totalParts && task.totalParts > 1 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    {t('partOf', {
                                      part: task.partIndex,
                                      total: task.totalParts,
                                    })}
                                  </span>
                                </>
                              )}
                              {task.kind === 'revision' && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-amber-800 font-medium">
                                    {t('revisionTag')}
                                  </span>
                                </>
                              )}
                              {task.kind === 'gap' && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-sky-800 font-medium">
                                    {t('gapTag')}
                                  </span>
                                </>
                              )}
                              {task.rescheduled && !isDone && !isMissed && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-blue-700 font-medium">
                                    {t('rescheduledTag')}
                                  </span>
                                </>
                              )}
                            </p>
                            {task.kind === 'gap' && task.gapNote && (
                              <p className="text-xs text-sky-900 leading-snug">
                                {t('gapLabel')}: {task.gapNote}
                              </p>
                            )}
                          </div>

                          {/* Task action buttons (touch target >= 40px) */}
                          <div className="flex items-center gap-2 shrink-0">
                            {isDone ? (
                              <>
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 px-2">
                                  <Check className="w-3.5 h-3.5" />
                                  {t('markDone')}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => onUpdateTaskStatus(day.date, task.id, 'pending')}
                                  className="inline-flex items-center gap-1 min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg transition-colors cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>{t('undo')}</span>
                                </button>
                              </>
                            ) : isMissed ? (
                              <>
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 px-2">
                                  <X className="w-3.5 h-3.5" />
                                  {t('markMissed')}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => onUpdateTaskStatus(day.date, task.id, 'done')}
                                  className="inline-flex items-center gap-1 min-h-[38px] px-3 py-1.5 text-xs font-medium text-emerald-800 bg-white border border-emerald-200 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>{t('markDone')}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onUpdateTaskStatus(day.date, task.id, 'pending')}
                                  aria-label={t('undo')}
                                  className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] text-slate-500 hover:text-slate-900 bg-white border border-slate-200 rounded-lg transition-colors cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onUpdateTaskStatus(day.date, task.id, 'done')}
                                  className="inline-flex items-center justify-center gap-1.5 flex-1 sm:flex-none min-h-[40px] px-3.5 py-2 text-xs font-medium text-emerald-800 bg-white border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>{t('markDone')}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onUpdateTaskStatus(day.date, task.id, 'missed')}
                                  className="inline-flex items-center justify-center gap-1.5 flex-1 sm:flex-none min-h-[40px] px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-slate-200 hover:border-red-300 hover:bg-red-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  <span>{t('markMissed')}</span>
                                </button>
                              </>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
