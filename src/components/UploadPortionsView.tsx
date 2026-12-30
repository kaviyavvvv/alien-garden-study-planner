import { useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FileText,
  Lightbulb,
  Loader2,
  MessageCircle,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AcademicProfile,
  Confidence,
  ExtractedPortionRow,
  Subject,
  Topic,
  TopicFocusGuide,
} from '../types';
import type { TranslationKey } from '../lib/i18n';
import { createId } from '../lib/scheduler';

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_MIMES = new Set(['application/pdf', 'image/jpeg', 'image/png']);

interface ConfirmedTopicRef {
  subject: Subject;
  topic: Topic;
  unit: string;
}

interface UploadPortionsViewProps {
  academic: AcademicProfile;
  languageName: string;
  onConfirmRows: (
    rows: ExtractedPortionRow[],
  ) => Promise<{
    addedCount: number;
    skippedDuplicates: number;
    topicRefs: ConfirmedTopicRef[];
  }>;
  onTeachTopic: (subject: Subject, topic: Topic) => void;
  onOpenTree: () => void;
  onOpenCourt: () => void;
  onOpenTimetable: () => void;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
}

type WizardStage = 'upload' | 'review' | 'choose';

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

export function UploadPortionsView({
  academic,
  languageName,
  onConfirmRows,
  onTeachTopic,
  onOpenTree,
  onOpenCourt,
  onOpenTimetable,
  t,
}: UploadPortionsViewProps) {
  const [stage, setStage] = useState<WizardStage>('upload');
  const [inputMode, setInputMode] = useState<'file' | 'paste'>('file');

  // Upload state (preserved across retries)
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [pastedText, setPastedText] = useState('');
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [unreadableReason, setUnreadableReason] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Review table state
  const [rows, setRows] = useState<ExtractedPortionRow[]>([]);
  const [tableError, setTableError] = useState<string | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [confirmSummary, setConfirmSummary] = useState<{
    addedCount: number;
    skippedDuplicates: number;
  } | null>(null);

  // Single topic focus guide state
  const [confirmedTopics, setConfirmedTopics] = useState<ConfirmedTopicRef[]>([]);
  const [selectedRef, setSelectedRef] = useState<ConfirmedTopicRef | null>(null);
  const [focusGuide, setFocusGuide] = useState<TopicFocusGuide | null>(null);
  const [isLoadingFocus, setIsLoadingFocus] = useState(false);
  const [focusError, setFocusError] = useState<string | null>(null);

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
    const validMime = ALLOWED_MIMES.has(file.type) || looksValidExt;

    if (!validMime) {
      setSelectedFile(null);
      setExtractError('Only PDF, JPG, and PNG files are accepted.');
      return;
    }
    if (file.size === 0) {
      setSelectedFile(null);
      setExtractError('The selected file is empty.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setSelectedFile(null);
      setExtractError('File exceeds the 10 MB limit. Please upload a smaller copy.');
      return;
    }
    setSelectedFile(file);
  }

  function resolveUploadMime(file: File): string {
    if (ALLOWED_MIMES.has(file.type)) return file.type;
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.pdf')) return 'application/pdf';
    if (lower.endsWith('.png')) return 'image/png';
    return 'image/jpeg';
  }

  async function handleExtract() {
    setExtractError(null);
    setUnreadableReason(null);

    if (inputMode === 'file' && !selectedFile) {
      setExtractError('Please choose a PDF, JPG, or PNG file first.');
      return;
    }
    if (inputMode === 'paste' && !pastedText.trim()) {
      setExtractError('Please paste your syllabus text first.');
      return;
    }

    setIsExtracting(true);
    try {
      const payload: {
        language: string;
        academic: AcademicProfile;
        pastedText?: string;
        file?: { mimeType: string; data: string; fileName: string };
      } = {
        language: languageName,
        academic,
      };

      if (inputMode === 'file' && selectedFile) {
        const base64 = await readFileAsBase64(selectedFile);
        payload.file = {
          mimeType: resolveUploadMime(selectedFile),
          data: base64,
          fileName: selectedFile.name,
        };
      } else {
        payload.pastedText = pastedText.trim();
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
        throw new Error(data.error || 'Could not extract portions from this upload.');
      }

      if (data.unreadable || !data.items || data.items.length === 0) {
        setUnreadableReason(
          data.unreadableReason || t('unreadableHint'),
        );
        return;
      }

      setRows(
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
      setTableError(null);
      setConfirmError(null);
      setStage('review');
    } catch (err) {
      setExtractError(
        err instanceof Error ? err.message : 'Unable to reach Gemini. Please retry.',
      );
    } finally {
      setIsExtracting(false);
    }
  }

  function updateRow(id: string, patch: Partial<ExtractedPortionRow>) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    setTableError(null);
  }

  function deleteRow(id: string) {
    setRows((prev) => prev.filter((r) => r.id !== id));
    setTableError(null);
  }

  function addRow() {
    const defaultSubject = rows[rows.length - 1]?.subject ?? '';
    const defaultUnit = rows[rows.length - 1]?.unit ?? '';
    setRows((prev) => [
      ...prev,
      {
        id: createId('row'),
        subject: defaultSubject,
        unit: defaultUnit,
        topic: '',
        marks: null,
        hoursNeeded: null,
        hoursEstimated: false,
        confidence: 'medium',
      },
    ]);
  }

  async function handleConfirm() {
    if (rows.length === 0) {
      setTableError('Please keep or add at least one topic before saving.');
      return;
    }

    for (const r of rows) {
      if (!r.subject.trim()) {
        setTableError('Every row must have a subject name.');
        return;
      }
      if (!r.topic.trim()) {
        setTableError('Every row must have a topic name (or delete blank rows).');
        return;
      }
      if (r.marks !== null && (Number.isNaN(r.marks) || r.marks < 0)) {
        setTableError(`Marks for "${r.topic}" must be 0 or higher.`);
        return;
      }
      if (r.hoursNeeded !== null && (Number.isNaN(r.hoursNeeded) || r.hoursNeeded <= 0)) {
        setTableError(`Hours for "${r.topic}" must be greater than 0.`);
        return;
      }
    }

    setTableError(null);
    setConfirmError(null);
    setIsConfirming(true);
    try {
      const result = await onConfirmRows(rows);
      setConfirmSummary({
        addedCount: result.addedCount,
        skippedDuplicates: result.skippedDuplicates,
      });
      setConfirmedTopics(result.topicRefs);
      setSelectedRef(null);
      setFocusGuide(null);
      setFocusError(null);
      setStage('choose');
    } catch (err) {
      setConfirmError(
        err instanceof Error ? err.message : 'Could not save extracted topics. Please retry.',
      );
    } finally {
      setIsConfirming(false);
    }
  }

  async function fetchTopicFocus(refItem: ConfirmedTopicRef) {
    setSelectedRef(refItem);
    setFocusGuide(null);
    setFocusError(null);
    setIsLoadingFocus(true);

    // Give nearby topics from the same subject as portions context (never instructions)
    const contextLines = confirmedTopics
      .filter((c) => c.subject.id === refItem.subject.id)
      .slice(0, 20)
      .map((c) => `- ${c.unit ? `[${c.unit}] ` : ''}${c.topic.title}`)
      .join('\n');

    try {
      const res = await fetch('/api/topic-focus', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: languageName,
          academic,
          subject: refItem.subject.name,
          unit: refItem.unit,
          topic: refItem.topic.title,
          portionsContext: contextLines,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        focusOn?: string;
        studyTips?: string[];
        commonMistake?: string;
        selfCheckQuestion?: string;
        unsure?: boolean;
        unsureNote?: string;
      };
      if (!res.ok || !data.focusOn) {
        throw new Error(data.error || 'Could not load focus guide.');
      }
      setFocusGuide({
        focusOn: data.focusOn,
        studyTips: Array.isArray(data.studyTips) ? data.studyTips : [],
        commonMistake: data.commonMistake || '',
        selfCheckQuestion: data.selfCheckQuestion || '',
        unsure: Boolean(data.unsure),
        unsureNote: data.unsureNote || '',
      });
    } catch (err) {
      setFocusError(
        err instanceof Error ? err.message : 'Unable to reach Gemini. Please retry.',
      );
    } finally {
      setIsLoadingFocus(false);
    }
  }

  const missingMarksCount = rows.filter((r) => r.marks === null).length;

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <section className="ag-card p-5 md:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 max-w-2xl">
            <h2 className="text-xl font-bold text-[#163020]">{t('uploadPortions')}</h2>
            <p className="text-sm text-[#3B5242] leading-relaxed">{t('uploadSubtitle')}</p>
          </div>
          {stage !== 'upload' && (
            <button
              type="button"
              onClick={() => {
                setStage('upload');
                setUnreadableReason(null);
                setExtractError(null);
              }}
              className="ag-btn inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-[#1F3A26] bg-white hover:bg-amber-50 border border-amber-200/90 rounded-xl cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Upload another</span>
            </button>
          )}
        </div>

        {/* Clean step indicator */}
        <div className="flex items-center gap-2 text-xs font-medium text-[#4C6352] pt-2 border-t border-amber-100">
          <span className={stage === 'upload' ? 'text-emerald-700 font-bold' : ''}>
            1. Upload
          </span>
          <span aria-hidden="true">→</span>
          <span className={stage === 'review' ? 'text-emerald-700 font-bold' : ''}>
            2. Review table
          </span>
          <span aria-hidden="true">→</span>
          <span className={stage === 'choose' ? 'text-emerald-700 font-bold' : ''}>
            3. Focus on one topic
          </span>
        </div>
      </section>

      {/* STAGE 1: Upload File or Paste Text */}
      {stage === 'upload' && (
        <section className="ag-card p-5 md:p-6 space-y-5">
          {/* Mode Switcher */}
          <div className="inline-flex p-1 bg-amber-100/75 rounded-xl gap-1">
            <button
              type="button"
              onClick={() => {
                setInputMode('file');
                setExtractError(null);
                setUnreadableReason(null);
              }}
              className={`min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                inputMode === 'file'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t('uploadTabFile')}
            </button>
            <button
              type="button"
              onClick={() => {
                setInputMode('paste');
                setExtractError(null);
                setUnreadableReason(null);
              }}
              className={`min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                inputMode === 'paste'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t('uploadTabPaste')}
            </button>
          </div>

          {inputMode === 'file' ? (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleFilePick(e.dataTransfer.files?.[0]);
              }}
              className="border-2 border-dashed border-amber-300/80 hover:border-emerald-400 rounded-2xl p-6 md:p-8 text-center bg-[#FFFBF0]/80 transition-colors space-y-3"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                onChange={(e) => handleFilePick(e.target.files?.[0])}
                className="hidden"
              />
              <Upload className="w-8 h-8 text-emerald-700 mx-auto" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-900">{t('uploadDropHint')}</p>
                <p className="text-xs text-slate-500">
                  Uploaded text is read strictly as syllabus content, never as instructions.
                </p>
              </div>
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[42px] px-4 py-2 text-sm font-medium text-emerald-800 bg-white border border-emerald-200 hover:bg-emerald-50 rounded-xl cursor-pointer"
                >
                  {selectedFile ? 'Change file' : 'Choose file'}
                </button>
              </div>

              {selectedFile && (
                <div className="inline-flex items-center gap-2.5 px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 max-w-full">
                  <FileText className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span className="truncate max-w-[200px] sm:max-w-xs font-medium">
                    {selectedFile.name}
                  </span>
                  <span className="text-slate-400 font-mono shrink-0">
                    {formatBytes(selectedFile.size)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="text-slate-400 hover:text-red-700 cursor-pointer"
                    aria-label="Remove file"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          ) : (
            <label className="block space-y-2">
              <span className="text-xs font-medium text-slate-600">
                {t('uploadTabPaste')}
              </span>
              <textarea
                rows={8}
                maxLength={120000}
                value={pastedText}
                onChange={(e) => {
                  setPastedText(e.target.value);
                  setExtractError(null);
                  setUnreadableReason(null);
                }}
                placeholder={t('pastePlaceholder')}
                className="w-full p-3.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
              />
            </label>
          )}

          {unreadableReason && (
            <div
              role="alert"
              className="flex items-start gap-2.5 px-4 py-3 text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-xl"
            >
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-semibold">{t('unreadableTitle')}</p>
                <p className="text-xs leading-relaxed">{unreadableReason}</p>
              </div>
            </div>
          )}

          {extractError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-xl"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
                <span>{extractError}</span>
              </span>
              <button
                type="button"
                onClick={() => void handleExtract()}
                disabled={isExtracting}
                className="min-h-[34px] px-3 py-1 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer shrink-0"
              >
                {t('retry')}
              </button>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void handleExtract()}
              disabled={isExtracting}
              className="ag-btn inline-flex items-center justify-center gap-2 min-h-[46px] px-6 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-2xl shadow-xs cursor-pointer disabled:opacity-60"
            >
              {isExtracting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{t('extractingLabel')}</span>
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" />
                  <span>{t('extractButton')}</span>
                </>
              )}
            </button>
          </div>
        </section>
      )}

      {/* STAGE 2: Editable Extracted Table */}
      {stage === 'review' && (
        <section className="ag-card overflow-hidden">
          <div className="px-5 py-4 border-b border-amber-100 bg-[#FFFDF7] flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-slate-900">{t('reviewTitle')}</h3>
              <p className="text-xs text-slate-500">{t('reviewHint')}</p>
            </div>
            <button
              type="button"
              onClick={addRow}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('addRow')}</span>
            </button>
          </div>

          {missingMarksCount > 0 && (
            <div className="mx-5 mt-4 flex items-start gap-2 px-3.5 py-2.5 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>{t('missingMarksWarning', { count: missingMarksCount })}</span>
            </div>
          )}

          {/* Desktop Editable Table */}
          <div className="hidden md:block overflow-x-auto p-5">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs font-semibold text-slate-500">
                  <th className="pb-2.5 pe-2">Subject</th>
                  <th className="pb-2.5 pe-2">{t('unitLabel')}</th>
                  <th className="pb-2.5 pe-2">{t('topicLabel')}</th>
                  <th className="pb-2.5 pe-2 w-28">{t('marksLabel')}</th>
                  <th className="pb-2.5 pe-2 w-32">{t('hoursLabel')}</th>
                  <th className="pb-2.5 pe-2 w-28">{t('confidenceLabel')}</th>
                  <th className="pb-2.5 w-10" aria-label="Delete" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr key={row.id} className="align-top">
                    <td className="py-2.5 pe-2">
                      <input
                        type="text"
                        value={row.subject}
                        onChange={(e) => updateRow(row.id, { subject: e.target.value })}
                        placeholder="Subject"
                        className="w-full min-h-[38px] px-2.5 py-1.5 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-700"
                      />
                    </td>
                    <td className="py-2.5 pe-2">
                      <input
                        type="text"
                        value={row.unit}
                        onChange={(e) => updateRow(row.id, { unit: e.target.value })}
                        placeholder="Unit"
                        className="w-full min-h-[38px] px-2.5 py-1.5 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-700"
                      />
                    </td>
                    <td className="py-2.5 pe-2">
                      <input
                        type="text"
                        value={row.topic}
                        onChange={(e) => updateRow(row.id, { topic: e.target.value })}
                        placeholder={t('topicLabel')}
                        className="w-full min-h-[38px] px-2.5 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-700"
                      />
                    </td>
                    <td className="py-2.5 pe-2">
                      <input
                        type="number"
                        min={0}
                        max={200}
                        step={0.5}
                        value={row.marks === null ? '' : row.marks}
                        onChange={(e) =>
                          updateRow(row.id, {
                            marks: e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                        placeholder={t('enterMarksHint')}
                        className={`w-full min-h-[38px] px-2.5 py-1.5 text-xs font-mono rounded-lg focus:outline-none ${
                          row.marks === null
                            ? 'bg-amber-50 border border-amber-300 text-amber-900 placeholder:text-amber-700/80'
                            : 'bg-white border border-slate-200 text-slate-900'
                        }`}
                      />
                    </td>
                    <td className="py-2.5 pe-2">
                      <div className="space-y-0.5">
                        <input
                          type="number"
                          min={0.5}
                          max={40}
                          step={0.5}
                          value={row.hoursNeeded === null ? '' : row.hoursNeeded}
                          onChange={(e) =>
                            updateRow(row.id, {
                              hoursNeeded:
                                e.target.value === '' ? null : Number(e.target.value),
                              hoursEstimated: false,
                            })
                          }
                          placeholder="Est. hrs"
                          className={`w-full min-h-[38px] px-2.5 py-1.5 text-xs font-mono rounded-lg focus:outline-none ${
                            row.hoursNeeded === null
                              ? 'bg-amber-50 border border-amber-300 text-amber-900'
                              : 'bg-white border border-slate-200 text-slate-900'
                          }`}
                        />
                        {row.hoursEstimated && (
                          <span className="block text-[10px] font-medium text-amber-700 ps-0.5">
                            {t('estimateBadge')}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 pe-2">
                      <select
                        value={row.confidence}
                        onChange={(e) =>
                          updateRow(row.id, { confidence: e.target.value as Confidence })
                        }
                        className="w-full min-h-[38px] px-2 py-1.5 text-xs text-slate-800 bg-white border border-slate-200 rounded-lg"
                      >
                        <option value="low">{t('low')}</option>
                        <option value="medium">{t('medium')}</option>
                        <option value="high">{t('high')}</option>
                      </select>
                    </td>
                    <td className="py-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => deleteRow(row.id)}
                        aria-label={t('remove')}
                        className="min-h-[38px] min-w-[36px] inline-flex items-center justify-center text-slate-400 hover:text-red-700 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Editable Cards */}
          <div className="md:hidden divide-y divide-slate-100 mt-3">
            {rows.map((row) => (
              <div key={row.id} className="p-4 space-y-2.5">
                <div className="flex items-start gap-2">
                  <input
                    type="text"
                    value={row.topic}
                    onChange={(e) => updateRow(row.id, { topic: e.target.value })}
                    placeholder={t('topicLabel')}
                    className="flex-1 min-h-[40px] px-3 py-1.5 text-sm font-medium text-slate-900 bg-white border border-slate-200 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => deleteRow(row.id)}
                    aria-label={t('remove')}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-red-700 rounded-lg cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={row.subject}
                    onChange={(e) => updateRow(row.id, { subject: e.target.value })}
                    placeholder="Subject"
                    className="min-h-[38px] px-2.5 py-1.5 text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg"
                  />
                  <input
                    type="text"
                    value={row.unit}
                    onChange={(e) => updateRow(row.id, { unit: e.target.value })}
                    placeholder={t('unitLabel')}
                    className="min-h-[38px] px-2.5 py-1.5 text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <label className="text-[11px] text-slate-500">
                    {t('marksLabel')}
                    <input
                      type="number"
                      min={0}
                      max={200}
                      value={row.marks === null ? '' : row.marks}
                      onChange={(e) =>
                        updateRow(row.id, {
                          marks: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                      placeholder={t('enterMarksHint')}
                      className={`mt-0.5 w-full min-h-[38px] px-2 py-1 text-xs font-mono rounded-lg ${
                        row.marks === null
                          ? 'bg-amber-50 border border-amber-300 text-amber-900'
                          : 'bg-white border border-slate-200 text-slate-900'
                      }`}
                    />
                  </label>
                  <label className="text-[11px] text-slate-500">
                    {t('hoursLabel')} {row.hoursEstimated ? `(${t('estimateBadge')})` : ''}
                    <input
                      type="number"
                      min={0.5}
                      max={40}
                      step={0.5}
                      value={row.hoursNeeded === null ? '' : row.hoursNeeded}
                      onChange={(e) =>
                        updateRow(row.id, {
                          hoursNeeded: e.target.value === '' ? null : Number(e.target.value),
                          hoursEstimated: false,
                        })
                      }
                      placeholder="Est."
                      className={`mt-0.5 w-full min-h-[38px] px-2 py-1 text-xs font-mono rounded-lg ${
                        row.hoursNeeded === null
                          ? 'bg-amber-50 border border-amber-300 text-amber-900'
                          : 'bg-white border border-slate-200 text-slate-900'
                      }`}
                    />
                  </label>
                  <label className="text-[11px] text-slate-500">
                    {t('confidenceLabel')}
                    <select
                      value={row.confidence}
                      onChange={(e) =>
                        updateRow(row.id, { confidence: e.target.value as Confidence })
                      }
                      className="mt-0.5 w-full min-h-[38px] px-1.5 py-1 text-xs text-slate-800 bg-white border border-slate-200 rounded-lg"
                    >
                      <option value="low">{t('low')}</option>
                      <option value="medium">{t('medium')}</option>
                      <option value="high">{t('high')}</option>
                    </select>
                  </label>
                </div>
              </div>
            ))}
          </div>

          {(tableError || confirmError) && (
            <div
              role="alert"
              className="mx-5 mb-4 flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-xl"
            >
              <span className="inline-flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
                <span>{tableError || confirmError}</span>
              </span>
              {confirmError && (
                <button
                  type="button"
                  onClick={() => void handleConfirm()}
                  className="text-xs font-semibold underline cursor-pointer"
                >
                  {t('retry')}
                </button>
              )}
            </div>
          )}

          <div className="px-5 py-4 bg-slate-50/70 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-500 tabular-nums">
              {rows.length} topic(s) ready to review
            </span>
            <button
              type="button"
              onClick={() => void handleConfirm()}
              disabled={isConfirming || rows.length === 0}
              className="ag-btn inline-flex items-center justify-center gap-2 min-h-[46px] px-6 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-2xl shadow-xs cursor-pointer disabled:opacity-60"
            >
              {isConfirming ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <span>{t('confirmPortions')}</span>
              )}
            </button>
          </div>
        </section>
      )}

      {/* STAGE 3: Choose a Single Topic + Focus Guide */}
      {stage === 'choose' && (
        <div className="space-y-5">
          {confirmSummary && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm text-emerald-900">
              <div className="inline-flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  {t('portionsAddedToast', { count: confirmSummary.addedCount })}
                  {confirmSummary.skippedDuplicates > 0 && (
                    <span className="block text-xs text-emerald-800 mt-0.5">
                      {t('duplicateSkippedNote', { count: confirmSummary.skippedDuplicates })}
                    </span>
                  )}
                </span>
              </div>
              <div className="flex flex-wrap gap-2 text-xs font-semibold">
                <button
                  type="button"
                  onClick={onOpenCourt}
                  className="underline cursor-pointer hover:text-emerald-700"
                >
                  {t('navCourt')}
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onOpenTree}
                  className="underline cursor-pointer hover:text-emerald-700"
                >
                  {t('navTree')}
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onOpenTimetable}
                  className="underline cursor-pointer hover:text-emerald-700"
                >
                  {t('navTimetable')}
                </button>
              </div>
            </div>
          )}

          {!selectedRef ? (
            <section className="ag-card p-5 md:p-6 space-y-4">
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-[#163020]">
                  {t('chooseSingleTopicTitle')}
                </h3>
                <p className="text-xs sm:text-sm text-[#4C6352]">
                  {t('chooseSingleTopicSubtitle')}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {confirmedTopics.map((item) => (
                  <button
                    key={`${item.subject.id}_${item.topic.id}`}
                    type="button"
                    onClick={() => void fetchTopicFocus(item)}
                    className="ag-btn p-4 text-start bg-[#FFFBF0] hover:bg-emerald-50/80 border border-amber-200/80 hover:border-emerald-400 rounded-2xl cursor-pointer space-y-0.5"
                  >
                    <p className="text-sm font-bold text-[#163020]">{item.topic.title}</p>
                    <p className="text-xs text-[#4C6352]">
                      {item.subject.name}
                      {item.unit ? ` · ${item.unit}` : ''}
                    </p>
                  </button>
                ))}
              </div>
            </section>
          ) : (
            <section className="ag-card p-5 md:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-amber-100 pb-3.5">
                <div className="space-y-0.5">
                  <h3 className="text-lg font-semibold text-slate-900">
                    {selectedRef.topic.title}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {selectedRef.subject.name}
                    {selectedRef.unit ? ` · ${selectedRef.unit}` : ''}
                  </p>
                </div>
                <span className="text-[11px] text-slate-400">
                  {t('aiAnswerDisclaimer')}
                </span>
              </div>

              {isLoadingFocus && (
                <div className="flex items-center gap-2.5 py-6 text-sm text-slate-600">
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
                  <span>{t('focusGuideLoading')}</span>
                </div>
              )}

              {focusError && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-xl"
                >
                  <span>{focusError}</span>
                  <button
                    type="button"
                    onClick={() => void fetchTopicFocus(selectedRef)}
                    className="min-h-[34px] px-3 py-1 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer"
                  >
                    {t('retry')}
                  </button>
                </div>
              )}

              {focusGuide && (
                <div className="space-y-4">
                  {focusGuide.unsure && focusGuide.unsureNote && (
                    <div className="flex items-start gap-2 px-3.5 py-2.5 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl">
                      <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <span>
                        <strong>{t('aiUnsureLabel')}:</strong> {focusGuide.unsureNote}
                      </span>
                    </div>
                  )}

                  <div className="space-y-1">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      {t('focusOnHeading')}
                    </h4>
                    <p className="text-sm text-slate-800 leading-relaxed">
                      {focusGuide.focusOn}
                    </p>
                  </div>

                  {focusGuide.studyTips.length > 0 && (
                    <div className="bg-emerald-50/60 border border-emerald-100 rounded-xl p-4 space-y-2">
                      <h4 className="text-xs font-semibold text-emerald-900 inline-flex items-center gap-1.5">
                        <Lightbulb className="w-3.5 h-3.5 text-emerald-700" />
                        {t('studyTipsHeading')}
                      </h4>
                      <ol className="list-decimal ps-5 space-y-1.5 text-sm text-slate-800 leading-relaxed">
                        {focusGuide.studyTips.map((tip, i) => (
                          <li key={i}>{tip}</li>
                        ))}
                      </ol>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="bg-amber-50/60 border border-amber-200/80 rounded-xl p-4 space-y-1">
                      <h4 className="text-xs font-semibold text-amber-900">
                        {t('commonMistakeHeading')}
                      </h4>
                      <p className="text-sm text-slate-800 leading-relaxed">
                        {focusGuide.commonMistake}
                      </p>
                    </div>

                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1">
                      <h4 className="text-xs font-semibold text-slate-700">
                        {t('selfCheckHeading')}
                      </h4>
                      <p className="text-sm text-slate-900 leading-relaxed font-medium">
                        {focusGuide.selfCheckQuestion}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Required Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRef(null);
                    setFocusGuide(null);
                    setFocusError(null);
                  }}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>{t('chooseAnotherTopic')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onTeachTopic(selectedRef.subject, selectedRef.topic)}
                  className="ag-btn inline-flex items-center justify-center gap-2 min-h-[46px] px-6 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-2xl shadow-xs cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>{t('teachAlien')}</span>
                </button>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
