import type { ChronolensBridge } from '../types/bridge';

export function getDesktopBridge(): ChronolensBridge | null {
  if (typeof window === 'undefined') return null;
  return window.chronolens ?? null;
}
