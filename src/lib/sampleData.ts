import type { AcademicProfile, DayPlan, StudyConfig, Topic } from '../types';
import { addDays, confidenceToDifficulty, generateTimetable, getTodayStr } from './scheduler';

function makeTopic(
  id: string,
  title: string,
  marks: number,
  hoursNeeded: number,
  confidence: 'low' | 'medium' | 'high',
): Topic {
  // All new sample topics start as Thirsty (alienRating: null, lastStudiedAt: '')
  return {
    id,
    title,
    difficulty: confidenceToDifficulty(confidence),
    marks,
    hoursNeeded,
    confidence,
    verdict: 'study',
    lastStudiedAt: '',
    alienRating: null,
    everClear: false,
    gap: '',
    gapScheduledDate: '',
  };
}

export function buildSampleAcademic(): AcademicProfile {
  return {
    degree: 'B.Sc.',
    specialisation: 'Botany',
    year: '2nd year',
  };
}

export function buildSampleConfig(): StudyConfig {
  const today = getTodayStr();
  return {
    examDate: addDays(today, 10),
    dailyHours: 4,
    revisionDays: 2,
    subjects: [
      {
        id: 'subj_physio',
        name: 'Plant Physiology',
        topics: [
          makeTopic('t_photo', 'Light & Dark Reactions', 20, 3.5, 'low'),
          makeTopic('t_transp', 'Transpiration & Stomata', 12, 2, 'medium'),
          makeTopic('t_mineral', 'Mineral Nutrition', 8, 1.5, 'high'),
        ],
      },
      {
        id: 'subj_gen',
        name: 'Genetics & Cell Biology',
        topics: [
          makeTopic('t_mendel', 'Mendelian Deviations', 18, 3, 'low'),
          makeTopic('t_meiosis', 'Meiosis & Crossing Over', 15, 2.5, 'medium'),
          makeTopic('t_dna', 'DNA Replication Basics', 10, 1.5, 'high'),
        ],
      },
      {
        id: 'subj_eco',
        name: 'Ecology & Environment',
        topics: [
          makeTopic('t_succ', 'Ecological Succession', 12, 2, 'medium'),
          makeTopic('t_cycles', 'Biogeochemical Cycles', 10, 1.5, 'low'),
          makeTopic('t_bio', 'Biodiversity Hotspots', 8, 1, 'high'),
        ],
      },
      {
        id: 'subj_tax',
        name: 'Plant Taxonomy',
        topics: [
          makeTopic('t_fab', 'Fabaceae vs Solanaceae', 15, 2.5, 'medium'),
          makeTopic('t_nom', 'Binomial Nomenclature', 6, 1, 'high'),
        ],
      },
    ],
  };
}

export function buildSampleState(): {
  academic: AcademicProfile;
  config: StudyConfig;
  days: DayPlan[];
} {
  const academic = buildSampleAcademic();
  const config = buildSampleConfig();
  const result = generateTimetable(config);

  return {
    academic,
    config,
    days: result.days,
  };
}
