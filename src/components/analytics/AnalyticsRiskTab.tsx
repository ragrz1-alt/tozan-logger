import React, { useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { AlertTriangle, CloudRain, Moon, Ship, Wind } from 'lucide-react';
import type { PeriodFactSheet } from '../../utils/aiAnalytics';
import {
  KpiCard,
  InsightStrip,
  SectionCard,
  MetricPill,
  ExpandToggleBar,
} from './AnalyticsPrimitives';
import { calcYoY, TABLE_STYLES } from './analyticsHelpers';

interface AnalyticsRiskTabProps {
  factSheet: PeriodFactSheet;
  prevFactSheet: PeriodFactSheet | null;
  onSelectDate?: (dateStr: string) => void;
}

type RiskSubTable = 'hazard' | 'lateEnter' | 'midnight';

export const AnalyticsRiskTab: React.FC<AnalyticsRiskTabProps> = ({
  factSheet,
  prevFactSheet,
  onSelectDate,
}) => {
  const [showAllLateExit, setShowAllLateExit] = useState(false);
  const [subTable, setSubTable] = useState<RiskSubTable>('hazard');
  const [showAllSub, setShowAllSub] = useState(false);

  const yoyLateEnter = calcYoY(factSheet.lateEnterTotal, prevFactSheet?.lateEnterTotal, true, '人');
  const yoyLateExit = calcYoY(factSheet.lateExitTotal, prevFactSheet?.lateExitTotal, true, '人');
  const yoyAfterSunset = calcYoY(factSheet.afterSunsetExitTotal, prevFactSheet?.afterSunsetExitTotal, true, '人');
  const yoyHazardEnter = calcYoY(factSheet.hazardDaysEnterTotal, prevFactSheet?.hazardDaysEnterTotal, true, '人');

  const insights: React.ReactNode[] = [];
  if (factSheet.totalEnter > 0 || factSheet.hazardDaysCount > 0) {
    const startDelayCount = factSheet.topLateExitDays.filter(d => d.causeType.includes('スタート遅れ')).length;
    insights.push(
      <span>
        17時以降の遅延下山は <strong>{factSheet.lateExitTotal}人（{factSheet.lateExitRatio}%）</strong>、うち日没後の暗闇下山は{' '}
        <strong style={{ color: '#b91c1c' }}>{factSheet.afterSunsetExitTotal}人</strong>
        {factSheet.highestRiskWeek ? `（最多リスク期：${factSheet.highestRiskWeek}）` : ''}。
      </span>
    );
    if (factSheet.topLateExitDays.length > 0) {
      insights.push(
        <span>
          遅延多発上位{factSheet.topLateExitDays.length}日のうち、遅発（10:30以降入山）起因が{' '}
          <strong>{startDelayCount}日</strong>。遅発入山は期間計 <strong>{factSheet.lateEnterTotal}人（{factSheet.lateEnterRatio}%）</strong>です。
        </span>
      );
    }
    insights.push(
      <span>
        大雨（25mm+）・強風（15m/s+）ハザード日は <strong>{factSheet.hazardDaysCount}日</strong>（該当日の入山計{' '}
        <strong>{factSheet.hazardDaysEnterTotal}人</strong>）。※KPIと下表は同一基準で統一しています。
      </span>
    );
  }

  const visibleLateExit = showAllLateExit ? factSheet.topLateExitDays : factSheet.topLateExitDays.slice(0, 5);

  const subCount =
    subTable === 'hazard'
      ? factSheet.hazardDays.length
      : subTable === 'lateEnter'
      ? factSheet.topLateEnterDays.length
      : factSheet.topMidnightDays.length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.45rem' }}>
      <InsightStrip title="安全・リスク診断サマリー" items={insights} tone="danger" />

      {/* 4連リスクKPI */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: '1rem',
        }}
      >
        <KpiCard
          label="遅発入山 (10:30〜14:00)"
          value={factSheet.lateEnterTotal}
          unit="人"
          tone="primary"
          yoy={yoyLateEnter}
          sub={
            <>
              全入山の <strong>{factSheet.lateEnterRatio}%</strong>（午前船着・回復待ち組）
            </>
          }
        />

        <KpiCard
          label="遅延下山 (17:00以降)"
          value={factSheet.lateExitTotal}
          unit="人"
          tone="warn"
          yoy={yoyLateExit}
          sub={
            <>
              全下山の <strong>{factSheet.lateExitRatio}%</strong>（薄暮〜夕方以降）
            </>
          }
        />

        <KpiCard
          label="日没後の暗闇下山"
          value={factSheet.afterSunsetExitTotal}
          unit="人"
          tone="danger"
          yoy={yoyAfterSunset}
          sub="各旬の日没時刻超過（8月末〜9月急増）"
        />

        <KpiCard
          label="荒天ハザード日"
          value={factSheet.hazardDaysCount}
          unit="日"
          tone="danger"
          yoy={yoyHazardEnter}
          sub={
            <>
              該当日の入山計 <strong>{factSheet.hazardDaysEnterTotal}人</strong>（雨25mm+ / 風15m/s+）
            </>
          }
        />
      </div>

      {/* 旬別 遅発入山・遅延下山・日没後下山 推移 */}
      <SectionCard
        title={
          <>
            <AlertTriangle size={16} color="#dc2626" />
            <span>旬別「遅発入山」と「遅延・日没後下山」の推移</span>
          </>
        }
        subtitle="8月下旬〜9月は日没が18時→17時台へ早まるため日没後下山リスクが急上昇"
        helpLabel="算出基準"
        helpContent={
          <div>
            ・各月を上旬（1〜10日）・中旬（11〜20日）・下旬（21日〜末）の均等な旬で集計しています。
            <br />・日没時刻は利尻島（北緯45°）の季節日没に連動（6月19:18 → 8月下旬18:06 → 9月下旬17:12）。
            <br />・未明ご来光層（01:00〜03:59）は期間計 {factSheet.earlyMorningEnterTotal}人、夜間帯（21:00〜00:59・センサー誤検知含む参考値）は {factSheet.midnightEnterTotal}人です。
          </div>
        }
      >
        <div style={{ height: '275px', width: '100%' }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={factSheet.weeklyStats} margin={{ top: 10, right: 16, left: -4, bottom: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" vertical={false} />
              <XAxis dataKey="weekLabel" stroke="var(--text-secondary)" tick={{ fontSize: 12, fontWeight: 600 }} interval={0} angle={-15} textAnchor="end" height={46} />
              <YAxis stroke="var(--text-secondary)" unit="人" tick={{ fontSize: 12 }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'var(--bg-secondary)',
                  border: '1px solid var(--border-color)',
                  borderRadius: '8px',
                  fontSize: '0.88rem',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '0.86rem', paddingTop: '6px' }} />
              <Bar dataKey="lateEnterCount" fill="#2563eb" name="遅発入山 (10:30〜14:00)" radius={[3, 3, 0, 0]} />
              <Bar dataKey="lateExitCount" fill="#f59e0b" name="遅延下山 (17:00以降)" radius={[3, 3, 0, 0]} />
              <Bar dataKey="afterSunsetExitCount" fill="#dc2626" name="うち日没後暗闇下山" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </SectionCard>

      {/* 遅延下山多発日 ＆ 原因自動診断（TOP5＋展開） */}
      <SectionCard
        title={
          <>
            <Moon size={16} color="#dc2626" />
            <span>遅延下山（17:00以降）多発日 ＆ 原因自動診断</span>
          </>
        }
        subtitle="入山遅れ起因（スタート遅れ型）か、悪天・バテ起因（山中停滞型）かを自動分類"
        noPaddingBody
      >
        <div style={{ overflowX: 'auto' }}>
          <table style={TABLE_STYLES.table}>
            <thead>
              <tr style={TABLE_STYLES.theadRow}>
                <th style={TABLE_STYLES.th}>日付</th>
                <th style={TABLE_STYLES.th}>17時以降 (率)</th>
                <th style={TABLE_STYLES.th}>日没後</th>
                <th style={TABLE_STYLES.th}>当日遅発</th>
                <th style={TABLE_STYLES.th}>平均入山→下山 (滞在)</th>
                <th style={TABLE_STYLES.th}>天候・風速</th>
                <th style={TABLE_STYLES.th}>原因診断</th>
              </tr>
            </thead>
            <tbody>
              {visibleLateExit.map(d => (
                <tr
                  key={d.date}
                  onClick={() => onSelectDate?.(d.date)}
                  style={{ cursor: onSelectDate ? 'pointer' : 'default' }}
                >
                  <td style={{ ...TABLE_STYLES.td, fontWeight: 700, whiteSpace: 'nowrap' }}>{d.displayDate}</td>
                  <td style={{ ...TABLE_STYLES.td, fontWeight: 800, color: '#dc2626' }}>
                    {d.lateExitCount}人 <span style={{ fontSize: '0.74rem', fontWeight: 600 }}>({d.lateExitRatio}%)</span>
                  </td>
                  <td style={{ ...TABLE_STYLES.td, fontWeight: 800, color: d.afterSunsetExitCount > 0 ? '#b91c1c' : 'var(--text-secondary)' }}>
                    {d.afterSunsetExitCount}人
                  </td>
                  <td style={{ ...TABLE_STYLES.td, fontWeight: 700, color: '#2563eb' }}>{d.lateEnterCount}人</td>
                  <td style={{ ...TABLE_STYLES.td, whiteSpace: 'nowrap' }}>
                    {d.avgEnterTimeStr} → {d.avgExitTimeStr} <strong>({d.estDurationStr})</strong>
                  </td>
                  <td style={{ ...TABLE_STYLES.td, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                    {d.weatherText} ({d.windSpeed}m/s)
                  </td>
                  <td style={TABLE_STYLES.td}>
                    <MetricPill
                      tone={
                        d.causeType.includes('複合')
                          ? 'danger'
                          : d.causeType.includes('スタート')
                          ? 'primary'
                          : 'warn'
                      }
                      title={d.causeReason}
                    >
                      {d.causeType.replace(/^[^\s]+\s/, '')}
                    </MetricPill>
                  </td>
                </tr>
              ))}
              {visibleLateExit.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                    該当する遅延下山データはありません。
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <ExpandToggleBar
          expanded={showAllLateExit}
          totalCount={factSheet.topLateExitDays.length}
          previewCount={5}
          onToggle={() => setShowAllLateExit(v => !v)}
        />
      </SectionCard>

      {/* 統合詳細テーブル（ハザード日 / 遅発入山 / 夜間参考値 を1カード内でタブ切替） */}
      <SectionCard
        title={
          <>
            {subTable === 'hazard' ? (
              <CloudRain size={16} color="#dc2626" />
            ) : subTable === 'lateEnter' ? (
              <Ship size={16} color="#2563eb" />
            ) : (
              <Moon size={16} color="#d97706" />
            )}
            <span>
              {subTable === 'hazard'
                ? '大雨・強風ハザード発生日一覧'
                : subTable === 'lateEnter'
                ? '遅発入山（10:30〜14:00）多発日'
                : '夜間帯カウント（21:00〜00:59・参考値）'}
            </span>
          </>
        }
        subtitle={
          subTable === 'hazard'
            ? 'レベル2：雨50mm+ または 風20m/s+ ／ レベル1：雨25mm+ または 風15m/s+'
            : subTable === 'lateEnter'
            ? '午前フェリー到着組や天候回復待ちで10:30以降に入山した日'
            : '※ 夜間帯は動物通過や強風によるセンサー誤検知を含む可能性があるため参考値として表示しています'
        }
        rightSlot={
          <div
            style={{
              display: 'inline-flex',
              backgroundColor: 'var(--bg-secondary)',
              padding: '0.18rem',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              gap: '0.15rem',
            }}
          >
            {[
              { id: 'hazard' as const, label: `荒天ハザード (${factSheet.hazardDays.length})` },
              { id: 'lateEnter' as const, label: `遅発入山 (${factSheet.topLateEnterDays.length})` },
              { id: 'midnight' as const, label: `夜間参考 (${factSheet.topMidnightDays.length})` },
            ].map(tab => {
              const active = subTable === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setSubTable(tab.id);
                    setShowAllSub(false);
                  }}
                  style={{
                    padding: '0.38rem 0.8rem',
                    borderRadius: '6px',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: '0.84rem',
                    fontWeight: 700,
                    backgroundColor: active ? 'var(--bg-primary)' : 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    boxShadow: active ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        }
        noPaddingBody
      >
        <div style={{ overflowX: 'auto' }}>
          {subTable === 'hazard' && (
            <table style={TABLE_STYLES.table}>
              <thead>
                <tr style={TABLE_STYLES.theadRow}>
                  <th style={TABLE_STYLES.th}>日付</th>
                  <th style={TABLE_STYLES.th}>警戒レベル</th>
                  <th style={TABLE_STYLES.th}>要因</th>
                  <th style={TABLE_STYLES.th}>降水量</th>
                  <th style={TABLE_STYLES.th}>最大風速</th>
                  <th style={TABLE_STYLES.th}>山頂視界</th>
                  <th style={TABLE_STYLES.th}>当日入山</th>
                </tr>
              </thead>
              <tbody>
                {(showAllSub ? factSheet.hazardDays : factSheet.hazardDays.slice(0, 5)).map(h => (
                  <tr
                    key={h.date}
                    onClick={() => onSelectDate?.(h.date)}
                    style={{
                      cursor: onSelectDate ? 'pointer' : 'default',
                      backgroundColor: h.level === 2 ? 'rgba(220, 38, 38, 0.04)' : 'transparent',
                    }}
                  >
                    <td style={{ ...TABLE_STYLES.td, fontWeight: 700, whiteSpace: 'nowrap' }}>{h.displayDate}</td>
                    <td style={TABLE_STYLES.td}>
                      <MetricPill tone={h.level === 2 ? 'danger' : 'warn'}>
                        {h.level === 2 ? 'Lv2 災害級' : 'Lv1 警戒級'}
                      </MetricPill>
                    </td>
                    <td style={{ ...TABLE_STYLES.td, fontWeight: 700 }}>{h.reason}</td>
                    <td style={{ ...TABLE_STYLES.td, color: '#2563eb', fontWeight: 700 }}>{h.rain}mm</td>
                    <td style={{ ...TABLE_STYLES.td, fontWeight: 700 }}>
                      <Wind size={12} style={{ display: 'inline', marginRight: '3px' }} />
                      {h.wind}m/s
                    </td>
                    <td style={TABLE_STYLES.td}>
                      {h.mountainCategory === 'foggy'
                        ? 'ガス不可視'
                        : h.mountainCategory === 'cloudy'
                        ? '山頂雲隠れ'
                        : h.mountainCategory === 'clear'
                        ? '快晴'
                        : '-'}
                    </td>
                    <td style={{ ...TABLE_STYLES.td, fontWeight: 800, color: h.enter >= 20 ? '#dc2626' : 'var(--text-primary)' }}>
                      {h.enter}人
                    </td>
                  </tr>
                ))}
                {factSheet.hazardDays.length === 0 && (
                  <tr>
                    <td colSpan={7} style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                      該当期間に大雨・強風ハザード日はありません。
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}

          {subTable === 'lateEnter' && (
            <table style={TABLE_STYLES.table}>
              <thead>
                <tr style={TABLE_STYLES.theadRow}>
                  <th style={TABLE_STYLES.th}>日付</th>
                  <th style={TABLE_STYLES.th}>遅発入山 (10:30〜14:00)</th>
                  <th style={TABLE_STYLES.th}>当日総入山</th>
                  <th style={TABLE_STYLES.th}>遅発比率</th>
                  <th style={TABLE_STYLES.th}>天候</th>
                </tr>
              </thead>
              <tbody>
                {(showAllSub ? factSheet.topLateEnterDays : factSheet.topLateEnterDays.slice(0, 5)).map(d => (
                  <tr
                    key={d.date}
                    onClick={() => onSelectDate?.(d.date)}
                    style={{ cursor: onSelectDate ? 'pointer' : 'default' }}
                  >
                    <td style={{ ...TABLE_STYLES.td, fontWeight: 700 }}>{d.displayDate}</td>
                    <td style={{ ...TABLE_STYLES.td, fontWeight: 800, color: '#2563eb' }}>{d.count}人</td>
                    <td style={TABLE_STYLES.td}>{d.totalEnter}人</td>
                    <td style={{ ...TABLE_STYLES.td, color: 'var(--text-secondary)' }}>
                      {d.totalEnter > 0 ? `${Math.round((d.count / d.totalEnter) * 100)}%` : '-'}
                    </td>
                    <td style={{ ...TABLE_STYLES.td, color: 'var(--text-secondary)' }}>{d.weatherText}</td>
                  </tr>
                ))}
                {factSheet.topLateEnterDays.length === 0 && (
                  <tr>
                    <td colSpan={5} style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                      該当データはありません。
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}

          {subTable === 'midnight' && (
            <table style={TABLE_STYLES.table}>
              <thead>
                <tr style={TABLE_STYLES.theadRow}>
                  <th style={TABLE_STYLES.th}>日付</th>
                  <th style={TABLE_STYLES.th}>夜間カウント (21:00〜00:59)</th>
                  <th style={TABLE_STYLES.th}>天候</th>
                </tr>
              </thead>
              <tbody>
                {(showAllSub ? factSheet.topMidnightDays : factSheet.topMidnightDays.slice(0, 5)).map(d => (
                  <tr
                    key={d.date}
                    onClick={() => onSelectDate?.(d.date)}
                    style={{ cursor: onSelectDate ? 'pointer' : 'default' }}
                  >
                    <td style={{ ...TABLE_STYLES.td, fontWeight: 700 }}>{d.displayDate}</td>
                    <td style={{ ...TABLE_STYLES.td, fontWeight: 800, color: '#d97706' }}>{d.count}件</td>
                    <td style={{ ...TABLE_STYLES.td, color: 'var(--text-secondary)' }}>{d.weatherText}</td>
                  </tr>
                ))}
                {factSheet.topMidnightDays.length === 0 && (
                  <tr>
                    <td colSpan={3} style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                      該当データはありません。
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
        <ExpandToggleBar
          expanded={showAllSub}
          totalCount={subCount}
          previewCount={5}
          onToggle={() => setShowAllSub(v => !v)}
        />
      </SectionCard>
    </div>
  );
};
