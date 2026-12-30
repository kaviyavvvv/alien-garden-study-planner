import { useState } from 'react';
import type { AcademicProfile } from '../types';

export const DEGREE_PRESETS = ['B.Sc.', 'B.A.', 'B.Com.', 'B.Tech.', 'M.Sc.', 'M.A.', 'MBBS', 'High School'];
export const SPEC_PRESETS = [
  'Botany',
  'Computer Science',
  'Physics',
  'Chemistry',
  'Mathematics',
  'Biology',
  'Economics',
  'History',
  'English Literature',
];
export const YEAR_PRESETS = ['1st year', '2nd year', '3rd year', '4th year', 'Final year'];

interface AcademicProfileFieldsProps {
  value: AcademicProfile;
  onChange: (next: AcademicProfile) => void;
  degreeLabel?: string;
  specialisationLabel?: string;
  yearLabel?: string;
}

export function AcademicProfileFields({
  value,
  onChange,
  degreeLabel = 'Degree',
  specialisationLabel = 'Specialisation',
  yearLabel = 'Year',
}: AcademicProfileFieldsProps) {
  const [degreeOther, setDegreeOther] = useState(
    () => Boolean(value.degree && !DEGREE_PRESETS.includes(value.degree)),
  );
  const [specOther, setSpecOther] = useState(
    () => Boolean(value.specialisation && !SPEC_PRESETS.includes(value.specialisation)),
  );
  const [yearOther, setYearOther] = useState(
    () => Boolean(value.year && !YEAR_PRESETS.includes(value.year)),
  );

  const selectedDegree = degreeOther
    ? '__other__'
    : DEGREE_PRESETS.includes(value.degree)
      ? value.degree
      : '';
  const selectedSpec = specOther
    ? '__other__'
    : SPEC_PRESETS.includes(value.specialisation)
      ? value.specialisation
      : '';
  const selectedYear = yearOther
    ? '__other__'
    : YEAR_PRESETS.includes(value.year)
      ? value.year
      : '';

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
      {/* Degree */}
      <div className="space-y-1.5">
        <label className="text-xs font-medium text-slate-700 block">{degreeLabel}</label>
        <select
          value={selectedDegree}
          onChange={(e) => {
            const v = e.target.value;
            if (v === '__other__') {
              setDegreeOther(true);
              onChange({
                ...value,
                degree: DEGREE_PRESETS.includes(value.degree) ? '' : value.degree,
              });
            } else {
              setDegreeOther(false);
              onChange({ ...value, degree: v });
            }
          }}
          className="w-full min-h-[44px] px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
        >
          <option value="">Select degree...</option>
          {DEGREE_PRESETS.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
          <option value="__other__">Other</option>
        </select>
        {degreeOther && (
          <input
            type="text"
            maxLength={80}
            value={value.degree}
            onChange={(e) => onChange({ ...value, degree: e.target.value })}
            placeholder="Enter your degree"
            className="w-full min-h-[42px] px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
          />
        )}
      </div>

      {/* Specialisation */}
      <div className="space-y-1.5">
        <label className="text-xs font-medium text-slate-700 block">
          {specialisationLabel}
        </label>
        <select
          value={selectedSpec}
          onChange={(e) => {
            const v = e.target.value;
            if (v === '__other__') {
              setSpecOther(true);
              onChange({
                ...value,
                specialisation: SPEC_PRESETS.includes(value.specialisation)
                  ? ''
                  : value.specialisation,
              });
            } else {
              setSpecOther(false);
              onChange({ ...value, specialisation: v });
            }
          }}
          className="w-full min-h-[44px] px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
        >
          <option value="">Select specialisation...</option>
          {SPEC_PRESETS.map((sp) => (
            <option key={sp} value={sp}>
              {sp}
            </option>
          ))}
          <option value="__other__">Other</option>
        </select>
        {specOther && (
          <input
            type="text"
            maxLength={100}
            value={value.specialisation}
            onChange={(e) => onChange({ ...value, specialisation: e.target.value })}
            placeholder="Enter your specialisation"
            className="w-full min-h-[42px] px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
          />
        )}
      </div>

      {/* Year */}
      <div className="space-y-1.5">
        <label className="text-xs font-medium text-slate-700 block">{yearLabel}</label>
        <select
          value={selectedYear}
          onChange={(e) => {
            const v = e.target.value;
            if (v === '__other__') {
              setYearOther(true);
              onChange({
                ...value,
                year: YEAR_PRESETS.includes(value.year) ? '' : value.year,
              });
            } else {
              setYearOther(false);
              onChange({ ...value, year: v });
            }
          }}
          className="w-full min-h-[44px] px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
        >
          <option value="">Select year...</option>
          {YEAR_PRESETS.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
          <option value="__other__">Other</option>
        </select>
        {yearOther && (
          <input
            type="text"
            maxLength={40}
            value={value.year}
            onChange={(e) => onChange({ ...value, year: e.target.value })}
            placeholder="Enter your year"
            className="w-full min-h-[42px] px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
          />
        )}
      </div>
    </div>
  );
}
