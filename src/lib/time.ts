import type { CaseDefinition } from '../types/chronolens';

export function parseClockToMinutes(label: string): number {
  const [hour, minute] = label.split(':').map(Number);
  return hour * 60 + (minute || 0);
}

export function formatOffsetClock(startLabel: string, offsetMinute: number): string {
  const total = Math.floor((parseClockToMinutes(startLabel) + offsetMinute) * 60);
  const normalized = ((total % 86400) + 86400) % 86400;
  const hh = String(Math.floor(normalized / 3600)).padStart(2, '0');
  const mm = String(Math.floor((normalized % 3600) / 60)).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function sliceRangeLabel(caseDef: CaseDefinition, startMinute: number, endMinute: number): string {
  return `${formatOffsetClock(caseDef.timeStartLabel, startMinute)} – ${formatOffsetClock(
    caseDef.timeStartLabel,
    endMinute,
  )}`;
}

export function formatSliceDuration(startMinute: number, endMinute: number): string {
  return `${Math.round(endMinute - startMinute)} min`;
}
