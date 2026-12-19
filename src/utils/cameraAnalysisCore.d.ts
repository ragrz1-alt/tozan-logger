import type { ImageAnalysis, SeasonMode } from '../hooks/useCameraAnalysis';

export const CURRENT_PROMPT_VERSION: number;
export function isWinterReferenceDate(dateStr?: string): boolean;
export function selectReferenceImagePath(
  loc?: { referenceImage?: string; winterReferenceImage?: string } | null,
  dateStr?: string
): string | null;
export function getSeasonModeForDate(dateStr?: string): SeasonMode;
export function getTargetHoursForDate(dateStr?: string): string[];
export function normalizeImageAnalysis(raw: ImageAnalysis): ImageAnalysis;
