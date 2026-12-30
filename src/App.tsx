import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { AlertCircle, AlertTriangle, Bell, BellOff, CheckCircle2, Loader2, LogOut, Sparkles, X } from 'lucide-react';
import type {
  AcademicProfile,
  CourtVerdict,
  DayPlan,
  ExtractedPortionRow,
  OverflowItem,
  ReplanReport,
  StudyConfig,
  Subject,
  TaskStatus,
  TeachSessionResult,
  Topic,
  TreeGrowth,
} from './types';
import {
  getLanguageMeta,
  getUiStrings,
  interpolate,
  type TranslationKey,
} from './lib/i18n';
import {
  confidenceToDifficulty,
  createId,
  diffDays,
  formatHours,
  generateTimetable,
  getPlanStats,
  getTodayStr,
  replanTimetable,
  scheduleGapTomorrow,
} from './lib/scheduler';
import { buildSampleAcademic, buildSampleConfig, buildSampleState } from './lib/sampleData';
import { auth, getReadableSaveError, googleProvider } from './lib/firebase';
import {
  computeTreeGrowth,
  loadUserData,
  saveOnboardingBundle,
  savePlanAndTree,
  saveProfilePreferences,
  saveTipsCache,
} from './lib/firestoreStore';
import { HeaderBar, type ActiveTab } from './components/HeaderBar';
import { LanguageSelector } from './components/LanguageSelector';
import { ReplanNotice, PriorityList } from './components/ReplanNotice';
import { TimetableView } from './components/TimetableView';
import { SubjectsView } from './components/SubjectsView';
import { OverviewView } from './components/OverviewView';
import { LoginScreen } from './components/LoginScreen';
import { OnboardingWizard } from './components/OnboardingWizard';
import { KnowledgeTree, type WateringCelebration } from './components/KnowledgeTree';
import { StudyCourtView } from './components/StudyCourtView';
import { TeachAlienModal } from './components/TeachAlienModal';
import { UploadPortionsView } from './components/UploadPortionsView';
import { CursorMagicLayer } from './components/CursorMagicLayer';

const EMPTY_TREE: TreeGrowth = {
  xp: 0,
  stage: 0,
  completedCount: 0,
  lastCompletedDate: '',
};

const EMPTY_ACADEMIC: AcademicProfile = {
  degree: '',
  specialisation: '',
  year: '',
};

export default function App() {
  // Auth state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Cloud hydration state
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hasProfileDoc, setHasProfileDoc] = useState(false);
  const [onboardingComplete, setOnboardingComplete] = useState(false);
  const [showWizardManual, setShowWizardManual] = useState(false);

  // User data synced with Firestore
  const [userName, setUserName] = useState('');
  const [languageCode, setLanguageCode] = useState('en');
  const [academic, setAcademic] = useState<AcademicProfile>(EMPTY_ACADEMIC);
  const [config, setConfig] = useState<StudyConfig>(() => ({
    examDate: getTodayStr(),
    dailyHours: 4,
    revisionDays: 2,
    subjects: [],
  }));
  const [days, setDays] = useState<DayPlan[]>([]);
  const [lastReplan, setLastReplan] = useState<ReplanReport | null>(null);
  const [treeGrowth, setTreeGrowth] = useState<TreeGrowth>(EMPTY_TREE);
  const [tipsByLang, setTipsByLang] = useState<Record<string, Record<string, string>>>({});

  // Alien Garden interactive state
  const [activeTab, setActiveTab] = useState<ActiveTab>('tree');
  const [unscheduledInfo, setUnscheduledInfo] = useState<{
    items: OverflowItem[];
    recommendedDailyHours: number;
  } | null>(null);

  const [courtArguments, setCourtArguments] = useState<Record<string, string>>({});
  const [isLoadingCourtArgs, setIsLoadingCourtArgs] = useState(false);
  const [courtArgsError, setCourtArgsError] = useState<string | null>(null);

  const [teachTarget, setTeachTarget] = useState<{ subject: Subject; topic: Topic } | null>(
    null,
  );
  const [celebration, setCelebration] = useState<WateringCelebration | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  const pendingCelebrationRef = useRef<{
    subjectId: string;
    topicId: string;
    topicTitle: string;
    source: 'complete' | 'flower';
  } | null>(null);

  // Save/loading/error indicators with Retry closures
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const retrySaveRef = useRef<(() => Promise<void>) | null>(null);

  const [onboardingSaving, setOnboardingSaving] = useState(false);
  const [onboardingSaveError, setOnboardingSaveError] = useState<string | null>(null);

  const [isLoadingAllTips, setIsLoadingAllTips] = useState(false);
  const [loadingTipDates, setLoadingTipDates] = useState<Set<string>>(() => new Set());
  const [tipError, setTipError] = useState<string | null>(null);

  const [toast, setToast] = useState<string | null>(null);

  // User-controllable visual effects & hourly motivational messages (persisted locally)
  const [effectsEnabled, setEffectsEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      return window.localStorage.getItem('ag_effects_enabled') !== 'false';
    } catch {
      return true;
    }
  });
  const [hourlyMuted, setHourlyMuted] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem('ag_hourly_muted') === 'true';
    } catch {
      return false;
    }
  });
  const [hourlyBannerIdx, setHourlyBannerIdx] = useState<number | null>(null);

  const toggleEffects = useCallback(() => {
    setEffectsEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('ag_effects_enabled', String(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }, []);

  const toggleHourlyMute = useCallback(() => {
    setHourlyMuted((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('ag_hourly_muted', String(next));
      } catch {
        // Ignore storage quota errors
      }
      if (next) setHourlyBannerIdx(null);
      return next;
    });
  }, []);

  // Respect prefers-reduced-motion live
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Hourly motivational check (gentle, original lines; respects mute)
  useEffect(() => {
    if (hourlyMuted) {
      setHourlyBannerIdx(null);
      return;
    }
    const checkHour = () => {
      const hourBucket = Math.floor(Date.now() / 3600000);
      try {
        const lastShown = window.localStorage.getItem('ag_hourly_last_bucket');
        if (lastShown !== String(hourBucket)) {
          setHourlyBannerIdx(hourBucket % 4);
          window.localStorage.setItem('ag_hourly_last_bucket', String(hourBucket));
        }
      } catch {
        setHourlyBannerIdx(hourBucket % 4);
      }
    };
    checkHour();
    const timer = window.setInterval(checkHour, 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [hourlyMuted]);

  // Keep celebration active after animation finishes so the student can click "Test me with the alien (optional)" or "Next topic"
  const handleDismissCelebration = useCallback(() => {
    setCelebration(null);
  }, []);

  const handleSkipCelebration = useCallback(() => {
    setCelebration((prev) => (prev ? { ...prev, skipped: true } : null));
  }, []);

  const runSave = useCallback(async (operation: () => Promise<void>) => {
    setIsSaving(true);
    setSaveError(null);
    retrySaveRef.current = operation;
    try {
      await operation();
      retrySaveRef.current = null;
    } catch (err) {
      setSaveError(getReadableSaveError(err));
    } finally {
      setIsSaving(false);
    }
  }, []);

  const handleRetrySave = useCallback(() => {
    if (retrySaveRef.current) {
      void runSave(retrySaveRef.current);
    }
  }, [runSave]);

  const hydrateUser = useCallback(async (signedInUser: User) => {
    setIsLoadingData(true);
    setLoadError(null);
    try {
      const data = await loadUserData(signedInUser.uid);
      if (!data.exists || !data.profile) {
        setHasProfileDoc(false);
        setOnboardingComplete(false);
        setUserName(signedInUser.displayName?.trim() || '');
        setLanguageCode('en');
        setAcademic(EMPTY_ACADEMIC);
        setConfig({
          examDate: '',
          dailyHours: 4,
          revisionDays: 2,
          subjects: [],
        });
        setDays([]);
        setLastReplan(null);
        setTreeGrowth(EMPTY_TREE);
        setTipsByLang({});
      } else {
        setHasProfileDoc(true);
        setOnboardingComplete(data.profile.onboardingComplete);
        setUserName(data.profile.name || signedInUser.displayName?.trim() || '');
        setLanguageCode(data.profile.languageCode || 'en');
        setAcademic(data.profile.academic ?? EMPTY_ACADEMIC);
        setConfig({
          examDate: data.profile.examDate,
          dailyHours: data.profile.dailyHours,
          revisionDays: data.profile.revisionDays,
          subjects: data.subjects,
        });
        setDays(data.days);
        setLastReplan(data.lastReplan);
        setTreeGrowth(
          computeTreeGrowth(data.subjects, data.days, data.profile.treeGrowth),
        );
        setTipsByLang(data.tipsByLang);
      }
    } catch (err) {
      setLoadError(getReadableSaveError(err));
    } finally {
      setIsLoadingData(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      setShowWizardManual(false);
      setSaveError(null);
      setTipError(null);
      setCourtArgsError(null);
      setTeachTarget(null);
      setCelebration(null);
      pendingCelebrationRef.current = null;
      retrySaveRef.current = null;

      if (currentUser) {
        void hydrateUser(currentUser);
      } else {
        setHasProfileDoc(false);
        setOnboardingComplete(false);
        setUserName('');
        setAcademic(EMPTY_ACADEMIC);
        setDays([]);
        setTreeGrowth(EMPTY_TREE);
        setTipsByLang({});
        setCourtArguments({});
        setActiveTab('tree');
      }
    });
    return unsubscribe;
  }, [hydrateUser]);

  const handleSignIn = useCallback(async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('popup-closed-by-user')) {
        setAuthError('Sign-in was cancelled. Click below to try again.');
      } else if (msg.includes('popup-blocked')) {
        setAuthError('Your browser blocked the sign-in popup. Please allow popups and retry.');
      } else {
        setAuthError('Could not sign in with Google. Please try again.');
      }
    } finally {
      setIsSigningIn(false);
    }
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await signOut(auth);
      setToast('Signed out');
    } catch (err) {
      setSaveError(getReadableSaveError(err));
    }
  }, []);

  // Language metadata & fixed UI strings (translated for en, ta, hi; English for the other 9)
  const langMeta = useMemo(() => getLanguageMeta(languageCode), [languageCode]);
  const uiStrings = useMemo(() => getUiStrings(languageCode), [languageCode]);

  useEffect(() => {
    document.documentElement.dir = langMeta.dir;
    document.documentElement.lang = langMeta.locale;
  }, [langMeta.dir, langMeta.locale]);

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) =>
      interpolate(uiStrings[key] ?? key, params),
    [uiStrings],
  );

  const handleSelectLanguage = useCallback(
    (code: string) => {
      setTipError(null);
      setCourtArgsError(null);
      setLanguageCode(code);
      setCourtArguments({}); // Regenerate court arguments in newly chosen language when requested
      if (user && hasProfileDoc) {
        void runSave(() => saveProfilePreferences(user.uid, { languageCode: code }));
      }
    },
    [hasProfileDoc, runSave, user],
  );

  const handleCompleteOnboarding = useCallback(
    async (payload: {
      name: string;
      languageCode: string;
      academic: AcademicProfile;
      config: StudyConfig;
    }) => {
      if (!user) return;
      setOnboardingSaving(true);
      setOnboardingSaveError(null);
      try {
        const generated = generateTimetable(payload.config);
        const nextTree = computeTreeGrowth(payload.config.subjects, generated.days, treeGrowth);

        await saveOnboardingBundle({
          uid: user.uid,
          email: user.email || '',
          name: payload.name,
          languageCode: payload.languageCode,
          academic: payload.academic,
          config: payload.config,
          days: generated.days,
          treeGrowth: nextTree,
          isFirstCreate: !hasProfileDoc,
        });

        setHasProfileDoc(true);
        setOnboardingComplete(true);
        setShowWizardManual(false);
        setUserName(payload.name);
        setLanguageCode(payload.languageCode);
        setAcademic(payload.academic);
        setConfig(payload.config);
        setDays(generated.days);
        setTreeGrowth(nextTree);
        setLastReplan(null);
        setCourtArguments({});
        setUnscheduledInfo(
          generated.unscheduled.length > 0
            ? {
                items: generated.unscheduled,
                recommendedDailyHours: generated.recommendedDailyHours,
              }
            : null,
        );
        setActiveTab('tree');
        setToast('Alien Garden ready');
      } catch (err) {
        setOnboardingSaveError(getReadableSaveError(err));
      } finally {
        setOnboardingSaving(false);
      }
    },
    [hasProfileDoc, treeGrowth, user],
  );

  // Study Tips via server-side Gemini API (language + academic level aware)
  const fetchTipsForDays = useCallback(
    async (targetDays: DayPlan[], isBatch: boolean) => {
      if (targetDays.length === 0) return;
      setTipError(null);

      if (isBatch) setIsLoadingAllTips(true);
      setLoadingTipDates((prev) => {
        const next = new Set(prev);
        targetDays.forEach((d) => next.add(d.date));
        return next;
      });

      try {
        const payloadDays = targetDays.map((d) => ({
          date: d.date,
          dayNumber: d.dayNumber,
          isRevision: d.isRevision,
          topics: d.tasks.map((tk) => ({
            subject: tk.subjectName,
            topic: tk.topicTitle,
            difficulty: tk.difficulty,
            hours: tk.hours,
            kind: tk.kind,
          })),
        }));

        const res = await fetch('/api/study-tips', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            language: langMeta.englishName,
            academic,
            days: payloadDays,
          }),
        });

        const data = (await res.json()) as {
          error?: string;
          tips?: Record<string, string>;
        };

        if (!res.ok || !data.tips) {
          throw new Error(data.error || 'Failed to fetch study tips from Gemini.');
        }

        const mergedTips = {
          ...(tipsByLang[languageCode] ?? {}),
          ...data.tips,
        };

        setTipsByLang((prev) => ({
          ...prev,
          [languageCode]: mergedTips,
        }));

        if (user && hasProfileDoc) {
          await runSave(() => saveTipsCache(user.uid, languageCode, mergedTips));
        }
      } catch (err) {
        setTipError(
          err instanceof Error ? err.message : 'Unable to reach Gemini right now.',
        );
      } finally {
        if (isBatch) setIsLoadingAllTips(false);
        setLoadingTipDates((prev) => {
          const next = new Set(prev);
          targetDays.forEach((d) => next.delete(d.date));
          return next;
        });
      }
    },
    [academic, hasProfileDoc, langMeta.englishName, languageCode, runSave, tipsByLang, user],
  );

  // Study Court: Generate two-line Gemini arguments strictly from marks, hoursNeeded, confidence
  const handleGenerateCourtArguments = useCallback(async () => {
    const unfinished = config.subjects.flatMap((s) =>
      s.topics
        .filter((tp) => !tp.completed)
        .map((tp) => ({
          id: tp.id,
          marks: tp.marks,
          hoursNeeded: tp.hoursNeeded,
          confidence: tp.confidence,
        })),
    );
    if (unfinished.length === 0) return;

    setCourtArgsError(null);
    setIsLoadingCourtArgs(true);
    try {
      const res = await fetch('/api/court-arguments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: langMeta.englishName,
          academic,
          topics: unfinished,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        arguments?: Record<string, string>;
      };
      if (!res.ok || !data.arguments) {
        throw new Error(data.error || 'Could not load Study Court arguments.');
      }
      setCourtArguments((prev) => ({ ...prev, ...data.arguments }));
    } catch (err) {
      setCourtArgsError(
        err instanceof Error ? err.message : 'Unable to reach Gemini right now.',
      );
    } finally {
      setIsLoadingCourtArgs(false);
    }
  }, [academic, config.subjects, langMeta.englishName]);

  const handleSetVerdict = useCallback(
    (subjectId: string, topicId: string, verdict: CourtVerdict) => {
      const nextSubjects = config.subjects.map((s) =>
        s.id === subjectId
          ? {
              ...s,
              topics: s.topics.map((tp) =>
                tp.id === topicId ? { ...tp, verdict } : tp,
              ),
            }
          : s,
      );
      setConfig((prev) => ({ ...prev, subjects: nextSubjects }));

      if (user && hasProfileDoc) {
        void runSave(() =>
          savePlanAndTree({
            uid: user.uid,
            subjects: nextSubjects,
            days,
            lastReplan,
            treeGrowth,
          }),
        );
      }
    },
    [config.subjects, days, hasProfileDoc, lastReplan, runSave, treeGrowth, user],
  );

  const handleDeliverVerdict = useCallback(() => {
    const generated = generateTimetable(config);
    const nextTree = computeTreeGrowth(config.subjects, generated.days, treeGrowth);
    setDays(generated.days);
    setLastReplan(null);
    setTreeGrowth(nextTree);
    setUnscheduledInfo(
      generated.unscheduled.length > 0
        ? {
            items: generated.unscheduled,
            recommendedDailyHours: generated.recommendedDailyHours,
          }
        : null,
    );
    setActiveTab('timetable');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (user && hasProfileDoc) {
      void runSave(async () => {
        await savePlanAndTree({
          uid: user.uid,
          subjects: config.subjects,
          days: generated.days,
          lastReplan: null,
          treeGrowth: nextTree,
        });
        setToast('Verdict delivered — timetable built');
      });
    }
  }, [config, hasProfileDoc, runSave, treeGrowth, user]);

  // Knowledge Tree "Complete topic" action -> immediately completes topic, adds exactly 1 growth stage, plays water drop animation (NO Gemini call or alien rating needed!)
  const handleCompleteTopic = useCallback(
    (subjectId: string, topicId: string) => {
      const targetSubject = config.subjects.find((s) => s.id === subjectId);
      const targetTopic = targetSubject?.topics.find((tp) => tp.id === topicId);
      if (!targetTopic || targetTopic.completed) {
        // Prevent duplicate growth if already completed
        return;
      }

      const today = getTodayStr();
      const nextSubjects = config.subjects.map((s) =>
        s.id === subjectId
          ? {
              ...s,
              topics: s.topics.map((tp) =>
                tp.id === topicId
                  ? { ...tp, completed: true, completedAt: today, lastStudiedAt: today }
                  : tp,
              ),
            }
          : s,
      );
      const nextTree = computeTreeGrowth(nextSubjects, days, treeGrowth);
      setConfig((prev) => ({ ...prev, subjects: nextSubjects }));
      setTreeGrowth(nextTree);
      setToast(t('completeSavedToast'));
      window.scrollTo({ top: 0, behavior: 'smooth' });

      setCelebration({
        subjectId,
        topicId,
        topicTitle: targetTopic.title,
        key: Date.now(),
        skipped: reducedMotion || !effectsEnabled,
        source: 'complete',
      });

      if (user && hasProfileDoc) {
        void runSave(() =>
          savePlanAndTree({
            uid: user.uid,
            subjects: nextSubjects,
            days,
            lastReplan,
            treeGrowth: nextTree,
          }),
        );
      }
    },
    [config.subjects, days, effectsEnabled, hasProfileDoc, lastReplan, reducedMotion, runSave, t, treeGrowth, user],
  );

  // Undo accidental topic completion -> reverts completion & shrinks tree stage cleanly
  const handleUndoCompleteTopic = useCallback(
    (subjectId: string, topicId: string) => {
      const nextSubjects = config.subjects.map((s) =>
        s.id === subjectId
          ? {
              ...s,
              topics: s.topics.map((tp) =>
                tp.id === topicId
                  ? { ...tp, completed: false, completedAt: '' }
                  : tp,
              ),
            }
          : s,
      );
      const nextTree = computeTreeGrowth(nextSubjects, days, treeGrowth);
      setConfig((prev) => ({ ...prev, subjects: nextSubjects }));
      setTreeGrowth(nextTree);
      setCelebration((prev) => (prev && prev.topicId === topicId ? null : prev));
      setToast(t('undoneToast'));

      if (user && hasProfileDoc) {
        void runSave(() =>
          savePlanAndTree({
            uid: user.uid,
            subjects: nextSubjects,
            days,
            lastReplan,
            treeGrowth: nextTree,
          }),
        );
      }
    },
    [config.subjects, days, hasProfileDoc, lastReplan, runSave, t, treeGrowth, user],
  );

  // Save model answer text when student views it (enforces anti-copy guard across sessions)
  const handleMarkModelAnswerSeen = useCallback(
    (subjectId: string, topicId: string, modelAnswerText: string) => {
      const nextSubjects = config.subjects.map((s) =>
        s.id === subjectId
          ? {
              ...s,
              topics: s.topics.map((tp) =>
                tp.id === topicId
                  ? { ...tp, modelAnswerSeen: true, modelAnswerText }
                  : tp,
              ),
            }
          : s,
      );
      setConfig((prev) => ({ ...prev, subjects: nextSubjects }));

      if (user && hasProfileDoc) {
        void runSave(() =>
          savePlanAndTree({
            uid: user.uid,
            subjects: nextSubjects,
            days,
            lastReplan,
            treeGrowth,
          }),
        );
      }
    },
    [config.subjects, days, hasProfileDoc, lastReplan, runSave, treeGrowth, user],
  );

  // Optional alien rating: NEVER blocks or removes tree growth!
  // - Clear adds a small flower on that leaf (everClear: true)
  // - Partly clear / Not yet ONLY adds a revision task within daily study hours
  const handleAlienRated = useCallback(
    (
      subject: Subject,
      topic: Topic,
      result: TeachSessionResult,
      modelAnswerText?: string,
    ) => {
      const today = getTodayStr();
      const wasEverClear = Boolean(topic.everClear);
      const isFirstClear = result.rating === 'clear' && !wasEverClear;

      let nextDays = days;
      let gapScheduledDate = topic.gapScheduledDate;

      if (result.rating !== 'clear') {
        const gapNote = result.gap || topic.title;
        const gapRes = scheduleGapTomorrow(
          days,
          config,
          topic,
          subject.id,
          subject.name,
          gapNote,
          today,
        );
        nextDays = gapRes.days;
        if (gapRes.scheduledDate) {
          gapScheduledDate = gapRes.scheduledDate;
        }
        setToast(t('revisionAddedToast'));
      }

      const nextSubjects = config.subjects.map((s) =>
        s.id === subject.id
          ? {
              ...s,
              topics: s.topics.map((tp) =>
                tp.id === topic.id
                  ? {
                      ...tp,
                      alienRating: result.rating,
                      // Preserve existing completed status — alien NEVER blocks or removes growth
                      everClear: wasEverClear || result.rating === 'clear',
                      lastStudiedAt: today,
                      gap: result.rating === 'clear' ? '' : result.gap,
                      gapScheduledDate,
                      ...(modelAnswerText
                        ? { modelAnswerSeen: true, modelAnswerText }
                        : {}),
                    }
                  : tp,
              ),
            }
          : s,
      );

      const nextTree = computeTreeGrowth(nextSubjects, nextDays, treeGrowth);
      setConfig((prev) => ({ ...prev, subjects: nextSubjects }));
      setDays(nextDays);
      setTreeGrowth(nextTree);

      if (isFirstClear) {
        pendingCelebrationRef.current = {
          subjectId: subject.id,
          topicId: topic.id,
          topicTitle: topic.title,
          source: 'flower',
        };
      }

      if (user && hasProfileDoc) {
        void runSave(() =>
          savePlanAndTree({
            uid: user.uid,
            subjects: nextSubjects,
            days: nextDays,
            lastReplan,
            treeGrowth: nextTree,
          }),
        );
      }
    },
    [config, days, hasProfileDoc, lastReplan, runSave, t, treeGrowth, user],
  );

  const handleCloseTeachModal = useCallback(() => {
    setTeachTarget(null);
    if (pendingCelebrationRef.current) {
      const target = pendingCelebrationRef.current;
      pendingCelebrationRef.current = null;
      setActiveTab('tree');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      window.setTimeout(() => {
        setCelebration({
          subjectId: target.subjectId,
          topicId: target.topicId,
          topicTitle: target.topicTitle,
          key: Date.now(),
          skipped: reducedMotion || !effectsEnabled,
          source: target.source,
        });
      }, 120);
    }
  }, [effectsEnabled, reducedMotion]);

  // Task Done / Missed / Undo
  const handleUpdateTaskStatus = useCallback(
    (dayDate: string, taskId: string, status: TaskStatus) => {
      const nextDays = days.map((day) =>
        day.date === dayDate
          ? {
              ...day,
              tasks: day.tasks.map((tk) =>
                tk.id === taskId ? { ...tk, status } : tk,
              ),
            }
          : day,
      );
      const nextTree = computeTreeGrowth(config.subjects, nextDays, treeGrowth);
      setDays(nextDays);
      setTreeGrowth(nextTree);

      if (user && hasProfileDoc) {
        void runSave(() =>
          savePlanAndTree({
            uid: user.uid,
            days: nextDays,
            lastReplan,
            treeGrowth: nextTree,
          }),
        );
      }
    },
    [config.subjects, days, hasProfileDoc, lastReplan, runSave, treeGrowth, user],
  );

  const handleReplan = useCallback(() => {
    const result = replanTimetable(days, config);
    const nextTree = computeTreeGrowth(config.subjects, result.days, treeGrowth);
    setUnscheduledInfo(null);
    setDays(result.days);
    setLastReplan(result.report);
    setTreeGrowth(nextTree);
    setActiveTab('timetable');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (user && hasProfileDoc) {
      void runSave(() =>
        savePlanAndTree({
          uid: user.uid,
          days: result.days,
          lastReplan: result.report,
          treeGrowth: nextTree,
        }),
      );
    }
  }, [config, days, hasProfileDoc, runSave, treeGrowth, user]);

  const handleUpdateProfile = useCallback(
    (name: string, nextAcademic: AcademicProfile) => {
      setUserName(name);
      setAcademic(nextAcademic);
      if (user && hasProfileDoc) {
        void runSave(async () => {
          await saveProfilePreferences(user.uid, { name, academic: nextAcademic });
          setToast('Profile saved');
        });
      }
    },
    [hasProfileDoc, runSave, user],
  );

  const handleUpdateConfig = useCallback((nextConfig: StudyConfig) => {
    setConfig(nextConfig);
  }, []);

  const handleBuildTimetable = useCallback(
    (nextConfig: StudyConfig) => {
      const generated = generateTimetable(nextConfig);
      const nextTree = computeTreeGrowth(nextConfig.subjects, generated.days, treeGrowth);
      setConfig(nextConfig);
      setDays(generated.days);
      setLastReplan(null);
      setTreeGrowth(nextTree);
      setTipsByLang({});
      setUnscheduledInfo(
        generated.unscheduled.length > 0
          ? {
              items: generated.unscheduled,
              recommendedDailyHours: generated.recommendedDailyHours,
            }
          : null,
      );
      setActiveTab('timetable');
      window.scrollTo({ top: 0, behavior: 'smooth' });

      if (user && hasProfileDoc) {
        void runSave(async () => {
          await savePlanAndTree({
            uid: user.uid,
            subjects: nextConfig.subjects,
            days: generated.days,
            lastReplan: null,
            treeGrowth: nextTree,
            configUpdates: {
              examDate: nextConfig.examDate,
              dailyHours: nextConfig.dailyHours,
              revisionDays: nextConfig.revisionDays,
            },
          });
          setToast('Timetable saved');
        });
      }
    },
    [hasProfileDoc, runSave, treeGrowth, user],
  );

  // Confirm extracted portions -> merge into Study Court, Knowledge Tree & Timetable and persist to Firestore
  const handleConfirmPortions = useCallback(
    async (rows: ExtractedPortionRow[]) => {
      const nextSubjects: Subject[] = config.subjects.map((s) => ({
        ...s,
        topics: s.topics.map((tp) => ({ ...tp })),
      }));

      let addedCount = 0;
      let skippedDuplicates = 0;
      const topicRefs: Array<{ subject: Subject; topic: Topic; unit: string }> = [];

      for (const row of rows) {
        const subjectName = row.subject.trim();
        const topicTitle = row.topic.trim();
        const unit = row.unit.trim();
        if (!subjectName || !topicTitle) continue;

        let subject = nextSubjects.find(
          (s) => s.name.trim().toLowerCase() === subjectName.toLowerCase(),
        );
        if (!subject) {
          subject = {
            id: createId('subj'),
            name: subjectName,
            topics: [],
          };
          nextSubjects.push(subject);
        }

        const existingTopic = subject.topics.find(
          (tp) => tp.title.trim().toLowerCase() === topicTitle.toLowerCase(),
        );
        if (existingTopic) {
          skippedDuplicates += 1;
          topicRefs.push({
            subject,
            topic: existingTopic,
            unit: unit || existingTopic.unit || '',
          });
          continue;
        }

        const newTopic: Topic = {
          id: createId('t'),
          title: topicTitle,
          ...(unit ? { unit } : {}),
          difficulty: confidenceToDifficulty(row.confidence),
          marks: row.marks !== null ? Math.round(row.marks * 10) / 10 : 0,
          hoursNeeded:
            row.hoursNeeded !== null && row.hoursNeeded > 0
              ? Math.round(row.hoursNeeded * 2) / 2
              : 2,
          confidence: row.confidence,
          verdict: 'study',
          lastStudiedAt: '',
          alienRating: null,
          everClear: false,
          gap: '',
          gapScheduledDate: '',
        };
        subject.topics.push(newTopic);
        addedCount += 1;
        topicRefs.push({ subject, topic: newTopic, unit });
      }

      const nextConfig: StudyConfig = {
        ...config,
        subjects: nextSubjects,
      };
      const generated = generateTimetable(nextConfig);
      const nextTree = computeTreeGrowth(nextSubjects, generated.days, treeGrowth);

      // Persist FIRST if authenticated so errors surface cleanly with Retry without corrupting UI state
      if (user && hasProfileDoc) {
        await savePlanAndTree({
          uid: user.uid,
          subjects: nextSubjects,
          days: generated.days,
          lastReplan: null,
          treeGrowth: nextTree,
        });
      }

      setConfig(nextConfig);
      setDays(generated.days);
      setLastReplan(null);
      setTreeGrowth(nextTree);
      setUnscheduledInfo(
        generated.unscheduled.length > 0
          ? {
              items: generated.unscheduled,
              recommendedDailyHours: generated.recommendedDailyHours,
            }
          : null,
      );
      setToast(t('portionsAddedToast', { count: addedCount }));

      return { addedCount, skippedDuplicates, topicRefs };
    },
    [config, hasProfileDoc, t, treeGrowth, user],
  );

  const handleLoadSample = useCallback(() => {
    const sample = buildSampleState();
    const nextTree = computeTreeGrowth(sample.config.subjects, sample.days);
    setAcademic(sample.academic);
    setConfig(sample.config);
    setDays(sample.days);
    setLastReplan(null);
    setTreeGrowth(nextTree);
    setCourtArguments({});
    setUnscheduledInfo(null);
    setTipError(null);
    setActiveTab('tree');
    setToast(t('sampleLoaded'));

    if (user && hasProfileDoc) {
      void runSave(async () => {
        await saveProfilePreferences(user.uid, { academic: sample.academic });
        await savePlanAndTree({
          uid: user.uid,
          subjects: sample.config.subjects,
          days: sample.days,
          lastReplan: null,
          treeGrowth: nextTree,
          configUpdates: {
            examDate: sample.config.examDate,
            dailyHours: sample.config.dailyHours,
            revisionDays: sample.config.revisionDays,
          },
        });
      });
    }
  }, [hasProfileDoc, runSave, t, user]);

  // 1. Auth booting
  if (!authReady) {
    return (
      <div className="min-h-screen ag-sunrise-bg flex items-center justify-center p-6 relative overflow-x-hidden">
        <CursorMagicLayer enabled={effectsEnabled && !reducedMotion} />
        <div className="ag-card relative z-10 px-6 py-4 inline-flex items-center gap-2.5 text-sm font-medium text-[#2A4732]">
          <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
          <span>Loading Alien Garden...</span>
        </div>
      </div>
    );
  }

  // 2. Signed out
  if (!user) {
    return (
      <>
        <CursorMagicLayer enabled={effectsEnabled && !reducedMotion} />
        <div className="relative z-10">
          <LoginScreen
            onSignIn={() => void handleSignIn()}
            isSigningIn={isSigningIn}
            error={authError}
          />
        </div>
      </>
    );
  }

  // 3. Hydrating Firestore
  if (isLoadingData) {
    return (
      <div className="min-h-screen ag-sunrise-bg flex items-center justify-center p-6 relative overflow-x-hidden">
        <CursorMagicLayer enabled={effectsEnabled && !reducedMotion} />
        <div className="ag-card relative z-10 px-6 py-4 inline-flex items-center gap-2.5 text-sm font-medium text-[#2A4732]">
          <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
          <span>Loading your saved Alien Garden...</span>
        </div>
      </div>
    );
  }

  // 4. Firestore load error with Retry + Logout
  if (loadError) {
    return (
      <div className="min-h-screen ag-sunrise-bg flex items-center justify-center p-6 relative overflow-x-hidden">
        <CursorMagicLayer enabled={effectsEnabled && !reducedMotion} />
        <div className="max-w-md w-full ag-card relative z-10 p-6 space-y-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h1 className="text-lg font-bold text-[#163020]">
                Could not load your data
              </h1>
              <p className="text-sm text-[#3B5242]">{loadError}</p>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void hydrateUser(user)}
              className="ag-btn flex-1 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl cursor-pointer"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="ag-btn min-h-[44px] px-4 py-2 text-sm font-medium text-[#2A4732] bg-white border border-amber-200 hover:bg-amber-50 rounded-xl cursor-pointer"
            >
              Log out
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 5. Onboarding wizard (or manual guided re-setup)
  if (!onboardingComplete || showWizardManual) {
    const initialWizardConfig =
      config.subjects.length > 0
        ? config
        : {
            examDate: config.examDate || buildSampleConfig().examDate,
            dailyHours: config.dailyHours || 4,
            revisionDays: config.revisionDays ?? 2,
            subjects: config.subjects,
          };
    const initialWizardAcademic =
      academic.degree || academic.specialisation
        ? academic
        : buildSampleAcademic();

    return (
      <>
        <CursorMagicLayer enabled={effectsEnabled && !reducedMotion} />
        <div className="relative z-10">
          <OnboardingWizard
            initialName={userName}
            initialLanguageCode={languageCode}
            initialAcademic={initialWizardAcademic}
            initialConfig={initialWizardConfig}
            isSaving={onboardingSaving}
            saveError={onboardingSaveError}
            onSelectLanguage={handleSelectLanguage}
            onComplete={(payload) => void handleCompleteOnboarding(payload)}
            onSignOut={() => void handleLogout()}
          />
        </div>
      </>
    );
  }

  const stats = getPlanStats(days);
  const today = getTodayStr();
  const daysUntilExam = diffDays(today, config.examDate);
  const allTopics = config.subjects.flatMap((s) => s.topics);
  const clearCount = allTopics.filter((tp) => Boolean(tp.completed)).length;
  const clearPct =
    allTopics.length > 0 ? Math.round((clearCount / allTopics.length) * 100) : 0;

  const countdownLabel =
    daysUntilExam < 0
      ? t('examPassed')
      : daysUntilExam === 0
        ? t('examToday')
        : daysUntilExam === 1
          ? t('dayLeftOne')
          : t('daysLeft', { days: daysUntilExam });

  const academicSubtitle = [academic.degree, academic.specialisation, academic.year]
    .filter(Boolean)
    .join(' · ');

  const activeTipsMap = tipsByLang[languageCode] ?? {};
  const encouragingKeys: TranslationKey[] = [
    'encouraging1',
    'encouraging2',
    'encouraging3',
    'encouraging4',
    'encouraging5',
  ];
  const encouragingLine = t(
    encouragingKeys[(clearCount + stats.doneTasks) % encouragingKeys.length],
  );

  return (
    <div className="min-h-screen ag-sunrise-bg text-[#163020] flex flex-col relative overflow-x-hidden">
      <CursorMagicLayer enabled={effectsEnabled && !reducedMotion} />
      <div className="relative z-10 flex flex-col flex-1">
        <HeaderBar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          onReplan={handleReplan}
          missedCount={stats.missedTasks}
          t={t}
        />

        <main className="flex-1 max-w-5xl w-full mx-auto px-4 md:px-6 pt-5 md:pt-7 pb-24 md:pb-12 space-y-6">
        {/* Global save error banner with Retry */}
        {saveError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm text-red-800 bg-red-50/95 border border-red-200 rounded-2xl shadow-xs"
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <span>{saveError}</span>
            </div>
            <button
              type="button"
              onClick={handleRetrySave}
              disabled={isSaving}
              className="ag-btn min-h-[34px] px-3 py-1 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-xl cursor-pointer shrink-0 disabled:opacity-50"
            >
              {isSaving ? 'Retrying...' : t('retry')}
            </button>
          </div>
        )}

        {/* Friendly Header Summary Strip */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-[#163020]">
                  {activeTab === 'tree'
                    ? t('navTree')
                    : activeTab === 'court'
                      ? t('navCourt')
                      : activeTab === 'timetable'
                        ? t('navTimetable')
                        : activeTab === 'subjects'
                          ? t('navSubjects')
                          : activeTab === 'portions'
                            ? t('uploadPortionsShort')
                            : t('navOverview')}
                </h1>
                <span aria-hidden="true" className="text-amber-400">
                  ·
                </span>
                <span
                  className={`text-sm font-semibold tabular-nums ${
                    daysUntilExam <= 2 ? 'text-amber-800' : 'text-emerald-800'
                  }`}
                >
                  {countdownLabel}
                </span>
                {isSaving && (
                  <span className="inline-flex items-center gap-1 text-xs text-[#4C6352]">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Saving...
                  </span>
                )}
              </div>

              <p className="text-xs sm:text-sm font-medium text-[#355A3E]">
                {encouragingLine}
              </p>

              <p className="text-xs text-[#4C6352] tabular-nums">
                {userName && (
                  <>
                    <span className="text-[#163020] font-semibold">{userName}</span>
                    {academicSubtitle && (
                      <span className="text-[#4C6352]"> ({academicSubtitle})</span>
                    )}
                    <span aria-hidden="true" className="mx-2 text-amber-300">
                      ·
                    </span>
                  </>
                )}
                {t('tasksDone', { done: stats.doneTasks, total: stats.totalTasks })}
                {stats.missedTasks > 0 && (
                  <>
                    <span aria-hidden="true" className="mx-2 text-amber-300">
                      ·
                    </span>
                    <span className="text-red-700 font-semibold">
                      {t('missedCount', { count: stats.missedTasks })}
                    </span>
                  </>
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleEffects}
                aria-pressed={effectsEnabled}
                title={effectsEnabled ? t('effectsOn') : t('effectsOff')}
                className={`ag-btn inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-xl border whitespace-nowrap shrink-0 cursor-pointer ${
                  effectsEnabled
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900 hover:bg-emerald-100'
                    : 'bg-white/90 border-amber-200/80 text-[#4C6352] hover:bg-amber-50/70'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">
                  {effectsEnabled ? t('effectsOn') : t('effectsOff')}
                </span>
              </button>
              <button
                type="button"
                onClick={toggleHourlyMute}
                aria-pressed={!hourlyMuted}
                title={hourlyMuted ? t('muteMessages') : t('unmuteMessages')}
                className={`ag-btn inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-xl border whitespace-nowrap shrink-0 cursor-pointer ${
                  !hourlyMuted
                    ? 'bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100'
                    : 'bg-white/90 border-amber-200/80 text-[#4C6352] hover:bg-amber-50/70'
                }`}
              >
                {hourlyMuted ? (
                  <BellOff className="w-3.5 h-3.5" />
                ) : (
                  <Bell className="w-3.5 h-3.5" />
                )}
              </button>
              <LanguageSelector
                languageCode={languageCode}
                onSelectLanguage={handleSelectLanguage}
              />
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="ag-btn inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 text-sm font-medium text-[#1F3A26] bg-white/90 border border-amber-200/80 hover:border-amber-300 hover:bg-amber-50/70 rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-4 h-4 text-[#4C6352]" />
                <span className="hidden sm:inline">{t('logout')}</span>
              </button>
            </div>
          </div>

          {/* Gentle Hourly Motivational Message (dismissible & mutable) */}
          {!hourlyMuted && hourlyBannerIdx !== null && (
            <div
              role="status"
              className="flex items-center justify-between gap-3 px-4 py-2.5 bg-gradient-to-r from-[#FFF9DF] to-[#ECFBE8] border border-amber-200/90 rounded-2xl text-xs sm:text-sm font-medium text-[#1E3A26]"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
                <span className="truncate">
                  {t(
                    (['hourlyMotivate1', 'hourlyMotivate2', 'hourlyMotivate3', 'hourlyMotivate4'] as TranslationKey[])[
                      hourlyBannerIdx % 4
                    ],
                  )}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setHourlyBannerIdx(null)}
                aria-label={t('dismiss')}
                className="text-[#4C6352] hover:text-[#163020] cursor-pointer shrink-0 p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Dominant Forest Progress Bar ("X of Y topics grown") */}
          <div className="ag-card px-4 py-4 md:px-6 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-semibold">
              <span className="text-[#163020]">
                {t('topicsGrownCount', { clear: clearCount, total: allTopics.length })}
              </span>
              <span className="font-mono tabular-nums text-emerald-700">
                {clearPct}%
              </span>
            </div>
            <div
              role="progressbar"
              aria-valuenow={clearPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={t('topicsGrownCount', { clear: clearCount, total: allTopics.length })}
              className="h-3 w-full bg-amber-100/80 rounded-full overflow-hidden"
            >
              <div
                className="h-full bg-gradient-to-r from-emerald-500 via-emerald-600 to-lime-500 rounded-full transition-all duration-500 ease-out"
                style={{ width: `${clearPct}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#4C6352] tabular-nums">
              <span>
                {t('overallProgress')}: {stats.percentComplete}%
              </span>
              <span>
                {t('hoursCompleted', { hours: formatHours(stats.doneHours) })} ·{' '}
                {t('hoursRemaining', { hours: formatHours(stats.remainingHours) })}
              </span>
            </div>
          </div>
        </section>

        {/* Replan Report Notice */}
        {lastReplan && (
          <ReplanNotice
            report={lastReplan}
            dailyHours={config.dailyHours}
            onDismiss={() => {
              setLastReplan(null);
              if (user && hasProfileDoc) {
                void runSave(() =>
                  savePlanAndTree({
                    uid: user.uid,
                    days,
                    lastReplan: null,
                    treeGrowth,
                  }),
                );
              }
            }}
            onOpenSubjects={() => setActiveTab('subjects')}
            t={t}
          />
        )}

        {/* Initial Generation Overflow Warning */}
        {!lastReplan && unscheduledInfo && unscheduledInfo.items.length > 0 && (
          <section
            role="alert"
            className="bg-amber-50/90 border border-amber-300/80 rounded-2xl p-4 md:p-5 space-y-3"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h2 className="text-base font-bold text-[#163020]">
                  {t('unscheduledTitle')}
                </h2>
                <p className="text-sm text-[#3B5242]">
                  {t('unscheduledBody', {
                    recommended: formatHours(unscheduledInfo.recommendedDailyHours),
                  })}
                </p>
              </div>
            </div>
            <PriorityList items={unscheduledInfo.items} t={t} />
          </section>
        )}

        {/* Smooth Page Transition Container */}
        <div key={activeTab} className="ag-page-enter">
          {activeTab === 'tree' && (
            <KnowledgeTree
              subjects={config.subjects}
              celebration={celebration}
              reducedMotion={reducedMotion}
              effectsEnabled={effectsEnabled}
              onSkipCelebration={handleSkipCelebration}
              onDismissCelebration={handleDismissCelebration}
              onSelectLeaf={(subject, topic) => setTeachTarget({ subject, topic })}
              onCompleteTopic={handleCompleteTopic}
              onUndoCompleteTopic={handleUndoCompleteTopic}
              onOpenUploadPortions={() => setActiveTab('portions')}
              t={t}
            />
          )}

          {activeTab === 'court' && (
            <StudyCourtView
              config={config}
              argumentsMap={courtArguments}
              isLoadingArgs={isLoadingCourtArgs}
              argsError={courtArgsError}
              onGenerateArguments={() => void handleGenerateCourtArguments()}
              onSetVerdict={handleSetVerdict}
              onDeliverVerdict={handleDeliverVerdict}
              onOpenUploadPortions={() => setActiveTab('portions')}
              t={t}
            />
          )}

          {activeTab === 'portions' && (
            <UploadPortionsView
              academic={academic}
              languageName={langMeta.englishName}
              onConfirmRows={handleConfirmPortions}
              onTeachTopic={(subject, topic) => setTeachTarget({ subject, topic })}
              onOpenTree={() => setActiveTab('tree')}
              onOpenCourt={() => setActiveTab('court')}
              onOpenTimetable={() => setActiveTab('timetable')}
              t={t}
            />
          )}

          {activeTab === 'timetable' && (
            <TimetableView
              days={days}
              dailyHours={config.dailyHours}
              locale={langMeta.locale}
              tipsMap={activeTipsMap}
              loadingTipDates={loadingTipDates}
              isLoadingAllTips={isLoadingAllTips}
              tipError={tipError}
              onUpdateTaskStatus={handleUpdateTaskStatus}
              onGenerateAllTips={() => void fetchTipsForDays(days, true)}
              onRefreshDayTip={(dayDate) => {
                const target = days.find((d) => d.date === dayDate);
                if (target) void fetchTipsForDays([target], false);
              }}
              onOpenSubjects={() => setActiveTab('subjects')}
              t={t}
            />
          )}

          {activeTab === 'subjects' && (
            <SubjectsView
              userName={userName}
              academic={academic}
              config={config}
              onUpdateProfile={handleUpdateProfile}
              onUpdateConfig={handleUpdateConfig}
              onBuildTimetable={handleBuildTimetable}
              onOpenWizard={() => {
                setOnboardingSaveError(null);
                setShowWizardManual(true);
              }}
              onOpenUploadPortions={() => setActiveTab('portions')}
              onLoadSample={handleLoadSample}
              t={t}
            />
          )}

          {activeTab === 'overview' && (
            <OverviewView
              days={days}
              config={config}
              treeGrowth={treeGrowth}
              t={t}
            />
          )}
        </div>
      </main>
      </div>

      {/* Teach the Alien Modal / Bottom Sheet */}
      {teachTarget && (
        <TeachAlienModal
          subject={teachTarget.subject}
          topic={teachTarget.topic}
          languageName={langMeta.englishName}
          languageCode={languageCode}
          academic={academic}
          isRtl={langMeta.dir === 'rtl'}
          onClose={handleCloseTeachModal}
          onRated={(result, modelAnswerText) =>
            handleAlienRated(teachTarget.subject, teachTarget.topic, result, modelAnswerText)
          }
          onMarkModelAnswerSeen={(text) =>
            handleMarkModelAnswerSeen(teachTarget.subject.id, teachTarget.topic.id, text)
          }
          effectsEnabled={effectsEnabled && !reducedMotion}
          t={t}
        />
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-40 inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#163020] rounded-full shadow-lg whitespace-nowrap"
        >
          <CheckCircle2 className="w-4 h-4 text-amber-300 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
