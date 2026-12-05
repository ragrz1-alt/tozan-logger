import React, { useMemo, useState } from 'react';
import {
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  ZAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  ReferenceArea,
  Cell,
  LabelList,
} from 'recharts';
import { CalendarDays, ChevronDown, ChevronUp, Sparkles, Target } from 'lucide-react';
import type { PeriodFactSheet, WeeklyEfficiencyStat } from '../../utils/aiAnalytics';
import type { LogEntry } from '../../utils/logParser';
import type { WeatherData } from '../../utils/weatherApi';
import { CrowdForecastPanel } from '../CrowdForecastPanel';
import {
  KpiCard,
  InsightStrip,
  SectionCard,
  MetricPill,
  ExpandToggleBar,
} from './AnalyticsPrimitives';
import { calcYoY, TABLE_STYLES } from './analyticsHelpers';

export type DemandSubMode = 'forecast' | 'opportunity';

interface AnalyticsDemandTabProps {
  mode: DemandSubMode;
  onModeChange: (mode: DemandSubMode) => void;
  factSheet: PeriodFactSheet;
  prevFactSheet: PeriodFactSheet | null;
  entries: LogEntry[];
  weatherData: Record<string, WeatherData>;
  availableYears?: string[];
  onSelectDate?: (dateStr: string) => void;
}

interface ScatterPoint {
  weekLabel: string;
  goodWeatherRate: number;
  avgEnterOnGoodWeather: number;
  totalEnter: number;
  goodWeatherDays: number;
  daysCount: number;
  summitClearDays: number;
  sunsetApprox: string;
  category: 'target' | 'peak' | 'autumn' | 'normal';
}

export const AnalyticsDemandTab: React.FC<AnalyticsDemandTabProps> = ({
  mode,
  onModeChange,
  factSheet,
  prevFactSheet,
  entries,
  weatherData,
  availableYears = [],
  onSelectDate,
}) => {
  const [showJunTable, setShowJunTable] = useState(false);
  const [onlySuperPrime, setOnlySuperPrime] = useState(false);
  const [showAllOpp, setShowAllOpp] = useState(false);

  const yoyGoodDays = calcYoY(factSheet.goodWeatherDaysCount, prevFactSheet?.goodWeatherDaysCount, false, '日');

  const coreWeeks = useMemo(
    () => factSheet.weeklyStats.filter(w => !w.isEarlyPreSeasonWeek && w.totalEnter > 0),
    [factSheet.weeklyStats]
  );

  const { scatterPoints, avgGoodRate, avgGoodEnter } = useMemo(() => {
    if (coreWeeks.length === 0) {
      return { scatterPoints: [] as ScatterPoint[], avgGoodRate: 50, avgGoodEnter: 100 };
    }
    const gRate = Math.round(coreWeeks.reduce((s, w) => s + w.goodWeatherRate, 0) / coreWeeks.length);
    const gEnter = Math.round(coreWeeks.reduce((s, w) => s + w.avgEnterOnGoodWeather, 0) / coreWeeks.length);
    const pts: ScatterPoint[] = coreWeeks.map((w: WeeklyEfficiencyStat) => {
      let category: ScatterPoint['category'] = 'normal';
      if (w.isTargetPromoWeek) category = 'target';
      else if (w.avgEnterOnGoodWeather >= gEnter * 1.2) category = 'peak';
      else if (w.isSeptemberWeek) category = 'autumn';
      return {
        weekLabel: w.weekLabel,
        goodWeatherRate: w.goodWeatherRate,
        avgEnterOnGoodWeather: w.avgEnterOnGoodWeather,
        totalEnter: w.totalEnter,
        goodWeatherDays: w.goodWeatherDays,
        daysCount: w.daysCount,
        summitClearDays: w.summitClearDays,
        sunsetApprox: w.sunsetApprox,
        category,
      };
    });
    return { scatterPoints: pts, avgGoodRate: gRate, avgGoodEnter: gEnter };
  }, [coreWeeks]);

  const filteredOppDays = useMemo(
    () =>
      onlySuperPrime
        ? factSheet.opportunityLossDays.filter(o => o.isSuperPrime)
        : factSheet.opportunityLossDays,
    [factSheet.opportunityLossDays, onlySuperPrime]
  );

  const visibleOppDays = showAllOpp ? filteredOppDays : filteredOppDays.slice(0, 5);

  const insights: React.ReactNode[] = [];
  if (mode === 'opportunity') {
    insights.push(
      <span>
        夏山コア最重点の誘客ターゲット旬は <strong>{factSheet.bestPromoWeek || '該当なし'}</strong>
        {factSheet.bestAutumnPromoWeek && factSheet.bestAutumnPromoWeek !== factSheet.bestPromoWeek
          ? `（秋山・早出条件付き枠：${factSheet.bestAutumnPromoWeek}）`
          : ''}
        。
      </span>
    );
    insights.push(
      <span>
        季節×カレンダー並び期待値を大きく下回った好天穴場日は <strong>{factSheet.opportunityLossDays.length}日</strong>（うち山頂快晴の特A級絶景日：
        <strong style={{ color: '#047857' }}>{factSheet.superPrimeOpportunityCount}日</strong>）。
      </span>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
      {/* サブ切替バー（未来の混雑カレンダー vs 実績の誘客チャンス） */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            backgroundColor: 'var(--bg-primary)',
            padding: '0.22rem',
            borderRadius: '10px',
            border: '1px solid var(--border-color)',
            gap: '0.2rem',
          }}
        >
          {[
            { id: 'forecast' as const, label: '翌年混雑カレンダー＆直前予測', icon: CalendarDays },
            { id: 'opportunity' as const, label: '実績の好天穴場・誘客ターゲット旬', icon: Target },
          ].map(tab => {
            const Icon = tab.icon;
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onModeChange(tab.id)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.42rem 0.85rem',
                  borderRadius: '8px',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '0.8rem',
                  fontWeight: 800,
                  backgroundColor: active ? '#2563eb' : 'transparent',
                  color: active ? '#ffffff' : 'var(--text-secondary)',
                }}
              >
                <Icon size={15} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
          {mode === 'forecast'
            ? '※ 全期間の鴛泊ログ×気象から自動学習（上部の過去期間フィルターとは独立して動作）'
            : '※ 選択中期間の実績を「季節×カレンダー並びモデル期待値」と比較して穴場日を抽出'}
        </span>
      </div>

      {/* [A] 翌年混雑カレンダー＆直前シミュレーター */}
      {mode === 'forecast' && (
        <CrowdForecastPanel
          entries={entries}
          weatherData={weatherData}
          availableYears={availableYears}
          onSelectDate={onSelectDate}
        />
      )}

      {/* [B] 実績の好天穴場・狙い目旬 */}
      {mode === 'opportunity' && (
        <>
          <InsightStrip title="誘客・需要平準化サマリー" items={insights} tone="positive" />

          {/* 4連KPI */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: '0.85rem',
            }}
          >
            <KpiCard
              label="登山日和（好天）日数"
              value={factSheet.goodWeatherDaysCount}
              unit="日"
              tone="positive"
              yoy={yoyGoodDays}
              sub="晴れ・降水2mm以下・風12.5m/s以下・山頂ガスなし"
            />

            <KpiCard
              label="真のチャンス喪失日 (6/20〜9/30)"
              value={factSheet.opportunityLossDays.length}
              unit="日"
              tone="primary"
              sub={
                <>
                  うち山頂快晴の特A級絶景日：
                  <strong style={{ color: '#047857' }}>{factSheet.superPrimeOpportunityCount}日</strong>
                </>
              }
            />

            <KpiCard
              label="夏山コア最重点ターゲット旬"
              value={factSheet.bestPromoWeek || '該当なし'}
              tone="positive"
              sub={
                factSheet.bestAutumnPromoWeek && factSheet.bestAutumnPromoWeek !== factSheet.bestPromoWeek
                  ? `9月秋山（早出条件付き）：${factSheet.bestAutumnPromoWeek}`
                  : '6月下旬〜8月下旬で好天率が高く余裕がある旬'
              }
            />

            <KpiCard
              label="機会損失の主因内訳"
              value={factSheet.opportunityLossDays.filter(o => o.causeBadge.includes('荒天')).length}
              unit="日 (前日荒天ラグ)"
              tone="warn"
              sub={
                <>
                  9月秋山条件付：
                  <strong>{factSheet.opportunityLossDays.filter(o => o.causeBadge.includes('秋山')).length}日</strong> ／
                  純粋オフピーク：
                  <strong>{factSheet.opportunityLossDays.filter(o => o.causeBadge.includes('オフピーク')).length}日</strong>
                </>
              }
            />
          </div>

          {/* 4象限散布図：旬別の好天率 × 好天日平均入山数 */}
          <SectionCard
            title={
              <>
                <Target size={16} color="#059669" />
                <span>旬別ポジショニングマップ（好天率 × 好天日平均入山数）</span>
              </>
            }
            subtitle="右下の緑エリア（好天率が高いのに空いている旬）が来季の最優先誘客ターゲットです"
            helpLabel="判定基準"
            helpContent={
              <div>
                ・<strong>対象外期間</strong>：6/1〜6/19（残雪期）と10〜5月（オフシーズン）は一般誘客ターゲットから自動除外しています。
                <br />・<strong>期待値算出</strong>：季節×カレンダー並びモデル（連休位置・動的お盆・花ピーク土曜）を対象コース・年度のボリュームへ自動補正し、好天日にもかかわらず期待値の72%以下だった日を「真のチャンス喪失日」と判定しています。
                <br />・<strong>9月秋山区分</strong>：日没が17時台と早いため、「前泊＋早朝5時前入山・15時下山」の条件付き誘客枠として別評価しています。
              </div>
            }
            rightSlot={
              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', fontSize: '0.72rem', fontWeight: 700 }}>
                <MetricPill tone="positive">● 最重点誘客旬</MetricPill>
                <MetricPill tone="danger">● 繁忙ピーク旬</MetricPill>
                <MetricPill tone="warn">● 9月秋山(早出必須)</MetricPill>
                <MetricPill tone="primary">● 標準旬</MetricPill>
              </div>
            }
          >
            {scatterPoints.length > 0 ? (
              <div style={{ height: '280px', width: '100%' }}>
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart margin={{ top: 18, right: 26, left: 0, bottom: 12 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                    <XAxis
                      type="number"
                      dataKey="goodWeatherRate"
                      name="好天率"
                      unit="%"
                      domain={[0, 100]}
                      stroke="var(--text-secondary)"
                      tick={{ fontSize: 11 }}
                      label={{ value: '好天率 (%) ➔ 高いほど狙い目', position: 'insideBottom', offset: -6, fontSize: 11, fill: 'var(--text-secondary)' }}
                    />
                    <YAxis
                      type="number"
                      dataKey="avgEnterOnGoodWeather"
                      name="好天日平均"
                      unit="人"
                      stroke="var(--text-secondary)"
                      tick={{ fontSize: 11 }}
                    />
                    <ZAxis type="number" dataKey="totalEnter" range={[80, 320]} />
                    <ReferenceArea
                      x1={avgGoodRate}
                      x2={100}
                      y1={0}
                      y2={avgGoodEnter}
                      fill="rgba(5, 150, 105, 0.08)"
                      strokeOpacity={0}
                    />
                    <ReferenceLine x={avgGoodRate} stroke="#94a3b8" strokeDasharray="4 4" />
                    <ReferenceLine y={avgGoodEnter} stroke="#94a3b8" strokeDasharray="4 4" />
                    <Tooltip
                      cursor={{ strokeDasharray: '3 3' }}
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;
                        const p = payload[0].payload as ScatterPoint;
                        return (
                          <div
                            style={{
                              backgroundColor: 'var(--bg-secondary)',
                              border: '1px solid var(--border-color)',
                              borderRadius: '8px',
                              padding: '0.6rem 0.75rem',
                              fontSize: '0.78rem',
                              boxShadow: '0 4px 12px rgba(0,0,0,0.12)',
                            }}
                          >
                            <div style={{ fontWeight: 800, marginBottom: '0.2rem' }}>{p.weekLabel}</div>
                            <div>
                              好天率：<strong>{p.goodWeatherRate}%</strong>（{p.goodWeatherDays}/{p.daysCount}日・山頂快晴{p.summitClearDays}日）
                            </div>
                            <div>
                              好天日平均：<strong>{p.avgEnterOnGoodWeather}人/日</strong>（旬合計 {p.totalEnter.toLocaleString()}人）
                            </div>
                            <div style={{ color: 'var(--text-secondary)' }}>日没目安：{p.sunsetApprox}</div>
                          </div>
                        );
                      }}
                    />
                    <Scatter data={scatterPoints}>
                      {scatterPoints.map(p => (
                        <Cell
                          key={p.weekLabel}
                          fill={
                            p.category === 'target'
                              ? '#059669'
                              : p.category === 'peak'
                              ? '#dc2626'
                              : p.category === 'autumn'
                              ? '#d97706'
                              : '#2563eb'
                          }
                        />
                      ))}
                      <LabelList dataKey="weekLabel" position="top" style={{ fontSize: 10, fontWeight: 700, fill: 'var(--text-primary)' }} />
                    </Scatter>
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.84rem' }}>
                選択されたコア期間（6/20〜9/30）の旬別データがありません。
              </div>
            )}

            {/* 旬別詳細テーブルの折りたたみ開閉 */}
            <div style={{ marginTop: '0.5rem', borderTop: '1px solid var(--border-color)', paddingTop: '0.65rem' }}>
              <button
                type="button"
                onClick={() => setShowJunTable(v => !v)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--bg-secondary)',
                  color: 'var(--text-primary)',
                  borderRadius: '7px',
                  padding: '0.3rem 0.65rem',
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {showJunTable ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                <span>{showJunTable ? '旬別数値テーブルを閉じる' : `旬別の詳細数値テーブルを開く (${factSheet.weeklyStats.length}旬)`}</span>
              </button>

              {showJunTable && (
                <div style={{ overflowX: 'auto', marginTop: '0.75rem' }}>
                  <table style={TABLE_STYLES.table}>
                    <thead>
                      <tr style={TABLE_STYLES.theadRow}>
                        <th style={TABLE_STYLES.th}>旬</th>
                        <th style={TABLE_STYLES.th}>好天率 (日数)</th>
                        <th style={TABLE_STYLES.th}>山頂快晴</th>
                        <th style={TABLE_STYLES.th}>旬合計</th>
                        <th style={TABLE_STYLES.th}>稼働日平均</th>
                        <th style={TABLE_STYLES.th}>好天日平均</th>
                        <th style={TABLE_STYLES.th}>日没</th>
                        <th style={TABLE_STYLES.th}>位置づけ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {factSheet.weeklyStats.map(w => (
                        <tr
                          key={w.weekLabel}
                          style={{
                            backgroundColor: w.isTargetPromoWeek ? 'rgba(5, 150, 105, 0.06)' : 'transparent',
                            opacity: w.isEarlyPreSeasonWeek ? 0.65 : 1,
                          }}
                        >
                          <td style={{ ...TABLE_STYLES.td, fontWeight: 800, whiteSpace: 'nowrap' }}>{w.weekLabel}</td>
                          <td style={{ ...TABLE_STYLES.td, fontWeight: 700, color: w.goodWeatherRate >= 50 ? '#059669' : 'var(--text-primary)' }}>
                            {w.goodWeatherRate}% ({w.goodWeatherDays}/{w.daysCount}日)
                          </td>
                          <td style={TABLE_STYLES.td}>{w.summitClearDays > 0 ? `${w.summitClearDays}日` : '-'}</td>
                          <td style={{ ...TABLE_STYLES.td, fontWeight: 700 }}>{w.totalEnter.toLocaleString()}人</td>
                          <td style={TABLE_STYLES.td}>{w.avgEnterPerDay}人</td>
                          <td style={{ ...TABLE_STYLES.td, fontWeight: 800, color: '#2563eb' }}>
                            {w.goodWeatherDays > 0 ? `${w.avgEnterOnGoodWeather}人` : '-'}
                          </td>
                          <td style={{ ...TABLE_STYLES.td, color: w.isSeptemberWeek ? '#dc2626' : 'var(--text-secondary)', fontWeight: w.isSeptemberWeek ? 700 : 400 }}>
                            {w.sunsetApprox}
                          </td>
                          <td style={TABLE_STYLES.td}>
                            {w.isEarlyPreSeasonWeek ? (
                              <MetricPill tone="neutral">残雪/対象外</MetricPill>
                            ) : w.isTargetPromoWeek ? (
                              <MetricPill tone="positive">最重点誘客旬</MetricPill>
                            ) : w.weekLabel === factSheet.highestRiskWeek ? (
                              <MetricPill tone="danger">遅延重点警戒</MetricPill>
                            ) : w.isSeptemberWeek ? (
                              <MetricPill tone="warn">秋山・早出必須</MetricPill>
                            ) : (
                              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>標準</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </SectionCard>

          {/* 真のチャンス喪失日テーブル（TOP5＋全件展開＋特A級フィルタ） */}
          <SectionCard
            title={
              <>
                <Sparkles size={16} color="#2563eb" />
                <span>コア期「真のチャンス喪失日」（カレンダー期待値比 72%以下）</span>
              </>
            }
            subtitle="季節×カレンダー並び期待値を大きく下回った好天穴場日（行クリックで当日詳細）"
            rightSlot={
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  color: 'var(--text-primary)',
                }}
              >
                <input
                  type="checkbox"
                  checked={onlySuperPrime}
                  onChange={e => {
                    setOnlySuperPrime(e.target.checked);
                    setShowAllOpp(false);
                  }}
                />
                <span>特A級（山頂絶景）のみ表示 ({factSheet.superPrimeOpportunityCount})</span>
              </label>
            }
            noPaddingBody
          >
            <div style={{ overflowX: 'auto' }}>
              <table style={TABLE_STYLES.table}>
                <thead>
                  <tr style={TABLE_STYLES.theadRow}>
                    <th style={TABLE_STYLES.th}>日付</th>
                    <th style={TABLE_STYLES.th}>実績 / カレンダー期待値</th>
                    <th style={TABLE_STYLES.th}>当日天候・山頂視界</th>
                    <th style={TABLE_STYLES.th}>前日天候</th>
                    <th style={TABLE_STYLES.th}>要因分類</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleOppDays.map(o => (
                    <tr
                      key={o.date}
                      onClick={() => onSelectDate?.(o.date)}
                      style={{
                        cursor: onSelectDate ? 'pointer' : 'default',
                        backgroundColor: o.isSuperPrime ? 'rgba(5, 150, 105, 0.04)' : 'transparent',
                      }}
                    >
                      <td style={{ ...TABLE_STYLES.td, fontWeight: 700, whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                          <span>{o.displayDate}</span>
                          {o.isSuperPrime && <MetricPill tone="positive">特A級</MetricPill>}
                          {o.dayType === '休日・祝日' && <MetricPill tone="danger">休</MetricPill>}
                        </div>
                      </td>
                      <td style={{ ...TABLE_STYLES.td, whiteSpace: 'nowrap' }}>
                        <strong style={{ color: '#2563eb' }}>{o.enter}人</strong>{' '}
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                          / 期待{o.expectedEnter}人 ({o.gapRatio}%)
                        </span>
                      </td>
                      <td style={TABLE_STYLES.td}>
                        <div>{o.weatherText} ({o.tempMax}℃ / {o.windSpeed}m/s)</div>
                        {o.mountainCategory === 'clear' && (
                          <span style={{ fontSize: '0.72rem', color: '#059669', fontWeight: 700 }}>
                            山頂快晴 (日中{o.coreTimeClearCount}コマ)
                          </span>
                        )}
                      </td>
                      <td
                        style={{
                          ...TABLE_STYLES.td,
                          color: o.prevRain >= 10 || o.prevWind >= 13 ? '#dc2626' : 'var(--text-secondary)',
                          fontWeight: o.prevRain >= 10 || o.prevWind >= 13 ? 700 : 400,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {o.prevDateWeatherText} ({o.prevRain}mm / {o.prevWind}m/s)
                      </td>
                      <td style={TABLE_STYLES.td}>
                        <MetricPill
                          tone={
                            o.causeBadge.includes('荒天')
                              ? 'warn'
                              : o.causeBadge.includes('秋山')
                              ? 'warn'
                              : o.causeBadge.includes('反動')
                              ? 'primary'
                              : 'positive'
                          }
                          title={o.causeDetail}
                        >
                          {o.causeBadge.replace(/^[^\s]+\s/, '')}
                        </MetricPill>
                      </td>
                    </tr>
                  ))}
                  {visibleOppDays.length === 0 && (
                    <tr>
                      <td colSpan={5} style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                        条件に該当するチャンス喪失日はありませんでした。
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <ExpandToggleBar
              expanded={showAllOpp}
              totalCount={filteredOppDays.length}
              previewCount={5}
              onToggle={() => setShowAllOpp(v => !v)}
            />
          </SectionCard>
        </>
      )}
    </div>
  );
};
