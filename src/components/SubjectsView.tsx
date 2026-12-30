import { useState } from 'react';
import {
  Plus,
  Trash2,
  Calendar,
  Clock,
  RotateCw,
  AlertCircle,
  User,
  SlidersHorizontal,
  GraduationCap,
  Upload,
} from 'lucide-react';
import type { AcademicProfile, Confidence, StudyConfig, Subject } from '../types';
import type { TranslationKey } from '../lib/i18n';
import {
  confidenceToDifficulty,
  createId,
  diffDays,
  formatHours,
  getEffectiveTopicHours,
  getTodayStr,
} from '../lib/scheduler';
import { AcademicProfileFields } from './AcademicProfileFields';

interface SubjectsViewProps {
  userName: string;
  academic: AcademicProfile;
  config: StudyConfig;
  onUpdateProfile: (name: string, academic: AcademicProfile) => void;
  onUpdateConfig: (next: StudyConfig) => void;
  onBuildTimetable: (next: StudyConfig) => void;
  onOpenWizard: () => void;
  onOpenUploadPortions?: () => void;
  onLoadSample: () => void;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
}

export function SubjectsView({
  userName,
  academic,
  config,
  onUpdateProfile,
  onUpdateConfig,
  onBuildTimetable,
  onOpenWizard,
  onOpenUploadPortions,
  onLoadSample,
  t,
}: SubjectsViewProps) {
  const [newSubjectName, setNewSubjectName] = useState('');
  const [topicDrafts, setTopicDrafts] = useState<
    Record<string, { title: string; marks: string; hours: string; confidence: Confidence }>
  >({});
  const [nameDraft, setNameDraft] = useState(userName);
  const [academicDraft, setAcademicDraft] = useState<AcademicProfile>(academic);
  const [dailyHoursDraft, setDailyHoursDraft] = useState(String(config.dailyHours));
  const [formError, setFormError] = useState<string | null>(null);

  const today = getTodayStr();
  const totalDays = Math.max(1, diffDays(today, config.examDate));
  const maxRevision = Math.max(0, totalDays - 1);

  function getDraft(subjectId: string) {
    return (
      topicDrafts[subjectId] ?? {
        title: '',
        marks: '10',
        hours: '2',
        confidence: 'medium' as Confidence,
      }
    );
  }

  function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    const cleanedName = nameDraft.trim();
    if (!cleanedName) {
      setFormError('Name cannot be empty.');
      return;
    }
    if (!academicDraft.degree.trim() || !academicDraft.specialisation.trim() || !academicDraft.year.trim()) {
      setFormError('Please fill in your degree, specialisation, and year.');
      return;
    }
    setFormError(null);
    onUpdateProfile(cleanedName, {
      degree: academicDraft.degree.trim(),
      specialisation: academicDraft.specialisation.trim(),
      year: academicDraft.year.trim(),
    });
  }

  function handleDailyHoursChange(raw: string) {
    setDailyHoursDraft(raw);
    const val = Number(raw);
    if (!raw.trim() || Number.isNaN(val)) {
      setFormError('Please enter daily study hours.');
      return;
    }
    if (val <= 0) {
      setFormError('Study hours per day must be greater than 0.');
      return;
    }
    if (val > 16) {
      setFormError('Study hours per day cannot exceed 16 hours.');
      return;
    }
    setFormError(null);
    onUpdateConfig({ ...config, dailyHours: Math.round(val * 2) / 2 });
  }

  function handleExamDateChange(value: string) {
    if (!value) {
      setFormError('Exam date cannot be empty.');
      return;
    }
    if (value < today) {
      setFormError('Exam date cannot be in the past.');
      return;
    }
    setFormError(null);
    onUpdateConfig({ ...config, examDate: value });
  }

  function handleAddSubject(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = newSubjectName.trim();
    if (!cleaned) {
      setFormError('Please enter a subject name.');
      return;
    }
    if (
      config.subjects.some((s) => s.name.trim().toLowerCase() === cleaned.toLowerCase())
    ) {
      setFormError(`Subject "${cleaned}" already exists.`);
      return;
    }
    setFormError(null);
    onUpdateConfig({
      ...config,
      subjects: [...config.subjects, { id: createId('subj'), name: cleaned, topics: [] }],
    });
    setNewSubjectName('');
  }

  function handleRemoveSubject(subjectId: string) {
    setFormError(null);
    onUpdateConfig({
      ...config,
      subjects: config.subjects.filter((s) => s.id !== subjectId),
    });
  }

  function handleAddTopic(subjectId: string, e: React.FormEvent) {
    e.preventDefault();
    const draft = getDraft(subjectId);
    const title = draft.title.trim();
    if (!title) {
      setFormError('Please enter a topic name.');
      return;
    }
    const subject = config.subjects.find((s) => s.id === subjectId);
    if (!subject) return;
    if (
      subject.topics.some((tp) => tp.title.trim().toLowerCase() === title.toLowerCase())
    ) {
      setFormError(`Duplicate topic "${title}" in "${subject.name}".`);
      return;
    }
    const marks = Number(draft.marks);
    if (Number.isNaN(marks) || marks < 0) {
      setFormError('Marks must be 0 or higher.');
      return;
    }
    const hours = Number(draft.hours);
    if (Number.isNaN(hours) || hours <= 0 || hours > 40) {
      setFormError('Hours needed must be between 0.5 and 40.');
      return;
    }
    setFormError(null);

    onUpdateConfig({
      ...config,
      subjects: config.subjects.map((s) =>
        s.id === subjectId
          ? {
              ...s,
              topics: [
                ...s.topics,
                {
                  id: createId('t'),
                  title,
                  difficulty: confidenceToDifficulty(draft.confidence),
                  marks: Math.round(marks),
                  hoursNeeded: Math.round(hours * 2) / 2,
                  confidence: draft.confidence,
                  verdict: 'study',
                  lastStudiedAt: '',
                  alienRating: null,
                  everClear: false,
                  gap: '',
                  gapScheduledDate: '',
                },
              ],
            }
          : s,
      ),
    });
    setTopicDrafts((prev) => ({
      ...prev,
      [subjectId]: { title: '', marks: '10', hours: '2', confidence: 'medium' },
    }));
  }

  function updateTopicField(
    subjectId: string,
    topicId: string,
    patch: Partial<{ marks: number; hoursNeeded: number; confidence: Confidence }>,
  ) {
    onUpdateConfig({
      ...config,
      subjects: config.subjects.map((s) =>
        s.id === subjectId
          ? {
              ...s,
              topics: s.topics.map((tp) => {
                if (tp.id !== topicId) return tp;
                const nextConfidence = patch.confidence ?? tp.confidence;
                return {
                  ...tp,
                  ...patch,
                  confidence: nextConfidence,
                  difficulty: confidenceToDifficulty(nextConfidence),
                };
              }),
            }
          : s,
      ),
    });
  }

  function handleRemoveTopic(subjectId: string, topicId: string) {
    onUpdateConfig({
      ...config,
      subjects: config.subjects.map((s) =>
        s.id === subjectId
          ? { ...s, topics: s.topics.filter((tp) => tp.id !== topicId) }
          : s,
      ),
    });
  }

  function handleValidateAndBuild() {
    if (!config.examDate || config.examDate < today) {
      setFormError('Please choose a valid exam date (today or future).');
      return;
    }
    const hours = Number(dailyHoursDraft);
    if (!dailyHoursDraft.trim() || Number.isNaN(hours) || hours <= 0 || hours > 16) {
      setFormError('Study hours per day must be between 0.5 and 16.');
      return;
    }
    if (config.subjects.length === 0) {
      setFormError('Please add at least one subject.');
      return;
    }
    for (const s of config.subjects) {
      if (s.topics.length === 0) {
        setFormError(`Please add at least one topic under "${s.name}".`);
        return;
      }
      const seen = new Set<string>();
      for (const tp of s.topics) {
        const key = tp.title.trim().toLowerCase();
        if (!key) {
          setFormError(`Topic names in "${s.name}" cannot be empty.`);
          return;
        }
        if (seen.has(key)) {
          setFormError(`Duplicate topic "${tp.title}" in "${s.name}".`);
          return;
        }
        seen.add(key);
        if (Number.isNaN(tp.marks) || tp.marks < 0) {
          setFormError(`Marks for "${tp.title}" must be 0 or higher.`);
          return;
        }
        if (Number.isNaN(tp.hoursNeeded) || tp.hoursNeeded <= 0) {
          setFormError(`Hours needed for "${tp.title}" must be greater than 0.`);
          return;
        }
      }
    }
    setFormError(null);
    onBuildTimetable({ ...config, dailyHours: Math.round(hours * 2) / 2 });
  }

  const totalTopicHours = config.subjects.reduce(
    (sum, s) =>
      sum + s.topics.reduce((acc, tp) => acc + getEffectiveTopicHours(tp), 0),
    0,
  );
  const studyDays = Math.max(1, totalDays - Math.min(config.revisionDays, maxRevision));
  const capacity = studyDays * config.dailyHours;

  return (
    <div className="space-y-6">
      {formError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-xl"
        >
          <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          <span>{formError}</span>
        </div>
      )}

      {/* Exam & Academic Profile Settings */}
      <section className="ag-card p-5 md:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold text-[#163020]">{t('examSettings')}</h2>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenUploadPortions && (
              <button
                type="button"
                onClick={onOpenUploadPortions}
                className="ag-btn inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{t('uploadPortionsShort')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenWizard}
              className="ag-btn inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-emerald-900 bg-amber-100/80 hover:bg-amber-200/80 border border-amber-300/60 rounded-xl cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{t('guidedSetup')}</span>
            </button>
            <button
              type="button"
              onClick={onLoadSample}
              className="ag-btn inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-[#1F3A26] bg-white hover:bg-amber-50 border border-amber-200/90 rounded-xl cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>{t('loadSample')}</span>
            </button>
          </div>
        </div>

        {/* Name + Academic Level */}
        <form onSubmit={handleSaveProfile} className="space-y-4 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
            <GraduationCap className="w-4 h-4 text-emerald-700" />
            <span>Academic profile</span>
          </div>

          <label className="space-y-1.5 block">
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <User className="w-3.5 h-3.5" />
              Your name
            </span>
            <input
              type="text"
              maxLength={80}
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
            />
          </label>

          <AcademicProfileFields
            value={academicDraft}
            onChange={setAcademicDraft}
            degreeLabel={t('degreeLabel')}
            specialisationLabel={t('specialisationLabel')}
            yearLabel={t('yearLabel')}
          />

          <div className="flex justify-end">
            <button
              type="submit"
              className="min-h-[40px] px-4 py-2 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              {t('saveProfile')}
            </button>
          </div>
        </form>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="space-y-1.5 block">
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <Calendar className="w-3.5 h-3.5" />
              {t('examDate')}
            </span>
            <input
              type="date"
              value={config.examDate}
              min={today}
              onChange={(e) => handleExamDateChange(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700 tabular-nums"
            />
          </label>

          <label className="space-y-1.5 block">
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <Clock className="w-3.5 h-3.5" />
              {t('dailyHours')}
            </span>
            <input
              type="number"
              min={0.5}
              max={16}
              step={0.5}
              value={dailyHoursDraft}
              onChange={(e) => handleDailyHoursChange(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700 font-mono tabular-nums"
            />
          </label>

          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-slate-600 block">
              {t('revisionDays')}
            </span>
            <input
              type="number"
              min={0}
              max={maxRevision}
              step={1}
              value={Math.min(config.revisionDays, maxRevision)}
              onChange={(e) => {
                const v = parseInt(e.target.value, 10);
                if (Number.isNaN(v)) return;
                onUpdateConfig({
                  ...config,
                  revisionDays: Math.max(0, Math.min(maxRevision, v)),
                });
              }}
              className="w-full min-h-[44px] px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700 font-mono tabular-nums"
            />
          </label>
        </div>

        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-600">
          <span>
            {t('revisionHint', { days: Math.min(config.revisionDays, maxRevision) })}
          </span>
          <span className="font-mono tabular-nums">
            {totalTopicHours <= capacity
              ? t('scheduledNote', { hours: formatHours(capacity - totalTopicHours) })
              : t('overloadedNote', { hours: formatHours(totalTopicHours - capacity) })}
          </span>
        </div>
      </section>

      {/* Subjects & Topics Editor */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-slate-900">
            {t('subjectsAndTopics')}
          </h2>
          <p className="text-sm text-slate-500">{t('subjectsHint')}</p>
        </div>

        <form onSubmit={handleAddSubject} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={newSubjectName}
            onChange={(e) => setNewSubjectName(e.target.value)}
            placeholder={t('subjectNamePlaceholder')}
            className="flex-1 min-h-[44px] px-3.5 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
          />
          <button
            type="submit"
            className="ag-btn inline-flex items-center justify-center gap-1.5 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#163020] hover:bg-[#1E442C] rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{t('addSubject')}</span>
          </button>
        </form>

        {config.subjects.length === 0 ? (
          <div className="ag-card p-8 text-center space-y-3">
            <h3 className="text-base font-bold text-[#163020]">
              {t('emptySubjectsTitle')}
            </h3>
            <p className="text-sm text-[#4C6352]">{t('emptySubjectsBody')}</p>
            <button
              type="button"
              onClick={onLoadSample}
              className="ag-btn inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-sm font-semibold text-emerald-900 bg-amber-100/80 hover:bg-amber-200/80 border border-amber-300/60 rounded-xl cursor-pointer"
            >
              {t('loadSample')}
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {config.subjects.map((subject: Subject) => {
              const subjectHours = subject.topics.reduce(
                (acc, tp) => acc + getEffectiveTopicHours(tp),
                0,
              );
              const draft = getDraft(subject.id);

              return (
                <div
                  key={subject.id}
                  className="ag-card overflow-hidden"
                >
                  <div className="px-4 md:px-5 py-3.5 border-b border-amber-100/80 bg-[#FFFDF7] flex items-center justify-between gap-3">
                    <div className="flex flex-wrap items-baseline gap-x-2.5 min-w-0">
                      <h3 className="text-base font-bold text-[#163020] truncate">
                        {subject.name}
                      </h3>
                      <span className="text-xs text-slate-500 font-mono tabular-nums">
                        {subject.topics.length} · {formatHours(subjectHours)} {t('hrsShort')}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveSubject(subject.id)}
                      aria-label={t('remove')}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-red-700 rounded-lg transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {subject.topics.length > 0 && (
                    <ul className="divide-y divide-slate-100">
                      {subject.topics.map((topic) => (
                        <li
                          key={topic.id}
                          className="px-4 md:px-5 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <span className="text-sm font-medium text-slate-900">
                              {topic.title}
                            </span>
                            {topic.verdict !== 'study' && (
                              <span className="text-xs text-amber-800 ms-2 font-medium">
                                ({topic.verdict === 'skip' ? t('verdictSkip') : t('verdictSkim')})
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <label className="inline-flex items-center gap-1 text-xs text-slate-500">
                              <span>{t('marksLabel')}</span>
                              <input
                                type="number"
                                min={0}
                                max={200}
                                value={topic.marks}
                                onChange={(e) => {
                                  const v = Number(e.target.value);
                                  if (!Number.isNaN(v) && v >= 0) {
                                    updateTopicField(subject.id, topic.id, {
                                      marks: Math.round(v),
                                    });
                                  }
                                }}
                                className="w-14 min-h-[34px] px-2 py-1 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-md"
                              />
                            </label>

                            <label className="inline-flex items-center gap-1 text-xs text-slate-500">
                              <span>{t('hoursLabel')}</span>
                              <input
                                type="number"
                                min={0.5}
                                max={40}
                                step={0.5}
                                value={topic.hoursNeeded}
                                onChange={(e) => {
                                  const v = Number(e.target.value);
                                  if (!Number.isNaN(v) && v >= 0.5) {
                                    updateTopicField(subject.id, topic.id, {
                                      hoursNeeded: Math.round(v * 2) / 2,
                                    });
                                  }
                                }}
                                className="w-14 min-h-[34px] px-2 py-1 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-md"
                              />
                            </label>

                            <div
                              role="group"
                              className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg"
                            >
                              {(['low', 'medium', 'high'] as Confidence[]).map((level) => {
                                const active = topic.confidence === level;
                                const activeClass =
                                  level === 'low'
                                    ? 'bg-white text-red-700 shadow-xs'
                                    : level === 'medium'
                                      ? 'bg-white text-amber-800 shadow-xs'
                                      : 'bg-white text-emerald-700 shadow-xs';
                                return (
                                  <button
                                    key={level}
                                    type="button"
                                    onClick={() =>
                                      updateTopicField(subject.id, topic.id, {
                                        confidence: level,
                                      })
                                    }
                                    className={`min-h-[30px] px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                                      active
                                        ? activeClass
                                        : 'text-slate-500 hover:text-slate-900'
                                    }`}
                                  >
                                    {t(level)}
                                  </button>
                                );
                              })}
                            </div>

                            <button
                              type="button"
                              onClick={() => handleRemoveTopic(subject.id, topic.id)}
                              aria-label={t('remove')}
                              className="min-h-[34px] min-w-[34px] flex items-center justify-center text-slate-400 hover:text-red-700 rounded-lg transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}

                  <form
                    onSubmit={(e) => handleAddTopic(subject.id, e)}
                    className="px-4 md:px-5 py-3 bg-slate-50/70 border-t border-slate-100 space-y-2"
                  >
                    <input
                      type="text"
                      value={draft.title}
                      onChange={(e) =>
                        setTopicDrafts((prev) => ({
                          ...prev,
                          [subject.id]: { ...draft, title: e.target.value },
                        }))
                      }
                      placeholder={t('topicPlaceholder')}
                      className="w-full min-h-[40px] px-3 py-1.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                        <span>{t('marksLabel')}</span>
                        <input
                          type="number"
                          min={0}
                          max={200}
                          value={draft.marks}
                          onChange={(e) =>
                            setTopicDrafts((prev) => ({
                              ...prev,
                              [subject.id]: { ...draft, marks: e.target.value },
                            }))
                          }
                          className="w-16 min-h-[38px] px-2.5 py-1 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded-lg"
                        />
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                        <span>{t('hoursLabel')}</span>
                        <input
                          type="number"
                          min={0.5}
                          max={40}
                          step={0.5}
                          value={draft.hours}
                          onChange={(e) =>
                            setTopicDrafts((prev) => ({
                              ...prev,
                              [subject.id]: { ...draft, hours: e.target.value },
                            }))
                          }
                          className="w-16 min-h-[38px] px-2.5 py-1 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded-lg"
                        />
                      </label>
                      <select
                        value={draft.confidence}
                        onChange={(e) =>
                          setTopicDrafts((prev) => ({
                            ...prev,
                            [subject.id]: {
                              ...draft,
                              confidence: e.target.value as Confidence,
                            },
                          }))
                        }
                        className="min-h-[38px] px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-700"
                      >
                        <option value="low">{t('low')}</option>
                        <option value="medium">{t('medium')}</option>
                        <option value="high">{t('high')}</option>
                      </select>
                      <button
                        type="submit"
                        className="inline-flex items-center justify-center gap-1 min-h-[38px] px-3.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ms-auto"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{t('addTopic')}</span>
                      </button>
                    </div>
                  </form>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2">
        <p className="text-xs text-slate-500">{t('confirmRebuildHint')}</p>
        <button
          type="button"
          onClick={handleValidateAndBuild}
          disabled={config.subjects.every((s) => s.topics.length === 0)}
          className="ag-btn inline-flex items-center justify-center min-h-[46px] px-6 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-2xl shadow-xs whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
        >
          {t('saveAndRebuild')}
        </button>
      </div>
    </div>
  );
}
