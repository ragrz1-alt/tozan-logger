import React, { useState } from 'react';
import { Award, Users, TrendingUp, Calendar, Sun, AlertTriangle, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { getWeatherCategory } from '../utils/weatherApi';
import { MonthlyAIAnalysisModal } from './MonthlyAIAnalysisModal';
import { evaluateDailyCameraVisibility, type ImageAnalysis } from '../hooks/useCameraAnalysis';
import type { LogEntry } from '../utils/logParser';

interface YearlySummaryBannerProps {
  year: string;
  entries: {
    date?: string;
    dateStr?: string;
    enter: number;
    exit: number;
  }[];
  rawEntries?: LogEntry[];
  weatherData: Record<string, any>;
  cameraAnalysis?: Record<string, ImageAnalysis[]>;
  selectedCourse?: string;
  onPrevYear?: () => void;
  onNextYear?: () => void;
  prevYearEntries?: {
    date?: string;
    dateStr?: string;
    enter: number;
    exit: number;
  }[];
  isAdmin?: boolean;
}

export const YearlySummaryBanner: React.FC<YearlySummaryBannerProps> = ({
  year,
  entries,
  rawEntries = [],
  weatherData,
  cameraAnalysis = {},
  selectedCourse = 'all',
  onPrevYear,
  onNextYear,
  prevYearEntries = [],
  isAdmin = false,
}) => {
  const [isAIModalOpen, setIsAIModalOpen] = useState(false);

  // 公式夏期 (6月〜10月・撤去日まで含む) で集計（2003年〜の長期比較基準に統一）
  const yearEntries = entries
    .filter(e => {
      const d = e.date || e.dateStr || '';
      if (!d.startsWith(year)) return false;
      const m = parseInt(d.substring(5, 7), 10);
      return m >= 6 && m <= 10;
    })
    .sort((a, b) => (a.date || a.dateStr || '').localeCompare(b.date || b.dateStr || ''));
  if (yearEntries.length === 0) return null;

  const totalEnter = yearEntries.reduce((sum, e) => sum + (e.enter || 0), 0);
  const daysCount = yearEntries.length;
  const avgEnter = daysCount > 0 ? Math.round(totalEnter / daysCount) : 0;

  const firstDateStr = yearEntries[0].date || yearEntries[0].dateStr || '';
  const lastDateStr = yearEntries[yearEntries.length - 1].date || yearEntries[yearEntries.length - 1].dateStr || '';
  const hasOctData = yearEntries.some(e => {
    const d = e.date || e.dateStr || '';
    return parseInt(d.substring(5, 7), 10) === 10;
  });

  // 補助指標：6〜9月 固定コア期（122日間・撤去日ブレ除外）
  const coreEntries = yearEntries.filter(e => {
    const d = e.date || e.dateStr || '';
    const m = parseInt(d.substring(5, 7), 10);
    return m >= 6 && m <= 9;
  });
  const coreTotalEnter = coreEntries.reduce((sum, e) => sum + (e.enter || 0), 0);
  const octTotalEnter = totalEnter - coreTotalEnter;

  const prevCoreEntries = prevYearEntries.filter(e => {
    const d = e.date || e.dateStr || '';
    const m = parseInt(d.substring(5, 7), 10);
    return m >= 6 && m <= 9;
  });
  const corePrevTotalEnter = prevCoreEntries.reduce((sum, e) => sum + (e.enter || 0), 0);
  const coreDiffEnter = coreTotalEnter - corePrevTotalEnter;
  const coreDiffPercent =
    corePrevTotalEnter > 0 ? ((coreDiffEnter / corePrevTotalEnter) * 100).toFixed(1) : null;
  const isCoreIncrease = coreDiffEnter >= 0;

  const sortedPrevEntries = [...prevYearEntries].sort((a, b) =>
    (a.date || a.dateStr || '').localeCompare(b.date || b.dateStr || '')
  );
  const prevLastDateStr =
    sortedPrevEntries.length > 0
      ? sortedPrevEntries[sortedPrevEntries.length - 1].date || sortedPrevEntries[sortedPrevEntries.length - 1].dateStr || ''
      : '';

  let peakEntry = yearEntries[0];
  for (const e of yearEntries) {
    if (e.enter > (peakEntry?.enter || 0)) {
      peakEntry = e;
    }
  }

  let sunnyDays = 0;
  let summitClearDays = 0;
  let camAnalyzedDays = 0;

  yearEntries.forEach(e => {
    const d = e.date || e.dateStr || '';
    const w = weatherData[d];
    if (w && w.weatherCode !== undefined) {
      const cat = getWeatherCategory(w.weatherCode, w.precipitation, w.sunshineDuration, d, cameraAnalysis[d]);
      if (cat === 'Sunny') {
        sunnyDays++;
      }
    }
    const camEval = evaluateDailyCameraVisibility(cameraAnalysis[d]);
    if (camEval.mountainCategory !== 'unknown') {
      camAnalyzedDays++;
      if (camEval.mountainCategory === 'clear') summitClearDays++;
    }
  });
  const sunnyRate = daysCount > 0 ? Math.round((sunnyDays / daysCount) * 100) : 0;

  const prevTotalEnter = prevYearEntries.reduce((sum, e) => sum + (e.enter || 0), 0);
  const diffEnter = totalEnter - prevTotalEnter;
  const diffPercent = prevTotalEnter > 0 ? ((diffEnter / prevTotalEnter) * 100).toFixed(1) : null;
  const isIncrease = diffEnter >= 0;

  const currentYear = new Date().getFullYear().toString();
  const isPastYear = parseInt(year, 10) < parseInt(currentYear, 10);

  const seasonMissingDates: string[] = [];
  const existingDateSet = new Set<string>();
  yearEntries.forEach(e => {
    const d = e.date || e.dateStr || '';
    if (d) existingDateSet.add(d);
  });

  if (isPastYear) {
    const startSeason = new Date(`${year}-06-01`);
    const endSeason = new Date(`${year}-09-30`);
    const curr = new Date(startSeason);
    while (curr <= endSeason) {
      const dateStr = curr.toISOString().substring(0, 10);
      if (!existingDateSet.has(dateStr)) {
        seasonMissingDates.push(dateStr);
      }
      curr.setDate(curr.getDate() + 1);
    }
  }

  let missingPeriodText = '';
  if (seasonMissingDates.length >= 3) {
    const blocks: { start: string; end: string; count: number }[] = [];
    let bStart = seasonMissingDates[0];
    let bEnd = seasonMissingDates[0];
    let count = 1;

    for (let i = 1; i < seasonMissingDates.length; i++) {
      const prevDate = new Date(bEnd);
      prevDate.setDate(prevDate.getDate() + 1);
      const expectedNext = prevDate.toISOString().substring(0, 10);
      if (seasonMissingDates[i] === expectedNext) {
        bEnd = seasonMissingDates[i];
        count++;
      } else {
        blocks.push({ start: bStart, end: bEnd, count });
        bStart = seasonMissingDates[i];
        bEnd = seasonMissingDates[i];
        count = 1;
      }
    }
    blocks.push({ start: bStart, end: bEnd, count });

    blocks.sort((a, b) => b.count - a.count);
    const mainBlock = blocks[0];
    const fmtDate = (s: string) => {
      const p = s.split('-');
      return `${parseInt(p[1], 10)}/${parseInt(p[2], 10)}`;
    };

    if (mainBlock.start === mainBlock.end) {
      missingPeriodText = `${fmtDate(mainBlock.start)}`;
    } else {
      missingPeriodText = `${fmtDate(mainBlock.start)} 〜 ${fmtDate(mainBlock.end)}`;
    }
    if (blocks.length > 1) {
      missingPeriodText += ` など`;
    }
  }

  const hasSeasonMissingData = isPastYear && seasonMissingDates.length >= 3;

  const courseLabelMap: Record<string, string> = {
    all: '利尻山 全体合算',
    oshidomari: '鴛泊コース',
    kutsugata: '沓形コース',
    cameras: 'ライブカメラ',
    analytics: '利用分析',
  };
  const courseName = courseLabelMap[selectedCourse] || '利尻山 全体';

  const formatNumber = (num: number) => num.toLocaleString('ja-JP');

  const formatPeakDate = (dateStr?: string) => {
    if (!dateStr) return '-';
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      return `${parseInt(parts[1], 10)}/${parseInt(parts[2], 10)}`;
    }
    return dateStr;
  };

  const buttonStyle = {
    padding: '0.4rem 0.6rem',
    borderRadius: '6px',
    border: '1px solid var(--border-color)',
    backgroundColor: 'var(--bg-primary)',
    color: 'var(--text-primary)',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    gap: '0.25rem',
    fontSize: '0.8rem',
    fontWeight: 600,
    transition: 'all 0.2s ease',
  };

  return (
    <div
      className="yearly-summary-banner"
      style={{
        margin: '0 0 1.75rem 0',
        padding: '1.5rem 1.75rem',
        borderRadius: '16px',
        background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.15) 0%, rgba(16, 185, 129, 0.03) 100%)',
        border: '1px solid rgba(16, 185, 129, 0.35)',
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.08)',
        backdropFilter: 'blur(10px)',
        position: 'relative',
        overflow: 'hidden',
        transition: 'all 0.3s ease',
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: '-40px',
          right: '-40px',
          width: '180px',
          height: '180px',
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(16, 185, 129, 0.18) 0%, transparent 70%)',
          pointerEvents: 'none',
        }}
      />

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
          marginBottom: '1.35rem',
          borderBottom: '1px solid rgba(16, 185, 129, 0.22)',
          paddingBottom: '0.9rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div
            style={{
              width: '46px',
              height: '46px',
              borderRadius: '12px',
              background: 'linear-gradient(135deg, #10b981, #3b82f6)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#ffffff',
              boxShadow: '0 4px 12px rgba(16, 185, 129, 0.3)',
            }}
          >
            <Award size={24} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              <span
                style={{
                  fontSize: '0.82rem',
                  fontWeight: 800,
                  padding: '0.2rem 0.65rem',
                  borderRadius: '999px',
                  backgroundColor: '#10b981',
                  color: '#ffffff',
                  letterSpacing: '0.04em',
                }}
              >
                YEARLY HIGHLIGHTS
              </span>
              <span
                style={{
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  color: 'var(--text-secondary)',
                }}
              >
                {courseName}
              </span>
            </div>
            <h2
              style={{
                fontSize: '1.45rem',
                fontWeight: 900,
                color: 'var(--text-primary)',
                margin: '0.25rem 0 0 0',
                letterSpacing: '-0.02em',
                lineHeight: 1.2,
              }}
            >
              {year}年 公式夏期（6〜10月）入山者数 サマリー
            </h2>
          </div>
        </div>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-end',
            gap: '0.5rem',
            position: 'relative',
            zIndex: 10,
          }}
        >
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {isAdmin && (
              <button
                style={{
                  ...buttonStyle,
                  background: 'linear-gradient(135deg, #10b981, #3b82f6)',
                  color: 'white',
                  border: 'none',
                  boxShadow: '0 2px 8px rgba(16, 185, 129, 0.4)',
                }}
                onClick={() => setIsAIModalOpen(true)}
              >
                <Sparkles size={14} /> AIシーズン総括解析
              </button>
            )}
            {onPrevYear && (
              <button style={buttonStyle} onClick={onPrevYear}>
                <ChevronLeft size={14} /> 前の年
              </button>
            )}
            {onNextYear && (
              <button style={buttonStyle} onClick={onNextYear}>
                次の年 <ChevronRight size={14} />
              </button>
            )}
          </div>
          <div
            style={{
              fontSize: '0.85rem',
              color: 'var(--text-primary)',
              fontWeight: 700,
              backgroundColor: 'var(--bg-primary)',
              padding: '0.5rem 0.95rem',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              boxShadow: '0 4px 12px rgba(0, 0, 0, 0.1)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <Calendar size={15} style={{ color: 'var(--accent-primary)' }} />
            <span>
              計測期間: {formatPeakDate(firstDateStr)}〜{formatPeakDate(lastDateStr)} (全 {daysCount} 日間)
              {hasOctData ? ' ※10月は撤去日まで' : ''}
            </span>
          </div>
        </div>
      </div>

      {hasSeasonMissingData && (
        <div
          style={{
            backgroundColor: 'rgba(245, 158, 11, 0.12)',
            border: '1px solid rgba(245, 158, 11, 0.45)',
            borderRadius: '12px',
            padding: '1rem 1.25rem',
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.85rem',
            color: 'var(--text-primary)',
          }}
        >
          <AlertTriangle size={22} style={{ color: '#f59e0b', flexShrink: 0, marginTop: '2px' }} />
          <div>
            <div style={{ fontSize: '0.92rem', fontWeight: 800, color: '#d97706', marginBottom: '0.25rem' }}>
              ⚠️ コア期間（6/1〜9/30）に一部データの欠測・空白期間があります
            </div>
            <div style={{ fontSize: '0.84rem', lineHeight: 1.5, color: 'var(--text-secondary)' }}>
              この年は <strong style={{ color: 'var(--text-primary)' }}>【欠測期間: {missingPeriodText} （コア期間計 {seasonMissingDates.length} 日間未計測）】</strong> が含まれています。
              記載の総入山者数は <strong style={{ color: '#d97706' }}>計測が稼働していた期間のみの合計数値（参考値）</strong> であり、実際の年間入山者は記載数値より多い点にご注意ください。
            </div>
          </div>
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '1rem',
          alignItems: 'stretch',
        }}
      >
        <div
          style={{
            backgroundColor: 'var(--bg-primary)',
            borderRadius: '12px',
            padding: '1.1rem 1.25rem',
            border: '1px solid var(--border-color)',
            boxShadow: '0 4px 16px rgba(0, 0, 0, 0.12)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
              公式夏期 総入山者数 (6〜10月)
            </span>
            <Users size={18} style={{ color: '#10b981' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.35rem', margin: '0.2rem 0' }}>
            <span
              style={{
                fontSize: '2.1rem',
                fontWeight: 900,
                background: 'linear-gradient(135deg, #10b981, #059669)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                lineHeight: 1.1,
              }}
            >
              {formatNumber(totalEnter)}
            </span>
            <span style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)' }}>人</span>
          </div>
          <div
            style={{
              fontSize: '0.8rem',
              marginTop: '0.45rem',
              fontWeight: 600,
              display: 'flex',
              flexWrap: 'wrap',
              gap: '0.4rem',
              alignItems: 'center',
            }}
          >
            {prevTotalEnter > 0 ? (
              <span
                style={{
                  backgroundColor: isIncrease ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                  color: isIncrease ? '#059669' : '#dc2626',
                  padding: '0.2rem 0.5rem',
                  borderRadius: '6px',
                  fontSize: '0.78rem',
                }}
              >
                前年同期間比{prevLastDateStr && prevLastDateStr.substring(5) < '10-31' ? ` (〜${formatPeakDate(prevLastDateStr)})` : ''} {isIncrease ? '+' : '▲'}
                {Math.abs(diffEnter)}人 ({isIncrease ? '+' : ''}
                {diffPercent}%)
              </span>
            ) : (
              <span style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>前年同期データなし</span>
            )}
            {hasSeasonMissingData && (
              <span
                style={{
                  color: '#d97706',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                  marginLeft: 'auto',
                  fontSize: '0.75rem',
                }}
              >
                <AlertTriangle size={12} /> 一部欠測あり
              </span>
            )}
          </div>
          {hasOctData && (
            <div
              style={{
                fontSize: '0.74rem',
                color: 'var(--text-secondary)',
                marginTop: '0.45rem',
                paddingTop: '0.4rem',
                borderTop: '1px dashed var(--border-color)',
                lineHeight: 1.45,
              }}
            >
              <div>
                うち10月分: <strong>{formatNumber(octTotalEnter)}人</strong>
              </div>
              <div>
                6〜9月固定期: <strong>{formatNumber(coreTotalEnter)}人</strong>
                {corePrevTotalEnter > 0 && coreDiffPercent !== null && (
                  <span style={{ marginLeft: '0.3rem', color: isCoreIncrease ? '#059669' : '#dc2626', fontWeight: 700 }}>
                    ({isCoreIncrease ? '+' : ''}
                    {coreDiffPercent}%)
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        <div
          style={{
            backgroundColor: 'var(--bg-primary)',
            borderRadius: '12px',
            padding: '1.1rem 1.25rem',
            border: '1px solid var(--border-color)',
            boxShadow: '0 4px 16px rgba(0, 0, 0, 0.12)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
              1日平均 入山者数
            </span>
            <TrendingUp size={18} style={{ color: '#3b82f6' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.35rem', margin: '0.2rem 0' }}>
            <span
              style={{
                fontSize: '1.9rem',
                fontWeight: 900,
                color: 'var(--text-primary)',
                lineHeight: 1.1,
              }}
            >
              {formatNumber(avgEnter)}
            </span>
            <span style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-secondary)' }}>人 / 日</span>
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.35rem' }}>
            計測日における1日あたり平均人数
          </div>
        </div>

        <div
          style={{
            backgroundColor: 'var(--bg-primary)',
            borderRadius: '12px',
            padding: '1.1rem 1.25rem',
            border: '1px solid var(--border-color)',
            boxShadow: '0 4px 16px rgba(0, 0, 0, 0.12)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
              シーズン最多 ピーク日
            </span>
            <Award size={18} style={{ color: '#f59e0b' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.45rem', margin: '0.2rem 0' }}>
            <span
              style={{
                fontSize: '1.75rem',
                fontWeight: 900,
                color: '#f59e0b',
                lineHeight: 1.1,
              }}
            >
              {formatPeakDate(peakEntry?.date || peakEntry?.dateStr)}
            </span>
            <span style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              ({formatNumber(peakEntry?.enter || 0)}人)
            </span>
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.35rem' }}>
            計測期間中で最も賑わったピークの1日
          </div>
        </div>

        <div
          style={{
            backgroundColor: 'var(--bg-primary)',
            borderRadius: '12px',
            padding: '1.1rem 1.25rem',
            border: '1px solid var(--border-color)',
            boxShadow: '0 4px 16px rgba(0, 0, 0, 0.12)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
              晴れ・良好天候の割合
            </span>
            <Sun size={18} style={{ color: '#fbbf24' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.35rem', margin: '0.2rem 0' }}>
            <span
              style={{
                fontSize: '1.9rem',
                fontWeight: 900,
                color: 'var(--text-primary)',
                lineHeight: 1.1,
              }}
            >
              {sunnyRate}
            </span>
            <span style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
              % ({sunnyDays}日 / {daysCount}日)
            </span>
          </div>
          <div style={{ fontSize: '0.78rem', color: camAnalyzedDays > 0 ? '#d97706' : 'var(--text-secondary)', fontWeight: camAnalyzedDays > 0 ? 700 : 400, marginTop: '0.35rem' }}>
            {camAnalyzedDays > 0
              ? `🏔️ うち山頂快晴(AIカメラ): ${summitClearDays}日`
              : '実況気象分析に基づく良好天候比率'}
          </div>
        </div>
      </div>

      <MonthlyAIAnalysisModal
        isOpen={isAIModalOpen}
        onClose={() => setIsAIModalOpen(false)}
        analysisData={{
          year,
          month: -3,
          courseName,
          selectedCourse,
          totalEnter,
          prevTotalEnter: prevYearEntries.length > 0 ? prevTotalEnter : null,
          diffEnter: prevYearEntries.length > 0 ? diffEnter : null,
          diffPercent,
          peakDate: peakEntry?.date || peakEntry?.dateStr,
          peakCount: peakEntry?.enter || 0,
          dailyEntries: entries,
          rawEntries,
          weatherData,
          cameraAnalysis,
        }}
      />
    </div>
  );
};
