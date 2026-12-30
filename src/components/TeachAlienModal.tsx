import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  HelpCircle,
  Loader2,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  AcademicProfile,
  AlienRating,
  ModelAnswer,
  Subject,
  TeachSessionResult,
  TeachTurn,
  Topic,
} from '../types';
import type { TranslationKey } from '../lib/i18n';

interface TeachAlienModalProps {
  subject: Subject;
  topic: Topic;
  languageName: string;
  languageCode: string;
  academic: AcademicProfile;
  isRtl: boolean;
  onClose: () => void;
  onRated: (result: TeachSessionResult, modelAnswerText?: string) => void;
  onMarkModelAnswerSeen: (modelAnswerText: string) => void;
  effectsEnabled?: boolean;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
}

function AlienMiniAvatar({
  eyeOffset = { x: 0, y: 0 },
}: {
  eyeOffset?: { x: number; y: number };
}) {
  return (
    <div
      className="w-10 h-10 rounded-2xl bg-amber-100/90 border border-amber-200 flex items-center justify-center shrink-0"
      aria-hidden="true"
    >
      <svg viewBox="0 0 40 40" className="w-8 h-8">
        <line x1="15" y1="11" x2="11.5" y2="4.5" stroke="#059669" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="11.5" cy="4.2" r="2.5" fill="#FACC15" stroke="#D97706" strokeWidth="0.6" />
        <line x1="25" y1="11" x2="28.5" y2="4.5" stroke="#059669" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="28.5" cy="4.2" r="2.5" fill="#FACC15" stroke="#D97706" strokeWidth="0.6" />
        <ellipse cx="20" cy="22" rx="13" ry="12" fill="#22C55E" />
        <ellipse cx="12.5" cy="24.5" rx="2.4" ry="1.5" fill="#FDA4AF" opacity="0.7" />
        <ellipse cx="27.5" cy="24.5" rx="2.4" ry="1.5" fill="#FDA4AF" opacity="0.7" />
        {/* Eye whites */}
        <ellipse cx="15" cy="19.8" rx="3.4" ry="3.8" fill="#FFFFFF" />
        <ellipse cx="25" cy="19.8" rx="3.4" ry="3.8" fill="#FFFFFF" />
        {/* Cursor-tracking pupils */}
        <g style={{ transform: `translate(${eyeOffset.x.toFixed(2)}px, ${eyeOffset.y.toFixed(2)}px)`, transition: 'transform 90ms ease-out' }}>
          <ellipse cx="15" cy="19.8" rx="2.0" ry="2.3" fill="#0F172A" />
          <ellipse cx="25" cy="19.8" rx="2.0" ry="2.3" fill="#0F172A" />
          <circle cx="15.8" cy="18.7" r="0.8" fill="#FFFFFF" />
          <circle cx="25.8" cy="18.7" r="0.8" fill="#FFFFFF" />
        </g>
        <path
          d="M15 26.2 Q20 30.8 25 26.2"
          stroke="#064E3B"
          strokeWidth="2"
          strokeLinecap="round"
          fill="none"
        />
      </svg>
    </div>
  );
}

export function TeachAlienModal({
  subject,
  topic,
  languageName,
  languageCode,
  academic,
  isRtl,
  onClose,
  onRated,
  onMarkModelAnswerSeen,
  effectsEnabled = true,
  t,
}: TeachAlienModalProps) {
  const [turns, setTurns] = useState<TeachTurn[]>([]);
  const [questionsAsked, setQuestionsAsked] = useState(0);
  const [draft, setDraft] = useState('');
  const [lastFailedDraft, setLastFailedDraft] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const [sessionResult, setSessionResult] = useState<TeachSessionResult | null>(null);
  const [stuckMode, setStuckMode] = useState(false);

  const [modelAnswer, setModelAnswer] = useState<ModelAnswer | null>(null);
  const [modelAnswerLoading, setModelAnswerLoading] = useState(false);
  const [modelAnswerError, setModelAnswerError] = useState<string | null>(null);
  const [shownAnswerText, setShownAnswerText] = useState<string>(topic.modelAnswerText || '');

  // 3 Quick Study Tips state (via server-side /api/topic-focus)
  const [quickTips, setQuickTips] = useState<string[]>([]);
  const [tipsLoading, setTipsLoading] = useState(false);
  const [tipsError, setTipsError] = useState<string | null>(null);

  // Cursor-tracking pupils for the friendly alien
  const modalRef = useRef<HTMLDivElement>(null);
  const [eyeOffset, setEyeOffset] = useState({ x: 0, y: 0 });

  useEffect(() => {
    if (!effectsEnabled || typeof window === 'undefined') {
      setEyeOffset({ x: 0, y: 0 });
      return;
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || !modalRef.current) return;
      const rect = modalRef.current.getBoundingClientRect();
      const dx = e.clientX - (rect.left + 44);
      const dy = e.clientY - (rect.top + 38);
      const dist = Math.hypot(dx, dy) || 1;
      const max = 1.25;
      setEyeOffset({
        x: (dx / dist) * Math.min(max, dist / 90),
        y: (dy / dist) * Math.min(max, dist / 90),
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [effectsEnabled]);

  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns.length, sessionResult, modelAnswer, isSending, modelAnswerLoading]);

  async function fetchQuickTips() {
    setTipsError(null);
    setTipsLoading(true);
    try {
      const res = await fetch('/api/topic-focus', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: languageName,
          academic,
          subject: subject.name,
          unit: topic.unit || '',
          topic: topic.title,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        studyTips?: string[];
      };
      if (!res.ok || !Array.isArray(data.studyTips) || data.studyTips.length === 0) {
        throw new Error(data.error || 'Could not load quick study tips.');
      }
      setQuickTips(data.studyTips.slice(0, 3));
    } catch (err) {
      setTipsError(
        err instanceof Error ? err.message : 'Unable to reach Gemini right now.',
      );
    } finally {
      setTipsLoading(false);
    }
  }

  async function fetchModelAnswer(markAsStuck: boolean) {
    setModelAnswerError(null);
    setModelAnswerLoading(true);
    try {
      const res = await fetch('/api/model-answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: languageName,
          academic,
          subjectName: subject.name,
          topicTitle: topic.title,
          marks: topic.marks,
          confidence: topic.confidence,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        explanation?: string;
        keyPoints?: string[];
        example?: string;
        unsure?: boolean;
        unsureNote?: string;
      };
      if (!res.ok || !data.explanation) {
        throw new Error(data.error || 'Could not load model answer.');
      }

      const answerObj: ModelAnswer = {
        explanation: data.explanation,
        keyPoints: Array.isArray(data.keyPoints) ? data.keyPoints : [],
        example: data.example || '',
        unsure: Boolean(data.unsure),
        unsureNote: data.unsureNote || '',
        languageCode,
      };
      const flatText = [
        answerObj.explanation,
        ...answerObj.keyPoints,
        answerObj.example,
      ].join(' ');

      setModelAnswer(answerObj);
      setShownAnswerText(flatText);
      onMarkModelAnswerSeen(flatText);

      if (markAsStuck) {
        setStuckMode(true);
        const stuckResult: TeachSessionResult = {
          rating: 'not_yet',
          feedback: t('tryAgainLater'),
          gap: topic.title,
        };
        setSessionResult(stuckResult);
        onRated(stuckResult, flatText);
      }
    } catch (err) {
      setModelAnswerError(
        err instanceof Error ? err.message : 'Unable to reach Gemini right now.',
      );
    } finally {
      setModelAnswerLoading(false);
    }
  }

  async function submitExplanation(rawText: string) {
    const cleaned = rawText.trim();
    if (!cleaned || isSending) return;
    setSendError(null);
    setLastFailedDraft(cleaned);
    setIsSending(true);

    try {
      const res = await fetch('/api/teach-alien', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: languageName,
          academic,
          subjectName: subject.name,
          topicTitle: topic.title,
          history: turns,
          message: cleaned,
          questionsAsked,
          modelAnswerText: shownAnswerText,
        }),
      });

      const data = (await res.json()) as {
        error?: string;
        mode?: 'question' | 'rating';
        questionNumber?: number;
        reply?: string;
        rating?: AlienRating;
        feedback?: string;
        gap?: string;
        copiedDetected?: boolean;
      };

      if (!res.ok) {
        throw new Error(data.error || 'Could not reach Gemini.');
      }

      if (data.mode === 'rating' && data.rating) {
        const result: TeachSessionResult = {
          rating: data.rating,
          feedback: data.feedback || '',
          gap: data.gap || '',
          copiedDetected: Boolean(data.copiedDetected),
        };
        setTurns((prev) => [
          ...prev,
          { role: 'user', content: cleaned },
          { role: 'alien', content: result.feedback },
        ]);
        setDraft('');
        setLastFailedDraft(null);
        setSessionResult(result);
        onRated(result, shownAnswerText || undefined);
      } else if (data.reply) {
        setTurns((prev) => [
          ...prev,
          { role: 'user', content: cleaned },
          { role: 'alien', content: data.reply as string },
        ]);
        setQuestionsAsked(data.questionNumber ?? questionsAsked + 1);
        setDraft('');
        setLastFailedDraft(null);
      } else {
        throw new Error('Unexpected response from Gemini. Please retry.');
      }
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Unable to reach Gemini.');
      // Preserve exactly what the student typed
      setDraft(cleaned);
    } finally {
      setIsSending(false);
    }
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    void submitExplanation(draft);
  }

  const ratingLabel: Record<AlienRating, { label: string; style: string }> = {
    clear: { label: t('ratingClear'), style: 'text-emerald-800 bg-emerald-50 border-emerald-200' },
    partly: { label: t('ratingPartly'), style: 'text-amber-900 bg-amber-50 border-amber-200' },
    not_yet: { label: t('ratingNotYet'), style: 'text-red-800 bg-red-50 border-red-200' },
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="teach-alien-title"
    >
      <div
        ref={modalRef}
        dir={isRtl ? 'rtl' : 'ltr'}
        className="ag-page-enter w-full sm:max-w-xl bg-[#FFFDF8] rounded-t-3xl sm:rounded-3xl border border-amber-200/80 shadow-2xl flex flex-col max-h-[90vh] overflow-hidden"
      >
        {/* Sheet Header */}
        <div className="px-5 py-4 border-b border-amber-100 bg-gradient-to-r from-[#FFF9E6] to-[#F2FBF0] flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <AlienMiniAvatar eyeOffset={eyeOffset} />
            <div className="min-w-0 space-y-0.5">
              <h2 id="teach-alien-title" className="text-base font-bold text-[#163020] truncate">
                {t('alienTitle')}: {topic.title}
              </h2>
              <p className="text-xs text-slate-500">
                {subject.name} · {questionsAsked > 0 && !sessionResult ? t('questionsProgress', { current: questionsAsked }) : t('alienSubtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('close')}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center text-slate-400 hover:text-slate-900 rounded-lg cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Conversation Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Optional 3 quick study tips before teaching */}
          {turns.length === 0 && !sessionResult && (
            <div className="space-y-2">
              {quickTips.length === 0 && !tipsLoading && (
                <button
                  type="button"
                  onClick={() => void fetchQuickTips()}
                  className="ag-btn inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-amber-900 bg-amber-100/80 hover:bg-amber-200/80 border border-amber-300/60 rounded-xl cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-700" />
                  <span>{t('showThreeTips')}</span>
                </button>
              )}

              {tipsLoading && (
                <div className="inline-flex items-center gap-2 px-3.5 py-2 text-xs text-[#3B5242] bg-[#FFFBF0] border border-amber-200/80 rounded-xl">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                  <span>{t('loadingTips')}</span>
                </div>
              )}

              {tipsError && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl"
                >
                  <span>{tipsError}</span>
                  <button
                    type="button"
                    onClick={() => void fetchQuickTips()}
                    className="font-semibold underline cursor-pointer"
                  >
                    {t('retry')}
                  </button>
                </div>
              )}

              {quickTips.length > 0 && (
                <div className="bg-amber-50/90 border border-amber-200/90 rounded-2xl p-3.5 space-y-1.5">
                  <p className="text-xs font-bold text-amber-900 inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                    {t('tipsReadyLabel')}
                  </p>
                  <ul className="list-disc ps-5 space-y-1 text-xs text-[#163020] leading-relaxed">
                    {quickTips.map((tip, i) => (
                      <li key={i}>{tip}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {turns.length === 0 && !sessionResult && (
            <div className="flex items-start gap-2.5">
              <AlienMiniAvatar eyeOffset={eyeOffset} />
              <div className="bg-emerald-50/70 border border-emerald-100 rounded-2xl px-4 py-3 text-sm text-slate-800 leading-relaxed">
                {t('alienSubtitle')}
              </div>
            </div>
          )}

          {turns.map((turn, idx) => (
            <div
              key={idx}
              className={`flex gap-2.5 ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {turn.role === 'alien' && <AlienMiniAvatar eyeOffset={eyeOffset} />}
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                  turn.role === 'user'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[#FFF7E2] border border-amber-200/70 text-[#163020]'
                }`}
              >
                {turn.content}
              </div>
            </div>
          ))}

          {isSending && (
            <div className="flex items-center gap-2.5">
              <AlienMiniAvatar eyeOffset={eyeOffset} />
              <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-slate-100 text-sm text-slate-600">
                <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
                <span>{t('alienThinking')}</span>
              </div>
            </div>
          )}

          {/* Session Rating Card */}
          {sessionResult && (
            <div className={`border rounded-xl p-4 space-y-2.5 ${ratingLabel[sessionResult.rating].style}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold">
                  <CheckCircle2 className="w-4 h-4" />
                  {ratingLabel[sessionResult.rating].label}
                </span>
                {sessionResult.copiedDetected && (
                  <span className="text-xs font-medium">
                    Copied text cannot count as Clear
                  </span>
                )}
              </div>
              {sessionResult.feedback && !stuckMode && (
                <p className="text-sm leading-relaxed">{sessionResult.feedback}</p>
              )}
              {sessionResult.gap && (
                <p className="text-xs leading-relaxed">
                  <strong>{t('gapLabel')}:</strong> {sessionResult.gap}
                </p>
              )}
              {stuckMode ? (
                <p className="text-xs leading-relaxed">{t('tryAgainLater')}</p>
              ) : (
                <p className="text-xs opacity-80">{t('gapAddedTomorrow')}</p>
              )}

              {/* Show answer button after rating */}
              {!modelAnswer && (
                <button
                  type="button"
                  onClick={() => void fetchModelAnswer(false)}
                  disabled={modelAnswerLoading}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-slate-900 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {modelAnswerLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <BookOpen className="w-3.5 h-3.5" />
                  )}
                  <span>{modelAnswerLoading ? t('loadingAnswer') : t('showAnswer')}</span>
                </button>
              )}
            </div>
          )}

          {/* Model Answer Loading */}
          {modelAnswerLoading && !sessionResult && (
            <div className="flex items-center gap-2 text-sm text-[#3B5242] px-3 py-2 bg-[#FFFBF0] border border-amber-100 rounded-xl">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
              <span>{t('loadingAnswer')}</span>
            </div>
          )}

          {/* Model Answer Error + Retry */}
          {modelAnswerError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl"
            >
              <span>{modelAnswerError}</span>
              <button
                type="button"
                onClick={() => void fetchModelAnswer(stuckMode)}
                className="font-semibold underline cursor-pointer"
              >
                {t('retry')}
              </button>
            </div>
          )}

          {/* Displayed Model Answer */}
          {modelAnswer && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3 text-sm text-slate-800">
              <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 pb-2">
                <span className="text-xs font-semibold text-slate-700">
                  {t('aiAnswerDisclaimer')}
                </span>
              </div>

              {modelAnswer.unsure && modelAnswer.unsureNote && (
                <div className="flex items-start gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                  <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    <strong>{t('aiUnsureLabel')}:</strong> {modelAnswer.unsureNote}
                  </span>
                </div>
              )}

              <p className="leading-relaxed">{modelAnswer.explanation}</p>

              {modelAnswer.keyPoints.length > 0 && (
                <div className="space-y-1">
                  <h4 className="text-xs font-semibold text-slate-700">{t('keyPoints')}</h4>
                  <ul className="list-disc ps-5 space-y-1 text-xs leading-relaxed text-slate-700">
                    {modelAnswer.keyPoints.map((pt, i) => (
                      <li key={i}>{pt}</li>
                    ))}
                  </ul>
                </div>
              )}

              {modelAnswer.example && (
                <p className="text-xs leading-relaxed text-slate-700 bg-white border border-slate-100 rounded-lg px-3 py-2">
                  <strong>{t('exampleLabel')}:</strong> {modelAnswer.example}
                </p>
              )}
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Send Error Banner preserving typed input */}
        {sendError && (
          <div
            role="alert"
            className="mx-5 mb-2 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl"
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
              <span>{sendError}</span>
            </span>
            <button
              type="button"
              onClick={() => void submitExplanation(lastFailedDraft ?? draft)}
              disabled={isSending}
              className="min-h-[30px] px-2.5 py-1 font-semibold text-white bg-red-700 hover:bg-red-800 rounded-md cursor-pointer"
            >
              {t('retry')}
            </button>
          </div>
        )}

        {/* Footer Composer / Actions */}
        <div className="p-4 border-t border-amber-100 bg-[#FFFBF0]/90 space-y-2.5 shrink-0 pb-safe">
          {!sessionResult ? (
            <>
              <form onSubmit={handleFormSubmit} className="flex items-end gap-2">
                <textarea
                  rows={2}
                  maxLength={2500}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void submitExplanation(draft);
                    }
                  }}
                  placeholder={t('explainPlaceholder')}
                  className="flex-1 min-h-[52px] max-h-32 px-3.5 py-2.5 text-sm text-[#163020] bg-white border border-amber-200/90 rounded-2xl resize-none focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
                <button
                  type="submit"
                  disabled={isSending || !draft.trim()}
                  className="ag-btn inline-flex items-center justify-center min-h-[52px] min-w-[52px] px-3 text-white bg-emerald-600 hover:bg-emerald-700 rounded-2xl cursor-pointer disabled:opacity-50 shrink-0"
                  aria-label={t('sendExplanation')}
                >
                  {isSending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                </button>
              </form>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => void fetchModelAnswer(true)}
                  disabled={modelAnswerLoading || isSending}
                  className="ag-btn inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-semibold text-[#3B5242] hover:text-[#163020] hover:bg-amber-100/70 rounded-xl cursor-pointer disabled:opacity-50"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  <span>{t('iDontKnow')}</span>
                </button>

                <span className="text-[11px] font-semibold text-[#546B5A]">
                  {questionsAsked}/3
                </span>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="ag-btn min-h-[44px] px-6 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-2xl cursor-pointer"
              >
                {t('close')}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
