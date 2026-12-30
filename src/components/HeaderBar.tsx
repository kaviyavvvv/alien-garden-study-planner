import {
  Trees,
  Gavel,
  CalendarDays,
  BookOpen,
  BarChart3,
  RefreshCw,
} from 'lucide-react';
import type { TranslationKey } from '../lib/i18n';

export type ActiveTab = 'tree' | 'court' | 'timetable' | 'subjects' | 'overview' | 'portions';

interface HeaderBarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  onReplan: () => void;
  missedCount: number;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
}

export function HeaderBar({
  activeTab,
  onTabChange,
  onReplan,
  missedCount,
  t,
}: HeaderBarProps) {
  const navItems: Array<{ id: ActiveTab; label: string; icon: typeof CalendarDays }> = [
    { id: 'tree', label: t('navTree'), icon: Trees },
    { id: 'court', label: t('navCourt'), icon: Gavel },
    { id: 'timetable', label: t('navTimetable'), icon: CalendarDays },
    { id: 'subjects', label: t('navSubjects'), icon: BookOpen },
    { id: 'overview', label: t('navOverview'), icon: BarChart3 },
  ];

  return (
    <>
      <header className="sticky top-0 z-30 h-14 md:h-16 bg-[#FFFDF7]/88 backdrop-blur-md border-b border-amber-200/70">
        <div className="max-w-5xl mx-auto h-full px-4 md:px-6 flex items-center justify-between gap-4 md:gap-8">
          <button
            type="button"
            onClick={() => onTabChange('tree')}
            className="ag-btn text-lg md:text-xl font-bold tracking-tight text-[#163020] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-600 rounded-lg inline-flex items-center gap-2"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <span className="w-8 h-8 rounded-xl bg-amber-100 border border-amber-200 flex items-center justify-center shrink-0">
              <Trees className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            </span>
            <span>{t('appName')}</span>
          </button>

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTabChange(item.id)}
                  className={`relative py-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-600 rounded ${
                    isActive
                      ? 'text-[#163020] font-bold'
                      : 'text-[#4C6352] hover:text-[#163020]'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[17px] h-[3px] rounded-full bg-gradient-to-r from-emerald-500 to-amber-400"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onReplan}
              className="ag-btn inline-flex items-center gap-2 min-h-[40px] px-3.5 md:px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
            >
              <RefreshCw className="w-4 h-4 shrink-0" />
              <span>{t('replan')}</span>
              {missedCount > 0 && (
                <span className="font-mono tabular-nums text-xs text-amber-200">
                  ({missedCount})
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[#FFFDF7]/94 backdrop-blur-md border-t border-amber-200/80 pb-safe"
      >
        <div className="grid grid-cols-5 h-14">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors cursor-pointer ${
                  isActive ? 'text-emerald-700 font-bold' : 'text-[#546B5A]'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={isActive ? 2.3 : 1.75} />
                <span className="text-[10px] leading-tight whitespace-nowrap truncate max-w-[68px]">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
