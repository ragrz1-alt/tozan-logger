import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Info, TrendingDown, TrendingUp } from 'lucide-react';
import type { SemanticTone, YoYDelta } from './analyticsHelpers';

const TONE_MAP: Record<SemanticTone, { accent: string; softBg: string; fg: string; border: string }> = {
  primary: {
    accent: '#2563eb',
    softBg: 'rgba(37, 99, 235, 0.08)',
    fg: '#1d4ed8',
    border: 'rgba(37, 99, 235, 0.24)',
  },
  danger: {
    accent: '#dc2626',
    softBg: 'rgba(220, 38, 38, 0.08)',
    fg: '#b91c1c',
    border: 'rgba(220, 38, 38, 0.24)',
  },
  warn: {
    accent: '#d97706',
    softBg: 'rgba(217, 119, 6, 0.09)',
    fg: '#b45309',
    border: 'rgba(217, 119, 6, 0.26)',
  },
  positive: {
    accent: '#059669',
    softBg: 'rgba(5, 150, 105, 0.08)',
    fg: '#047857',
    border: 'rgba(5, 150, 105, 0.24)',
  },
  neutral: {
    accent: '#64748b',
    softBg: 'rgba(100, 116, 139, 0.1)',
    fg: '#475569',
    border: 'rgba(100, 116, 139, 0.22)',
  },
};

export const MetricPill: React.FC<{
  tone?: SemanticTone;
  children: React.ReactNode;
  title?: string;
}> = ({ tone = 'neutral', children, title }) => {
  const t = TONE_MAP[tone];
  return (
    <span
      title={title}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.28rem',
        padding: '0.22rem 0.6rem',
        borderRadius: '6px',
        fontSize: '0.78rem',
        fontWeight: 700,
        lineHeight: 1.35,
        backgroundColor: t.softBg,
        color: t.fg,
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </span>
  );
};

export const KpiCard: React.FC<{
  label: string;
  value: React.ReactNode;
  unit?: string;
  sub?: React.ReactNode;
  tone?: SemanticTone;
  yoy?: YoYDelta | null;
}> = ({ label, value, unit, sub, tone = 'primary', yoy }) => {
  const t = TONE_MAP[tone];

  let yoyTone: SemanticTone = 'neutral';
  if (yoy && yoy.diff !== 0) {
    const isUp = yoy.diff > 0;
    if (yoy.invertColor) {
      yoyTone = isUp ? 'danger' : 'positive';
    } else {
      yoyTone = isUp ? 'positive' : 'warn';
    }
  }

  return (
    <div
      style={{
        backgroundColor: 'var(--bg-primary)',
        border: '1px solid var(--border-color)',
        borderLeft: `4px solid ${t.accent}`,
        borderRadius: '12px',
        padding: '1.1rem 1.25rem',
        minHeight: '116px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: '0.45rem',
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
          minHeight: '24px',
        }}
      >
        <span style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-secondary)' }}>{label}</span>
        {yoy && (
          <MetricPill
            tone={yoyTone}
            title={`前年同期: ${yoy.prevValue.toLocaleString()}${yoy.unit || ''} (${yoy.diff >= 0 ? '+' : ''}${yoy.diff.toLocaleString()}${yoy.unit || ''})`}
          >
            {yoy.diff >= 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
            <span>
              {yoy.pct !== null ? `${yoy.pct >= 0 ? '+' : ''}${yoy.pct}%` : `${yoy.diff >= 0 ? '+' : ''}${yoy.diff}`}
            </span>
          </MetricPill>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.32rem', lineHeight: 1.15 }}>
        <span
          style={{
            fontSize: '1.85rem',
            fontWeight: 900,
            letterSpacing: '-0.02em',
            color: tone === 'danger' ? t.fg : 'var(--text-primary)',
          }}
        >
          {value}
        </span>
        {unit && <span style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--text-secondary)' }}>{unit}</span>}
      </div>

      {sub && (
        <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          {sub}
        </div>
      )}
    </div>
  );
};

export const InsightStrip: React.FC<{
  title?: string;
  items: React.ReactNode[];
  tone?: SemanticTone;
}> = ({ title = 'サマリー', items, tone = 'primary' }) => {
  const t = TONE_MAP[tone];
  if (items.length === 0) return null;
  return (
    <div
      style={{
        padding: '0.95rem 1.2rem',
        borderRadius: '12px',
        backgroundColor: t.softBg,
        border: `1px solid ${t.border}`,
        display: 'flex',
        flexDirection: 'column',
        gap: '0.45rem',
      }}
    >
      <div style={{ fontSize: '0.82rem', fontWeight: 800, color: t.fg, letterSpacing: '0.02em' }}>{title}</div>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '0.35rem',
          fontSize: '0.9rem',
          color: 'var(--text-primary)',
          lineHeight: 1.65,
        }}
      >
        {items.map((item, idx) => (
          <div key={idx} style={{ display: 'flex', gap: '0.5rem', alignItems: 'baseline' }}>
            <span style={{ color: t.accent, fontWeight: 900 }}>•</span>
            <span>{item}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const SectionCard: React.FC<{
  title: React.ReactNode;
  subtitle?: string;
  rightSlot?: React.ReactNode;
  helpContent?: React.ReactNode;
  helpLabel?: string;
  noPaddingBody?: boolean;
  children: React.ReactNode;
}> = ({ title, subtitle, rightSlot, helpContent, helpLabel = '算出基準', noPaddingBody = false, children }) => {
  const [showHelp, setShowHelp] = useState(false);

  return (
    <div
      style={{
        backgroundColor: 'var(--bg-primary)',
        border: '1px solid var(--border-color)',
        borderRadius: '12px',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          padding: '1rem 1.3rem',
          borderBottom: '1px solid var(--border-color)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div>
          <div
            style={{
              fontSize: '1.02rem',
              fontWeight: 800,
              color: 'var(--text-primary)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.48rem',
              lineHeight: 1.35,
            }}
          >
            {title}
          </div>
          {subtitle && (
            <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: '0.28rem', lineHeight: 1.5 }}>
              {subtitle}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          {rightSlot}
          {helpContent && (
            <button
              type="button"
              onClick={() => setShowHelp(v => !v)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
                padding: '0.35rem 0.7rem',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                backgroundColor: showHelp ? 'rgba(37, 99, 235, 0.08)' : 'var(--bg-secondary)',
                color: showHelp ? '#1d4ed8' : 'var(--text-secondary)',
                fontSize: '0.8rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Info size={14} />
              <span>{helpLabel}</span>
            </button>
          )}
        </div>
      </div>

      {showHelp && helpContent && (
        <div
          style={{
            padding: '0.9rem 1.3rem',
            backgroundColor: 'var(--bg-secondary)',
            borderBottom: '1px solid var(--border-color)',
            fontSize: '0.84rem',
            lineHeight: 1.65,
            color: 'var(--text-secondary)',
          }}
        >
          {helpContent}
        </div>
      )}

      <div style={noPaddingBody ? undefined : { padding: '1.25rem 1.3rem' }}>{children}</div>
    </div>
  );
};

export const ExpandToggleBar: React.FC<{
  expanded: boolean;
  totalCount: number;
  previewCount: number;
  onToggle: () => void;
}> = ({ expanded, totalCount, previewCount, onToggle }) => {
  if (totalCount <= previewCount) return null;
  return (
    <div
      style={{
        padding: '0.7rem 1rem',
        borderTop: '1px solid var(--border-color)',
        backgroundColor: 'var(--bg-secondary)',
        textAlign: 'center',
      }}
    >
      <button
        type="button"
        onClick={onToggle}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.35rem',
          border: 'none',
          background: 'transparent',
          color: '#2563eb',
          fontSize: '0.86rem',
          fontWeight: 700,
          cursor: 'pointer',
          padding: '0.2rem 0.75rem',
        }}
      >
        {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        <span>{expanded ? `上位${previewCount}件のみ表示` : `全${totalCount}件を表示`}</span>
      </button>
    </div>
  );
};
