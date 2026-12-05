export type SemanticTone = 'primary' | 'danger' | 'warn' | 'positive' | 'neutral';

export interface YoYDelta {
  diff: number;
  pct: number | null;
  prevValue: number;
  /** true のとき「増加＝悪化（赤）」、false のとき「増加＝改善/増（緑）」 */
  invertColor?: boolean;
  unit?: string;
}

export function calcYoY(
  current: number,
  prev: number | null | undefined,
  invertColor = false,
  unit = ''
): YoYDelta | null {
  if (prev === null || prev === undefined || prev <= 0) return null;
  const diff = current - prev;
  const pct = Math.round((diff / prev) * 1000) / 10;
  return { diff, pct, prevValue: prev, invertColor, unit };
}

export const TABLE_STYLES = {
  table: {
    width: '100%',
    borderCollapse: 'collapse' as const,
    fontSize: '0.83rem',
    textAlign: 'left' as const,
  },
  theadRow: {
    backgroundColor: 'var(--bg-secondary)',
    borderBottom: '1px solid var(--border-color)',
    color: 'var(--text-secondary)',
    fontSize: '0.75rem',
  },
  th: {
    padding: '0.55rem 0.85rem',
    fontWeight: 700,
    whiteSpace: 'nowrap' as const,
  },
  td: {
    padding: '0.58rem 0.85rem',
    borderBottom: '1px solid var(--border-color)',
  },
};
