import React, { useState } from 'react';
import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  ReferenceArea,
  ReferenceLine,
} from 'recharts';
import { format, parseISO } from 'date-fns';
import { ja } from 'date-fns/locale';
import { Clock, Mountain } from 'lucide-react';
import type { PeriodFactSheet } from '../../utils/aiAnalytics';
import { getWeatherDescription, type WeatherData } from '../../utils/weatherApi';
import { evaluateDailyCameraVisibility, type ImageAnalysis } from '../../hooks/useCameraAnalysis';
import {
  KpiCard,
  InsightStrip,
  SectionCard,
  MetricPill,
  ExpandToggleBar,
} from './AnalyticsPrimitives';
import { calcYoY, TABLE_STYLES } from './analyticsHelpers';

interface SunlightZone {
  sunriseX: string;
  sunsetX: string;
  sunriseText: string;
  sunsetText: string;
  desc: string;
}

interface AnalyticsOverviewTabProps {
  factSheet: PeriodFactSheet;
  prevFactSheet: PeriodFactSheet | null;
  topDays: Array<{ date: string; enter: number; exit: number; total: number }>;
  weatherData: Record<string, WeatherData>;
  cameraAnalysis: Record<string, ImageAnalysis[]>;
  sunZone: SunlightZone;
  isAllYears: boolean;
  onSelectDate?: (dateStr: string) => void;
}

export const AnalyticsOverviewTab: React.FC<AnalyticsOverviewTabProps> = ({
  factSheet,
  prevFactSheet,
  topDays,
  weatherData,
  cameraAnalysis,
  sunZone,
  isAllYears,
  onSelectDate,
}) => {
  const [showAllTopDays, setShowAllTopDays] = useState(false);

  const yoyTotal = calcYoY(factSheet.totalEnter, prevFactSheet?.totalEnter, false, '人');
  const yoyAvg = calcYoY(factSheet.avgEnter, prevFactSheet?.avgEnter, false, '人/日');
  const yoySpike = calcYoY(factSheet.spikeDaysCount, prevFactSheet?.spikeDaysCount, true, '日');

  const oshidomariShare =
    factSheet.totalEnter > 0 ? Math.round((factSheet.oshidomariEnter / factSheet.totalEnter) * 100) : 0;

  const topPeak = topDays[0];
  const insights: React.ReactNode[] = [];
  if (factSheet.totalEnter > 0) {
    insights.push(
      <span>
        稼働 <strong>{factSheet.activeDaysCount}日間</strong> の総入山は{' '}
        <strong>{factSheet.totalEnter.toLocaleString()}人</strong>（1日平均 <strong>{factSheet.avgEnter}人</strong>
        {yoyTotal && yoyTotal.pct !== null
          ? `、前年同期比 ${yoyTotal.pct >= 0 ? '+' : ''}${yoyTotal.pct}%`
          : ''}
        ）。休日は平日の{' '}
        <strong>
          {factSheet.weekdayAvgEnter > 0 ? (factSheet.holidayAvgEnter / factSheet.weekdayAvgEnter).toFixed(1) : '-'}倍
        </strong>{' '}
        の集中度です。
      </span>
    );
    if (topPeak) {
      insights.push(
        <span>
          最大ピークは <strong>{format(parseISO(topPeak.date), 'yyyy/M/d(E)', { locale: ja })}</strong>（
          <strong>{topPeak.enter}人</strong>）。200人超えスパイクは <strong>{factSheet.spikeDaysCount}日</strong>、上位5日間で全体の{' '}
          <strong>{factSheet.top5ConcentrationRatio}%</strong> を占めています。
        </span>
      );
    }
    if (factSheet.peakAvgOccupancy > 0) {
      insights.push(
        <span>
          平均行動は <strong>{factSheet.avgEnterTimeStr} 入山 → {factSheet.avgExitTimeStr} 下山</strong>（
          {factSheet.avgDurationStr}）。山内同時滞留は <strong>{factSheet.peakOccupancyHour}頃</strong> に最大（1日平均 約
          <strong>{Math.round(factSheet.peakAvgOccupancy)}人</strong>）となります。
        </span>
      );
    }
  }

  const visibleTopDays = showAllTopDays ? topDays : topDays.slice(0, 5);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
      <InsightStrip title="今期サマリー（自動抽出）" items={insights} tone="primary" />

      {/* 4連KPI（モノトーン＋左端アクセントライン＋前年比YoY） */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '0.85rem',
        }}
      >
        <KpiCard
          label="総入山者数"
          value={factSheet.totalEnter.toLocaleString()}
          unit="人"
          tone="primary"
          yoy={yoyTotal}
          sub={
            <>
              稼働 <strong>{factSheet.activeDaysCount}日</strong>（観測全{factSheet.daysCount}日） ／ 鴛泊シェア{' '}
              <strong>{oshidomariShare}%</strong>
            </>
          }
        />

        <KpiCard
          label="1稼働日平均（休日 / 平日）"
          value={factSheet.avgEnter}
          unit="人/日"
          tone="primary"
          yoy={yoyAvg}
          sub={
            <>
              休日・お盆 <strong>{factSheet.holidayAvgEnter}人</strong> ／ 平日{' '}
              <strong>{factSheet.weekdayAvgEnter}人</strong>
            </>
          }
        />

        <KpiCard
          label="200人超スパイク / 集中率"
          value={factSheet.spikeDaysCount}
          unit="日"
          tone={factSheet.spikeDaysCount >= 5 ? 'danger' : factSheet.spikeDaysCount > 0 ? 'warn' : 'neutral'}
          yoy={yoySpike}
          sub={
            <>
              180人超: <strong>{factSheet.crowdedDaysCount}日</strong> ／ 上位5日集中率{' '}
              <strong>{factSheet.top5ConcentrationRatio}%</strong>
            </>
          }
        />

        <KpiCard
          label="平均山中滞在 / 滞留ピーク"
          value={factSheet.avgDurationMinutes > 0 ? factSheet.avgDurationStr : '--'}
          tone="positive"
          sub={
            <>
              入山 <strong>{factSheet.avgEnterTimeStr}</strong> → 下山 <strong>{factSheet.avgExitTimeStr}</strong> ／
              滞留ピーク <strong>{factSheet.peakOccupancyHour}</strong>
            </>
          }
        />
      </div>

      {/* 時間帯別 入山・下山 ＋ 山内同時滞留カーブ */}
      <SectionCard
        title={
          <>
            <Clock size={16} color="#2563eb" />
            <span>時間帯別 入山・下山フロー ＆ 山内同時滞留カーブ（1日平均）</span>
          </>
        }
        subtitle={sunZone.desc}
        helpLabel="指標の意味"
        helpContent={
          <div>
            ・<strong>入山 / 下山（棒）</strong>：1稼働日あたりの平均入山・下山人数（左軸）。
            <br />・<strong>山内同時滞留（折れ線）</strong>：03:00起算の「累積IN − 累積OUT」による推定山内滞留人数（右軸）。トイレ・山頂混雑のピーク時間帯を把握できます。
            <br />・平均入山時刻（03:00〜16:00対象）・平均下山時刻（08:00〜22:00対象）は有効サンプル数で厳密に算出しています。
          </div>
        }
      >
        <div style={{ height: '290px', width: '100%' }}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={factSheet.hourlyFlow} margin={{ top: 22, right: 16, left: -8, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" vertical={false} />
              <XAxis dataKey="hourLabel" stroke="var(--text-secondary)" tick={{ fontSize: 11, fontWeight: 600 }} />
              <YAxis yAxisId="left" stroke="var(--text-secondary)" tick={{ fontSize: 11 }} unit="人" />
              <YAxis
                yAxisId="right"
                orientation="right"
                stroke="#0f766e"
                tick={{ fontSize: 11 }}
                unit="人"
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'var(--bg-secondary)',
                  border: '1px solid var(--border-color)',
                  borderRadius: '8px',
                  fontSize: '0.8rem',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '0.78rem' }} />
              <ReferenceArea yAxisId="left" x1="00:00" x2={sunZone.sunriseX} fill="rgba(100, 116, 139, 0.1)" strokeOpacity={0} />
              <ReferenceArea yAxisId="left" x1={sunZone.sunsetX} x2="23:00" fill="rgba(220, 38, 38, 0.08)" strokeOpacity={0} />
              <ReferenceLine
                yAxisId="left"
                x={sunZone.sunriseX}
                stroke="#d97706"
                strokeDasharray="4 4"
                label={{ value: `日出 ${sunZone.sunriseText}`, position: 'top', fill: '#b45309', fontSize: 11, fontWeight: 700 }}
              />
              <ReferenceLine
                yAxisId="left"
                x={sunZone.sunsetX}
                stroke="#dc2626"
                strokeDasharray="4 4"
                label={{ value: `日没 ${sunZone.sunsetText}`, position: 'top', fill: '#b91c1c', fontSize: 11, fontWeight: 700 }}
              />
              <Bar yAxisId="left" dataKey="avgDailyEnter" fill="#2563eb" radius={[3, 3, 0, 0]} name="平均入山 (IN/日)" />
              <Bar yAxisId="left" dataKey="avgDailyExit" fill="#94a3b8" radius={[3, 3, 0, 0]} name="平均下山 (OUT/日)" />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="avgOccupancy"
                stroke="#059669"
                strokeWidth={2.4}
                dot={false}
                name="推定山内同時滞留 (人)"
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </SectionCard>

      {/* 利用集中日 TOP5（展開でTOP10） */}
      <SectionCard
        title={
          <>
            <Mountain size={16} color="#2563eb" />
            <span>利用集中日（混雑・踏圧ピーク）TOP {showAllTopDays ? topDays.length : Math.min(5, topDays.length)}</span>
          </>
        }
        subtitle="行をクリックすると当日の24時間詳細へ移動します"
        rightSlot={
          factSheet.oshidomariEnter > 0 || factSheet.kutsugataEnter > 0 ? (
            <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', fontWeight: 700 }}>
              鴛泊 {factSheet.oshidomariEnter.toLocaleString()}人 ／ 沓形 {factSheet.kutsugataEnter.toLocaleString()}人
            </span>
          ) : null
        }
        noPaddingBody
      >
        <div style={{ overflowX: 'auto' }}>
          <table style={TABLE_STYLES.table}>
            <thead>
              <tr style={TABLE_STYLES.theadRow}>
                <th style={TABLE_STYLES.th}>順位</th>
                <th style={TABLE_STYLES.th}>日付</th>
                <th style={TABLE_STYLES.th}>入山 (IN)</th>
                <th style={TABLE_STYLES.th}>下山 (OUT)</th>
                <th style={TABLE_STYLES.th}>麓の天候</th>
                <th style={TABLE_STYLES.th}>山頂視界</th>
                <th style={TABLE_STYLES.th}>気温 / 降水 / 風速</th>
              </tr>
            </thead>
            <tbody>
              {visibleTopDays.map((d, idx) => {
                const w = weatherData[d.date];
                const wDesc = w ? getWeatherDescription(w.weatherCode, w.precipitation, w.sunshineDuration, d.date) : null;
                const camEval = evaluateDailyCameraVisibility(cameraAnalysis[d.date]);
                return (
                  <tr
                    key={d.date}
                    onClick={() => onSelectDate?.(d.date)}
                    style={{ cursor: onSelectDate ? 'pointer' : 'default' }}
                  >
                    <td style={{ ...TABLE_STYLES.td, fontWeight: 800, color: idx < 3 ? '#d97706' : 'var(--text-secondary)' }}>
                      #{idx + 1}
                    </td>
                    <td style={{ ...TABLE_STYLES.td, fontWeight: 700, whiteSpace: 'nowrap' }}>
                      {format(parseISO(d.date), isAllYears ? 'yyyy/M/d (E)' : 'M/d (E)', { locale: ja })}
                    </td>
                    <td style={{ ...TABLE_STYLES.td, fontWeight: 800 }}>
                      <span style={{ color: d.enter >= 200 ? '#dc2626' : '#2563eb' }}>{d.enter}人</span>
                      {d.enter >= 200 && (
                        <span style={{ marginLeft: '0.4rem' }}>
                          <MetricPill tone="danger">200+</MetricPill>
                        </span>
                      )}
                    </td>
                    <td style={{ ...TABLE_STYLES.td, color: 'var(--text-secondary)' }}>{d.exit}人</td>
                    <td style={TABLE_STYLES.td}>{wDesc ? `${wDesc.emoji} ${wDesc.text}` : '-'}</td>
                    <td style={TABLE_STYLES.td}>
                      {camEval.mountainCategory === 'clear' && <MetricPill tone="positive">山頂快晴</MetricPill>}
                      {camEval.mountainCategory === 'cloudy' && <MetricPill tone="neutral">山頂雲隠れ</MetricPill>}
                      {camEval.mountainCategory === 'foggy' && <MetricPill tone="neutral">終日ガス</MetricPill>}
                      {camEval.mountainCategory === 'unknown' && <span style={{ color: 'var(--text-secondary)' }}>-</span>}
                    </td>
                    <td style={{ ...TABLE_STYLES.td, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                      {w ? `${w.tempMax}℃ / ${w.precipitation}mm / ${w.windSpeedMax}m/s` : '-'}
                    </td>
                  </tr>
                );
              })}
              {visibleTopDays.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                    選択された期間に入山カウンター記録はありません（気象・山頂視界タブをご利用ください）。
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <ExpandToggleBar
          expanded={showAllTopDays}
          totalCount={topDays.length}
          previewCount={5}
          onToggle={() => setShowAllTopDays(v => !v)}
        />
      </SectionCard>
    </div>
  );
};
