import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  FastForward,
  Film,
  Flower2,
  MessageCircle,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Sprout,
  Undo2,
  Upload,
} from 'lucide-react';
import type { LeafState, Subject, Topic } from '../types';
import type { TranslationKey } from '../lib/i18n';
import { computeLeafState, formatHours, getTodayStr } from '../lib/scheduler';

export interface WateringCelebration {
  subjectId: string;
  topicId: string;
  topicTitle: string;
  key: number; // Unique increment to retrigger animation
  skipped?: boolean; // True when user clicked "Skip animation" or prefers-reduced-motion
  source?: 'complete' | 'flower'; // 'complete' triggers full growth; 'flower' celebrates Clear flower
}

interface KnowledgeTreeProps {
  subjects: Subject[];
  celebration: WateringCelebration | null;
  reducedMotion: boolean;
  effectsEnabled?: boolean;
  onSkipCelebration: () => void;
  onDismissCelebration: () => void;
  onSelectLeaf: (subject: Subject, topic: Topic) => void;
  onCompleteTopic: (subjectId: string, topicId: string) => void;
  onUndoCompleteTopic: (subjectId: string, topicId: string) => void;
  onOpenUploadPortions?: () => void;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
}

type GrowthStageId = 'seed' | 'sprout' | 'sapling' | 'young' | 'full';

interface BranchLayout {
  subject: Subject;
  side: -1 | 1;
  startX: number;
  startY: number;
  ctrlX: number;
  ctrlY: number;
  endX: number;
  endY: number;
  leaves: Array<{
    topic: Topic;
    x: number;
    y: number;
    angle: number;
    state: LeafState;
  }>;
}

function quadBezierPoint(
  t: number,
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
) {
  const mt = 1 - t;
  return {
    x: mt * mt * x0 + 2 * mt * t * cx + t * t * x1,
    y: mt * mt * y0 + 2 * mt * t * cy + t * t * y1,
  };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

function getGrowthStage(clearCount: number, totalCount: number): GrowthStageId {
  if (totalCount === 0 || clearCount === 0) return 'seed';
  const ratio = clearCount / totalCount;
  if (ratio >= 1) return 'full';
  if (ratio > 0.66) return 'young';
  if (ratio > 0.33) return 'sapling';
  return 'sprout';
}

function FlowerGlyph({
  cx,
  cy,
  petalColor,
  scale = 1,
  opacity = 1,
}: {
  cx: number;
  cy: number;
  petalColor: string;
  scale?: number;
  opacity?: number;
}) {
  if (scale <= 0.02 || opacity <= 0.02) return null;
  return (
    <g
      transform={`translate(${cx}, ${cy}) scale(${scale.toFixed(3)})`}
      style={{ opacity }}
      className="pointer-events-none"
    >
      <circle cx="0" cy="-6" r="4.2" fill={petalColor} />
      <circle cx="5.7" cy="-1.8" r="4.2" fill={petalColor} />
      <circle cx="3.5" cy="4.9" r="4.2" fill={petalColor} />
      <circle cx="-3.5" cy="4.9" r="4.2" fill={petalColor} />
      <circle cx="-5.7" cy="-1.8" r="4.2" fill={petalColor} />
      <circle cx="0" cy="0" r="3.4" fill="#FACC15" stroke="#CA8A04" strokeWidth="0.8" />
    </g>
  );
}

function FruitGlyph({
  cx,
  cy,
  kind,
  scale = 1,
  sway = false,
}: {
  cx: number;
  cy: number;
  kind: 'apple' | 'mango' | 'orange';
  scale?: number;
  sway?: boolean;
}) {
  if (scale <= 0.02) return null;
  const fill = kind === 'apple' ? '#EF4444' : kind === 'mango' ? '#F59E0B' : '#FB923C';
  const stroke = kind === 'apple' ? '#991B1B' : kind === 'mango' ? '#B45309' : '#C2410C';
  const shine = kind === 'apple' ? '#FCA5A5' : kind === 'mango' ? '#FEF08A' : '#FDBA74';

  return (
    <g transform={`translate(${cx}, ${cy}) scale(${scale.toFixed(3)})`} className="pointer-events-none">
      <g className={sway ? 'ag-fruit-sway' : ''}>
        {/* Stem */}
        <path
          d="M0 -8 Q2 -13 4 -15"
          stroke="#78350F"
          strokeWidth="1.6"
          strokeLinecap="round"
          fill="none"
        />
        {/* Tiny stem leaf */}
        <path
          d="M2 -12 Q7 -15 9 -10 Q4 -9 2 -12 Z"
          fill="#22C55E"
          stroke="#14532D"
          strokeWidth="0.6"
        />
        {/* Fruit body */}
        {kind === 'mango' ? (
          <ellipse cx="0" cy="0" rx="6.8" ry="8.4" fill={fill} stroke={stroke} strokeWidth="1.1" transform="rotate(14)" />
        ) : (
          <circle cx="0" cy="0" r="7.4" fill={fill} stroke={stroke} strokeWidth="1.1" />
        )}
        {/* Glossy highlight */}
        <ellipse cx="-2.4" cy="-2.6" rx="2" ry="3" fill={shine} opacity="0.72" transform="rotate(-20 -2.4 -2.6)" />
      </g>
    </g>
  );
}

function SparkleGlyph({
  cx,
  cy,
  color,
  scale = 1,
  opacity = 1,
}: {
  cx: number;
  cy: number;
  color: string;
  scale?: number;
  opacity?: number;
}) {
  if (scale <= 0.02 || opacity <= 0.02) return null;
  return (
    <g
      transform={`translate(${cx}, ${cy}) scale(${scale.toFixed(3)})`}
      style={{ opacity }}
      className="pointer-events-none"
    >
      <path
        d="M0 -10 L2.6 -2.6 L10 0 L2.6 2.6 L0 10 L-2.6 2.6 L-10 0 L-2.6 -2.6 Z"
        fill={color}
      />
    </g>
  );
}

function FlyingBird({
  y,
  scale,
  className,
}: {
  y: number;
  scale: number;
  className: string;
}) {
  return (
    <g transform={`translate(0, ${y}) scale(${scale})`} className={`${className} pointer-events-none`}>
      <g className="ag-animate-wing">
        <path
          d="M-12 0 Q-6 -7 0 0 Q6 -7 12 0"
          fill="none"
          stroke="#2E4A36"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      </g>
    </g>
  );
}

export function KnowledgeTree({
  subjects,
  celebration,
  reducedMotion,
  effectsEnabled = true,
  onSkipCelebration,
  onDismissCelebration,
  onSelectLeaf,
  onCompleteTopic,
  onUndoCompleteTopic,
  onOpenUploadPortions,
  t,
}: KnowledgeTreeProps) {
  const motionAllowed = effectsEnabled && !reducedMotion;
  const today = getTodayStr();
  const activeSubjects = subjects.filter((s) => s.topics.length > 0);
  const allTopics = activeSubjects.flatMap((s) => s.topics);

  // Tree size strictly comes from COMPLETED topics (no Gemini call or alien rating needed!)
  const completedCount = allTopics.filter((tp) => Boolean(tp.completed)).length;
  const totalCount = allTopics.length;
  const actualRatio = totalCount > 0 ? completedCount / totalCount : 0;
  const clearPct = totalCount > 0 ? Math.round(actualRatio * 100) : 0;

  // Finale blooms flowers & fruits when EVERY planned topic (Study or Skim, verdict !== 'skip') is completed
  const goalTopics = allTopics.filter((tp) => tp.verdict !== 'skip');
  const goalDoneCount = goalTopics.filter((tp) => Boolean(tp.completed)).length;
  const isFullForest = goalTopics.length > 0 && goalDoneCount === goalTopics.length;

  const actualStage: GrowthStageId = isFullForest
    ? 'full'
    : getGrowthStage(completedCount, totalCount);

  const nextTopicRef = useRef<HTMLElement>(null);

  // Cinematic Growth Film state (plays automatically on new Clear or on-demand via Replay button)
  const [filmPlaying, setFilmPlaying] = useState(false);
  const [filmPaused, setFilmPaused] = useState(false);
  const [filmProgress, setFilmProgress] = useState(1); // 0 -> 1 timeline scrubber
  const [filmMode, setFilmMode] = useState<'topic' | 'full_story'>('topic');
  const [filmStartRatio, setFilmStartRatio] = useState(actualRatio);
  const filmRafRef = useRef<number | null>(null);
  const filmLastTsRef = useRef<number | null>(null);
  const lastCelebrationKeyRef = useRef<number | null>(null);

  // Cursor parallax inside the SVG scene
  const stageRef = useRef<HTMLDivElement>(null);
  const [parallax, setParallax] = useState({ x: 0, y: 0 });

  const handleStagePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!motionAllowed || e.pointerType !== 'mouse' || !stageRef.current) return;
      const rect = stageRef.current.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ny = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
      setParallax({ x: Math.max(-1, Math.min(1, nx)), y: Math.max(-1, Math.min(1, ny)) });
    },
    [motionAllowed],
  );

  const handleStagePointerLeave = useCallback(() => {
    setParallax({ x: 0, y: 0 });
  }, []);

  // Automatically trigger moving growth film on newly Clear topic
  useEffect(() => {
    if (!celebration || celebration.skipped || !motionAllowed) {
      if (celebration?.skipped || !motionAllowed) {
        setFilmPlaying(false);
        setFilmPaused(false);
        setFilmProgress(1);
      }
      return;
    }
    if (lastCelebrationKeyRef.current === celebration.key) return;
    lastCelebrationKeyRef.current = celebration.key;

    const prevRatio =
      celebration.source === 'flower'
        ? actualRatio
        : totalCount > 0
          ? Math.max(0, (completedCount - 1) / totalCount)
          : 0;
    setFilmMode(isFullForest && celebration.source !== 'flower' ? 'full_story' : 'topic');
    setFilmStartRatio(isFullForest && celebration.source !== 'flower' ? 0 : prevRatio);
    setFilmProgress(0);
    setFilmPaused(false);
    setFilmPlaying(true);
  }, [actualRatio, celebration, completedCount, isFullForest, motionAllowed, totalCount]);

  // Smooth video-like rAF playback loop
  useEffect(() => {
    if (!filmPlaying || filmPaused) {
      filmLastTsRef.current = null;
      return;
    }
    // 6-second growth movie per Clear topic, 10-second full Finale when Study/Skim complete
    const durationMs = filmMode === 'full_story' ? 10000 : 6000;

    const tick = (ts: number) => {
      if (filmLastTsRef.current === null) {
        filmLastTsRef.current = ts;
      }
      const delta = ts - filmLastTsRef.current;
      filmLastTsRef.current = ts;

      setFilmProgress((prev) => {
        const next = Math.min(1, prev + delta / durationMs);
        if (next >= 1) {
          setFilmPlaying(false);
          return 1;
        }
        return next;
      });
      filmRafRef.current = window.requestAnimationFrame(tick);
    };

    filmRafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (filmRafRef.current !== null) {
        window.cancelAnimationFrame(filmRafRef.current);
      }
    };
  }, [filmMode, filmPaused, filmPlaying]);

  const handleStartFullFilm = useCallback(() => {
    if (!motionAllowed) return;
    setFilmMode('full_story');
    setFilmStartRatio(0);
    setFilmProgress(0);
    setFilmPaused(false);
    setFilmPlaying(true);
  }, [motionAllowed]);

  const handleSkipAll = useCallback(() => {
    setFilmPlaying(false);
    setFilmPaused(false);
    setFilmProgress(1);
    onSkipCelebration();
  }, [onSkipCelebration]);

  const handleScrub = useCallback((val: number) => {
    setFilmProgress(clamp01(val));
    setFilmPlaying(true);
    setFilmPaused(true);
  }, []);

  // Derive live visual frame ratio strictly from film scrubber (while playing) or earned ratio (at rest)
  const isFilmActive = filmPlaying || (filmPaused && filmProgress < 1);
  const targetRatio = filmMode === 'full_story' ? (isFullForest ? 1 : Math.max(0.05, actualRatio)) : actualRatio;
  const visualRatio = isFilmActive
    ? filmStartRatio +
      (targetRatio - filmStartRatio) *
        easeOutCubic((filmProgress - 0.14) / 0.56)
    : actualRatio;

  const isSeedPhase =
    totalCount === 0 || (completedCount === 0 && !isFilmActive) || (isFilmActive && visualRatio < 0.06);

  // Video chapter caption
  const chapterText = useMemo(() => {
    if (filmProgress < 0.12) return t('chapterZoomIn');
    if (filmProgress < 0.28) return t('chapterWater');
    if (filmProgress < 0.44) return t('chapterTrunk');
    if (filmProgress < 0.6) return t('chapterBranches');
    if (filmProgress < 0.74) return t('chapterLeaves');
    if (filmMode === 'full_story' && isFullForest) {
      if (filmProgress < 0.85) return t('chapterFlowers');
      if (filmProgress < 0.95) return t('chapterFruits');
      return t('gardenCompleteTitle');
    }
    if (filmProgress < 0.92) return t('chapterZoomOut');
    return t('chapterTopicDone');
  }, [filmMode, filmProgress, isFullForest, t]);

  // Smooth camera zoom-in → hold → zoom-out curve for movie-like feel
  const cameraZoom = useMemo(() => {
    if (!isFilmActive) return 1;
    if (filmProgress < 0.16) {
      return 1 + 0.28 * easeOutCubic(filmProgress / 0.16);
    }
    if (filmProgress < 0.72) {
      return 1.28 - 0.06 * ((filmProgress - 0.16) / 0.56);
    }
    return 1.22 - 0.22 * easeOutCubic((filmProgress - 0.72) / 0.28);
  }, [filmProgress, isFilmActive]);

  const cameraOffsetY = isFilmActive ? (cameraZoom - 1) * 52 : 0;

  // Trunk & canopy geometry continuously driven by visualRatio (smoothly moving like a time-lapse video!)
  const trunkTopY = 276 - visualRatio * 160; // 276 -> 116
  const trunkHalfBase = 8 + visualRatio * 16; // 8 -> 24
  const trunkHalfTop = 3.5 + visualRatio * 5.5; // 3.5 -> 9
  const branchGrowthFrac = isFilmActive
    ? easeOutCubic((filmProgress - 0.34) / 0.34)
    : 1;
  const branchSpread = (0.48 + visualRatio * 0.56) * Math.max(0.15, branchGrowthFrac);
  const sunY = 136 - visualRatio * 56; // Sunrise rises higher as tree grows!

  // Flower & fruit bloom scales (bloom at 100% completion, or during the finale of the full story film)
  const flowersScale = isFullForest
    ? isFilmActive
      ? easeOutCubic((filmProgress - 0.74) / 0.14)
      : 1
    : 0;
  const fruitsScale = isFullForest
    ? isFilmActive
      ? easeOutCubic((filmProgress - 0.84) / 0.15)
      : 1
    : 0;

  // Water drop Y during film
  const showDrop = isFilmActive && filmProgress >= 0.08 && filmProgress <= 0.3;
  const dropT = clamp01((filmProgress - 0.08) / 0.22);
  const dropY = 115 + dropT * 218;
  const rootGlowOpacity =
    isFilmActive && filmProgress >= 0.24 && filmProgress <= 0.44
      ? Math.sin(clamp01((filmProgress - 0.24) / 0.2) * Math.PI)
      : 0;
  const trunkGlowOpacity =
    isFilmActive && filmProgress >= 0.32 && filmProgress <= 0.58
      ? Math.sin(clamp01((filmProgress - 0.32) / 0.26) * Math.PI)
      : 0;
  const sparkleOpacity =
    isFilmActive && filmProgress >= 0.78 && filmProgress <= 0.99
      ? Math.sin(clamp01((filmProgress - 0.78) / 0.21) * Math.PI)
      : 0;

  const showCompleteBanner = Boolean(celebration) && (!isFilmActive || filmProgress >= 0.8);

  const stageLabel: Record<GrowthStageId, string> = {
    seed: t('stageSeed'),
    sprout: t('stageSprout'),
    sapling: t('stageSapling'),
    young: t('stageYoungTree'),
    full: t('stageFullTree'),
  };

  // Suggest ONE next uncompleted planned topic (Wilting first, then Thirsty, highest marks tie-breaker)
  const nextTopicFocus = useMemo(() => {
    const candidates: Array<{ subject: Subject; topic: Topic; state: LeafState }> = [];
    for (const subject of activeSubjects) {
      for (const topic of subject.topics) {
        if (!topic.completed && topic.verdict !== 'skip') {
          candidates.push({
            subject,
            topic,
            state: computeLeafState(topic, today),
          });
        }
      }
    }
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => {
      const rank = (st: LeafState) => (st === 'wilting' ? 0 : st === 'thirsty' ? 1 : 2);
      const diff = rank(a.state) - rank(b.state);
      if (diff !== 0) return diff;
      return b.topic.marks - a.topic.marks;
    });
    return candidates[0];
  }, [activeSubjects, today]);

  // Look up the subject & topic for the just-completed celebration card
  const celebratedRef = useMemo(() => {
    if (!celebration) return null;
    for (const subject of activeSubjects) {
      if (subject.id !== celebration.subjectId) continue;
      const topic = subject.topics.find((tp) => tp.id === celebration.topicId);
      if (topic) return { subject, topic };
    }
    return null;
  }, [activeSubjects, celebration]);

  const branches = useMemo<BranchLayout[]>(() => {
    const count = activeSubjects.length;
    if (count === 0) return [];

    const baseY = 314 - visualRatio * 24;
    const topAnchorY = Math.max(128, trunkTopY + 18);

    return activeSubjects.map((subject, idx) => {
      const side: -1 | 1 = idx % 2 === 0 ? -1 : 1;
      const tier = Math.floor(idx / 2);
      const totalTiers = Math.max(1, Math.ceil(count / 2));
      const frac = totalTiers === 1 ? 0.55 : tier / (totalTiers - 1);
      const startY = Math.round(baseY - frac * Math.max(24, baseY - topAnchorY));
      const startX = 200;
      const baseReach = (114 + (tier % 2 === 0 ? 18 : -6)) * branchSpread;
      const endX = startX + side * baseReach;
      const endY = startY - (28 + visualRatio * 24);
      const ctrlX = startX + side * (baseReach * 0.48);
      const ctrlY = startY - 12;

      const leafCount = subject.topics.length;
      const leaves = subject.topics.map((topic, lIdx) => {
        const lt = leafCount === 1 ? 0.72 : 0.34 + (lIdx / (leafCount - 1)) * 0.62;
        const pt = quadBezierPoint(lt, startX, startY, ctrlX, ctrlY, endX, endY);
        const offsetSign = lIdx % 2 === 0 ? -1 : 1;
        const angle = side * 24 + offsetSign * 18;
        return {
          topic,
          x: pt.x,
          y: pt.y + offsetSign * 10,
          angle,
          state: computeLeafState(topic, today),
        };
      });

      return {
        subject,
        side,
        startX,
        startY,
        ctrlX,
        ctrlY,
        endX,
        endY,
        leaves,
      };
    });
  }, [activeSubjects, branchSpread, today, trunkTopY, visualRatio]);

  const counts = useMemo(() => {
    let healthy = 0;
    let thirsty = 0;
    let wilting = 0;
    for (const tp of allTopics) {
      const st = computeLeafState(tp, today);
      if (st === 'healthy') healthy++;
      else if (st === 'wilting') wilting++;
      else thirsty++;
    }
    return { healthy, thirsty, wilting };
  }, [allTopics, today]);

  const stateStyles: Record<
    LeafState,
    { text: string; fill: string; stroke: string; label: string }
  > = {
    healthy: {
      text: 'text-emerald-700',
      fill: '#22C55E',
      stroke: '#14532D',
      label: t('healthy'),
    },
    thirsty: {
      text: 'text-emerald-900/75',
      fill: '#D9E8CB',
      stroke: '#6C8A61',
      label: t('thirsty'),
    },
    wilting: {
      text: 'text-amber-700',
      fill: '#FACC15',
      stroke: '#A16207',
      label: t('wilting'),
    },
  };

  if (activeSubjects.length === 0) {
    return (
      <div className="ag-card p-8 sm:p-10 text-center space-y-5">
        <div className="w-16 h-16 mx-auto rounded-full bg-amber-100 border border-amber-200 flex items-center justify-center">
          <Sprout className="w-8 h-8 text-emerald-700" aria-hidden="true" />
        </div>
        <div className="space-y-1.5 max-w-md mx-auto">
          <h2 className="text-xl font-bold text-[#163020]">{t('emptySubjectsTitle')}</h2>
          <p className="text-sm text-[#3B5242] leading-relaxed">{t('emptySubjectsBody')}</p>
        </div>
        {onOpenUploadPortions && (
          <button
            type="button"
            onClick={onOpenUploadPortions}
            className="ag-btn inline-flex items-center gap-2 min-h-[46px] px-5 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-2xl shadow-sm cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>{t('uploadPortions')}</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Main Sunrise Forest Tree Card with Cinematic Growth Film */}
      <section className="ag-card overflow-hidden">
        <div className="px-5 md:px-6 pt-5 pb-4 flex flex-wrap items-start justify-between gap-3 border-b border-amber-100/80">
          <div className="space-y-1 max-w-xl">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl md:text-2xl font-bold text-[#163020]">
                {t('treeTitle')}
              </h2>
              <span className="text-xs font-semibold text-emerald-800 bg-emerald-100/85 px-2.5 py-0.5 rounded-full">
                {stageLabel[actualStage]}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[#3B5242]">{t('treeSubtitleV2')}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {motionAllowed && (
              <button
                type="button"
                onClick={handleStartFullFilm}
                className="ag-btn inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 text-xs font-semibold text-emerald-950 bg-emerald-100/90 hover:bg-emerald-200/90 border border-emerald-300/70 rounded-xl whitespace-nowrap cursor-pointer"
              >
                {isFullForest ? (
                  <RotateCcw className="w-3.5 h-3.5" />
                ) : (
                  <Film className="w-3.5 h-3.5" />
                )}
                <span>{isFullForest ? t('replayFinale') : t('watchGrowthVideo')}</span>
              </button>
            )}
            {onOpenUploadPortions && (
              <button
                type="button"
                onClick={onOpenUploadPortions}
                className="ag-btn inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 text-xs font-semibold text-emerald-900 bg-amber-100/80 hover:bg-amber-200/75 border border-amber-300/60 rounded-xl whitespace-nowrap cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{t('uploadPortionsShort')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Clean Legend & Live Playback Controls */}
        <div className="px-5 md:px-6 py-2.5 bg-[#FFFBF0]/85 border-b border-amber-100/80 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <span className="inline-flex items-center gap-1.5 text-[#1E3A26]">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" aria-hidden="true" />
              {t('healthy')}: <strong className="font-mono tabular-nums">{counts.healthy}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#1E3A26]">
              <span
                className="w-2.5 h-2.5 rounded-full bg-[#D9E8CB] border border-[#6C8A61]"
                aria-hidden="true"
              />
              {t('thirsty')}: <strong className="font-mono tabular-nums">{counts.thirsty}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#1E3A26]">
              <span
                className="w-2.5 h-2.5 rounded-full bg-amber-400 border border-amber-700"
                aria-hidden="true"
              />
              {t('wilting')}: <strong className="font-mono tabular-nums">{counts.wilting}</strong>
            </span>
          </div>

          <span className="font-mono tabular-nums font-bold text-emerald-700">
            {t('topicsCompletedCount', { done: completedCount, total: totalCount })} ({clearPct}%)
          </span>
        </div>

        {/* Interactive Cursor-Parallax Sunrise Sky & Moving Video Tree Canvas */}
        <div
          ref={stageRef}
          onPointerMove={handleStagePointerMove}
          onPointerLeave={handleStagePointerLeave}
          className="relative overflow-hidden"
        >
          <svg
            viewBox="0 0 400 390"
            className="w-full max-w-[600px] mx-auto block select-none touch-manipulation"
            role="img"
            aria-label={`Knowledge Tree — ${stageLabel[actualStage]} (${completedCount} of ${totalCount} topics completed)`}
          >
            <defs>
              <linearGradient id="agSunriseSky" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#CBE8F6" />
                <stop offset="46%" stopColor="#FFF5D6" />
                <stop offset="82%" stopColor="#FDE5B8" />
                <stop offset="100%" stopColor="#DCF0D3" />
              </linearGradient>
              <radialGradient id="agSunGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#FEF08A" stopOpacity="0.95" />
                <stop offset="55%" stopColor="#FDE047" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#FDE047" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="agTrunkGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#6D4837" />
                <stop offset="48%" stopColor="#8F614A" />
                <stop offset="100%" stopColor="#5C3B2B" />
              </linearGradient>
              <linearGradient id="agGlowGrad" x1="0" y1="1" x2="0" y2="0">
                <stop offset="0%" stopColor="#FACC15" stopOpacity="0.95" />
                <stop offset="45%" stopColor="#38BDF8" stopOpacity="0.9" />
                <stop offset="80%" stopColor="#4ADE80" stopOpacity="0.85" />
                <stop offset="100%" stopColor="#BBF7D0" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="agHillBack" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#B8E0A8" />
                <stop offset="100%" stopColor="#8AC47F" />
              </linearGradient>
              <linearGradient id="agHillFront" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#9ED488" />
                <stop offset="100%" stopColor="#6FB267" />
              </linearGradient>
            </defs>

            {/* Smooth Movie Camera Layer (zooms in on roots/trunk, then zooms back out) */}
            <g
              style={{
                transformOrigin: '200px 265px',
                transform: `translateY(${cameraOffsetY.toFixed(1)}px) scale(${cameraZoom.toFixed(3)})`,
              }}
            >
            {/* Sunrise Sky */}
            <rect x="0" y="0" width="400" height="390" fill="url(#agSunriseSky)" />

            {/* Rising Morning Sun (follows cursor subtly via parallax) */}
            <g
              style={{
                transform: `translate(${(parallax.x * -12).toFixed(1)}px, ${(parallax.y * -9).toFixed(1)}px)`,
                transition: 'transform 240ms ease-out',
              }}
            >
              <circle
                cx="312"
                cy={sunY}
                r="66"
                fill="url(#agSunGlow)"
                className="ag-animate-sun"
              />
              <circle cx="312" cy={sunY} r="28" fill="#FEF08A" />
              <circle cx="312" cy={sunY} r="21" fill="#FDE047" />
            </g>

            {/* Morning clouds (soft parallax layer) */}
            <g
              opacity="0.76"
              fill="#FFFFFF"
              style={{
                transform: `translate(${(parallax.x * 16).toFixed(1)}px, ${(parallax.y * 6).toFixed(1)}px)`,
                transition: 'transform 320ms ease-out',
              }}
            >
              <ellipse cx="86" cy="74" rx="34" ry="12" />
              <ellipse cx="68" cy="78" rx="22" ry="10" />
              <ellipse cx="106" cy="79" rx="20" ry="9" />
              <ellipse cx="222" cy="54" rx="26" ry="9" />
              <ellipse cx="238" cy="58" rx="18" ry="7" />
            </g>

            {/* Flying Birds when all Study/Skim concepts are complete */}
            {isFullForest && motionAllowed && (
              <g aria-hidden="true">
                <FlyingBird y={66} scale={0.95} className="ag-animate-bird-1" />
                <FlyingBird y={98} scale={0.78} className="ag-animate-bird-2" />
                <FlyingBird y={52} scale={0.68} className="ag-animate-bird-3" />
              </g>
            )}

            {/* Rolling sunlit hills (subtle depth parallax) */}
            <g
              style={{
                transform: `translate(${(parallax.x * -5).toFixed(1)}px, 0px)`,
                transition: 'transform 260ms ease-out',
              }}
            >
              <path
                d="M-12 330 Q95 284 215 318 Q315 292 412 326 L412 390 L-12 390 Z"
                fill="url(#agHillBack)"
              />
              {visualRatio >= 0.42 && (
                <g opacity="0.62" aria-hidden="true">
                  <rect x="64" y="290" width="5" height="28" rx="2.5" fill="#6D4C3D" />
                  <circle cx="66.5" cy="282" r="16" fill="#4ADE80" />
                  <circle cx="57" cy="288" r="10" fill="#22C55E" />
                </g>
              )}
              {visualRatio >= 0.68 && (
                <g opacity="0.66" aria-hidden="true">
                  <rect x="330" y="286" width="6" height="32" rx="3" fill="#6D4C3D" />
                  <circle cx="333" cy="276" r="19" fill="#4ADE80" />
                  <circle cx="345" cy="284" r="11" fill="#22C55E" />
                </g>
              )}
              {isFullForest && visualRatio >= 0.9 && (
                <g opacity="0.72" aria-hidden="true">
                  <rect x="102" y="294" width="4.5" height="24" rx="2" fill="#6D4C3D" />
                  <circle cx="104" cy="286" r="13" fill="#22C55E" />
                  <rect x="292" y="292" width="4.5" height="24" rx="2" fill="#6D4C3D" />
                  <circle cx="294" cy="284" r="14" fill="#16A34A" />
                </g>
              )}
            </g>

            {/* Foreground Meadow */}
            <path
              d="M0 344 Q115 322 200 334 Q300 320 400 342 L400 390 L0 390 Z"
              fill="url(#agHillFront)"
            />

            {/* Soft earth planting mound */}
            <ellipse cx="200" cy="348" rx="108" ry="15" fill="#A6D48E" />
            <ellipse cx="200" cy="348" rx="68" ry="10" fill="#845C45" opacity="0.34" />

            {/* Roots (light up gold during growth video!) */}
            <g>
              <path
                d="M192 332 Q168 343 142 352 M200 335 Q200 349 198 359 M208 332 Q232 343 258 352"
                stroke="#6D4837"
                strokeWidth="4.8"
                strokeLinecap="round"
                fill="none"
              />
              {rootGlowOpacity > 0.02 && (
                <path
                  d="M192 332 Q168 343 142 352 M200 335 Q200 349 198 359 M208 332 Q232 343 258 352"
                  stroke="#FDE047"
                  strokeWidth={6 + rootGlowOpacity * 3.5}
                  strokeLinecap="round"
                  fill="none"
                  opacity={rootGlowOpacity}
                />
              )}
            </g>

            {/* Water ripple on roots */}
            {rootGlowOpacity > 0.05 && (
              <ellipse
                cx="200"
                cy="346"
                rx={30 + (1 - rootGlowOpacity) * 58}
                ry={6 + (1 - rootGlowOpacity) * 12}
                fill="none"
                stroke="#38BDF8"
                strokeWidth="3"
                opacity={rootGlowOpacity}
              />
            )}

            {/* Main Living Tree (gently shifts canopy toward cursor!) */}
            <g
              style={{
                transform: `translate(${(parallax.x * 6).toFixed(1)}px, ${(parallax.y * 3).toFixed(1)}px)`,
                transition: 'transform 280ms ease-out',
              }}
            >
              {/* Soft background canopy puffs */}
              {visualRatio > 0.25 && (
                <g opacity={Math.min(0.6, (visualRatio - 0.25) * 1.1)} aria-hidden="true">
                  <circle cx="200" cy={trunkTopY + 14} r={20 + visualRatio * 42} fill="#86EFAC" />
                  <circle
                    cx={168 - visualRatio * 24}
                    cy={trunkTopY + 42}
                    r={16 + visualRatio * 30}
                    fill="#4ADE80"
                  />
                  <circle
                    cx={232 + visualRatio * 24}
                    cy={trunkTopY + 42}
                    r={16 + visualRatio * 30}
                    fill="#4ADE80"
                  />
                </g>
              )}

              {/* Seed stage */}
              {isSeedPhase && (
                <g>
                  <ellipse
                    cx="200"
                    cy="336"
                    rx="11"
                    ry="14"
                    fill="#92400E"
                    stroke="#78350F"
                    strokeWidth="2"
                    transform="rotate(-14 200 336)"
                  />
                  <path
                    d="M200 326 Q204 314 214 311 Q209 322 200 326 Z"
                    fill="#4ADE80"
                    stroke="#15803D"
                    strokeWidth="1.2"
                  />
                </g>
              )}

              {/* Rising & Thickening Trunk */}
              {!isSeedPhase && (
                <path
                  d={`M${200 - trunkHalfBase} 342 C${200 - trunkHalfBase * 0.78} ${
                    (342 + trunkTopY) / 2
                  } ${200 - trunkHalfTop * 1.15} ${trunkTopY + 32} ${
                    200 - trunkHalfTop
                  } ${trunkTopY} C200 ${trunkTopY - 14} 200 ${trunkTopY - 14} ${
                    200 + trunkHalfTop
                  } ${trunkTopY} C${200 + trunkHalfTop * 1.15} ${trunkTopY + 32} ${
                    200 + trunkHalfBase * 0.78
                  } ${(342 + trunkTopY) / 2} ${200 + trunkHalfBase} 342 Z`}
                  fill="url(#agTrunkGrad)"
                />
              )}

              {/* Glowing sap rising up trunk */}
              {trunkGlowOpacity > 0.02 && !isSeedPhase && (
                <rect
                  x="193"
                  y={Math.max(122, trunkTopY + 12)}
                  width="14"
                  height={Math.max(50, 328 - Math.max(122, trunkTopY + 12))}
                  rx="7"
                  fill="url(#agGlowGrad)"
                  opacity={trunkGlowOpacity}
                />
              )}

              {/* Top crown leaf */}
              {!isSeedPhase && (
                <g transform={`translate(200, ${trunkTopY})`}>
                  <path
                    d="M0 4 C-14 -8 -16 -24 0 -30 C16 -24 14 -8 0 4 Z"
                    fill="#22C55E"
                    stroke="#14532D"
                    strokeWidth="1.4"
                  />
                  <line x1="0" y1="0" x2="0" y2="-22" stroke="#14532D" strokeWidth="1" opacity="0.55" />
                </g>
              )}

              {/* Subject Branches & Topic Leaves */}
              {!isSeedPhase &&
                branches.map((br) => (
                  <g key={br.subject.id}>
                    <path
                      d={`M${br.startX} ${br.startY} Q${br.ctrlX} ${br.ctrlY} ${br.endX} ${br.endY}`}
                      stroke="#7A533F"
                      strokeWidth={3.8 + visualRatio * 2.8}
                      strokeLinecap="round"
                      fill="none"
                    />
                    <text
                      x={br.endX + (br.side === -1 ? -6 : 6)}
                      y={br.endY - 12}
                      textAnchor={br.side === -1 ? 'end' : 'start'}
                      className="fill-[#1E3A26] text-[10.5px] font-bold"
                    >
                      {br.subject.name.length > 18
                        ? `${br.subject.name.slice(0, 17)}…`
                        : br.subject.name}
                    </text>

                    {br.leaves.map((leaf, leafIdx) => {
                      const st = stateStyles[leaf.state];
                      const isWilting = leaf.state === 'wilting' && !isFilmActive;
                      const isThirsty = leaf.state === 'thirsty' && !isFilmActive;
                      const popT = isFilmActive
                        ? easeOutCubic((filmProgress - (0.56 + leafIdx * 0.032)) / 0.14)
                        : 1;

                      if (popT <= 0.03) return null;

                      return (
                        <g
                          key={leaf.topic.id}
                          transform={`translate(${leaf.x}, ${leaf.y})`}
                          role="button"
                          tabIndex={0}
                          aria-label={`${leaf.topic.title} (${st.label}) — ${t('teachAlien')}`}
                          className="cursor-pointer focus:outline-none"
                          onClick={() => onSelectLeaf(br.subject, leaf.topic)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onSelectLeaf(br.subject, leaf.topic);
                            }
                          }}
                        >
                          <circle cx="0" cy="0" r="20" fill="transparent" />
                          <g
                            className={isWilting ? 'ag-leaf-wilt' : ''}
                            style={{ transform: `scale(${popT.toFixed(3)})` }}
                          >
                            <g transform={`rotate(${isWilting ? leaf.angle + 40 : leaf.angle})`}>
                              {isThirsty ? (
                                <path
                                  d="M0 10 C-9 4 -10 -7 0 -14 C10 -7 9 4 0 10 Z"
                                  fill={st.fill}
                                  stroke={st.stroke}
                                  strokeWidth="1.5"
                                />
                              ) : (
                                <path
                                  d="M0 12 C-13 5 -14 -9 0 -18 C14 -9 13 5 0 12 Z"
                                  fill={st.fill}
                                  stroke={st.stroke}
                                  strokeWidth="1.4"
                                />
                              )}
                              <line
                                x1="0"
                                y1="8"
                                x2="0"
                                y2={isThirsty ? -8 : -11}
                                stroke={st.stroke}
                                strokeWidth="1"
                                opacity="0.65"
                              />
                              {/* Small flower earned when alien rates this topic Clear! */}
                              {leaf.topic.everClear && (
                                <g transform="translate(0, -14) scale(0.56)" aria-hidden="true">
                                  <FlowerGlyph cx={0} cy={0} petalColor="#F472B6" scale={1} />
                                </g>
                              )}
                            </g>
                          </g>
                        </g>
                      );
                    })}
                  </g>
                ))}

              {/* Blooming Flowers when all concepts are complete */}
              {flowersScale > 0.02 && (
                <g aria-hidden="true">
                  <FlowerGlyph cx={142} cy={trunkTopY + 34} petalColor="#F472B6" scale={flowersScale * 0.92} />
                  <FlowerGlyph cx={256} cy={trunkTopY + 26} petalColor="#FDE047" scale={flowersScale * 0.88} />
                  <FlowerGlyph cx={200} cy={trunkTopY + 46} petalColor="#FB7185" scale={flowersScale * 0.86} />
                  <FlowerGlyph cx={116} cy={342} petalColor="#F472B6" scale={flowersScale * 0.82} />
                  <FlowerGlyph cx={284} cy={340} petalColor="#FFFFFF" scale={flowersScale * 0.86} />
                  <FlowerGlyph cx={78} cy={356} petalColor="#FDE047" scale={flowersScale * 0.78} />
                  <FlowerGlyph cx={322} cy={355} petalColor="#F472B6" scale={flowersScale * 0.76} />
                </g>
              )}

              {/* Ripe Glossy Fruits across the tree when ALL concepts are complete */}
              {fruitsScale > 0.02 && (
                <g aria-hidden="true">
                  <FruitGlyph cx={166} cy={trunkTopY + 56} kind="apple" scale={fruitsScale * 0.98} sway={!reducedMotion} />
                  <FruitGlyph cx={236} cy={trunkTopY + 62} kind="mango" scale={fruitsScale * 0.94} sway={!reducedMotion} />
                  <FruitGlyph cx={196} cy={trunkTopY + 86} kind="orange" scale={fruitsScale * 0.92} sway={!reducedMotion} />
                  <FruitGlyph cx={132} cy={trunkTopY + 78} kind="mango" scale={fruitsScale * 0.86} sway={!reducedMotion} />
                  <FruitGlyph cx={268} cy={trunkTopY + 74} kind="apple" scale={fruitsScale * 0.9} sway={!reducedMotion} />
                  <FruitGlyph cx={206} cy={trunkTopY + 18} kind="orange" scale={fruitsScale * 0.82} sway={!reducedMotion} />
                </g>
              )}
            </g>

            {/* Falling Glowing Water Drop */}
            {showDrop && (
              <g transform={`translate(200, ${dropY.toFixed(1)})`} className="pointer-events-none">
                <path
                  d="M0 -18 C10 -4 13 4 13 10 C13 17 7 22 0 22 C-7 22 -13 17 -13 10 C-13 4 -10 -4 0 -18 Z"
                  fill="#38BDF8"
                  stroke="#0284C7"
                  strokeWidth="1.6"
                />
                <circle cx="-4" cy="7" r="2.8" fill="#E0F2FE" opacity="0.92" />
                {celebration?.topicTitle && (
                  <text
                    x="0"
                    y="-26"
                    textAnchor="middle"
                    className="fill-sky-950 text-[11px] font-bold"
                  >
                    {celebration.topicTitle.length > 22
                      ? `${celebration.topicTitle.slice(0, 21)}…`
                      : celebration.topicTitle}
                  </text>
                )}
              </g>
            )}

            {/* Cute friendly Alien buddy standing beside the tree watching the cursor! */}
            <g transform="translate(324, 316)" className="pointer-events-none" aria-hidden="true">
              {/* Soft shadow */}
              <ellipse cx="0" cy="30" rx="16" ry="4" fill="#14532D" opacity="0.18" />
              {/* Antennae */}
              <line x1="-6" y1="-2" x2="-11" y2="-11" stroke="#059669" strokeWidth="2.4" strokeLinecap="round" />
              <circle cx="-11.5" cy="-12" r="3" fill="#FACC15" stroke="#D97706" strokeWidth="0.7" />
              <line x1="6" y1="-2" x2="11" y2="-11" stroke="#059669" strokeWidth="2.4" strokeLinecap="round" />
              <circle cx="11.5" cy="-12" r="3" fill="#FACC15" stroke="#D97706" strokeWidth="0.7" />
              {/* Little body */}
              <ellipse cx="0" cy="22" rx="10" ry="9" fill="#16A34A" />
              {/* Head */}
              <ellipse cx="0" cy="10" rx="15.5" ry="13.5" fill="#22C55E" stroke="#15803D" strokeWidth="1.2" />
              {/* Blush cheeks */}
              <ellipse cx="-8.5" cy="13.5" rx="2.7" ry="1.6" fill="#FDA4AF" opacity="0.7" />
              <ellipse cx="8.5" cy="13.5" rx="2.7" ry="1.6" fill="#FDA4AF" opacity="0.7" />
              {/* Eye whites */}
              <ellipse cx="-5.5" cy="8" rx="4.2" ry="4.6" fill="#FFFFFF" />
              <ellipse cx="5.5" cy="8" rx="4.2" ry="4.6" fill="#FFFFFF" />
              {/* Cursor-tracking pupils */}
              <g
                style={{
                  transform: `translate(${(motionAllowed ? parallax.x * 1.9 : 0).toFixed(2)}px, ${(motionAllowed ? parallax.y * 1.9 : 0).toFixed(2)}px)`,
                  transition: 'transform 110ms ease-out',
                }}
              >
                <ellipse cx="-5.5" cy="8" rx="2.2" ry="2.6" fill="#0F172A" />
                <ellipse cx="5.5" cy="8" rx="2.2" ry="2.6" fill="#0F172A" />
                <circle cx="-4.6" cy="6.8" r="0.9" fill="#FFFFFF" />
                <circle cx="6.4" cy="6.8" r="0.9" fill="#FFFFFF" />
              </g>
              {/* Cheerful smile */}
              <path
                d="M-5.5 16 Q0 21 5.5 16"
                stroke="#064E3B"
                strokeWidth="2.1"
                strokeLinecap="round"
                fill="none"
              />
            </g>

            {/* Sparkles burst at completion */}
            {sparkleOpacity > 0.02 && (
              <g aria-hidden="true">
                <SparkleGlyph cx={136} cy={trunkTopY + 12} color="#FACC15" scale={1.1 * sparkleOpacity} opacity={sparkleOpacity} />
                <SparkleGlyph cx={264} cy={trunkTopY + 8} color="#4ADE80" scale={1.0 * sparkleOpacity} opacity={sparkleOpacity} />
                <SparkleGlyph cx={200} cy={Math.max(46, trunkTopY - 26)} color="#FDE047" scale={1.2 * sparkleOpacity} opacity={sparkleOpacity} />
                <SparkleGlyph cx={166} cy={trunkTopY + 62} color="#FFFFFF" scale={0.9 * sparkleOpacity} opacity={sparkleOpacity} />
                <SparkleGlyph cx={238} cy={trunkTopY + 56} color="#FACC15" scale={0.95 * sparkleOpacity} opacity={sparkleOpacity} />
              </g>
            )}
            </g>
          </svg>

          {/* Topic Complete Banner */}
          {showCompleteBanner && celebration && (
            <div role="status" className="absolute top-4 left-1/2 -translate-x-1/2 z-10 max-w-[92%]">
              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#163020]/95 text-white border border-amber-300/80 shadow-lg text-sm font-bold whitespace-nowrap">
                <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
                <span>{t('topicCompleteBanner')}</span>
                <span className="font-normal text-emerald-200 truncate max-w-[160px] sm:max-w-[220px]">
                  {celebration.topicTitle}
                </span>
              </div>
            </div>
          )}

          {/* Moving Video Timeline Overlay Bar */}
          {isFilmActive && (
            <div className="px-4 py-3 bg-[#163020]/92 text-white flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setFilmPaused((p) => !p)}
                aria-label={filmPaused ? t('resumeVideo') : t('pauseVideo')}
                className="w-8 h-8 rounded-full bg-emerald-500 hover:bg-emerald-400 text-[#102618] flex items-center justify-center shrink-0 cursor-pointer"
              >
                {filmPaused ? (
                  <Play className="w-3.5 h-3.5 fill-current ms-0.5" />
                ) : (
                  <Pause className="w-3.5 h-3.5 fill-current" />
                )}
              </button>

              <div className="flex-1 min-w-[140px] space-y-1">
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                  <span className="text-amber-200 truncate">{chapterText}</span>
                  <span className="font-mono text-emerald-200 shrink-0">
                    {Math.round(filmProgress * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.005}
                  value={filmProgress}
                  onChange={(e) => handleScrub(Number(e.target.value))}
                  aria-label="Growth film progress"
                  className="w-full h-1.5 accent-amber-300 cursor-pointer"
                />
              </div>

              <button
                type="button"
                onClick={handleSkipAll}
                className="inline-flex items-center gap-1 min-h-[30px] px-2.5 py-1 text-[11px] font-semibold text-amber-100 hover:text-white border border-emerald-400/50 rounded-full cursor-pointer whitespace-nowrap shrink-0"
              >
                <FastForward className="w-3 h-3" />
                <span>{t('skipAnimation')}</span>
              </button>
            </div>
          )}
        </div>

        {/* Full-garden Complete Finale Banner with Replay */}
        {isFullForest && (
          <div className="px-5 md:px-6 py-4 bg-gradient-to-r from-emerald-600 to-emerald-700 text-white flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Flower2 className="w-5 h-5 text-amber-300 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-bold leading-snug">{t('gardenCompleteTitle')}</p>
                <p className="text-xs text-emerald-100 leading-snug">
                  {t('allPlannedDoneSubtitle')}
                </p>
              </div>
            </div>
            {motionAllowed && (
              <button
                type="button"
                onClick={handleStartFullFilm}
                className="ag-btn inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-bold text-[#102618] bg-amber-300 hover:bg-amber-200 rounded-xl whitespace-nowrap cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('replayFinale')}</span>
              </button>
            )}
          </div>
        )}

        {/* Tree Growth Progress Strip */}
        <div className="px-5 md:px-6 py-4 border-t border-amber-100/80 bg-white/70 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-[#2A4732]">
            <span>{t('topicsCompletedCount', { done: completedCount, total: totalCount })}</span>
            <span className="font-mono tabular-nums text-emerald-700">{clearPct}%</span>
          </div>
          <div className="h-2.5 bg-amber-100/80 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-emerald-500 to-emerald-600 rounded-full transition-all duration-500"
              style={{ width: `${clearPct}%` }}
            />
          </div>
        </div>
      </section>

      {/* Post-Animation Action Bar: Test me with the alien (optional) + Next topic + Undo */}
      {celebration && celebratedRef && !isFilmActive && (
        <section
          role="status"
          className="ag-page-enter ag-card p-5 md:p-6 bg-gradient-to-r from-[#FFF9E3] via-[#F2FBF0] to-[#ECFDF5] border-emerald-300/80 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-emerald-700">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                {celebration.source === 'flower' ? t('flowerEarnedBadge') : t('topicCompleteBanner')}
              </p>
              <h3 className="text-lg font-bold text-[#163020] truncate">
                {celebratedRef.topic.title}
              </h3>
            </div>

            {celebration.source !== 'flower' && celebratedRef.topic.completed && (
              <button
                type="button"
                onClick={() => {
                  onUndoCompleteTopic(celebratedRef.subject.id, celebratedRef.topic.id);
                  onDismissCelebration();
                }}
                className="ag-btn inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1 text-xs font-semibold text-[#3B5242] hover:text-[#163020] bg-white/90 border border-amber-200 rounded-xl cursor-pointer shrink-0"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>{t('undoComplete')}</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                onSelectLeaf(celebratedRef.subject, celebratedRef.topic);
                onDismissCelebration();
              }}
              className="ag-btn inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-2.5 text-sm font-semibold text-emerald-950 bg-amber-200 hover:bg-amber-300 rounded-2xl shadow-xs cursor-pointer"
            >
              <MessageCircle className="w-4 h-4" />
              <span>{t('testWithAlienOptional')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onDismissCelebration();
                nextTopicRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }}
              className="ag-btn inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-2xl shadow-sm cursor-pointer"
            >
              <span>{t('nextTopicBtn')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      )}

      {/* Work on one topic at a time prompt — primary button is "Complete topic" (no alien needed!) */}
      {nextTopicFocus && (
        <section
          ref={nextTopicRef}
          className="ag-card p-5 md:p-6 bg-gradient-to-r from-[#FFFDF2] to-[#F1FBF0] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
        >
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">
              {t('nextTopicHeading')}
            </p>
            <h3 className="text-lg font-bold text-[#163020] truncate">
              {nextTopicFocus.topic.title}
            </h3>
            <p className="text-xs sm:text-sm text-[#3B5242]">
              {nextTopicFocus.subject.name} ·{' '}
              <span className={`font-semibold ${stateStyles[nextTopicFocus.state].text}`}>
                {stateStyles[nextTopicFocus.state].label}
              </span>{' '}
              · {formatHours(nextTopicFocus.topic.hoursNeeded)} {t('hrsShort')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                onCompleteTopic(nextTopicFocus.subject.id, nextTopicFocus.topic.id)
              }
              className="ag-btn inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-2xl shadow-sm whitespace-nowrap cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{t('completeTopic')}</span>
            </button>
            <button
              type="button"
              onClick={() => onSelectLeaf(nextTopicFocus.subject, nextTopicFocus.topic)}
              className="ag-btn inline-flex items-center justify-center gap-1.5 min-h-[46px] px-4 py-2.5 text-xs font-semibold text-emerald-900 bg-white border border-emerald-200 hover:bg-emerald-50 rounded-2xl whitespace-nowrap cursor-pointer"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>{t('testWithAlienOptional')}</span>
            </button>
          </div>
        </section>
      )}

      {/* Accessible Interactive Leaf List grouped by Subject */}
      <div className="space-y-4">
        {activeSubjects.map((subject) => (
          <section key={subject.id} className="ag-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-amber-100/80 flex items-center justify-between bg-[#FFFDF7]">
              <h3 className="text-base font-bold text-[#163020]">{subject.name}</h3>
              <span className="text-xs text-[#546B5A] font-mono tabular-nums">
                {subject.topics.filter((tp) => Boolean(tp.completed)).length}/{subject.topics.length}
              </span>
            </div>

            <ul className="divide-y divide-amber-100/70">
              {subject.topics.map((topic) => {
                const state = computeLeafState(topic, today);
                const st = stateStyles[state];
                const isDone = Boolean(topic.completed);

                return (
                  <li
                    key={topic.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-[#163020]">{topic.title}</p>
                        {topic.everClear && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-pink-700 bg-pink-50 border border-pink-200 px-2 py-0.5 rounded-full">
                            <Flower2 className="w-3 h-3" />
                            <span>{t('flowerEarnedBadge')}</span>
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#4C6352] flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
                        <span className={`font-semibold ${st.text}`}>{st.label}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {topic.marks} {t('marksLabel').toLowerCase()}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">
                          {formatHours(topic.hoursNeeded)} {t('hrsShort')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {topic.lastStudiedAt
                            ? t('lastStudied', { date: topic.lastStudiedAt })
                            : t('neverStudied')}
                        </span>
                      </p>
                      {topic.gap && (
                        <p className="text-xs text-amber-800 leading-snug">
                          {t('gapLabel')}: {topic.gap}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {isDone ? (
                        <>
                          <span className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl whitespace-nowrap">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{t('topicCompleted')}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => onUndoCompleteTopic(subject.id, topic.id)}
                            className="ag-btn inline-flex items-center justify-center gap-1 min-h-[42px] px-3 py-1.5 text-xs font-semibold text-[#3B5242] bg-white border border-amber-200 hover:bg-amber-50 rounded-xl cursor-pointer whitespace-nowrap"
                          >
                            <Undo2 className="w-3.5 h-3.5" />
                            <span>{t('undoComplete')}</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onCompleteTopic(subject.id, topic.id)}
                          className="ag-btn inline-flex items-center justify-center gap-1.5 flex-1 sm:flex-none min-h-[42px] px-4 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs cursor-pointer whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{t('completeTopic')}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onSelectLeaf(subject, topic)}
                        className="ag-btn inline-flex items-center justify-center gap-1.5 flex-1 sm:flex-none min-h-[42px] px-3.5 py-1.5 text-xs font-semibold text-emerald-900 bg-amber-50 hover:bg-amber-100 border border-amber-200/90 rounded-xl cursor-pointer whitespace-nowrap"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>{t('testWithAlienOptional')}</span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
