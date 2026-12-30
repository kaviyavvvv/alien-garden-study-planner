import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  AcademicProfile,
  ChatMessageItem,
  Confidence,
  CourtVerdict,
  DayPlan,
  Difficulty,
  ReplanReport,
  StudyConfig,
  Subject,
  Topic,
  TopicRating,
  TreeGrowth,
  UserProfileData,
} from '../types';

export function sanitizeLangKey(languageCode: string): string {
  const cleaned = languageCode.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return cleaned || 'en';
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

// Normalize legacy Topic documents cleanly into Alien Garden format
export function normalizeSubjectTopics(subjects: Subject[]): Subject[] {
  return subjects.map((s) => ({
    id: s.id,
    name: s.name,
    topics: (s.topics || []).map((t) => {
      const raw = t as Partial<Topic>;
      const difficulty: Difficulty =
        raw.difficulty === 'hard' || raw.difficulty === 'medium' || raw.difficulty === 'easy'
          ? raw.difficulty
          : 'medium';
      const confidence: Confidence =
        raw.confidence === 'low' || raw.confidence === 'medium' || raw.confidence === 'high'
          ? raw.confidence
          : difficulty === 'hard'
            ? 'low'
            : difficulty === 'easy'
              ? 'high'
              : 'medium';
      const hoursNeeded =
        typeof raw.hoursNeeded === 'number' && raw.hoursNeeded > 0
          ? raw.hoursNeeded
          : difficulty === 'hard'
            ? 3.5
            : difficulty === 'easy'
              ? 1
              : 2;
      const marks =
        typeof raw.marks === 'number' && raw.marks >= 0
          ? raw.marks
          : difficulty === 'hard'
            ? 20
            : difficulty === 'medium'
              ? 12
              : 8;
      const verdict: CourtVerdict =
        raw.verdict === 'study' || raw.verdict === 'skim' || raw.verdict === 'skip'
          ? raw.verdict
          : 'study';
      const alienRating =
        raw.alienRating === 'clear' || raw.alienRating === 'partly' || raw.alienRating === 'not_yet'
          ? raw.alienRating
          : null;

      return {
        id: raw.id || `t_${Math.random().toString(36).slice(2, 8)}`,
        title: String(raw.title ?? ''),
        ...(typeof raw.unit === 'string' && raw.unit.trim() ? { unit: raw.unit.trim().slice(0, 120) } : {}),
        difficulty,
        marks,
        hoursNeeded,
        confidence,
        verdict,
        lastStudiedAt: typeof raw.lastStudiedAt === 'string' ? raw.lastStudiedAt : '',
        completed:
          raw.completed !== undefined
            ? Boolean(raw.completed)
            : Boolean(raw.everClear || alienRating === 'clear'),
        completedAt: typeof raw.completedAt === 'string' ? raw.completedAt : '',
        alienRating,
        everClear: Boolean(raw.everClear || alienRating === 'clear'),
        gap: typeof raw.gap === 'string' ? raw.gap : '',
        gapScheduledDate: typeof raw.gapScheduledDate === 'string' ? raw.gapScheduledDate : '',
        modelAnswerText:
          typeof raw.modelAnswerText === 'string' ? raw.modelAnswerText : undefined,
        modelAnswerSeen: Boolean(raw.modelAnswerSeen),
      };
    }),
  }));
}

// Tree stage strictly tied to percentage of completed topics (never inflated by repeat clicks or blocked by alien rating)
export function computeTreeGrowth(
  subjects: Subject[],
  days: DayPlan[],
  prev?: TreeGrowth,
): TreeGrowth {
  const allTopics = subjects.flatMap((s) => s.topics);
  const completedTopicsCount = allTopics.filter((t) => Boolean(t.completed)).length;
  const totalTopics = Math.max(1, allTopics.length);
  const completedPct =
    allTopics.length > 0 ? Math.round((completedTopicsCount / totalTopics) * 100) : 0;

  let stage = 0;
  if (completedPct >= 95) stage = 6;
  else if (completedPct >= 75) stage = 5;
  else if (completedPct >= 55) stage = 4;
  else if (completedPct >= 35) stage = 3;
  else if (completedPct >= 18) stage = 2;
  else if (completedTopicsCount >= 1) stage = 1;

  const doneDates = days
    .filter((d) => d.tasks.some((t) => t.status === 'done'))
    .map((d) => d.date)
    .sort();
  const lastCompletedDate =
    doneDates.length > 0 ? doneDates[doneDates.length - 1] : (prev?.lastCompletedDate ?? '');

  return {
    xp: completedPct, // Represents Completed % (0..100) cleanly
    stage,
    completedCount: completedTopicsCount,
    lastCompletedDate: lastCompletedDate.slice(0, 10),
  };
}

export interface LoadedUserData {
  exists: boolean;
  profile: UserProfileData | null;
  subjects: Subject[];
  days: DayPlan[];
  topicRatings: Record<string, TopicRating>;
  lastReplan: ReplanReport | null;
  tipsByLang: Record<string, Record<string, string>>;
  chatMessages: ChatMessageItem[];
}

export async function loadUserData(uid: string): Promise<LoadedUserData> {
  const profilePath = `users/${uid}`;
  try {
    const profileSnap = await getDoc(doc(db, 'users', uid));
    if (!profileSnap.exists()) {
      return {
        exists: false,
        profile: null,
        subjects: [],
        days: [],
        topicRatings: {},
        lastReplan: null,
        tipsByLang: {},
        chatMessages: [],
      };
    }

    const rawProfile = profileSnap.data();
    const academicRaw = rawProfile.academic as Partial<AcademicProfile> | undefined;

    const profile: UserProfileData = {
      ownerId: String(rawProfile.ownerId ?? uid),
      name: String(rawProfile.name ?? '').slice(0, 80),
      languageCode: String(rawProfile.languageCode ?? 'en').slice(0, 64),
      onboardingComplete: Boolean(rawProfile.onboardingComplete),
      examDate: String(rawProfile.examDate ?? ''),
      dailyHours: Number(rawProfile.dailyHours) || 4,
      revisionDays: Math.round(Number(rawProfile.revisionDays) || 0),
      treeGrowth: {
        xp: Number(rawProfile.treeGrowth?.xp) || 0,
        stage: Math.max(0, Math.min(6, Math.round(Number(rawProfile.treeGrowth?.stage) || 0))),
        completedCount: Math.round(Number(rawProfile.treeGrowth?.completedCount) || 0),
        lastCompletedDate: String(rawProfile.treeGrowth?.lastCompletedDate ?? '').slice(0, 10),
      },
      academic: academicRaw
        ? {
            degree: String(academicRaw.degree ?? '').slice(0, 80),
            specialisation: String(academicRaw.specialisation ?? '').slice(0, 100),
            year: String(academicRaw.year ?? '').slice(0, 40),
          }
        : undefined,
    };

    const planSnap = await getDoc(doc(db, 'users', uid, 'plans', 'current'));
    const planData = planSnap.exists() ? planSnap.data() : null;

    const tipsSnap = await getDocs(
      query(
        collection(db, 'users', uid, 'tipCache'),
        where('ownerId', '==', uid),
        limit(20),
      ),
    );
    const tipsByLang: Record<string, Record<string, string>> = {};
    tipsSnap.forEach((docSnap) => {
      const data = docSnap.data();
      if (typeof data.languageCode === 'string' && data.tips && typeof data.tips === 'object') {
        tipsByLang[data.languageCode] = data.tips as Record<string, string>;
      }
    });

    const chatSnap = await getDocs(
      query(
        collection(db, 'users', uid, 'chatMessages'),
        where('ownerId', '==', uid),
        orderBy('createdAt', 'asc'),
        limit(100),
      ),
    );
    const chatMessages: ChatMessageItem[] = [];
    chatSnap.forEach((docSnap) => {
      const data = docSnap.data();
      chatMessages.push({
        id: docSnap.id,
        role: data.role === 'assistant' ? 'assistant' : 'user',
        content: String(data.content ?? ''),
        languageCode: String(data.languageCode ?? 'en'),
        createdAt:
          data.createdAt && typeof data.createdAt.toDate === 'function'
            ? (data.createdAt.toDate() as Date).toISOString()
            : undefined,
      });
    });

    const normalizedSubjects = Array.isArray(planData?.subjects)
      ? normalizeSubjectTopics(planData.subjects as Subject[])
      : [];

    return {
      exists: true,
      profile,
      subjects: normalizedSubjects,
      days: Array.isArray(planData?.days) ? (planData.days as DayPlan[]) : [],
      topicRatings:
        planData?.topicRatings && typeof planData.topicRatings === 'object'
          ? (planData.topicRatings as Record<string, TopicRating>)
          : {},
      lastReplan: (planData?.lastReplan as ReplanReport | null) ?? null,
      tipsByLang,
      chatMessages,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, profilePath);
  }
}

function sanitizeAcademic(academic?: AcademicProfile): AcademicProfile {
  return {
    degree: (academic?.degree ?? '').trim().slice(0, 80),
    specialisation: (academic?.specialisation ?? '').trim().slice(0, 100),
    year: (academic?.year ?? '').trim().slice(0, 40),
  };
}

export async function saveOnboardingBundle(params: {
  uid: string;
  email: string;
  name: string;
  languageCode: string;
  academic: AcademicProfile;
  config: StudyConfig;
  days: DayPlan[];
  treeGrowth: TreeGrowth;
  isFirstCreate: boolean;
}) {
  const { uid, email, name, languageCode, academic, config, days, treeGrowth, isFirstCreate } =
    params;
  const path = `users/${uid}`;
  try {
    const batch = writeBatch(db);
    const userRef = doc(db, 'users', uid);
    const privateRef = doc(db, 'users', uid, 'private', 'info');
    const planRef = doc(db, 'users', uid, 'plans', 'current');

    const safeName = name.trim().slice(0, 80);
    const safeLang = languageCode.trim().slice(0, 64) || 'en';
    const safeEmail = (email.trim() || 'user@unknown').slice(0, 160);
    const safeAcademic = sanitizeAcademic(academic);
    const safeSubjects = stripUndefined(config.subjects.slice(0, 40));
    const safeDays = stripUndefined(days.slice(0, 180));
    const safeTree: TreeGrowth = {
      xp: Math.max(0, Math.min(1000000, Math.round(treeGrowth.xp))),
      stage: Math.max(0, Math.min(6, Math.round(treeGrowth.stage))),
      completedCount: Math.max(0, Math.min(100000, Math.round(treeGrowth.completedCount))),
      lastCompletedDate: (treeGrowth.lastCompletedDate || '').slice(0, 10),
    };

    if (isFirstCreate) {
      batch.set(userRef, {
        ownerId: uid,
        name: safeName,
        languageCode: safeLang,
        onboardingComplete: true,
        examDate: config.examDate,
        dailyHours: config.dailyHours,
        revisionDays: Math.round(config.revisionDays),
        treeGrowth: safeTree,
        academic: safeAcademic,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(privateRef, {
        ownerId: uid,
        email: safeEmail,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(planRef, {
        ownerId: uid,
        subjects: safeSubjects,
        days: safeDays,
        topicRatings: {},
        lastReplan: null,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(userRef, {
        name: safeName,
        languageCode: safeLang,
        onboardingComplete: true,
        examDate: config.examDate,
        dailyHours: config.dailyHours,
        revisionDays: Math.round(config.revisionDays),
        treeGrowth: safeTree,
        academic: safeAcademic,
        updatedAt: serverTimestamp(),
      });

      const planSnap = await getDoc(planRef);
      if (planSnap.exists()) {
        batch.update(planRef, {
          subjects: safeSubjects,
          days: safeDays,
          lastReplan: null,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(planRef, {
          ownerId: uid,
          subjects: safeSubjects,
          days: safeDays,
          topicRatings: {},
          lastReplan: null,
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveProfilePreferences(
  uid: string,
  updates: {
    name?: string;
    languageCode?: string;
    examDate?: string;
    dailyHours?: number;
    revisionDays?: number;
    academic?: AcademicProfile;
  },
) {
  const path = `users/${uid}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.name !== undefined) clean.name = updates.name.trim().slice(0, 80);
    if (updates.languageCode !== undefined)
      clean.languageCode = updates.languageCode.trim().slice(0, 64);
    if (updates.examDate !== undefined) clean.examDate = updates.examDate;
    if (updates.dailyHours !== undefined) clean.dailyHours = updates.dailyHours;
    if (updates.revisionDays !== undefined)
      clean.revisionDays = Math.round(updates.revisionDays);
    if (updates.academic !== undefined)
      clean.academic = sanitizeAcademic(updates.academic);

    await updateDoc(doc(db, 'users', uid), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function savePlanAndTree(params: {
  uid: string;
  subjects?: Subject[];
  days: DayPlan[];
  lastReplan: ReplanReport | null;
  treeGrowth: TreeGrowth;
  configUpdates?: {
    examDate: string;
    dailyHours: number;
    revisionDays: number;
  };
}) {
  const { uid, subjects, days, lastReplan, treeGrowth, configUpdates } = params;
  const path = `users/${uid}/plans/current`;
  try {
    const batch = writeBatch(db);
    const planUpdate: Record<string, unknown> = {
      days: stripUndefined(days.slice(0, 180)),
      lastReplan: lastReplan ? stripUndefined(lastReplan) : null,
      updatedAt: serverTimestamp(),
    };
    if (subjects !== undefined) {
      planUpdate.subjects = stripUndefined(subjects.slice(0, 40));
    }

    batch.update(doc(db, 'users', uid, 'plans', 'current'), planUpdate);

    const userUpdate: Record<string, unknown> = {
      treeGrowth: {
        xp: Math.max(0, Math.min(1000000, Math.round(treeGrowth.xp))),
        stage: Math.max(0, Math.min(6, Math.round(treeGrowth.stage))),
        completedCount: Math.max(0, Math.min(100000, Math.round(treeGrowth.completedCount))),
        lastCompletedDate: (treeGrowth.lastCompletedDate || '').slice(0, 10),
      },
      updatedAt: serverTimestamp(),
    };
    if (configUpdates) {
      userUpdate.examDate = configUpdates.examDate;
      userUpdate.dailyHours = configUpdates.dailyHours;
      userUpdate.revisionDays = Math.round(configUpdates.revisionDays);
    }

    batch.update(doc(db, 'users', uid), userUpdate);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveTipsCache(
  uid: string,
  languageCode: string,
  tips: Record<string, string>,
) {
  const langKey = sanitizeLangKey(languageCode);
  const path = `users/${uid}/tipCache/${langKey}`;
  try {
    const ref = doc(db, 'users', uid, 'tipCache', langKey);
    const snap = await getDoc(ref);
    const cleanTips = Object.fromEntries(Object.entries(tips).slice(0, 180));

    if (snap.exists()) {
      await updateDoc(ref, {
        tips: cleanTips,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        languageCode: languageCode.trim().slice(0, 64),
        tips: cleanTips,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveChatMessage(
  uid: string,
  message: { id: string; role: 'user' | 'assistant'; content: string; languageCode: string },
) {
  const path = `users/${uid}/chatMessages/${message.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'chatMessages', message.id), {
      ownerId: uid,
      role: message.role,
      content: message.content.trim().slice(0, 4000),
      languageCode: message.languageCode.trim().slice(0, 64) || 'en',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function clearChatMessages(uid: string, messageIds: string[]) {
  const path = `users/${uid}/chatMessages`;
  try {
    await Promise.all(
      messageIds.map((id) => deleteDoc(doc(db, 'users', uid, 'chatMessages', id))),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
