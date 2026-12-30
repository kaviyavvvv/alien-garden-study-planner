import type {
  Confidence,
  DayPlan,
  Difficulty,
  LeafState,
  OverflowItem,
  ReplanReport,
  ScheduledTask,
  StudyConfig,
  Subject,
  Topic,
} from '../types';

export const DIFFICULTY_HOURS: Record<Difficulty, number> = {
  hard: 3.5,
  medium: 2.0,
  easy: 1.0,
};

export const DIFFICULTY_WEIGHT: Record<Difficulty, number> = {
  hard: 3,
  medium: 2,
  easy: 1,
};

export function confidenceToDifficulty(c: Confidence): Difficulty {
  return c === 'low' ? 'hard' : c === 'high' ? 'easy' : 'medium';
}

export function roundHalf(val: number): number {
  return Math.round(val * 2) / 2;
}

export function ceilHalf(val: number): number {
  return Math.ceil(val * 2) / 2;
}

export function formatHours(val: number): string {
  const rounded = Math.round(val * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function toLocalDateStr(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addDays(dateStr: string, days: number): string {
  const dt = parseLocalDate(dateStr);
  dt.setDate(dt.getDate() + days);
  return toLocalDateStr(dt);
}

export function diffDays(fromDateStr: string, toDateStr: string): number {
  const a = parseLocalDate(fromDateStr).getTime();
  const b = parseLocalDate(toDateStr).getTime();
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

export function getTodayStr(): string {
  return toLocalDateStr(new Date());
}

export function createId(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

export function getSuggestedRevisionDays(totalDays: number): number {
  if (totalDays <= 1) return 0;
  if (totalDays <= 4) return 1;
  if (totalDays <= 11) return 2;
  if (totalDays <= 18) return 3;
  return 4;
}

// Compute leaf health strictly in code from completion, days since last study, and last fixed alien rating
export function computeLeafState(topic: Topic, todayStr?: string): LeafState {
  const today = todayStr ?? getTodayStr();
  // Completed topics stay vibrant and healthy (alien rating never removes earned growth!)
  if (topic.completed) {
    return 'healthy';
  }

  // Explicitly marked Not yet by alien (or I don't know) -> Wilting immediately
  if (topic.alienRating === 'not_yet') {
    return 'wilting';
  }

  // New unstudied topics start as Thirsty
  if (!topic.lastStudiedAt) {
    return 'thirsty';
  }

  const daysSince = Math.max(0, diffDays(topic.lastStudiedAt, today));

  if (daysSince >= 9) {
    return 'wilting';
  }

  if (topic.alienRating === 'clear' && daysSince <= 4) {
    return 'healthy';
  }

  return 'thirsty';
}

const LEAF_PRIORITY: Record<LeafState, number> = {
  wilting: 3,
  thirsty: 2,
  healthy: 1,
};

export function getEffectiveTopicHours(topic: Topic): number {
  if (topic.verdict === 'skip') return 0;
  const base = Math.max(0.5, roundHalf(topic.hoursNeeded || DIFFICULTY_HOURS[topic.difficulty]));
  if (topic.verdict === 'skim') {
    return Math.max(0.5, roundHalf(base / 2));
  }
  return base;
}

export function computeCourtTotals(
  subjects: Subject[],
  config: StudyConfig,
  todayStr?: string,
) {
  const today = todayStr ?? getTodayStr();
  const rawDiff = diffDays(today, config.examDate);
  const totalDays = Math.max(1, rawDiff);
  const effectiveRevisionDays = Math.max(
    0,
    Math.min(config.revisionDays, Math.max(0, totalDays - 1)),
  );
  const studyDays = Math.max(1, totalDays - effectiveRevisionDays);
  const availableStudyHours = roundHalf(studyDays * Math.max(0.5, config.dailyHours));

  let chosenHours = 0;
  let marksAtRisk = 0;
  let totalMarks = 0;

  for (const subject of subjects) {
    for (const topic of subject.topics) {
      const m = Math.max(0, Number(topic.marks) || 0);
      totalMarks += m;
      chosenHours += getEffectiveTopicHours(topic);
      if (topic.verdict === 'skip') {
        marksAtRisk += m;
      } else if (topic.verdict === 'skim') {
        marksAtRisk += m / 2;
      }
    }
  }

  chosenHours = roundHalf(chosenHours);
  marksAtRisk = Math.round(marksAtRisk * 10) / 10;
  const overflowHours = roundHalf(Math.max(0, chosenHours - availableStudyHours));

  return {
    chosenHours,
    availableStudyHours,
    studyDays,
    marksAtRisk,
    totalMarks,
    overflowHours,
    overBudget: overflowHours >= 0.5,
  };
}

interface FlatTopicItem {
  topicId: string;
  subjectId: string;
  subjectName: string;
  topicTitle: string;
  difficulty: Difficulty;
  hours: number;
  marks: number;
  leafState: LeafState;
}

function buildPriorityQueue(config: StudyConfig, today: string): FlatTopicItem[] {
  const items: FlatTopicItem[] = [];
  for (const subject of config.subjects) {
    if (!subject.name.trim()) continue;
    for (const topic of subject.topics) {
      if (!topic.title.trim()) continue;
      const hours = getEffectiveTopicHours(topic);
      if (hours <= 0) continue; // Skipped in Study Court
      items.push({
        topicId: topic.id,
        subjectId: subject.id,
        subjectName: subject.name,
        topicTitle: topic.title,
        difficulty: topic.difficulty || confidenceToDifficulty(topic.confidence),
        hours,
        marks: Number(topic.marks) || 0,
        leafState: computeLeafState(topic, today),
      });
    }
  }

  // Strictly schedule Wilting topics FIRST, then Thirsty, then Healthy;
  // break ties by higher marks, then harder difficulty.
  items.sort((a, b) => {
    const leafDiff = LEAF_PRIORITY[b.leafState] - LEAF_PRIORITY[a.leafState];
    if (leafDiff !== 0) return leafDiff;
    if (b.marks !== a.marks) return b.marks - a.marks;
    return DIFFICULTY_WEIGHT[b.difficulty] - DIFFICULTY_WEIGHT[a.difficulty];
  });

  return items;
}

function buildAllTopicsForRevision(config: StudyConfig, today: string): FlatTopicItem[] {
  const items: FlatTopicItem[] = [];
  for (const subject of config.subjects) {
    for (const topic of subject.topics) {
      if (!topic.title.trim() || topic.verdict === 'skip') continue;
      items.push({
        topicId: topic.id,
        subjectId: subject.id,
        subjectName: subject.name,
        topicTitle: topic.title,
        difficulty: topic.difficulty || confidenceToDifficulty(topic.confidence),
        hours: Math.max(0.5, roundHalf(topic.hoursNeeded || 1)),
        marks: Number(topic.marks) || 0,
        leafState: computeLeafState(topic, today),
      });
    }
  }
  items.sort((a, b) => {
    const leafDiff = LEAF_PRIORITY[b.leafState] - LEAF_PRIORITY[a.leafState];
    if (leafDiff !== 0) return leafDiff;
    if (b.marks !== a.marks) return b.marks - a.marks;
    return DIFFICULTY_WEIGHT[b.difficulty] - DIFFICULTY_WEIGHT[a.difficulty];
  });
  return items;
}

function buildOverflowItems(
  items: Array<{
    topicId: string;
    subjectName: string;
    topicTitle: string;
    difficulty: Difficulty;
    hours: number;
  }>,
): OverflowItem[] {
  const sorted = [...items].sort((a, b) => {
    const diffWeight = DIFFICULTY_WEIGHT[b.difficulty] - DIFFICULTY_WEIGHT[a.difficulty];
    if (diffWeight !== 0) return diffWeight;
    return b.hours - a.hours;
  });

  return sorted.map((item, idx) => ({
    topicId: item.topicId,
    subjectName: item.subjectName,
    topicTitle: item.topicTitle,
    difficulty: item.difficulty,
    remainingHours: roundHalf(item.hours),
    priorityRank: idx + 1,
    reason:
      item.difficulty === 'hard'
        ? 'high_impact'
        : item.difficulty === 'medium'
          ? 'core'
          : 'quick_win',
  }));
}

function allocateTopicChunksIntoDays(
  items: FlatTopicItem[],
  daySlots: DayPlan[],
  dailyHours: number,
  options?: {
    avoidDateByTopic?: Map<string, Set<string>>;
    markRescheduled?: boolean;
  },
): {
  unscheduled: FlatTopicItem[];
  movedCount: number;
} {
  const unscheduled: FlatTopicItem[] = [];
  const createdTasksByTopic = new Map<string, ScheduledTask[]>();
  let movedCount = 0;

  const getUsedHours = (day: DayPlan) =>
    roundHalf(day.tasks.reduce((sum, t) => sum + t.hours, 0));

  for (const item of items) {
    let remaining = roundHalf(item.hours);
    const avoidedDates = options?.avoidDateByTopic?.get(item.topicId);
    const passes = avoidedDates && avoidedDates.size > 0 ? [true, false] : [false];

    for (const skipAvoided of passes) {
      if (remaining < 0.5) break;

      for (const day of daySlots) {
        if (remaining < 0.5) break;
        if (skipAvoided && avoidedDates?.has(day.date)) continue;

        const used = getUsedHours(day);
        const free = roundHalf(Math.max(0, dailyHours - used));
        if (free < 0.5) continue;

        let take = Math.min(remaining, free);
        if (remaining - take > 0 && remaining - take < 0.5) {
          take = roundHalf(remaining - 0.5);
        }
        take = roundHalf(take);
        if (take < 0.5) continue;

        const task: ScheduledTask = {
          id: createId('task'),
          topicId: item.topicId,
          subjectId: item.subjectId,
          subjectName: item.subjectName,
          topicTitle: item.topicTitle,
          difficulty: item.difficulty,
          hours: take,
          kind: 'study',
          status: 'pending',
          rescheduled: options?.markRescheduled || false,
        };

        day.tasks.push(task);
        remaining = roundHalf(remaining - take);
        movedCount += 1;

        const list = createdTasksByTopic.get(item.topicId) ?? [];
        list.push(task);
        createdTasksByTopic.set(item.topicId, list);
      }
    }

    if (remaining >= 0.5) {
      unscheduled.push({ ...item, hours: remaining });
    }
  }

  for (const [, list] of createdTasksByTopic) {
    if (list.length > 1) {
      list.forEach((task, i) => {
        task.partIndex = i + 1;
        task.totalParts = list.length;
      });
    }
  }

  return { unscheduled, movedCount };
}

function fillRevisionDays(
  revisionSlots: DayPlan[],
  allTopics: FlatTopicItem[],
  dailyHours: number,
) {
  if (revisionSlots.length === 0 || allTopics.length === 0) return;

  const revisionItems = allTopics.map((t) => ({
    ...t,
    revHours: t.leafState === 'wilting' ? 1.5 : t.difficulty === 'hard' ? 1.5 : t.difficulty === 'medium' ? 1.0 : 0.5,
  }));

  let cursor = 0;
  for (const day of revisionSlots) {
    let used = roundHalf(day.tasks.reduce((sum, t) => sum + t.hours, 0));
    let attempts = 0;
    const maxAttempts = revisionItems.length * 2;

    while (roundHalf(dailyHours - used) >= 0.5 && attempts < maxAttempts) {
      const candidate = revisionItems[cursor % revisionItems.length];
      cursor++;
      attempts++;

      if (
        day.tasks.some((t) => t.topicId === candidate.topicId && t.kind === 'revision') &&
        revisionItems.length > day.tasks.length
      ) {
        continue;
      }

      const free = roundHalf(dailyHours - used);
      const take = roundHalf(Math.min(candidate.revHours, free));
      if (take < 0.5) break;

      day.tasks.push({
        id: createId('rev'),
        topicId: candidate.topicId,
        subjectId: candidate.subjectId,
        subjectName: candidate.subjectName,
        topicTitle: candidate.topicTitle,
        difficulty: candidate.difficulty,
        hours: take,
        kind: 'revision',
        status: 'pending',
      });
      used = roundHalf(used + take);
    }
  }
}

export interface GenerateResult {
  days: DayPlan[];
  unscheduled: OverflowItem[];
  availableStudyHours: number;
  neededStudyHours: number;
  overflowHours: number;
  recommendedDailyHours: number;
}

export function generateTimetable(config: StudyConfig, startDate?: string): GenerateResult {
  const today = startDate ?? getTodayStr();
  const dailyHours = Math.max(0.5, Math.min(16, roundHalf(config.dailyHours)));
  const rawDiff = diffDays(today, config.examDate);
  const totalDays = Math.max(1, rawDiff);

  const effectiveRevisionDays = Math.max(
    0,
    Math.min(config.revisionDays, Math.max(0, totalDays - 1)),
  );
  const studyDayCount = totalDays - effectiveRevisionDays;

  const days: DayPlan[] = [];
  for (let i = 0; i < totalDays; i++) {
    days.push({
      date: addDays(today, i),
      dayNumber: i + 1,
      isRevision: i >= studyDayCount,
      tasks: [],
    });
  }

  const queue = buildPriorityQueue(config, today);
  const neededStudyHours = roundHalf(queue.reduce((s, t) => s + t.hours, 0));

  const studySlots = days.filter((d) => !d.isRevision);
  const revisionSlots = days.filter((d) => d.isRevision);

  const { unscheduled } = allocateTopicChunksIntoDays(queue, studySlots, dailyHours);
  const revisionTopics = buildAllTopicsForRevision(config, today);
  fillRevisionDays(revisionSlots, revisionTopics, dailyHours);

  const availableStudyHours = roundHalf(studySlots.length * dailyHours);
  const overflowHours = roundHalf(unscheduled.reduce((s, u) => s + u.hours, 0));
  const recommendedDailyHours =
    studySlots.length > 0 ? ceilHalf(neededStudyHours / studySlots.length) : ceilHalf(neededStudyHours);

  return {
    days,
    unscheduled: buildOverflowItems(unscheduled),
    availableStudyHours,
    neededStudyHours,
    overflowHours,
    recommendedDailyHours,
  };
}

// Schedule a 0.5h gap review task onto tomorrow's plan strictly within dailyHours
export function scheduleGapTomorrow(
  currentDays: DayPlan[],
  config: StudyConfig,
  topic: Topic,
  subjectId: string,
  subjectName: string,
  gapNote: string,
  todayOverride?: string,
): { days: DayPlan[]; scheduledDate: string | null } {
  const today = todayOverride ?? getTodayStr();
  const tomorrow = addDays(today, 1);
  const dailyHours = Math.max(0.5, Math.min(16, roundHalf(config.dailyHours)));
  const gapHours = 0.5;

  const cloned: DayPlan[] = currentDays.map((d) => ({
    ...d,
    tasks: d.tasks.map((t) => ({ ...t })),
  }));

  // Ensure tomorrow exists if exam is still after today
  if (!cloned.some((d) => d.date === tomorrow) && diffDays(today, config.examDate) >= 2) {
    cloned.push({
      date: tomorrow,
      dayNumber: cloned.length + 1,
      isRevision: false,
      tasks: [],
    });
    cloned.sort((a, b) => a.date.localeCompare(b.date));
    cloned.forEach((d, idx) => {
      d.dayNumber = idx + 1;
    });
  }

  // Try tomorrow first, then subsequent days strictly within dailyHours
  const candidates = cloned.filter((d) => d.date >= tomorrow).sort((a, b) => a.date.localeCompare(b.date));
  for (const day of candidates) {
    // Avoid duplicating exact same gap review task on same day
    const existingGap = day.tasks.find(
      (tk) => tk.topicId === topic.id && tk.kind === 'gap' && tk.status !== 'done',
    );
    if (existingGap) {
      existingGap.gapNote = gapNote;
      return { days: cloned, scheduledDate: day.date };
    }

    const used = roundHalf(day.tasks.reduce((s, tk) => s + tk.hours, 0));
    const free = roundHalf(Math.max(0, dailyHours - used));
    if (free >= gapHours) {
      day.tasks.unshift({
        id: createId('gap'),
        topicId: topic.id,
        subjectId,
        subjectName,
        topicTitle: topic.title,
        difficulty: topic.difficulty || confidenceToDifficulty(topic.confidence),
        hours: gapHours,
        kind: 'gap',
        status: 'pending',
        gapNote,
      });
      return { days: cloned, scheduledDate: day.date };
    }
  }

  return { days: cloned, scheduledDate: null };
}

export function replanTimetable(
  currentDays: DayPlan[],
  config: StudyConfig,
  todayOverride?: string,
): {
  days: DayPlan[];
  report: ReplanReport;
} {
  const today = todayOverride ?? getTodayStr();
  const dailyHours = Math.max(0.5, Math.min(16, roundHalf(config.dailyHours)));

  const workingDays: DayPlan[] = currentDays.map((day) => ({
    ...day,
    tasks: day.tasks.filter((t) => t.status === 'done').map((t) => ({ ...t })),
  }));

  const rawDiff = diffDays(today, config.examDate);
  const targetTotalDays = Math.max(1, rawDiff);
  const existingDates = new Set(workingDays.map((d) => d.date));
  const effectiveRevisionDays = Math.max(
    0,
    Math.min(config.revisionDays, Math.max(0, targetTotalDays - 1)),
  );
  const examLastStudyDate = addDays(today, targetTotalDays - effectiveRevisionDays - 1);

  for (let i = 0; i < targetTotalDays; i++) {
    const dateStr = addDays(today, i);
    if (!existingDates.has(dateStr)) {
      workingDays.push({
        date: dateStr,
        dayNumber: 0,
        isRevision: dateStr > examLastStudyDate && effectiveRevisionDays > 0,
        tasks: [],
      });
    }
  }

  workingDays.sort((a, b) => a.date.localeCompare(b.date));
  workingDays.forEach((d, idx) => {
    d.dayNumber = idx + 1;
  });

  // Lookup leaf states from subjects so Wilting topics get priority when replanning
  const topicLookup = new Map<string, Topic>();
  for (const s of config.subjects) {
    for (const tp of s.topics) {
      topicLookup.set(tp.id, tp);
    }
  }

  const remainingByTopic = new Map<string, FlatTopicItem>();
  const avoidDateByTopic = new Map<string, Set<string>>();
  let hadMissedTasks = false;

  for (const day of currentDays) {
    for (const task of day.tasks) {
      if (task.status === 'done' || task.kind === 'revision') continue;

      if (task.status === 'missed') {
        hadMissedTasks = true;
        const set = avoidDateByTopic.get(task.topicId) ?? new Set<string>();
        set.add(day.date);
        avoidDateByTopic.set(task.topicId, set);
      }

      const topicRef = topicLookup.get(task.topicId);
      const leafState: LeafState = topicRef ? computeLeafState(topicRef, today) : 'thirsty';

      const existing = remainingByTopic.get(task.topicId);
      if (existing) {
        existing.hours = roundHalf(existing.hours + task.hours);
      } else {
        remainingByTopic.set(task.topicId, {
          topicId: task.topicId,
          subjectId: task.subjectId,
          subjectName: task.subjectName,
          topicTitle: task.topicTitle,
          difficulty: task.difficulty,
          hours: roundHalf(task.hours),
          marks: topicRef?.marks ?? 0,
          leafState,
        });
      }
    }
  }

  const unfinishedList = [...remainingByTopic.values()].sort((a, b) => {
    const leafW = LEAF_PRIORITY[b.leafState] - LEAF_PRIORITY[a.leafState];
    if (leafW !== 0) return leafW;
    if (b.marks !== a.marks) return b.marks - a.marks;
    return DIFFICULTY_WEIGHT[b.difficulty] - DIFFICULTY_WEIGHT[a.difficulty];
  });

  const neededHours = roundHalf(unfinishedList.reduce((sum, t) => sum + t.hours, 0));

  const endDate = rawDiff >= 1 ? addDays(config.examDate, -1) : today;
  const remainingDays = workingDays.filter((d) => d.date >= today && d.date <= endDate);
  const remainingStudySlots = remainingDays.filter((d) => !d.isRevision);
  const remainingRevisionSlots = remainingDays.filter((d) => d.isRevision);

  const studyCapacityLeft = roundHalf(
    remainingStudySlots.reduce((sum, day) => {
      const doneHours = day.tasks.reduce((s, t) => s + t.hours, 0);
      return sum + Math.max(0, dailyHours - doneHours);
    }, 0),
  );
  const totalCapacityLeft = roundHalf(
    remainingDays.reduce((sum, day) => {
      const doneHours = day.tasks.reduce((s, t) => s + t.hours, 0);
      return sum + Math.max(0, dailyHours - doneHours);
    }, 0),
  );

  const firstPass = allocateTopicChunksIntoDays(unfinishedList, remainingStudySlots, dailyHours, {
    avoidDateByTopic,
    markRescheduled: hadMissedTasks,
  });

  let finalUnscheduled = firstPass.unscheduled;
  let movedCount = firstPass.movedCount;
  let usedRevisionDays = false;

  if (finalUnscheduled.length > 0 && remainingRevisionSlots.length > 0) {
    usedRevisionDays = true;
    const secondPass = allocateTopicChunksIntoDays(
      finalUnscheduled,
      remainingRevisionSlots,
      dailyHours,
      {
        avoidDateByTopic,
        markRescheduled: true,
      },
    );
    finalUnscheduled = secondPass.unscheduled;
    movedCount += secondPass.movedCount;
  }

  const allTopics = buildAllTopicsForRevision(config, today);
  const openRevisionSlots = remainingRevisionSlots.filter(
    (day) => roundHalf(dailyHours - day.tasks.reduce((s, t) => s + t.hours, 0)) >= 0.5,
  );
  fillRevisionDays(openRevisionSlots, allTopics, dailyHours);

  const overflowHours = roundHalf(finalUnscheduled.reduce((sum, t) => sum + t.hours, 0));
  const cannotFit = overflowHours >= 0.5;
  const availableHours = usedRevisionDays ? totalCapacityLeft : studyCapacityLeft;

  const doneHoursOnRemainingDays = remainingDays.reduce(
    (sum, day) =>
      sum + day.tasks.filter((t) => t.status === 'done').reduce((s, t) => s + t.hours, 0),
    0,
  );
  const recommendedDailyHours =
    remainingDays.length > 0
      ? ceilHalf((neededHours + doneHoursOnRemainingDays) / remainingDays.length)
      : ceilHalf(neededHours);

  const prioritizeList = buildOverflowItems(cannotFit ? finalUnscheduled : unfinishedList);

  const cleanedDays = workingDays.filter((d) => d.date >= today || d.tasks.length > 0);
  cleanedDays.forEach((d, i) => {
    d.dayNumber = i + 1;
  });

  return {
    days: cleanedDays,
    report: {
      timestamp: new Date().toISOString(),
      movedCount: hadMissedTasks ? Math.max(movedCount, unfinishedList.length) : 0,
      cannotFit,
      neededHours,
      availableHours,
      overflowHours,
      recommendedDailyHours,
      usedRevisionDays,
      prioritizeList,
    },
  };
}

export function getPlanStats(days: DayPlan[]) {
  const allTasks = days.flatMap((d) => d.tasks);
  const studyTasks = allTasks.filter((t) => t.kind === 'study' || t.kind === 'gap');
  const revisionTasks = allTasks.filter((t) => t.kind === 'revision');

  const totalTasks = allTasks.length;
  const doneTasks = allTasks.filter((t) => t.status === 'done').length;
  const missedTasks = allTasks.filter((t) => t.status === 'missed').length;
  const pendingTasks = allTasks.filter((t) => t.status === 'pending').length;

  const totalHours = roundHalf(allTasks.reduce((s, t) => s + t.hours, 0));
  const doneHours = roundHalf(
    allTasks.filter((t) => t.status === 'done').reduce((s, t) => s + t.hours, 0),
  );
  const remainingHours = roundHalf(Math.max(0, totalHours - doneHours));
  const studyHours = roundHalf(studyTasks.reduce((s, t) => s + t.hours, 0));
  const revisionHours = roundHalf(revisionTasks.reduce((s, t) => s + t.hours, 0));
  const percentComplete = totalHours > 0 ? Math.round((doneHours / totalHours) * 100) : 0;

  return {
    totalTasks,
    doneTasks,
    missedTasks,
    pendingTasks,
    totalHours,
    doneHours,
    remainingHours,
    studyHours,
    revisionHours,
    percentComplete,
  };
}
