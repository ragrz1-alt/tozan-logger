import React, { useMemo } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { Compass, Sun } from 'lucide-react';
import type { PeriodFactSheet } from '../../utils/aiAnalytics';
import {
  KpiCard,
  InsightStrip,
  SectionCard,
  MetricPill,
} from './AnalyticsPrimitives';
import { TABLE_STYLES } from './analyticsHelpers';

interface AnalyticsWeatherTabProps {
  factSheet: PeriodFactSheet;
  periodDisplayBadge: string;
}

/** 快晴率(0..100)に応じたヒートマップ背景色・文字色 */
function heatCellStyle(rate: number, hasData: boolean): React.CSSProperties {
  if (!hasData) {
    return { backgroundColor: 'transparent', color: 'var(--text-secondary)' };
  }
  if (rate >= 55) {
    return { backgroundColor: 'rgba(5, 150, 105, 0.24)', color: '#065f46', fontWeight: 800 };
  }
  if (rate >= 35) {
    return { backgroundColor: 'rgba(5, 150, 105, 0.13)', color: '#047857', fontWeight: 700 };
  }
  if (rate >= 20) {
    return { backgroundColor: 'rgba(37, 99, 235, 0.08)', color: '#1e40af', fontWeight: 700 };
  }
  return { backgroundColor: 'rgba(100, 116, 139, 0.08)', color: 'var(--text-secondary)', fontWeight: 600 };
}

export const AnalyticsWeatherTab: React.FC<AnalyticsWeatherTabProps> = ({
  factSheet,
  periodDisplayBadge,
}) => {
  const hasExtendedCamStats = useMemo(
    () => factSheet.windDirectionCameraStats.some(w => w.himenumaSamples > 0 || w.otadomariSamples > 0),
    [factSheet.windDirectionCameraStats]
  );

  const insights: React.ReactNode[] = [];
  if (factSheet.daysCount > 0) {
    insights.push(
      <span>
        {periodDisplayBadge}の島の晴天率は <strong>{factSheet.baseSunnyRate}%</strong>（{factSheet.baseSunnyDays}/{factSheet.daysCount}日）。
        {factSheet.camAnalyzedDays > 0
          ? `AIカメラ解析 ${factSheet.camAnalyzedDays}日のうち山頂快晴は ${factSheet.summitClearDays}日です。`
          : 'この期間のカメラAI解析データはまだ蓄積されていません。'}
      </span>
    );
    if (factSheet.camAnalyzedDays > 0) {
      const diff = factSheet.morningSummitClearRate - factSheet.afternoonSummitClearRate;
      insights.push(
        <span>
          山頂快晴率は <strong>午前(05〜09時) {factSheet.morningSummitClearRate}%</strong> に対し{' '}
          <strong>午後(13〜15時) {factSheet.afternoonSummitClearRate}%</strong>
          {diff >= 3 ? `（午前の方が +${diff}pt 抜けやすい）` : ''}。麓晴れ×山頂ガスギャップは{' '}
          <strong>{factSheet.sunnyBaseButFoggySummitDays}日</strong>、午後ガス急変は{' '}
          <strong>{factSheet.morningClearAfternoonBadDays.length}日</strong>でした。
        </span>
      );
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.45rem' }}>
      <InsightStrip title="気象・山頂視界サマリー" items={insights} tone="primary" />

      {/* 4連KPI */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: '1rem',
        }}
      >
        <KpiCard
          label="島の晴天率"
          value={`${factSheet.baseSunnyRate}%`}
          tone="positive"
          sub={
            <>
              晴天 <strong>{factSheet.baseSunnyDays}日</strong> ／ 全{factSheet.daysCount}日（アメダス×カメラ統合）
            </>
          }
        />

        <KpiCard
          label="AIカメラ 山頂快晴"
          value={factSheet.summitClearDays}
          unit="日"
          tone="primary"
          sub={`雲隠れ ${factSheet.summitCloudyDays}日 ／ 終日ガス ${factSheet.summitFoggyDays}日（解析${factSheet.camAnalyzedDays}日）`}
        />

        <KpiCard
          label="午前 → 午後 山頂快晴率"
          value={`${factSheet.morningSummitClearRate}%`}
          unit={`→ ${factSheet.afternoonSummitClearRate}%`}
          tone={factSheet.morningSummitClearRate >= factSheet.afternoonSummitClearRate ? 'positive' : 'neutral'}
          sub="05〜09時平均 vs 13〜15時平均"
        />

        <KpiCard
          label="麓晴れ×山頂ガス日数"
          value={factSheet.sunnyBaseButFoggySummitDays}
          unit="日"
          tone={factSheet.sunnyBaseButFoggySummitDays > 0 ? 'warn' : 'neutral'}
          sub={`朝快晴→午後ガス急変：${factSheet.morningClearAfternoonBadDays.length}日`}
        />
      </div>

      {/* 時間帯別「山頂視界ゴールデンタイム」折れ線グラフ */}
      <SectionCard
        title={
          <>
            <Sun size={16} color="#d97706" />
            <span>時間帯別「山頂視界ゴールデンタイム」推移（AIカメラ実測）</span>
          </>
        }
        subtitle="朝から午後にかけて対流雲や季節風で視界が低下するカーブを折れ線で可視化"
        rightSlot={
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
            <MetricPill tone="positive">午前快晴 {factSheet.morningSummitClearRate}%</MetricPill>
            <MetricPill tone="neutral">午後快晴 {factSheet.afternoonSummitClearRate}%</MetricPill>
          </div>
        }
      >
        {factSheet.camAnalyzedDays > 0 ? (
          <div style={{ height: '285px', width: '100%' }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={factSheet.hourlyCameraGoldenTime} margin={{ top: 10, right: 20, left: -4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" vertical={false} />
                <XAxis dataKey="hourSlot" stroke="var(--text-secondary)" tick={{ fontSize: 12, fontWeight: 700 }} />
                <YAxis stroke="var(--text-secondary)" unit="%" domain={[0, 100]} tick={{ fontSize: 12 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-secondary)',
                    border: '1px solid var(--border-color)',
                    borderRadius: '8px',
                    fontSize: '0.88rem',
                  }}
                  formatter={(val: unknown, name: unknown) => [`${val}%`, String(name)]}
                />
                <Legend wrapperStyle={{ fontSize: '0.86rem', paddingTop: '6px' }} />
                <Line
                  type="monotone"
                  dataKey="summitClearRate"
                  stroke="#d97706"
                  strokeWidth={2.6}
                  dot={{ r: 4 }}
                  name="山頂快晴率 (1700m)"
                />
                <Line
                  type="monotone"
                  dataKey="midMountainOrAboveRate"
                  stroke="#059669"
                  strokeWidth={2.2}
                  dot={{ r: 3.5 }}
                  name="中腹1000m+視界率"
                />
                <Line
                  type="monotone"
                  dataKey="foggyRate"
                  stroke="#64748b"
                  strokeWidth={2}
                  strokeDasharray="5 3"
                  dot={{ r: 3 }}
                  name="ガス不可視率"
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div style={{ padding: '1.25rem', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.84rem' }}>
            この期間のカメラAI解析データがまだありません。「山頂視界・雲量AI」タブで解析すると自動描画されます。
          </div>
        )}
      </SectionCard>

      {/* 全方位カメラ×アメダス風向別 視界ヒートマップ */}
      <SectionCard
        title={
          <>
            <Compass size={16} color="#2563eb" />
            <span>アメダス風向 × 全方位カメラ 山頂視界ヒートマップ</span>
          </>
        }
        subtitle="色が濃い方角ほど山頂が抜けやすい（風上側は雲がかかり、風下側が晴れる非対称性を実測）"
        helpLabel="読み方"
        helpContent={
          <div>
            ・セルの背景濃度は山頂快晴率に連動しています（濃い緑：55%以上 ／ 淡緑：35〜54% ／ 淡青：20〜34% ／ グレー：20%未満）。
            <br />・アメダス風向データが欠測・静穏の日は集計から除外し、実測風向のみで算出しています。
          </div>
        }
      >
        {factSheet.camAnalyzedDays > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* ヒートマップテーブル */}
            <div style={{ overflowX: 'auto' }}>
              <table style={TABLE_STYLES.table}>
                <thead>
                  <tr style={TABLE_STYLES.theadRow}>
                    <th style={TABLE_STYLES.th}>主風向グループ (実測)</th>
                    <th style={TABLE_STYLES.th}>日数</th>
                    <th style={TABLE_STYLES.th}>北：鴛泊</th>
                    {hasExtendedCamStats && <th style={TABLE_STYLES.th}>北東：姫沼</th>}
                    <th style={TABLE_STYLES.th}>西：沓形</th>
                    {hasExtendedCamStats && <th style={TABLE_STYLES.th}>南東：オタドマリ</th>}
                    <th style={TABLE_STYLES.th}>南：仙法志</th>
                    <th style={TABLE_STYLES.th}>最も視界が良い方角</th>
                  </tr>
                </thead>
                <tbody>
                  {factSheet.windDirectionCameraStats.map(wg => {
                    const has = wg.daysCount > 0;
                    return (
                      <tr key={wg.windGroupKey}>
                        <td style={{ ...TABLE_STYLES.td, fontWeight: 700, whiteSpace: 'nowrap' }}>{wg.windGroupLabel}</td>
                        <td style={{ ...TABLE_STYLES.td, fontWeight: 700 }}>{wg.daysCount}日</td>
                        <td style={{ ...TABLE_STYLES.td, ...heatCellStyle(wg.oshidomariClearRate, has) }}>
                          {has ? `${wg.oshidomariClearRate}%` : '-'}
                          {has && <span style={{ fontSize: '0.7rem', opacity: 0.78, marginLeft: '4px' }}>(雲{wg.oshidomariAvgCloud})</span>}
                        </td>
                        {hasExtendedCamStats && (
                          <td style={{ ...TABLE_STYLES.td, ...heatCellStyle(wg.himenumaClearRate, wg.himenumaSamples > 0) }}>
                            {wg.himenumaSamples > 0 ? `${wg.himenumaClearRate}%` : '-'}
                            {wg.himenumaSamples > 0 && <span style={{ fontSize: '0.7rem', opacity: 0.78, marginLeft: '4px' }}>(雲{wg.himenumaAvgCloud})</span>}
                          </td>
                        )}
                        <td style={{ ...TABLE_STYLES.td, ...heatCellStyle(wg.kutsugataClearRate, has) }}>
                          {has ? `${wg.kutsugataClearRate}%` : '-'}
                          {has && <span style={{ fontSize: '0.7rem', opacity: 0.78, marginLeft: '4px' }}>(雲{wg.kutsugataAvgCloud})</span>}
                        </td>
                        {hasExtendedCamStats && (
                          <td style={{ ...TABLE_STYLES.td, ...heatCellStyle(wg.otadomariClearRate, wg.otadomariSamples > 0) }}>
                            {wg.otadomariSamples > 0 ? `${wg.otadomariClearRate}%` : '-'}
                            {wg.otadomariSamples > 0 && <span style={{ fontSize: '0.7rem', opacity: 0.78, marginLeft: '4px' }}>(雲{wg.otadomariAvgCloud})</span>}
                          </td>
                        )}
                        <td style={{ ...TABLE_STYLES.td, ...heatCellStyle(wg.senposhiClearRate, has) }}>
                          {has ? `${wg.senposhiClearRate}%` : '-'}
                          {has && <span style={{ fontSize: '0.7rem', opacity: 0.78, marginLeft: '4px' }}>(雲{wg.senposhiAvgCloud})</span>}
                        </td>
                        <td style={TABLE_STYLES.td}>
                          {has ? (
                            <MetricPill tone="positive">{wg.bestDirectionLabel.replace(/^🏆\s*/, '')}</MetricPill>
                          ) : (
                            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>データなし</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* 地点別通期コンパクトバー */}
            <div>
              <div style={{ fontSize: '0.84rem', fontWeight: 800, color: 'var(--text-secondary)', marginBottom: '0.6rem' }}>
                各地点カメラ 通期山頂快晴率 ＆ 平均視界上限高度
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '0.75rem' }}>
                {factSheet.cameraDirectionTotals.map(cd => (
                  <div
                    key={cd.camId}
                    style={{
                      padding: '0.8rem 0.95rem',
                      borderRadius: '10px',
                      backgroundColor: 'var(--bg-secondary)',
                      border: '1px solid var(--border-color)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.4rem',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: '0.88rem' }}>
                      <strong style={{ color: 'var(--text-primary)' }}>{cd.camLabel}</strong>
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{cd.sampleCount}枚</span>
                    </div>
                    <div style={{ height: '8px', backgroundColor: 'var(--bg-primary)', borderRadius: '4px', overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${Math.min(100, cd.summitClearRate)}%`,
                          height: '100%',
                          backgroundColor: cd.summitClearRate >= 45 ? '#059669' : '#2563eb',
                          borderRadius: '4px',
                        }}
                      />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      <span>
                        山頂快晴 <strong style={{ color: 'var(--text-primary)' }}>{cd.summitClearRate}%</strong>
                      </span>
                      <span>
                        1000m+ <strong>{cd.midMountainOrAboveRate}%</strong> ／ 上限 <strong>{cd.avgVisibleElevationM}m</strong>
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div style={{ padding: '1.25rem', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.84rem' }}>
            カメラAI解析データが蓄積されると、風向別のカメラ視界ヒートマップが表示されます。
          </div>
        )}
      </SectionCard>
    </div>
  );
};
