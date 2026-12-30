export type Difficulty = 'easy' | 'medium' | 'hard';
export type Confidence = 'low' | 'medium' | 'high';
export type CourtVerdict = 'study' | 'skim' | 'skip';

// Fixed internal understanding ratings (language-independent)
export type AlienRating = 'clear' | 'partly' | 'not_yet';
export type LeafState = 'healthy' | 'thirsty' | 'wilting';

export type TaskStatus = 'pending' | 'done' | 'missed';
export type TaskKind = 'study' | 'revision' | 'gap';

export interface AcademicProfile {
  degree: string;
  specialisation: string;
  year: string;
}

export interface Topic {
  id: string;
  title: string; // Kept EXACTLY as typed in every language
  unit?: string; // Optional unit/module name from uploaded portions
  difficulty: Difficulty; // Derived from confidence or legacy field
  marks: number;
  hoursNeeded: number;
  confidence: Confidence;
  verdict: CourtVerdict;
  lastStudiedAt: string; // YYYY-MM-DD or ''
  completed?: boolean; // True once user clicks "Complete topic" (drives tree growth immediately)
  completedAt?: string; // YYYY-MM-DD when marked completed
  alienRating: AlienRating | null;
  everClear: boolean; // True once rated Clear by the alien (adds a small flower on that leaf)
  gap: string; // Latest gap named by Gemini in active language
  gapScheduledDate: string; // YYYY-MM-DD when gap was added to tomorrow's plan
  modelAnswerText?: string; // Last model answer shown (used to prevent copying)
  modelAnswerSeen?: boolean;
}

export interface Subject {
  id: string;
  name: string; // Kept EXACTLY as typed in every language
  topics: Topic[];
}

export interface ScheduledTask {
  id: string;
  topicId: string;
  subjectId: string;
  subjectName: string;
  topicTitle: string;
  difficulty: Difficulty;
  hours: number;
  kind: TaskKind;
  status: TaskStatus;
  partIndex?: number;
  totalParts?: number;
  rescheduled?: boolean;
  gapNote?: string;
}

export interface DayPlan {
  date: string; // Local YYYY-MM-DD
  dayNumber: number;
  isRevision: boolean;
  tasks: ScheduledTask[];
  tip?: string;
}

export interface OverflowItem {
  topicId: string;
  subjectName: string;
  topicTitle: string;
  difficulty: Difficulty;
  remainingHours: number;
  priorityRank: number;
  reason: 'high_impact' | 'core' | 'quick_win';
}

export interface ReplanReport {
  timestamp: string;
  movedCount: number;
  cannotFit: boolean;
  neededHours: number;
  availableHours: number;
  overflowHours: number;
  recommendedDailyHours: number;
  usedRevisionDays: boolean;
  prioritizeList: OverflowItem[];
}

export interface StudyConfig {
  examDate: string; // YYYY-MM-DD
  dailyHours: number;
  revisionDays: number;
  subjects: Subject[];
}

export interface TreeGrowth {
  xp: number;
  stage: number; // 0..6
  completedCount: number;
  lastCompletedDate: string;
}

export interface ModelAnswer {
  explanation: string;
  keyPoints: string[];
  example: string;
  unsure?: boolean;
  unsureNote?: string;
  languageCode: string;
}

export interface TopicRating {
  stars: number; // 1..5
  aiScore?: number; // 1..100
  aiFeedback?: string;
  nextStep?: string;
  updatedAt: string;
}

export interface TeachTurn {
  role: 'user' | 'alien';
  content: string;
}

export interface TeachSessionResult {
  rating: AlienRating;
  feedback: string;
  gap: string;
  copiedDetected?: boolean;
}

export interface ChatMessageItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  languageCode: string;
  createdAt?: string;
}

export interface UserProfileData {
  ownerId: string;
  name: string;
  languageCode: string;
  onboardingComplete: boolean;
  examDate: string;
  dailyHours: number;
  revisionDays: number;
  treeGrowth: TreeGrowth;
  academic?: AcademicProfile;
}

export interface LanguageOption {
  code: string;
  label: string;
  englishName: string;
  locale: string;
  dir: 'ltr' | 'rtl';
  builtin?: boolean;
}

export interface CustomTranslationCache {
  languageName: string;
  dir: 'ltr' | 'rtl';
  locale: string;
  strings: Record<string, string>;
}

export interface ExtractedPortionRow {
  id: string;
  subject: string;
  unit: string;
  topic: string;
  marks: number | null; // null if not stated in syllabus (never invented)
  hoursNeeded: number | null; // null if missing, or marked estimated
  hoursEstimated: boolean;
  confidence: Confidence;
}

export interface TopicFocusGuide {
  focusOn: string;
  studyTips: string[];
  commonMistake: string;
  selfCheckQuestion: string;
  unsure?: boolean;
  unsureNote?: string;
}

