import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CalendarDays,
  Compass,
  Layers,
  Mountain,
  Sparkles,
  Sun,
  TrendingUp,
} from 'lucide-react';
import { isEntryEnter, type LogEntry } from '../utils/logParser';
import type { WeatherData } from '../utils/weatherApi';
import type { ImageAnalysis } from '../hooks/useCameraAnalysis';
import { buildPeriodFactSheet, isDateMatchingPeriod } from '../utils/aiAnalytics';
import { MonthlyAIAnalysisModal } from './MonthlyAIAnalysisModal';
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

const WINTER_MONTH_KEYS = ['10', 'winter', 'year', '11', '12', '1', '2', '3', '4', '5'];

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
  if (WINTER_MONTH_KEYS.includes(monthFilter)) {
    return {
      sunriseX: '06:00',
      sunsetX: '16:00',
      sunriseText: '06:15頃',
      sunsetText: '16:30頃',
      desc: '秋〜冬期（10〜5月）：短日照帯・気象×ライブカメラ観測期間',
    };
  }
  return {
    sunriseX: '03:00',
    sunsetX: '18:00',
    sunriseText: '04:25頃',
    sunsetText: '18:40頃',
    desc: '夏山シーズン平均（6〜9月）：標準日照帯（04:25頃 日出 / 18:40頃 日没）',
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
      const hasCam = cameraAnalysis[dStr] && cameraAnalysis[dStr].some(c => c.status === 'ok');
      const m = parseInt(dStr.substring(5, 7), 10);
      if (hasCam || monthCode !== null || m < 6 || m > 9) {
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
  isAdmin = false,
}) => {
  const defaultYear = availableYears.length > 0 ? availableYears[availableYears.length - 1] : '2026';

  const [activeTab, setActiveTab] = useState<MainTabType>('overview');
  const [demandMode, setDemandMode] = useState<DemandSubMode>('forecast');
  const [targetCourse, setTargetCourse] = useState<'all' | 'oshidomari' | 'kutsugata'>('all');
  const [targetYear, setTargetYear] = useState<string>(defaultYear);
  const [targetMonth, setTargetMonth] = useState<string>('all');
  const [isAIModalOpen, setIsAIModalOpen] = useState(false);

  const courseName =
    targetCourse === 'oshidomari'
      ? '鴛泊コース'
      : targetCourse === 'kutsugata'
      ? '沓形コース'
      : '利尻山 全体合算';

  // null: 6〜9月夏山通期, -1: 10〜5月秋冬春期, -2: 1〜12月年間通期, 1..12: 各月
  const activeMonthForSheet: number | null = useMemo(() => {
    if (targetMonth === 'all') return null;
    if (targetMonth === 'winter') return -1;
    if (targetMonth === 'year') return -2;
    return parseInt(targetMonth, 10);
  }, [targetMonth]);

  const periodDisplayBadge = useMemo(() => {
    if (targetMonth === 'all') return '夏山(6〜9月)';
    if (targetMonth === 'winter') return '秋冬春(10〜5月)';
    if (targetMonth === 'year') return '年間(1〜12月)';
    return `${targetMonth}月`;
  }, [targetMonth]);

  const handleTabChange = (nextTab: MainTabType) => {
    setActiveTab(nextTab);
    // 気象タブで冬期/10月を選んだ状態で夏山専用タブへ戻った場合、自動で夏山通期へ復帰して空表示を防止
    if (nextTab !== 'weather' && WINTER_MONTH_KEYS.includes(targetMonth)) {
      setTargetMonth('all');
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

  // 共通ファクトシートエンジン（targetYear === 'all' も正しく反映）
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
  const showPastFilters = !isForecastSubMode;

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
        marginTop: '0.85rem',
        border: '1px solid var(--border-color)',
        backgroundColor: 'var(--bg-secondary)',
        overflow: 'hidden',
        borderRadius: '14px',
        padding: 0,
      }}
    >
      {/* ===== 1. 1行コンパクトヘッダー ＆ スマートフィルターバー ===== */}
      <div
        style={{
          padding: '0.85rem 1.25rem',
          borderBottom: '1px solid var(--border-color)',
          backgroundColor: 'var(--bg-primary)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        {/* 左：タイトル＋現在スコープ */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          <div
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '8px',
              backgroundColor: '#1e293b',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              flexShrink: 0,
            }}
          >
            <BarChart3 size={17} />
          </div>
          <h2 style={{ fontSize: '1.08rem', fontWeight: 800, margin: 0, color: 'var(--text-primary)' }}>
            利用解析ダッシュボード
          </h2>
          {showPastFilters && (
            <span
              style={{
                fontSize: '0.74rem',
                fontWeight: 700,
                padding: '0.14rem 0.55rem',
                borderRadius: '999px',
                backgroundColor: 'var(--bg-secondary)',
                color: 'var(--text-secondary)',
                border: '1px solid var(--border-color)',
              }}
            >
              {courseName} · {targetYear === 'all' ? '全年度累計' : `${targetYear}年`} · {periodDisplayBadge}
            </span>
          )}
        </div>

        {/* 右：タブ連動スマートフィルター（翌年予測モード時は過去フィルターを隠して二重UIを解消） */}
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' }}>
          {showPastFilters && (
            <>
              {/* コース切替（気象タブではコースに依存しないため非表示） */}
              {activeTab !== 'weather' && (
                <div
                  style={{
                    display: 'inline-flex',
                    backgroundColor: 'var(--bg-secondary)',
                    borderRadius: '8px',
                    padding: '0.16rem',
                    border: '1px solid var(--border-color)',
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
                          gap: '0.25rem',
                          padding: '0.28rem 0.55rem',
                          fontSize: '0.76rem',
                          fontWeight: 700,
                          borderRadius: '6px',
                          border: 'none',
                          cursor: 'pointer',
                          backgroundColor: active ? 'var(--bg-primary)' : 'transparent',
                          color: active ? '#2563eb' : 'var(--text-secondary)',
                          boxShadow: active ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
                        }}
                      >
                        <Icon size={12} />
                        <span>{c.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* 年度選択 */}
              <select
                value={targetYear}
                onChange={e => setTargetYear(e.target.value)}
                style={{
                  padding: '0.32rem 0.55rem',
                  borderRadius: '8px',
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--bg-secondary)',
                  color: 'var(--text-primary)',
                  fontWeight: 700,
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                }}
              >
                <option value="all">全年度 (累計)</option>
                {availableYears.map(y => (
                  <option key={y} value={y}>
                    {y}年
                  </option>
                ))}
              </select>

              {/* 月・シーズン切替（夏山タブは6-9月のみ、気象タブは通年・冬期まで選択可能） */}
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  backgroundColor: 'var(--bg-secondary)',
                  borderRadius: '8px',
                  padding: '0.16rem',
                  border: '1px solid var(--border-color)',
                  gap: '0.1rem',
                }}
              >
                {[
                  { id: 'all', label: '夏山' },
                  { id: '6', label: '6月' },
                  { id: '7', label: '7月' },
                  { id: '8', label: '8月' },
                  { id: '9', label: '9月' },
                ].map(m => {
                  const active = targetMonth === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setTargetMonth(m.id)}
                      style={{
                        padding: '0.28rem 0.5rem',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        borderRadius: '6px',
                        border: 'none',
                        cursor: 'pointer',
                        backgroundColor: active ? '#2563eb' : 'transparent',
                        color: active ? '#fff' : 'var(--text-secondary)',
                      }}
                    >
                      {m.label}
                    </button>
                  );
                })}

                {activeTab === 'weather' && (
                  <select
                    value={WINTER_MONTH_KEYS.includes(targetMonth) ? targetMonth : ''}
                    onChange={e => {
                      if (e.target.value) setTargetMonth(e.target.value);
                    }}
                    style={{
                      padding: '0.24rem 0.4rem',
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      borderRadius: '6px',
                      border: WINTER_MONTH_KEYS.includes(targetMonth)
                        ? '1px solid #2563eb'
                        : '1px solid transparent',
                      backgroundColor: WINTER_MONTH_KEYS.includes(targetMonth)
                        ? 'rgba(37, 99, 235, 0.12)'
                        : 'var(--bg-primary)',
                      color: WINTER_MONTH_KEYS.includes(targetMonth) ? '#1d4ed8' : 'var(--text-secondary)',
                      cursor: 'pointer',
                    }}
                  >
                    <option value="">通年・冬期…</option>
                    <option value="year">年間 (1〜12月)</option>
                    <option value="winter">秋冬春 (10〜5月)</option>
                    <option value="10">10月</option>
                    <option value="11">11月</option>
                    <option value="12">12月</option>
                    <option value="1">1月</option>
                    <option value="2">2月</option>
                    <option value="3">3月</option>
                    <option value="4">4月</option>
                    <option value="5">5月</option>
                  </select>
                )}
              </div>
            </>
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={() => setIsAIModalOpen(true)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.32rem',
                padding: '0.36rem 0.72rem',
                borderRadius: '8px',
                border: 'none',
                backgroundColor: '#1e293b',
                color: '#fff',
                fontWeight: 700,
                fontSize: '0.76rem',
                cursor: 'pointer',
              }}
            >
              <Sparkles size={13} />
              <span>AIレポート</span>
            </button>
          )}
        </div>
      </div>

      {/* ===== 2. シンプルな下線型4タブナビゲーション ===== */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.25rem',
          padding: '0 1.25rem',
          backgroundColor: 'var(--bg-primary)',
          borderBottom: '1px solid var(--border-color)',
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
                gap: '0.4rem',
                padding: '0.72rem 0.95rem',
                border: 'none',
                borderBottom: active ? '2.5px solid #2563eb' : '2.5px solid transparent',
                backgroundColor: 'transparent',
                color: active ? '#2563eb' : 'var(--text-secondary)',
                fontWeight: active ? 800 : 700,
                fontSize: '0.84rem',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                marginBottom: '-1px',
                transition: 'color 0.15s ease, border-color 0.15s ease',
              }}
            >
              <Icon size={15} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* ===== 3. 各タブのメインコンテンツ ===== */}
      <div style={{ padding: '1.15rem 1.25rem' }}>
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

      {/* AI解析モーダル（前年比YoY付きファクトシートを連携） */}
      <MonthlyAIAnalysisModal
        isOpen={isAIModalOpen}
        onClose={() => setIsAIModalOpen(false)}
        analysisData={{
          year: targetYear,
          month: activeMonthForSheet,
          courseName,
          selectedCourse: targetCourse,
          totalEnter: currentTotalEnter,
          prevTotalEnter,
          diffEnter,
          diffPercent,
          peakDate: topDays[0]?.date,
          peakCount: topDays[0]?.enter || 0,
          dailyEntries: dailyList,
          rawEntries: filteredEntries,
          weatherData,
          cameraAnalysis,
        }}
      />
    </div>
  );
};
