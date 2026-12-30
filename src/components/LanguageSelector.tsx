import { useState, useRef, useEffect } from 'react';
import { Globe, Check, ChevronDown } from 'lucide-react';
import { LANGUAGE_OPTIONS, getLanguageMeta } from '../lib/i18n';

interface LanguageSelectorProps {
  languageCode: string;
  onSelectLanguage: (code: string) => void;
}

export function LanguageSelector({
  languageCode,
  onSelectLanguage,
}: LanguageSelectorProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const current = getLanguageMeta(languageCode);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="ag-btn inline-flex items-center gap-2 min-h-[40px] px-3.5 py-1.5 text-sm font-medium text-[#1F3A26] bg-white/90 border border-amber-200/80 hover:border-amber-300 hover:bg-amber-50/70 rounded-xl whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
        aria-expanded={open}
        aria-haspopup="listbox"
      >
        <Globe className="w-4 h-4 text-emerald-700 shrink-0" />
        <span className="max-w-[120px] truncate">{current.label}</span>
        <ChevronDown className="w-3.5 h-3.5 text-[#546B5A] shrink-0" />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute end-0 mt-2 w-64 max-w-[calc(100vw-2rem)] bg-[#FFFDF8] border border-amber-200 rounded-2xl shadow-xl z-50 overflow-hidden"
        >
          <div className="max-h-80 overflow-y-auto py-1">
            {LANGUAGE_OPTIONS.map((lang) => {
              const active = languageCode === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  role="option"
                  aria-selected={active}
                  dir={lang.dir}
                  onClick={() => {
                    onSelectLanguage(lang.code);
                    setOpen(false);
                  }}
                  className={`w-full min-h-[40px] px-3.5 py-2 flex items-center justify-between gap-2 text-sm text-start transition-colors cursor-pointer ${
                    active
                      ? 'bg-emerald-50 text-emerald-900 font-semibold'
                      : 'text-[#1F3A26] hover:bg-amber-50/80'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="truncate">{lang.label}</span>
                    {lang.label !== lang.englishName && (
                      <span className="text-xs text-[#546B5A] truncate" dir="ltr">
                        {lang.englishName}
                      </span>
                    )}
                  </span>
                  {active && <Check className="w-4 h-4 text-emerald-700 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
