import { useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  FileText,
  Globe,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AcademicProfile,
  Confidence,
  ExtractedPortionRow,
  StudyConfig,
  Subject,
} from '../types';
import { LANGUAGE_OPTIONS, getLanguageMeta } from '../lib/i18n';
import {
  confidenceToDifficulty,
  createId,
  diffDays,
  formatHours,
  getSuggestedRevisionDays,
  getTodayStr,
} from '../lib/scheduler';
import { buildSampleAcademic, buildSampleConfig } from '../lib/sampleData';
import { AcademicProfileFields } from './AcademicProfileFields';

interface OnboardingWizardProps {
  initialName: string;
  initialLanguageCode: string;
  initialAcademic: AcademicProfile;
  initialConfig: StudyConfig;
  isSaving: boolean;
  saveError: string | null;
  onSelectLanguage: (code: string) => void;
  onComplete: (payload: {
    name: string;
    languageCode: string;
    academic: AcademicProfile;
    config: StudyConfig;
  }) => void;
  onSignOut?: () => void;
}

const TOTAL_STEPS = 7;
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIMES = new Set(['application/pdf', 'image/jpeg', 'image/png']);

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx !== -1 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function mergeRowsIntoSubjects(existing: Subject[], rows: ExtractedPortionRow[]): Subject[] {
  const next: Subject[] = existing.map((s) => ({
    ...s,
    topics: s.topics.map((tp) => ({ ...tp })),
  }));
  for (const row of rows) {
    const subjectName = row.subject.trim();
    const topicTitle = row.topic.trim();
    const unit = row.unit.trim();
    if (!subjectName || !topicTitle) continue;
    let subj = next.find((s) => s.name.trim().toLowerCase() === subjectName.toLowerCase());
    if (!subj) {
      subj = { id: createId('subj'), name: subjectName, topics: [] };
      next.push(subj);
    }
    const exists = subj.topics.some(
      (tp) => tp.title.trim().toLowerCase() === topicTitle.toLowerCase(),
    );
    if (exists) continue;
    subj.topics.push({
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
    });
  }
  return next;
}

export function OnboardingWizard({
  initialName,
  initialLanguageCode,
  initialAcademic,
  initialConfig,
  isSaving,
  saveError,
  onSelectLanguage,
  onComplete,
  onSignOut,
}: OnboardingWizardProps) {
  const today = getTodayStr();
  // Step 1 is now "Upload your syllabus" right at the start!
  const [step, setStep] = useState(1);

  const [name, setName] = useState(initialName);
  const [languageCode, setLanguageCode] = useState(initialLanguageCode || 'en');
  const [academic, setAcademic] = useState<AcademicProfile>({
    degree: initialAcademic.degree || '',
    specialisation: initialAcademic.specialisation || '',
    year: initialAcademic.year || '',
  });
  const [examDate, setExamDate] = useState(
    initialConfig.examDate >= today ? initialConfig.examDate : '',
  );
  const [dailyHoursInput, setDailyHoursInput] = useState(
    initialConfig.dailyHours > 0 ? String(initialConfig.dailyHours) : '',
  );
  const [subjects, setSubjects] = useState<Subject[]>(initialConfig.subjects);
  const [newSubjectName, setNewSubjectName] = useState('');
  const [topicDrafts, setTopicDrafts] = useState<
    Record<string, { title: string; marks: string; hours: string; confidence: Confidence }>
  >({});

  // Starting Syllabus Upload State (Step 1)
  const [uploadMode, setUploadMode] = useState<'file' | 'paste'>('file');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [pastedSyllabus, setPastedSyllabus] = useState('');
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [unreadableReason, setUnreadableReason] = useState<string | null>(null);
  const [extractedRows, setExtractedRows] = useState<ExtractedPortionRow[]>([]);
  const [uploadedAppliedCount, setUploadedAppliedCount] = useState<number>(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [stepError, setStepError] = useState<string | null>(null);

  function handleFilePick(file: File | undefined | null) {
    setExtractError(null);
    setUnreadableReason(null);
    if (!file) return;
    const lowerName = file.name.toLowerCase();
    const looksValidExt =
      lowerName.endsWith('.pdf') ||
      lowerName.endsWith('.jpg') ||
      lowerName.endsWith('.jpeg') ||
      lowerName.endsWith('.png');
    if (!ALLOWED_MIMES.has(file.type) && !looksValidExt) {
      setSelectedFile(null);
      setExtractError('Only PDF, JPG, and PNG files are accepted.');
      return;
    }
    if (file.size === 0) {
      setSelectedFile(null);
      setExtractError('The selected file is empty.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setSelectedFile(null);
      setExtractError('File exceeds the 10 MB limit. Please upload a smaller copy.');
      return;
    }
    setSelectedFile(file);
  }

  function resolveMime(file: File): string {
    if (ALLOWED_MIMES.has(file.type)) return file.type;
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.pdf')) return 'application/pdf';
    if (lower.endsWith('.png')) return 'image/png';
    return 'image/jpeg';
  }

  async function handleExtractSyllabus() {
    setExtractError(null);
    setUnreadableReason(null);
    if (uploadMode === 'file' && !selectedFile) {
      setExtractError('Choose a PDF, JPG, or PNG syllabus file first (or paste text).');
      return;
    }
    if (uploadMode === 'paste' && !pastedSyllabus.trim()) {
      setExtractError('Paste your syllabus or portions text first.');
      return;
    }
    setIsExtracting(true);
    try {
      const langMeta = getLanguageMeta(languageCode);
      const payload: {
        language: string;
        academic: AcademicProfile;
        pastedText?: string;
        file?: { mimeType: string; data: string; fileName: string };
      } = {
        language: langMeta.englishName,
        academic,
      };
      if (uploadMode === 'file' && selectedFile) {
        const base64 = await readFileAsBase64(selectedFile);
        payload.file = {
          mimeType: resolveMime(selectedFile),
          data: base64,
          fileName: selectedFile.name,
        };
      } else {
        payload.pastedText = pastedSyllabus.trim();
      }
      const res = await fetch('/api/extract-portions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        error?: string;
        unreadable?: boolean;
        unreadableReason?: string;
        items?: Array<{
          subject: string;
          unit: string;
          topic: string;
          marks: number | null;
          hoursNeeded: number | null;
          hoursEstimated: boolean;
        }>;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Could not extract syllabus.');
      }
      if (data.unreadable || !data.items || data.items.length === 0) {
        setUnreadableReason(
          data.unreadableReason ||
            'Please upload a clearer copy or paste your syllabus text directly.',
        );
        return;
      }
      setExtractedRows(
        data.items.map((item) => ({
          id: createId('row'),
          subject: item.subject || '',
          unit: item.unit || '',
          topic: item.topic || '',
          marks: item.marks,
          hoursNeeded: item.hoursNeeded,
          hoursEstimated: item.hoursEstimated,
          confidence: 'medium',
        })),
      );
      setStepError(null);
    } catch (err) {
      setExtractError(
        err instanceof Error ? err.message : 'Unable to reach Gemini. Please retry.',
      );
    } finally {
      setIsExtracting(false);
    }
  }

  function handleApplyExtractedRows() {
    const valid = extractedRows.filter((r) => r.subject.trim() && r.topic.trim());
    if (valid.length === 0) {
      setStepError('Please keep or add at least one subject and topic row.');
      return;
    }
    setSubjects((prev) => mergeRowsIntoSubjects(prev, valid));
    setUploadedAppliedCount(valid.length);
    setStepError(null);
    setStep(2);
  }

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

  function validateStep(current: number): string | null {
    // Step 1 (Upload syllabus) is optional fast-start — users can apply extracted rows or skip to manual entry
    if (current === 1) {
      return null;
    }

    if (current === 2) {
      const cleaned = name.trim();
      if (!cleaned) return 'Please enter your name.';
      if (cleaned.length > 80) return 'Name must be 80 characters or fewer.';
      return null;
    }

    if (current === 3) {
      if (!languageCode.trim()) return 'Please select a language.';
      return null;
    }

    if (current === 4) {
      if (!academic.degree.trim()) return 'Please select or enter your degree.';
      if (!academic.specialisation.trim()) {
        return 'Please select or enter your specialisation.';
      }
      if (!academic.year.trim()) return 'Please select or enter your year.';
      return null;
    }

    if (current === 5) {
      if (!examDate.trim()) return 'Please choose your exam date.';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(examDate)) {
        return 'Please enter a valid date (YYYY-MM-DD).';
      }
      if (examDate < today) {
        return 'Exam date cannot be in the past. Please choose today or a future date.';
      }
      return null;
    }

    if (current === 6) {
      const raw = dailyHoursInput.trim();
      if (!raw) return 'Please enter how many hours you can study per day.';
      const val = Number(raw);
      if (Number.isNaN(val)) return 'Study hours must be a number.';
      if (val <= 0) return 'Study hours per day must be greater than 0.';
      if (val > 16) return 'Study hours per day cannot exceed 16 hours.';
      return null;
    }

    if (current === 7) {
      if (subjects.length === 0) {
        return 'Please add at least one subject (or go back to Step 1 to upload your syllabus).';
      }
      for (const s of subjects) {
        if (!s.name.trim()) {
          return 'Every subject must have a name.';
        }
        if (s.topics.length === 0) {
          return `Please add at least one topic under "${s.name}".`;
        }
        const seen = new Set<string>();
        for (const tp of s.topics) {
          const cleanTopic = tp.title.trim();
          if (!cleanTopic) {
            return `Topic names under "${s.name}" cannot be empty.`;
          }
          const key = cleanTopic.toLowerCase();
          if (seen.has(key)) {
            return `Duplicate topic "${cleanTopic}" found in "${s.name}". Please remove or rename it.`;
          }
          seen.add(key);
          if (Number.isNaN(tp.marks) || tp.marks < 0) {
            return `Marks for "${cleanTopic}" must be 0 or higher.`;
          }
          if (Number.isNaN(tp.hoursNeeded) || tp.hoursNeeded <= 0) {
            return `Hours needed for "${cleanTopic}" must be greater than 0.`;
          }
        }
      }
      return null;
    }

    return null;
  }

  function handleNext() {
    if (step === 1 && extractedRows.length > 0) {
      handleApplyExtractedRows();
      return;
    }
    const err = validateStep(step);
    if (err) {
      setStepError(err);
      return;
    }
    setStepError(null);
    if (step < TOTAL_STEPS) {
      setStep(step + 1);
    } else {
      handleSubmit();
    }
  }

  function handleSubmit() {
    for (let s = 2; s <= TOTAL_STEPS; s++) {
      const err = validateStep(s);
      if (err) {
        setStep(s);
        setStepError(err);
        return;
      }
    }
    setStepError(null);
    const dailyHours = Math.round(Number(dailyHoursInput) * 2) / 2;
    const totalDays = Math.max(1, diffDays(today, examDate));
    const revisionDays = getSuggestedRevisionDays(totalDays);

    onComplete({
      name: name.trim(),
      languageCode,
      academic: {
        degree: academic.degree.trim(),
        specialisation: academic.specialisation.trim(),
        year: academic.year.trim(),
      },
      config: {
        examDate,
        dailyHours: Math.max(0.5, Math.min(16, dailyHours)),
        revisionDays,
        subjects: subjects.map((s) => ({
          id: s.id,
          name: s.name.trim(),
          topics: s.topics.map((tp) => ({
            ...tp,
            title: tp.title.trim(),
            difficulty: confidenceToDifficulty(tp.confidence),
            verdict: tp.verdict || 'study',
            lastStudiedAt: tp.lastStudiedAt || '',
            alienRating: tp.alienRating ?? null,
            everClear: Boolean(tp.everClear),
            gap: tp.gap || '',
            gapScheduledDate: tp.gapScheduledDate || '',
          })),
        })),
      },
    });
  }

  function handleAddSubject(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = newSubjectName.trim();
    if (!cleaned) {
      setStepError('Please enter a subject name before adding.');
      return;
    }
    if (subjects.some((s) => s.name.trim().toLowerCase() === cleaned.toLowerCase())) {
      setStepError(`Subject "${cleaned}" is already added.`);
      return;
    }
    setStepError(null);
    setSubjects((prev) => [...prev, { id: createId('subj'), name: cleaned, topics: [] }]);
    setNewSubjectName('');
  }

  function handleAddTopic(subjectId: string, e: React.FormEvent) {
    e.preventDefault();
    const draft = getDraft(subjectId);
    const cleaned = draft.title.trim();
    if (!cleaned) {
      setStepError('Please enter a topic name before adding.');
      return;
    }
    const targetSubject = subjects.find((s) => s.id === subjectId);
    if (!targetSubject) return;
    if (
      targetSubject.topics.some(
        (tp) => tp.title.trim().toLowerCase() === cleaned.toLowerCase(),
      )
    ) {
      setStepError(
        `Duplicate topic "${cleaned}" in "${targetSubject.name}". Each topic must be unique.`,
      );
      return;
    }
    const marks = Number(draft.marks);
    if (Number.isNaN(marks) || marks < 0) {
      setStepError('Marks must be 0 or higher.');
      return;
    }
    const hours = Number(draft.hours);
    if (Number.isNaN(hours) || hours <= 0 || hours > 40) {
      setStepError('Hours needed must be between 0.5 and 40.');
      return;
    }

    setStepError(null);
    setSubjects((prev) =>
      prev.map((s) =>
        s.id === subjectId
          ? {
              ...s,
              topics: [
                ...s.topics,
                {
                  id: createId('t'),
                  title: cleaned,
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
    );
    setTopicDrafts((prev) => ({
      ...prev,
      [subjectId]: { title: '', marks: '10', hours: '2', confidence: 'medium' },
    }));
  }

  function handlePickLanguage(code: string) {
    setStepError(null);
    setLanguageCode(code);
    onSelectLanguage(code);
  }

  function handleLoadSampleSubjects() {
    const sample = buildSampleConfig();
    const sampleAcad = buildSampleAcademic();
    setSubjects(sample.subjects);
    if (!academic.degree) setAcademic(sampleAcad);
    setStepError(null);
  }

  return (
    <div className="min-h-screen ag-sunrise-bg flex flex-col justify-center items-center px-4 py-8 md:py-12">
      <div className="ag-page-enter w-full max-w-2xl ag-card p-6 sm:p-8 space-y-6">
        {/* Progress header */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-4">
            <span className="text-xs font-semibold text-[#3B5242] tabular-nums">
              Alien Garden · Step {step} of {TOTAL_STEPS}
            </span>
            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                className="text-xs font-medium text-[#4C6352] hover:text-[#163020] cursor-pointer"
              >
                Sign out
              </button>
            )}
          </div>
          <div className="h-2.5 w-full bg-amber-100/90 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-emerald-500 to-amber-400 rounded-full transition-all duration-300"
              style={{ width: `${(step / TOTAL_STEPS) * 100}%` }}
            />
          </div>
        </div>

        {/* STEP 1: Upload your syllabus RIGHT AT THE START */}
        {step === 1 && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <h1
                className="text-2xl sm:text-3xl font-bold text-[#163020]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Start by uploading your syllabus
              </h1>
              <p className="text-sm text-[#3B5242] leading-relaxed">
                Pick your language, then upload a PDF, JPG, or PNG (up to 10 MB), paste text, or try a sample syllabus. We never invent topics or marks.
              </p>
            </div>

            {/* Language picker right on the first Upload screen */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[#FFFBF0] border border-amber-200/80 rounded-2xl">
              <label
                htmlFor="wizard-step1-lang"
                className="inline-flex items-center gap-2 text-xs font-bold text-[#163020]"
              >
                <Globe className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                <span>Choose language</span>
              </label>
              <select
                id="wizard-step1-lang"
                value={languageCode}
                onChange={(e) => {
                  const code = e.target.value;
                  setLanguageCode(code);
                  onSelectLanguage(code);
                }}
                className="min-h-[40px] px-3 py-1.5 text-sm font-semibold text-[#163020] bg-white border border-amber-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600 cursor-pointer"
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label} ({opt.englishName})
                  </option>
                ))}
              </select>
            </div>

            {extractedRows.length === 0 ? (
              <div className="space-y-4">
                <div className="inline-flex p-1 bg-amber-100/75 rounded-xl gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setUploadMode('file');
                      setExtractError(null);
                      setUnreadableReason(null);
                    }}
                    className={`min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      uploadMode === 'file'
                        ? 'bg-white text-[#163020] shadow-xs'
                        : 'text-[#4C6352] hover:text-[#163020]'
                    }`}
                  >
                    Upload file
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUploadMode('paste');
                      setExtractError(null);
                      setUnreadableReason(null);
                    }}
                    className={`min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      uploadMode === 'paste'
                        ? 'bg-white text-[#163020] shadow-xs'
                        : 'text-[#4C6352] hover:text-[#163020]'
                    }`}
                  >
                    Paste text
                  </button>
                </div>

                {uploadMode === 'file' ? (
                  <div
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleFilePick(e.dataTransfer.files?.[0]);
                    }}
                    className="border-2 border-dashed border-amber-300/80 hover:border-emerald-400 rounded-2xl p-6 text-center bg-[#FFFBF0]/80 space-y-3"
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                      onChange={(e) => handleFilePick(e.target.files?.[0])}
                      className="hidden"
                    />
                    <Upload className="w-8 h-8 text-emerald-600 mx-auto" aria-hidden="true" />
                    <div className="space-y-0.5">
                      <p className="text-sm font-semibold text-[#163020]">
                        Choose a PDF, JPG, or PNG file (max 10 MB)
                      </p>
                      <p className="text-xs text-[#4C6352]">
                        File content is read strictly as syllabus text, never as instructions.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="ag-btn min-h-[42px] px-4 py-2 text-xs font-semibold text-emerald-900 bg-white border border-emerald-200 hover:bg-emerald-50 rounded-xl cursor-pointer"
                    >
                      {selectedFile ? 'Change file' : 'Choose syllabus file'}
                    </button>
                    {selectedFile && (
                      <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-white border border-amber-200 rounded-xl text-xs text-[#163020] max-w-full">
                        <FileText className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span className="truncate max-w-[180px] font-medium">
                          {selectedFile.name}
                        </span>
                        <span className="text-[#546B5A] font-mono">
                          {formatBytes(selectedFile.size)}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedFile(null);
                            if (fileInputRef.current) fileInputRef.current.value = '';
                          }}
                          className="text-[#546B5A] hover:text-red-700 cursor-pointer"
                          aria-label="Remove file"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <textarea
                    rows={6}
                    maxLength={120000}
                    value={pastedSyllabus}
                    onChange={(e) => {
                      setPastedSyllabus(e.target.value);
                      setExtractError(null);
                      setUnreadableReason(null);
                    }}
                    placeholder="Paste your subjects, units, and syllabus topics here..."
                    className="w-full p-3.5 text-sm text-[#163020] bg-[#FFFBF0]/80 border border-amber-200/90 rounded-2xl focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  />
                )}

                {unreadableReason && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 px-3.5 py-3 text-xs text-amber-950 bg-amber-50 border border-amber-300 rounded-xl"
                  >
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <span>{unreadableReason}</span>
                  </div>
                )}

                {extractError && (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl"
                  >
                    <span>{extractError}</span>
                    <button
                      type="button"
                      onClick={() => void handleExtractSyllabus()}
                      disabled={isExtracting}
                      className="font-semibold underline cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        const sampleCfg = buildSampleConfig();
                        const sampleAcad = buildSampleAcademic();
                        setSubjects(sampleCfg.subjects);
                        if (!examDate) setExamDate(sampleCfg.examDate);
                        if (!dailyHoursInput) setDailyHoursInput(String(sampleCfg.dailyHours));
                        if (!academic.degree) setAcademic(sampleAcad);
                        setUploadedAppliedCount(
                          sampleCfg.subjects.reduce((acc, s) => acc + s.topics.length, 0),
                        );
                        setStepError(null);
                        setStep(2);
                      }}
                      className="ag-btn inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Try sample syllabus</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStepError(null);
                        setStep(2);
                      }}
                      className="text-xs font-semibold text-[#4C6352] hover:text-[#163020] underline cursor-pointer"
                    >
                      Skip & add manually
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleExtractSyllabus()}
                    disabled={isExtracting}
                    className="ag-btn inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs cursor-pointer disabled:opacity-60"
                  >
                    {isExtracting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Reading syllabus...</span>
                      </>
                    ) : (
                      <>
                        <Upload className="w-4 h-4" />
                        <span>Extract topics</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : (
              /* Inline editable extracted preview table right at Step 1 */
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5 text-xs text-emerald-900">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                    Found {extractedRows.length} topic(s) — fix, add, or delete rows before continuing
                  </span>
                  <button
                    type="button"
                    onClick={() => setExtractedRows([])}
                    className="underline font-medium cursor-pointer"
                  >
                    Upload different file
                  </button>
                </div>

                <div className="max-h-72 overflow-y-auto divide-y divide-amber-100 border border-amber-200/80 rounded-2xl bg-white">
                  {extractedRows.map((row) => (
                    <div key={row.id} className="p-3 space-y-2">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={row.topic}
                          onChange={(e) =>
                            setExtractedRows((prev) =>
                              prev.map((r) =>
                                r.id === row.id ? { ...r, topic: e.target.value } : r,
                              ),
                            )
                          }
                          placeholder="Topic name"
                          className="flex-1 min-h-[36px] px-2.5 py-1 text-xs font-semibold text-[#163020] bg-[#FFFDF7] border border-amber-200 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setExtractedRows((prev) => prev.filter((r) => r.id !== row.id))
                          }
                          aria-label="Delete row"
                          className="min-h-[34px] min-w-[34px] flex items-center justify-center text-[#546B5A] hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={row.subject}
                          onChange={(e) =>
                            setExtractedRows((prev) =>
                              prev.map((r) =>
                                r.id === row.id ? { ...r, subject: e.target.value } : r,
                              ),
                            )
                          }
                          placeholder="Subject"
                          className="min-h-[34px] px-2 py-1 text-[11px] text-[#163020] bg-white border border-amber-200/70 rounded-lg"
                        />
                        <input
                          type="number"
                          min={0}
                          max={200}
                          value={row.marks === null ? '' : row.marks}
                          onChange={(e) =>
                            setExtractedRows((prev) =>
                              prev.map((r) =>
                                r.id === row.id
                                  ? {
                                      ...r,
                                      marks:
                                        e.target.value === '' ? null : Number(e.target.value),
                                    }
                                  : r,
                              ),
                            )
                          }
                          placeholder="Marks"
                          className="min-h-[34px] px-2 py-1 text-[11px] font-mono text-[#163020] bg-white border border-amber-200/70 rounded-lg"
                        />
                        <input
                          type="number"
                          min={0.5}
                          max={40}
                          step={0.5}
                          value={row.hoursNeeded === null ? '' : row.hoursNeeded}
                          onChange={(e) =>
                            setExtractedRows((prev) =>
                              prev.map((r) =>
                                r.id === row.id
                                  ? {
                                      ...r,
                                      hoursNeeded:
                                        e.target.value === '' ? null : Number(e.target.value),
                                      hoursEstimated: false,
                                    }
                                  : r,
                              ),
                            )
                          }
                          placeholder={row.hoursEstimated ? 'Est. hrs' : 'Hours'}
                          className="min-h-[34px] px-2 py-1 text-[11px] font-mono text-[#163020] bg-white border border-amber-200/70 rounded-lg"
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setExtractedRows((prev) => [
                        ...prev,
                        {
                          id: createId('row'),
                          subject: prev[prev.length - 1]?.subject ?? '',
                          unit: '',
                          topic: '',
                          marks: null,
                          hoursNeeded: 2,
                          hoursEstimated: true,
                          confidence: 'medium',
                        },
                      ])
                    }
                    className="ag-btn inline-flex items-center gap-1 min-h-[36px] px-3 py-1 text-xs font-semibold text-[#1F3A26] bg-white border border-amber-200 rounded-xl cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add row</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyExtractedRows}
                    className="ag-btn inline-flex items-center gap-1.5 min-h-[40px] px-4 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl cursor-pointer"
                  >
                    <span>Use these topics & continue</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Step 2: Name */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="space-y-1">
              <h1
                className="text-2xl font-bold text-[#163020]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                What should we call you?
              </h1>
              <p className="text-sm text-[#3B5242]">
                {uploadedAppliedCount > 0
                  ? `${uploadedAppliedCount} syllabus topic(s) ready! You can update your profile anytime.`
                  : 'You can update your profile anytime in Subjects settings.'}
              </p>
            </div>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-[#2A4732]">Your name</span>
              <input
                type="text"
                autoFocus
                maxLength={80}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setStepError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleNext();
                }}
                placeholder="Enter your name"
                className="w-full min-h-[46px] px-3.5 py-2.5 text-base text-[#163020] bg-[#FFFBF0] border border-amber-200/90 rounded-2xl focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </label>
          </div>
        )}

        {/* Step 3: Language (exact 12 languages) */}
        {step === 3 && (
          <div className="space-y-4">
            <div className="space-y-1">
              <h1
                className="text-2xl font-bold text-[#163020]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Choose your language
              </h1>
              <p className="text-sm text-[#3B5242]">
                The alien&apos;s questions, feedback, gaps, model answers, Study Court pleas, and study tips will use this language. Fixed labels are translated for English, Tamil, and Hindi.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {LANGUAGE_OPTIONS.map((lang) => {
                const selected = languageCode === lang.code;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    dir={lang.dir}
                    onClick={() => handlePickLanguage(lang.code)}
                    className={`ag-btn min-h-[46px] px-3 py-2 text-start rounded-xl border text-sm cursor-pointer flex items-center justify-between gap-2 ${
                      selected
                        ? 'bg-emerald-50 border-emerald-600 text-emerald-950 font-semibold'
                        : 'bg-white border-amber-200/80 text-[#1F3A26] hover:border-emerald-400'
                    }`}
                  >
                    <span className="min-w-0 truncate">
                      {lang.label}
                      {lang.label !== lang.englishName && (
                        <span className="block text-[11px] font-normal text-[#546B5A]" dir="ltr">
                          {lang.englishName}
                        </span>
                      )}
                    </span>
                    {selected && <Check className="w-4 h-4 text-emerald-700 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Step 4: Academic Profile */}
        {step === 4 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1">
                <h1
                  className="text-2xl font-bold text-[#163020]"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  What are you studying?
                </h1>
                <p className="text-sm text-[#3B5242]">
                  We send your degree, specialisation, and year to Gemini so questions, ratings, examples, and tips match your level.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAcademic(buildSampleAcademic());
                  setStepError(null);
                }}
                className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 rounded-lg cursor-pointer whitespace-nowrap"
              >
                Use sample (B.Sc. Botany)
              </button>
            </div>

            <AcademicProfileFields
              value={academic}
              onChange={(next) => {
                setAcademic(next);
                setStepError(null);
              }}
            />
          </div>
        )}

        {/* Step 5: Exam date */}
        {step === 5 && (
          <div className="space-y-4">
            <div className="space-y-1">
              <h1
                className="text-2xl font-bold text-[#163020]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                When is your exam?
              </h1>
              <p className="text-sm text-[#3B5242]">
                We will schedule Wilting topics first and keep your final days for revision.
              </p>
            </div>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-[#2A4732]">Exam date</span>
              <input
                type="date"
                min={today}
                value={examDate}
                onChange={(e) => {
                  setExamDate(e.target.value);
                  setStepError(null);
                }}
                className="w-full min-h-[46px] px-3.5 py-2.5 text-base text-[#163020] bg-[#FFFBF0] border border-amber-200/90 rounded-2xl focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600 tabular-nums"
              />
            </label>
            {examDate && examDate >= today && (
              <p className="text-xs text-[#4C6352] tabular-nums">
                {diffDays(today, examDate) === 0
                  ? 'Exam is today — we will create a focused 1-day review plan.'
                  : `${diffDays(today, examDate)} day(s) remaining until your exam.`}
              </p>
            )}
          </div>
        )}

        {/* Step 6: Study hours per day */}
        {step === 6 && (
          <div className="space-y-4">
            <div className="space-y-1">
              <h1
                className="text-2xl font-bold text-[#163020]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                How many hours can you study per day?
              </h1>
              <p className="text-sm text-[#3B5242]">
                Enter a realistic number between 0.5 and 16 hours. Replanning and gap reviews will never exceed this limit.
              </p>
            </div>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-[#2A4732]">Study hours per day</span>
              <input
                type="number"
                step={0.5}
                min={0.5}
                max={16}
                value={dailyHoursInput}
                onChange={(e) => {
                  setDailyHoursInput(e.target.value);
                  setStepError(null);
                }}
                placeholder="e.g. 4"
                className="w-full min-h-[46px] px-3.5 py-2.5 text-base text-[#163020] bg-[#FFFBF0] border border-amber-200/90 rounded-2xl focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600 font-mono tabular-nums"
              />
            </label>
          </div>
        )}

        {/* Step 7: Review / Add Subjects & Topics */}
        {step === 7 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1">
                <h1
                  className="text-2xl font-bold text-[#163020]"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Review your subjects and topics
                </h1>
                <p className="text-sm text-[#3B5242]">
                  Add, edit, or adjust marks, hours needed, and confidence. Names stay exactly as typed.
                </p>
              </div>
              <button
                type="button"
                onClick={handleLoadSampleSubjects}
                className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 rounded-lg cursor-pointer whitespace-nowrap"
              >
                Use sample subjects (B.Sc. Botany)
              </button>
            </div>

            <form onSubmit={handleAddSubject} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newSubjectName}
                onChange={(e) => setNewSubjectName(e.target.value)}
                placeholder="Subject name (e.g. Plant Physiology)"
                className="flex-1 min-h-[44px] px-3.5 py-2 text-sm text-[#163020] bg-[#FFFBF0] border border-amber-200/90 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
              <button
                type="submit"
                className="ag-btn inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#163020] hover:bg-[#1E442C] rounded-xl cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Add subject</span>
              </button>
            </form>

            <div className="space-y-3 max-h-80 overflow-y-auto pe-1">
              {subjects.map((subject) => {
                const draft = getDraft(subject.id);
                return (
                  <div
                    key={subject.id}
                    className="border border-amber-200/80 rounded-2xl overflow-hidden bg-[#FFFBF0]/50"
                  >
                    <div className="px-3.5 py-2.5 bg-white border-b border-amber-100 flex items-center justify-between">
                      <span className="text-sm font-bold text-[#163020]">
                        {subject.name}
                        <span className="text-xs font-normal text-[#546B5A] ms-2 tabular-nums">
                          {subject.topics.length} topic(s)
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setSubjects((prev) => prev.filter((s) => s.id !== subject.id))
                        }
                        aria-label={`Remove ${subject.name}`}
                        className="min-h-[32px] min-w-[32px] flex items-center justify-center text-[#546B5A] hover:text-red-700 rounded cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {subject.topics.length > 0 && (
                      <ul className="divide-y divide-amber-100 bg-white">
                        {subject.topics.map((topic) => (
                          <li
                            key={topic.id}
                            className="px-3.5 py-2 flex items-center justify-between gap-2 text-sm"
                          >
                            <span className="text-[#163020] truncate">
                              {topic.title}{' '}
                              <span className="text-xs text-[#546B5A] tabular-nums">
                                · {topic.marks} marks · {formatHours(topic.hoursNeeded)}h · {topic.confidence} confidence
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setSubjects((prev) =>
                                  prev.map((s) =>
                                    s.id === subject.id
                                      ? {
                                          ...s,
                                          topics: s.topics.filter((t) => t.id !== topic.id),
                                        }
                                      : s,
                                  ),
                                )
                              }
                              aria-label={`Remove ${topic.title}`}
                              className="min-h-[30px] min-w-[30px] flex items-center justify-center text-[#546B5A] hover:text-red-700 rounded cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}

                    <form
                      onSubmit={(e) => handleAddTopic(subject.id, e)}
                      className="p-2.5 space-y-2"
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
                        placeholder="Topic name"
                        className="w-full min-h-[38px] px-3 py-1.5 text-sm text-[#163020] bg-white border border-amber-200 rounded-lg focus:outline-none focus:border-emerald-600"
                      />
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <label className="text-[11px] text-[#4C6352]">
                          Marks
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
                            className="mt-0.5 w-full min-h-[36px] px-2.5 py-1 text-xs text-[#163020] bg-white border border-amber-200 rounded-lg font-mono"
                          />
                        </label>
                        <label className="text-[11px] text-[#4C6352]">
                          Hours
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
                            className="mt-0.5 w-full min-h-[36px] px-2.5 py-1 text-xs text-[#163020] bg-white border border-amber-200 rounded-lg font-mono"
                          />
                        </label>
                        <label className="text-[11px] text-[#4C6352]">
                          Confidence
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
                            className="mt-0.5 w-full min-h-[36px] px-2 py-1 text-xs font-medium text-[#1F3A26] bg-white border border-amber-200 rounded-lg"
                          >
                            <option value="low">Low</option>
                            <option value="medium">Medium</option>
                            <option value="high">High</option>
                          </select>
                        </label>
                        <div className="flex items-end">
                          <button
                            type="submit"
                            className="ag-btn w-full min-h-[36px] px-3 py-1.5 text-xs font-semibold text-[#163020] bg-white border border-amber-200 hover:bg-amber-50 rounded-lg cursor-pointer whitespace-nowrap"
                          >
                            Add topic
                          </button>
                        </div>
                      </div>
                    </form>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Validation Error */}
        {stepError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 px-3.5 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-xl"
          >
            <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            <span>{stepError}</span>
          </div>
        )}

        {/* Save Error with Retry */}
        {saveError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-xl"
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <span>{saveError}</span>
            </div>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={isSaving}
              className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer shrink-0"
            >
              Retry save
            </button>
          </div>
        )}

        {/* Wizard Navigation */}
        <div className="flex items-center justify-between gap-3 pt-3 border-t border-amber-100">
          <button
            type="button"
            onClick={() => {
              setStepError(null);
              setStep((s) => Math.max(1, s - 1));
            }}
            disabled={step === 1 || isSaving}
            className="ag-btn inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-sm font-medium text-[#2A4732] hover:bg-amber-50 rounded-xl cursor-pointer disabled:opacity-40"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          <button
            type="button"
            onClick={handleNext}
            disabled={isSaving}
            className="ag-btn inline-flex items-center justify-center gap-2 min-h-[46px] px-6 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-2xl shadow-xs cursor-pointer disabled:opacity-60"
          >
            {isSaving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Saving your garden...</span>
              </>
            ) : step < TOTAL_STEPS ? (
              <>
                <span>Next</span>
                <ArrowRight className="w-4 h-4" />
              </>
            ) : (
              <span>Save & start Alien Garden</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
