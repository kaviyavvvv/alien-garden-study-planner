import { Trees } from 'lucide-react';
import type { Confidence, DayPlan, StudyConfig, TreeGrowth } from '../types';
import type { TranslationKey } from '../lib/i18n';
import {
  computeLeafState,
  formatHours,
  getEffectiveTopicHours,
  getPlanStats,
  getTodayStr,
  roundHalf,
} from '../lib/scheduler';

interface OverviewViewProps {
  days: DayPlan[];
  config: StudyConfig;
  treeGrowth: TreeGrowth;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
}

export function OverviewView({ days, config, treeGrowth, t }: OverviewViewProps) {
  const stats = getPlanStats(days);
  const allTasks = days.flatMap((d) => d.tasks);
  const allTopics = config.subjects.flatMap((s) => s.topics);
  const today = getTodayStr();

  const clearCount = allTopics.filter((tp) => Boolean(tp.completed)).length;
  const totalTopics = allTopics.length;
  const clearPct =
    totalTopics > 0 ? Math.round((clearCount / totalTopics) * 100) : treeGrowth.xp;

  let healthy = 0;
  let thirsty = 0;
  let wilting = 0;
  for (const tp of allTopics) {
    const st = computeLeafState(tp, today);
    if (st === 'healthy') healthy++;
    else if (st === 'wilting') wilting++;
    else thirsty++;
  }

  const subjectStats = config.subjects
    .filter((s) => s.name.trim())
    .map((subject) => {
      const tasks = allTasks.filter((tk) => tk.subjectId === subject.id);
      const total = roundHalf(tasks.reduce((s, tk) => s + tk.hours, 0));
      const done = roundHalf(
        tasks.filter((tk) => tk.status === 'done').reduce((s, tk) => s + tk.hours, 0),
      );
      const missed = tasks.filter((tk) => tk.status === 'missed').length;
      const pct = total > 0 ? Math.round((done / total) * 100) : 0;
      return { id: subject.id, name: subject.name, total, done, missed, pct };
    })
    .filter((s) => s.total > 0);

  const confidences: Confidence[] = ['low', 'medium', 'high'];
  const totalTopicHours = roundHalf(
    allTopics.reduce((sum, tp) => sum + getEffectiveTopicHours(tp), 0),
  );
  const confStats = confidences.map((conf) => {
    const topics = allTopics.filter((tp) => tp.confidence === conf);
    const total = roundHalf(
      topics.reduce((sum, tp) => sum + getEffectiveTopicHours(tp), 0),
    );
    const pct = totalTopicHours > 0 ? Math.round((total / totalTopicHours) * 100) : 0;
    return { conf, count: topics.length, total, pct };
  });

  const barColors: Record<Confidence, string> = {
    low: 'bg-red-600',
    medium: 'bg-amber-500',
    high: 'bg-emerald-600',
  };

  const totalCapacity = roundHalf(days.length * config.dailyHours);

  return (
    <div className="space-y-6">
      {/* Knowledge Tree Summary */}
      <section className="ag-card p-5 md:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Trees className="w-5 h-5 text-emerald-600" aria-hidden="true" />
            <h2 className="text-lg font-bold text-[#163020]">{t('treeGrowthLabel')}</h2>
          </div>
          <span className="text-sm font-mono tabular-nums font-bold text-emerald-700">
            {clearPct}% · {t('topicsGrownCount', { clear: clearCount, total: totalTopics })}
          </span>
        </div>

        <div className="h-3 w-full bg-amber-100/80 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-emerald-500 to-lime-500 rounded-full transition-all duration-500"
            style={{ width: `${clearPct}%` }}
          />
        </div>

        <div className="grid grid-cols-3 gap-4 pt-1">
          <div className="space-y-0.5">
            <p className="text-xs text-slate-500">{t('healthy')}</p>
            <p className="text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
              {healthy}
            </p>
          </div>
          <div className="space-y-0.5">
            <p className="text-xs text-slate-500">{t('thirsty')}</p>
            <p className="text-2xl font-semibold text-slate-700 font-mono tabular-nums">
              {thirsty}
            </p>
          </div>
          <div className="space-y-0.5">
            <p className="text-xs text-slate-500">{t('wilting')}</p>
            <p className="text-2xl font-semibold text-amber-700 font-mono tabular-nums">
              {wilting}
            </p>
          </div>
        </div>
      </section>

      {/* Schedule Summary Grid */}
      <section className="ag-card p-5 md:p-6 space-y-4">
        <h2 className="text-lg font-bold text-[#163020]">{t('timeBudget')}</h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
          <div className="space-y-1">
            <p className="text-xs text-slate-500">{t('totalStudyHours')}</p>
            <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {formatHours(stats.studyHours)}
              <span className="text-sm font-sans font-normal text-slate-500 ms-1">
                {t('hrsShort')}
              </span>
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-slate-500">{t('totalRevisionHours')}</p>
            <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {formatHours(stats.revisionHours)}
              <span className="text-sm font-sans font-normal text-slate-500 ms-1">
                {t('hrsShort')}
              </span>
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-slate-500">{t('totalCapacity')}</p>
            <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {formatHours(totalCapacity)}
              <span className="text-sm font-sans font-normal text-slate-500 ms-1">
                {t('hrsShort')}
              </span>
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-slate-500">{t('completedHours')}</p>
            <p className="text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
              {formatHours(stats.doneHours)}
              <span className="text-sm font-sans font-normal text-slate-500 ms-1">
                {t('hrsShort')}
              </span>
            </p>
          </div>
        </div>
      </section>

      {/* Progress by Subject & Confidence */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <section className="ag-card p-5 md:p-6 space-y-4">
          <h2 className="text-lg font-bold text-[#163020]">
            {t('subjectBreakdown')}
          </h2>
          {subjectStats.length === 0 ? (
            <p className="text-sm text-[#4C6352]">{t('emptyTimetableBody')}</p>
          ) : (
            <div className="space-y-4">
              {subjectStats.map((item) => (
                <div key={item.id} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-semibold text-[#163020] truncate">{item.name}</span>
                    <span className="text-xs text-[#4C6352] font-mono tabular-nums shrink-0">
                      {formatHours(item.done)} / {formatHours(item.total)} {t('hrsShort')} ·{' '}
                      {item.pct}%
                      {item.missed > 0 && (
                        <span className="text-red-700 ms-1.5">
                          ({t('missedCount', { count: item.missed })})
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="h-2.5 bg-amber-100/80 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 rounded-full transition-all duration-300"
                      style={{ width: `${item.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="ag-card p-5 md:p-6 space-y-4">
          <h2 className="text-lg font-bold text-[#163020]">
            {t('difficultyBreakdown')}
          </h2>
          <div className="space-y-4">
            {confStats.map((item) => (
              <div key={item.conf} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="font-medium text-slate-900">
                    {t(item.conf)}{' '}
                    <span className="text-xs font-normal text-slate-400">
                      ({item.count})
                    </span>
                  </span>
                  <span className="text-xs text-slate-500 font-mono tabular-nums">
                    {formatHours(item.total)} {t('hrsShort')} · {item.pct}%
                  </span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${barColors[item.conf]}`}
                    style={{ width: `${item.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
          {stats.totalTasks > 0 && stats.doneTasks === stats.totalTasks && (
            <div className="pt-3 border-t border-slate-100 space-y-0.5">
              <p className="text-sm font-semibold text-emerald-700">
                {t('allDoneHeading')}
              </p>
              <p className="text-xs text-slate-600">{t('allDoneBody')}</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
