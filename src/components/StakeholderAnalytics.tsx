import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CalendarDays,
  Compass,
  Layers,
  Mountain,
  Sun,
  TrendingUp,
} from 'lucide-react';
import { isEntryEnter, type LogEntry } from '../utils/logParser';
import type { WeatherData } from '../utils/weatherApi';
import type { ImageAnalysis } from '../hooks/useCameraAnalysis';
import { buildPeriodFactSheet, isDateMatchingPeriod } from '../utils/aiAnalytics';
import { AnalyticsOverviewTab } from './analytics/AnalyticsOverviewTab';
import { AnalyticsDemandTab, type DemandSubMode } from './analytics/AnalyticsDemandTab';
import { AnalyticsRiskTab } from './analytics/AnalyticsRiskTab';
import { AnalyticsWeatherTab } from './analytics/AnalyticsWeatherTab';

interface StakeholderAnalyticsProps {
  entries: LogEntry[];
  weatherData: Record<string, WeatherData>;
  cameraAnalysis?: Record<string, ImageAnalysis[]>;
  availableYears?: string[];
  onSelectDate?: (dateStr: string) => void;
  isAdmin?: boolean;
}

type MainTabType = 'overview' | 'demand' | 'risk' | 'weather';

const WINTER_MONTH_KEYS = ['winter', 'year', '11', '12', '1', '2', '3', '4', '5'];

const getSunlightZone = (monthFilter: string) => {
  if (monthFilter === '6') {
    return {
      sunriseX: '03:00',
      sunsetX: '19:00',
      sunriseText: '03:50頃',
      sunsetText: '19:20頃',
      desc: '6月（夏至期）：行動可能時間が最も長いシーズン',
    };
  }
  if (monthFilter === '7') {
    return {
      sunriseX: '03:00',
      sunsetX: '19:00',
      sunriseText: '04:15頃',
      sunsetText: '19:10頃',
      desc: '7月（盛夏期）：4時台早朝入山に適した長日照帯',
    };
  }
  if (monthFilter === '8') {
    return {
      sunriseX: '03:00',
      sunsetX: '18:00',
      sunriseText: '04:45頃',
      sunsetText: '18:35頃',
      desc: '8月（夏後半）：日没が18時台半ばへ早まる移行月',
    };
  }
  if (monthFilter === '9') {
    return {
      sunriseX: '04:00',
      sunsetX: '17:00',
      sunriseText: '05:18頃',
      sunsetText: '17:35頃',
      desc: '9月（秋山期）：17時台で日没となるため早出・早期下山が必須',
    };
  }
  if (monthFilter === '10') {
    return {
      sunriseX: '05:00',
      sunsetX: '16:00',
      sunriseText: '05:45頃',
      sunsetText: '16:35頃',
      desc: '10月（閉山・撤去期）：日没16時台半ば・積雪/凍結に厳重注意',
    };
  }
  if (monthFilter === 'official') {
    return {
      sunriseX: '03:00',
      sunsetX: '18:00',
      sunriseText: '04:35頃',
      sunsetText: '18:20頃',
      desc: '公式夏期（6〜10月・撤去日まで）：長期比較基準（日没は6月19:20→10月16:35頃）',
    };
  }
  if (WINTER_MONTH_KEYS.includes(monthFilter)) {
    return {
      sunriseX: '06:00',
      sunsetX: '16:00',
      sunriseText: '06:15頃',
      sunsetText: '16:30頃',
      desc: '秋冬春期（11〜5月）：短日照帯・気象×ライブカメラ観測期間',
    };
  }
  return {
    sunriseX: '03:00',
    sunsetX: '18:00',
    sunriseText: '04:25頃',
    sunsetText: '18:40頃',
    desc: 'コア夏山期（6〜9月・固定122日間）：標準日照帯（04:25頃 日出 / 18:40頃 日没）',
  };
};

function buildFilteredDaily(
  rawEntries: LogEntry[],
  weatherData: Record<string, WeatherData>,
  cameraAnalysis: Record<string, ImageAnalysis[]>,
  year: string,
  monthCode: number | null
) {
  const map: Record<string, { date: string; enter: number; exit: number; total: number }> = {};
  rawEntries.forEach(e => {
    if (!map[e.dateStr]) {
      map[e.dateStr] = { date: e.dateStr, enter: 0, exit: 0, total: 0 };
    }
    if (isEntryEnter(e)) map[e.dateStr].enter++;
    else map[e.dateStr].exit++;
    map[e.dateStr].total++;
  });

  const todayJst = new Date(Date.now() + 9 * 3600 * 1000).toISOString().split('T')[0];
  const extraDates = new Set<string>([...Object.keys(weatherData), ...Object.keys(cameraAnalysis)]);
  extraDates.forEach(dStr => {
    if (dStr > todayJst) return;
    if (!map[dStr] && isDateMatchingPeriod(dStr, year, monthCode)) {
      const isSummerRange = monthCode === null || monthCode === -3;
      const hasCam = cameraAnalysis[dStr] && cameraAnalysis[dStr].some(c => c.status === 'ok');
      const m = parseInt(dStr.substring(5, 7), 10);
      const inSeasonMonths = monthCode === -3 ? m >= 6 && m <= 10 : m >= 6 && m <= 9;
      if (hasCam || !isSummerRange || !inSeasonMonths) {
        map[dStr] = { date: dStr, enter: 0, exit: 0, total: 0 };
      }
    }
  });

  return Object.values(map).sort((a, b) => a.date.localeCompare(b.date));
}

export const StakeholderAnalytics: React.FC<StakeholderAnalyticsProps> = ({
  entries,
  weatherData,
  cameraAnalysis = {},
  availableYears = [],
  onSelectDate,
}) => {
  const defaultYear = availableYears.length > 0 ? availableYears[availableYears.length - 1] : '2026';

  const [activeTab, setActiveTab] = useState<MainTabType>('overview');
  const [demandMode, setDemandMode] = useState<DemandSubMode>('forecast');
  const [targetCourse, setTargetCourse] = useState<'all' | 'oshidomari' | 'kutsugata'>('all');
  const [targetYear, setTargetYear] = useState<string>(defaultYear);
  const [targetMonth, setTargetMonth] = useState<string>('official');

  const courseName =
    targetCourse === 'oshidomari'
      ? '鴛泊コース'
      : targetCourse === 'kutsugata'
      ? '沓形コース'
      : '利尻山 全体合算';

  // -3: 6〜10月公式夏期(撤去日まで), null: 6〜9月コア夏山期, -1: 10〜5月秋冬春期, -2: 1〜12月年間通期, 1..12: 各月
  const activeMonthForSheet: number | null = useMemo(() => {
    if (targetMonth === 'official') return -3;
    if (targetMonth === 'all') return null;
    if (targetMonth === 'winter') return -1;
    if (targetMonth === 'year') return -2;
    return parseInt(targetMonth, 10);
  }, [targetMonth]);

  const periodDisplayBadge = useMemo(() => {
    if (targetMonth === 'official') return '公式夏期（6〜10月）';
    if (targetMonth === 'all') return 'コア夏山（6〜9月）';
    if (targetMonth === 'winter') return '秋冬春（10〜5月）';
    if (targetMonth === 'year') return '年間（1〜12月）';
    return `${targetMonth}月`;
  }, [targetMonth]);

  const handleTabChange = (nextTab: MainTabType) => {
    setActiveTab(nextTab);
    if (nextTab !== 'weather' && WINTER_MONTH_KEYS.includes(targetMonth)) {
      setTargetMonth('official');
    }
  };

  // コースで絞り込んだ全年度エントリ
  const courseEntries = useMemo(() => {
    return entries.filter(e => {
      if (targetCourse === 'oshidomari') return (e.course || 'oshidomari') === 'oshidomari';
      if (targetCourse === 'kutsugata') return e.course === 'kutsugata';
      return true;
    });
  }, [entries, targetCourse]);

  // 対象期間の生ログ & 日別集計
  const filteredEntries = useMemo(
    () => courseEntries.filter(e => isDateMatchingPeriod(e.dateStr, targetYear, activeMonthForSheet)),
    [courseEntries, targetYear, activeMonthForSheet]
  );

  const dailyList = useMemo(
    () => buildFilteredDaily(filteredEntries, weatherData, cameraAnalysis, targetYear, activeMonthForSheet),
    [filteredEntries, weatherData, cameraAnalysis, targetYear, activeMonthForSheet]
  );

  // 前年同期ファクトシート（単年選択かつ前年データがある場合のみ自動算出）
  const prevFactSheet = useMemo(() => {
    if (targetYear === 'all') return null;
    const prevYearNum = parseInt(targetYear, 10) - 1;
    if (Number.isNaN(prevYearNum)) return null;
    const prevYearStr = String(prevYearNum);
    const prevRaw = courseEntries.filter(e => isDateMatchingPeriod(e.dateStr, prevYearStr, activeMonthForSheet));
    if (prevRaw.length === 0) return null;
    const prevDaily = buildFilteredDaily(prevRaw, weatherData, cameraAnalysis, prevYearStr, activeMonthForSheet);
    return buildPeriodFactSheet({
      year: prevYearStr,
      month: activeMonthForSheet,
      courseName,
      selectedCourse: targetCourse,
      totalEnter: prevDaily.reduce((s, d) => s + d.enter, 0),
      prevTotalEnter: null,
      diffEnter: null,
      diffPercent: null,
      peakDate: undefined,
      peakCount: 0,
      notes: '',
      dailyEntries: prevDaily,
      rawEntries: prevRaw,
      weatherData,
      cameraAnalysis,
    });
  }, [courseEntries, targetYear, activeMonthForSheet, courseName, targetCourse, weatherData, cameraAnalysis]);

  const currentTotalEnter = useMemo(() => dailyList.reduce((s, d) => s + d.enter, 0), [dailyList]);
  const prevTotalEnter = prevFactSheet ? prevFactSheet.totalEnter : null;
  const diffEnter = prevTotalEnter !== null ? currentTotalEnter - prevTotalEnter : null;
  const diffPercent =
    prevTotalEnter !== null && prevTotalEnter > 0 && diffEnter !== null
      ? `${diffEnter >= 0 ? '+' : ''}${((diffEnter / prevTotalEnter) * 100).toFixed(1)}`
      : null;

  const factSheet = useMemo(() => {
    return buildPeriodFactSheet({
      year: targetYear,
      month: activeMonthForSheet,
      courseName,
      selectedCourse: targetCourse,
      totalEnter: currentTotalEnter,
      prevTotalEnter,
      diffEnter,
      diffPercent,
      peakDate: undefined,
      peakCount: 0,
      notes: '',
      dailyEntries: dailyList,
      rawEntries: filteredEntries,
      weatherData,
      cameraAnalysis,
    });
  }, [
    targetYear,
    activeMonthForSheet,
    courseName,
    targetCourse,
    currentTotalEnter,
    prevTotalEnter,
    diffEnter,
    diffPercent,
    dailyList,
    filteredEntries,
    weatherData,
    cameraAnalysis,
  ]);

  const topDays = useMemo(
    () =>
      [...dailyList]
        .filter(d => d.enter > 0 || d.exit > 0)
        .sort((a, b) => b.enter - a.enter)
        .slice(0, 10),
    [dailyList]
  );

  const sunZone = getSunlightZone(targetMonth);
  const isForecastSubMode = activeTab === 'demand' && demandMode === 'forecast';

  const tabs: Array<{ id: MainTabType; label: string; icon: React.ComponentType<{ size?: number }> }> = [
    { id: 'overview', label: '概況・動態', icon: TrendingUp },
    { id: 'demand', label: '混雑予測・誘客', icon: CalendarDays },
    { id: 'risk', label: '安全・リスク', icon: AlertTriangle },
    { id: 'weather', label: '気象・山頂視界', icon: Sun },
  ];

  return (
    <div
      className="card"
      style={{
        marginTop: '1rem',
        border: '1px solid var(--border-color)',
        backgroundColor: 'var(--bg-secondary)',
        overflow: 'hidden',
        borderRadius: '14px',
        padding: 0,
      }}
    >
      {/* ===== 1. 固定タイトル＆下線型4タブ（可変要素ゼロでレイアウトシフト防止） ===== */}
      <div
        style={{
          padding: '1rem 1.4rem 0 1.4rem',
          backgroundColor: 'var(--bg-primary)',
          borderBottom: '1px solid var(--border-color)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '0.7rem' }}>
          <div
            style={{
              width: '34px',
              height: '34px',
              borderRadius: '9px',
              backgroundColor: '#1e293b',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              flexShrink: 0,
            }}
          >
            <BarChart3 size={18} />
          </div>
          <h2 style={{ fontSize: '1.16rem', fontWeight: 800, margin: 0, color: 'var(--text-primary)' }}>
            利尻山 利用解析ダッシュボード
          </h2>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem',
            overflowX: 'auto',
          }}
        >
          {tabs.map(tab => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabChange(tab.id)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  padding: '0.72rem 1.05rem',
                  border: 'none',
                  borderBottom: active ? '3px solid #2563eb' : '3px solid transparent',
                  backgroundColor: 'transparent',
                  color: active ? '#2563eb' : 'var(--text-secondary)',
                  fontWeight: active ? 800 : 700,
                  fontSize: '0.92rem',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  marginBottom: '-1px',
                  transition: 'color 0.15s ease, border-color 0.15s ease',
                }}
              >
                <Icon size={16} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ===== 2. 独立した固定位置フィルターバー（左寄せ・等幅ボタンでクリック時に1pxも動かない） ===== */}
      <div
        style={{
          padding: '0.75rem 1.4rem',
          minHeight: '58px',
          backgroundColor: 'var(--bg-secondary)',
          borderBottom: '1px solid var(--border-color)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-start',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        {isForecastSubMode ? (
          <div style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
            翌年混雑カレンダーは全期間の鴛泊ログ×気象データから自動学習しています（予測年の切替は下のカレンダー上部で行えます）
          </div>
        ) : (
          <>
            {/* ① 年度セレクト（固定幅） */}
            <select
              aria-label="対象年度"
              value={targetYear}
              onChange={e => setTargetYear(e.target.value)}
              style={{
                width: '132px',
                height: '38px',
                padding: '0 0.7rem',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-primary)',
                color: 'var(--text-primary)',
                fontWeight: 700,
                fontSize: '0.88rem',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <option value="all">全年度 累計</option>
              {availableYears.map(y => (
                <option key={y} value={y}>
                  {y}年
                </option>
              ))}
            </select>

            {/* ② 月・期間切替（全ボタン等幅固定 → 夏山↔6月クリックで位置ズレゼロ） */}
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                backgroundColor: 'var(--bg-primary)',
                borderRadius: '8px',
                padding: '3px',
                border: '1px solid var(--border-color)',
                gap: '2px',
                flexShrink: 0,
              }}
            >
              {[
                { id: 'official', label: '公式(6-10)', minWidth: '88px' },
                { id: 'all', label: 'コア(6-9)', minWidth: '80px' },
                { id: '6', label: '6月', minWidth: '50px' },
                { id: '7', label: '7月', minWidth: '50px' },
                { id: '8', label: '8月', minWidth: '50px' },
                { id: '9', label: '9月', minWidth: '50px' },
                { id: '10', label: '10月', minWidth: '54px' },
              ].map(m => {
                const active = targetMonth === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setTargetMonth(m.id)}
                    style={{
                      minWidth: m.minWidth,
                      height: '32px',
                      padding: '0 0.5rem',
                      fontSize: '0.84rem',
                      fontWeight: 700,
                      borderRadius: '6px',
                      border: 'none',
                      cursor: 'pointer',
                      textAlign: 'center',
                      backgroundColor: active ? '#2563eb' : 'transparent',
                      color: active ? '#fff' : 'var(--text-primary)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            {/* ③ コース切替（夏山タブのみ表示、左側の年度・月ボタンの後に置くので影響ゼロ） */}
            {activeTab !== 'weather' ? (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  backgroundColor: 'var(--bg-primary)',
                  borderRadius: '8px',
                  padding: '3px',
                  border: '1px solid var(--border-color)',
                  gap: '2px',
                  flexShrink: 0,
                }}
              >
                {[
                  { id: 'all' as const, label: '全体', icon: Layers },
                  { id: 'oshidomari' as const, label: '鴛泊', icon: Mountain },
                  { id: 'kutsugata' as const, label: '沓形', icon: Compass },
                ].map(c => {
                  const Icon = c.icon;
                  const active = targetCourse === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setTargetCourse(c.id)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.3rem',
                        minWidth: '68px',
                        height: '32px',
                        padding: '0 0.6rem',
                        fontSize: '0.86rem',
                        fontWeight: 700,
                        borderRadius: '6px',
                        border: 'none',
                        cursor: 'pointer',
                        backgroundColor: active ? '#1e293b' : 'transparent',
                        color: active ? '#ffffff' : 'var(--text-primary)',
                      }}
                    >
                      <Icon size={14} />
                      <span>{c.label}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <select
                aria-label="通年・冬期期間"
                value={WINTER_MONTH_KEYS.includes(targetMonth) ? targetMonth : ''}
                onChange={e => {
                  if (e.target.value) setTargetMonth(e.target.value);
                }}
                style={{
                  width: '176px',
                  height: '38px',
                  padding: '0 0.65rem',
                  fontSize: '0.86rem',
                  fontWeight: 700,
                  borderRadius: '8px',
                  border: WINTER_MONTH_KEYS.includes(targetMonth)
                    ? '2px solid #2563eb'
                    : '1px solid var(--border-color)',
                  backgroundColor: 'var(--bg-primary)',
                  color: WINTER_MONTH_KEYS.includes(targetMonth) ? '#1d4ed8' : 'var(--text-primary)',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <option value="">冬期・年間を選択…</option>
                <option value="year">年間通期 (1〜12月)</option>
                <option value="winter">秋冬春期 (10〜5月)</option>
                <option value="11">11月</option>
                <option value="12">12月</option>
                <option value="1">1月</option>
                <option value="2">2月</option>
                <option value="3">3月</option>
                <option value="4">4月</option>
                <option value="5">5月</option>
              </select>
            )}
          </>
        )}
      </div>

      {/* ===== 3. 各タブのメインコンテンツ（ゆったりした余白） ===== */}
      <div style={{ padding: '1.4rem' }}>
        {activeTab === 'overview' && (
          <AnalyticsOverviewTab
            factSheet={factSheet}
            prevFactSheet={prevFactSheet}
            topDays={topDays}
            weatherData={weatherData}
            cameraAnalysis={cameraAnalysis}
            sunZone={sunZone}
            isAllYears={targetYear === 'all'}
            onSelectDate={onSelectDate}
          />
        )}

        {activeTab === 'demand' && (
          <AnalyticsDemandTab
            mode={demandMode}
            onModeChange={setDemandMode}
            factSheet={factSheet}
            prevFactSheet={prevFactSheet}
            entries={entries}
            weatherData={weatherData}
            availableYears={availableYears}
            onSelectDate={onSelectDate}
          />
        )}

        {activeTab === 'risk' && (
          <AnalyticsRiskTab
            factSheet={factSheet}
            prevFactSheet={prevFactSheet}
            onSelectDate={onSelectDate}
          />
        )}

        {activeTab === 'weather' && (
          <AnalyticsWeatherTab
            factSheet={factSheet}
            periodDisplayBadge={periodDisplayBadge}
          />
        )}
      </div>
    </div>
  );
};
