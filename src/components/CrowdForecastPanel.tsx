import React, { useMemo, useState } from 'react';
import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  Legend,
} from 'recharts';
import {
  CalendarDays,
  CloudSun,
  Download,
  Sliders,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Info,
} from 'lucide-react';
import type { LogEntry } from '../utils/logParser';
import type { WeatherData } from '../utils/weatherApi';
import {
  buildDailyDataset,
  fitCrowdModel,
  runBacktest,
  generateSeasonCalendar,
  simulateDayForecast,
  buildPortalExportPayload,
  CROWD_LEVEL_META,
  type CrowdLevel,
  type ForecastCalendarDay,
  type WeatherSimInput,
} from '../utils/crowdForecast';

interface CrowdForecastPanelProps {
  entries: LogEntry[];
  weatherData: Record<string, WeatherData>;
  availableYears?: string[];
  onSelectDate?: (dateStr: string) => void;
}

const WEATHER_PRESETS: Array<{ id: string; label: string; emoji: string; precip: number; sunshine: number }> = [
  { id: 'clear', label: '快晴', emoji: '☀️', precip: 0, sunshine: 11 },
  { id: 'partly', label: '薄曇り', emoji: '⛅', precip: 0, sunshine: 5 },
  { id: 'cloudy', label: '曇天', emoji: '☁️', precip: 0, sunshine: 1 },
  { id: 'light', label: '小雨 (2mm)', emoji: '🌦️', precip: 2, sunshine: 2 },
  { id: 'rain', label: '雨 (10mm)', emoji: '🌧️', precip: 10, sunshine: 0.5 },
  { id: 'storm', label: '大雨 (35mm)', emoji: '⛈️', precip: 35, sunshine: 0 },
];

const WIND_PRESETS: Array<{ id: string; label: string; windMax: number }> = [
  { id: 'calm', label: '穏やか (<6m/s)', windMax: 4.5 },
  { id: 'mod', label: '普通 (6〜8m/s)', windMax: 7.5 },
  { id: 'strong', label: '強風 (9m/s+)', windMax: 11.5 },
];

const DOW_HEADER = ['月', '火', '水', '木', '金', '土', '日'];
const MONTH_SUBTITLES: Record<number, string> = {
  6: '下旬から花ピーク',
  7: '花ピーク〜海の日連休',
  8: 'お盆コア激混み警戒',
  9: '敬老連休・日没17時台',
  10: '閉山期（9/30冬囲い）',
};

export const CrowdForecastPanel: React.FC<CrowdForecastPanelProps> = ({
  entries,
  weatherData,
  availableYears = [],
  onSelectDate,
}) => {
  const latestDataYear = useMemo(() => {
    const ys = availableYears.map(Number).filter(n => !Number.isNaN(n));
    return ys.length > 0 ? Math.max(...ys) : 2026;
  }, [availableYears]);

  const yearChoices = useMemo(() => {
    const set = new Set<number>([latestDataYear, latestDataYear + 1, latestDataYear + 2]);
    return Array.from(set).sort((a, b) => a - b);
  }, [latestDataYear]);

  const [forecastYear, setForecastYear] = useState<number>(latestDataYear + 1);
  const [selectedDate, setSelectedDate] = useState<string>(`${latestDataYear + 1}-08-11`);
  const [simWeather, setSimWeather] = useState<WeatherSimInput>({ precip: 0, windMax: 7.5, sunshine: 11 });
  const [copiedNotice, setCopiedNotice] = useState<string | null>(null);

  // 全期間の鴛泊ログ×気象データから動的学習＆バックテスト
  const dailyDataset = useMemo(() => buildDailyDataset(entries, weatherData), [entries, weatherData]);
  const modelParams = useMemo(() => fitCrowdModel(dailyDataset), [dailyDataset]);
  const backtest = useMemo(() => runBacktest(dailyDataset), [dailyDataset]);

  // 指定年の混雑傾向カレンダー（6/1〜10/15）
  const calendarDays = useMemo(
    () => generateSeasonCalendar(forecastYear, modelParams),
    [forecastYear, modelParams]
  );

  const daysByMonth = useMemo(() => {
    const map: Record<number, ForecastCalendarDay[]> = { 6: [], 7: [], 8: [], 9: [], 10: [] };
    for (const d of calendarDays) {
      if (map[d.month]) map[d.month].push(d);
    }
    return map;
  }, [calendarDays]);

  const levelSummary = useMemo(() => {
    const counts: Record<CrowdLevel, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
    for (const d of calendarDays) counts[d.level] += 1;
    return counts;
  }, [calendarDays]);

  const simResult = useMemo(
    () => simulateDayForecast(selectedDate, simWeather, modelParams),
    [selectedDate, simWeather, modelParams]
  );

  const handleYearChange = (y: number) => {
    setForecastYear(y);
    const md = selectedDate.slice(5);
    setSelectedDate(`${y}-${md}`);
  };

  const handleDownloadPortalJson = () => {
    const payload = buildPortalExportPayload(forecastYear, calendarDays, modelParams);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `crowd_calendar_${forecastYear}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setCopiedNotice(`crowd_calendar_${forecastYear}.json を出力しました（tozan_portal連携用）`);
    setTimeout(() => setCopiedNotice(null), 4000);
  };

  const lvMeta = CROWD_LEVEL_META[simResult.level];

  const cardStyle: React.CSSProperties = {
    backgroundColor: 'var(--bg-secondary)',
    border: '1px solid var(--border-color)',
    borderRadius: '12px',
    padding: '1.15rem 1.25rem',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.35rem' }}>
      {/* ===== 1. トップコントロール＆学習ステータス帯 ===== */}
      <div
        style={{
          ...cardStyle,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.85rem',
          background: 'linear-gradient(135deg, rgba(139, 92, 246, 0.08), rgba(16, 185, 129, 0.06))',
          borderColor: 'rgba(139, 92, 246, 0.3)',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <CalendarDays size={19} color="#7c3aed" />
            <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              利尻山（鴛泊コース）混雑傾向カレンダー＆直前混雑予測
            </h3>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                padding: '0.18rem 0.55rem',
                borderRadius: '999px',
                backgroundColor: modelParams.isFallbackDefault ? 'rgba(245,158,11,0.16)' : 'rgba(16,185,129,0.16)',
                color: modelParams.isFallbackDefault ? '#b45309' : '#047857',
              }}
            >
              {modelParams.isFallbackDefault
                ? '検証済み標準パラメータ使用中（2025〜2026年294日基準）'
                : `読込データから自動学習済み（${modelParams.trainedYears.join('・')}年 / ${modelParams.trainedDays}日）`}
            </span>
          </div>
          <p style={{ margin: '0.3rem 0 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
            「季節ベース × 曜日・連休倍率 × 降水・風速・日照倍率」の透明なルール式で算出。日付をクリックすると下の「直前・天気連動シミュレーター」へ反映されます。
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: '0.25rem', backgroundColor: 'var(--bg-primary)', padding: '0.2rem', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
            {yearChoices.map(y => (
              <button
                key={y}
                type="button"
                onClick={() => handleYearChange(y)}
                style={{
                  padding: '0.35rem 0.7rem',
                  borderRadius: '6px',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  backgroundColor: forecastYear === y ? '#7c3aed' : 'transparent',
                  color: forecastYear === y ? '#ffffff' : 'var(--text-secondary)',
                }}
              >
                {y}年{y > latestDataYear ? '予測' : '基準'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleDownloadPortalJson}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.45rem 0.85rem',
              borderRadius: '8px',
              border: '1px solid rgba(16, 185, 129, 0.45)',
              backgroundColor: 'rgba(16, 185, 129, 0.12)',
              color: '#047857',
              fontWeight: 700,
              fontSize: '0.8rem',
              cursor: 'pointer',
            }}
          >
            <Download size={15} />
            <span>公式HP用JSON書出</span>
          </button>
        </div>
      </div>

      {copiedNotice && (
        <div
          style={{
            padding: '0.65rem 1rem',
            borderRadius: '8px',
            backgroundColor: 'rgba(16, 185, 129, 0.12)',
            border: '1px solid rgba(16, 185, 129, 0.4)',
            color: '#047857',
            fontSize: '0.84rem',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            gap: '0.45rem',
          }}
        >
          <CheckCircle2 size={16} />
          <span>{copiedNotice}</span>
        </div>
      )}

      {/* ===== 2. 5ヶ月 混雑傾向カレンダー（6〜10月・旅マエ目安） ===== */}
      <div style={cardStyle}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            marginBottom: '0.9rem',
          }}
        >
          <div>
            <h4 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              📅 {forecastYear}年シーズン 混雑傾向カレンダー（晴〜薄曇り基準・6/1〜10/15）
            </h4>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
              激混み警戒(Lv4)：<strong style={{ color: '#c84b31' }}>{levelSummary[4]}日</strong> ／ 混雑注意(Lv3)：
              <strong style={{ color: '#c2410c' }}>{levelSummary[3]}日</strong> ／ 普通(Lv2)：<strong>{levelSummary[2]}日</strong> ／ 空き(Lv1)：
              <strong>{levelSummary[1]}日</strong>（赤枠＝祝日）
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem', alignItems: 'center' }}>
            {([1, 2, 3, 4] as CrowdLevel[]).map(lv => {
              const m = CROWD_LEVEL_META[lv];
              return (
                <div key={lv} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.76rem', fontWeight: 700 }}>
                  <span
                    style={{
                      width: '14px',
                      height: '14px',
                      borderRadius: '4px',
                      backgroundColor: m.bg,
                      border: `1px solid ${m.border}`,
                      display: 'inline-block',
                    }}
                  />
                  <span style={{ color: 'var(--text-primary)' }}>
                    Lv{lv} {m.label}({m.rangeText})
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(225px, 1fr))',
            gap: '0.85rem',
          }}
        >
          {[6, 7, 8, 9, 10].map(mo => {
            const list = daysByMonth[mo] || [];
            const firstDow = list.length > 0 ? list[0].dowIndex : 0;
            return (
              <div
                key={mo}
                style={{
                  border: '1px solid var(--border-color)',
                  borderRadius: '10px',
                  overflow: 'hidden',
                  backgroundColor: 'var(--bg-primary)',
                }}
              >
                <div
                  style={{
                    backgroundColor: '#142b44',
                    color: '#ffffff',
                    padding: '0.45rem 0.7rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'baseline',
                    gap: '0.4rem',
                  }}
                >
                  <span style={{ fontWeight: 800, fontSize: '0.88rem' }}>{forecastYear}年 {mo}月</span>
                  <span style={{ fontSize: '0.68rem', color: '#cbd5e1' }}>{MONTH_SUBTITLES[mo]}</span>
                </div>
                <div style={{ padding: '0.5rem' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '3px', marginBottom: '4px' }}>
                    {DOW_HEADER.map((w, idx) => (
                      <div
                        key={w}
                        style={{
                          textAlign: 'center',
                          fontSize: '0.7rem',
                          fontWeight: 800,
                          color: idx >= 5 ? '#c84b31' : idx === 2 || idx === 3 ? '#0f766e' : 'var(--text-secondary)',
                        }}
                      >
                        {w}
                      </div>
                    ))}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '3px' }}>
                    {Array.from({ length: firstDow }).map((_, idx) => (
                      <div key={`empty-${mo}-${idx}`} />
                    ))}
                    {list.map(d => {
                      const meta = CROWD_LEVEL_META[d.level];
                      const isSel = selectedDate === d.date;
                      return (
                        <button
                          key={d.date}
                          type="button"
                          onClick={() => setSelectedDate(d.date)}
                          title={`${d.date} (${d.dowLabel})${d.holidayName ? `【${d.holidayName}】` : ''}\n晴天目安: 約${d.expectedDryClimbers}人 (${d.label})\n${d.note}`}
                          style={{
                            height: '28px',
                            borderRadius: '5px',
                            backgroundColor: meta.bg,
                            color: meta.fg,
                            border: isSel
                              ? '2.5px solid #1d4ed8'
                              : d.holidayName
                              ? '1.8px solid #dc2626'
                              : '1px solid transparent',
                            fontWeight: 800,
                            fontSize: '0.76rem',
                            cursor: 'pointer',
                            padding: 0,
                            boxShadow: isSel ? '0 0 0 2px rgba(29,78,216,0.28)' : 'none',
                          }}
                        >
                          {d.day}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ===== 3. 直前・天気連動 混雑シミュレーター（宿・パトロール・現場向け） ===== */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: '1rem',
        }}
      >
        <div style={cardStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.75rem' }}>
            <Sliders size={17} color="#2563eb" />
            <h4 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              🌦️ 直前・天気連動 混雑シミュレーター（宿・現場用）
            </h4>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                対象日（上のカレンダーからクリックでも選択可）
              </label>
              <input
                type="date"
                value={selectedDate}
                onChange={e => e.target.value && setSelectedDate(e.target.value)}
                style={{
                  padding: '0.42rem 0.65rem',
                  borderRadius: '8px',
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--bg-primary)',
                  color: 'var(--text-primary)',
                  fontWeight: 700,
                  fontSize: '0.86rem',
                }}
              />
            </div>

            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                天気予報（降水量・日照）を選択
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                {WEATHER_PRESETS.map(p => {
                  const active = simWeather.precip === p.precip && simWeather.sunshine === p.sunshine;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSimWeather(prev => ({ ...prev, precip: p.precip, sunshine: p.sunshine }))}
                      style={{
                        padding: '0.36rem 0.62rem',
                        borderRadius: '7px',
                        border: active ? '2px solid #2563eb' : '1px solid var(--border-color)',
                        backgroundColor: active ? 'rgba(37, 99, 235, 0.12)' : 'var(--bg-primary)',
                        color: active ? '#1d4ed8' : 'var(--text-primary)',
                        fontWeight: 700,
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                      }}
                    >
                      {p.emoji} {p.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                予想最大風速（利尻空港/本泊目安）
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                {WIND_PRESETS.map(w => {
                  const active = simWeather.windMax === w.windMax;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => setSimWeather(prev => ({ ...prev, windMax: w.windMax }))}
                      style={{
                        padding: '0.36rem 0.65rem',
                        borderRadius: '7px',
                        border: active ? '2px solid #0f766e' : '1px solid var(--border-color)',
                        backgroundColor: active ? 'rgba(15, 118, 110, 0.12)' : 'var(--bg-primary)',
                        color: active ? '#0f766e' : 'var(--text-primary)',
                        fontWeight: 700,
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                      }}
                    >
                      💨 {w.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* シミュレーション結果カード */}
        <div
          style={{
            ...cardStyle,
            borderTop: `4px solid ${lvMeta.bg === '#e2e8f0' ? '#64748b' : lvMeta.bg}`,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: '0.75rem',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                {simResult.date}（{simResult.dowLabel}）
                {simResult.holidayName && (
                  <span style={{ marginLeft: '0.4rem', fontSize: '0.76rem', color: '#dc2626', fontWeight: 800 }}>
                    【{simResult.holidayName}】
                  </span>
                )}
              </div>
              <span
                style={{
                  padding: '0.24rem 0.7rem',
                  borderRadius: '999px',
                  backgroundColor: lvMeta.bg,
                  color: lvMeta.fg,
                  fontSize: '0.8rem',
                  fontWeight: 800,
                }}
              >
                Lv{simResult.level}：{simResult.label}
              </span>
            </div>

            <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
              {simResult.seasonLabel} ／ {simResult.tierLabel}
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '0.6rem',
                marginTop: '0.85rem',
              }}
            >
              <div style={{ padding: '0.65rem', borderRadius: '8px', backgroundColor: 'var(--bg-primary)', border: '1px solid var(--border-color)' }}>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 700 }}>予想入山者数</div>
                <div style={{ fontSize: '1.45rem', fontWeight: 900, color: simResult.level >= 4 ? '#c84b31' : 'var(--text-primary)', lineHeight: 1.2 }}>
                  約{simResult.predictedClimbers}
                  <span style={{ fontSize: '0.78rem', fontWeight: 700 }}>人</span>
                </div>
              </div>
              <div style={{ padding: '0.65rem', borderRadius: '8px', backgroundColor: 'var(--bg-primary)', border: '1px solid var(--border-color)' }}>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 700 }}>山内同時滞留ピーク</div>
                <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#0f766e', lineHeight: 1.2 }}>
                  約{simResult.estimatedPeakOccupancy}
                  <span style={{ fontSize: '0.78rem', fontWeight: 700 }}>人</span>
                </div>
                <div style={{ fontSize: '0.66rem', color: 'var(--text-secondary)' }}>08:00〜11:30頃</div>
              </div>
              <div style={{ padding: '0.65rem', borderRadius: '8px', backgroundColor: 'var(--bg-primary)', border: '1px solid var(--border-color)' }}>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 700 }}>天候補正倍率</div>
                <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#2563eb', lineHeight: 1.2 }}>
                  ×{simResult.weatherMultiplier.toFixed(2)}
                </div>
                <div style={{ fontSize: '0.66rem', color: 'var(--text-secondary)' }}>晴天基準 {simResult.baseCalendarClimbers}人</div>
              </div>
            </div>
          </div>

          <div
            style={{
              padding: '0.7rem 0.85rem',
              borderRadius: '8px',
              backgroundColor: simResult.level >= 3 ? 'rgba(200, 75, 49, 0.08)' : 'rgba(16, 185, 129, 0.08)',
              border: `1px solid ${simResult.level >= 3 ? 'rgba(200, 75, 49, 0.3)' : 'rgba(16, 185, 129, 0.3)'}`,
              fontSize: '0.8rem',
              lineHeight: 1.5,
              color: 'var(--text-primary)',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.45rem',
            }}
          >
            {simResult.level >= 3 ? (
              <AlertTriangle size={16} color="#c84b31" style={{ flexShrink: 0, marginTop: '2px' }} />
            ) : (
              <CloudSun size={16} color="#0f766e" style={{ flexShrink: 0, marginTop: '2px' }} />
            )}
            <span>{simResult.actionAdvice}</span>
          </div>
        </div>
      </div>

      {/* ===== 4. 学習済み係数＆バックテスト精度検証 ===== */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
          gap: '1rem',
        }}
      >
        {/* 左：バックテストグラフ（実績 vs 予測） */}
        <div style={cardStyle}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.6rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Sparkles size={16} color="#7c3aed" />
              <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                バックテスト精度検証（実績 vs 予測）
              </h4>
            </div>
            {backtest && (
              <span style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', fontWeight: 700 }}>{backtest.label}</span>
            )}
          </div>

          {backtest ? (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.45rem', marginBottom: '0.75rem' }}>
                {[
                  { k: '相関係数 r', v: backtest.r.toFixed(2), c: '#2563eb' },
                  { k: '誤差 MAE', v: `${backtest.mae.toFixed(1)}人`, c: '#0f766e' },
                  { k: '4段階一致', v: `${backtest.exactRatePct.toFixed(1)}%`, c: '#7c3aed' },
                  { k: '±1ランク以内', v: `${backtest.withinOneRatePct.toFixed(1)}%`, c: '#c84b31' },
                ].map(item => (
                  <div
                    key={item.k}
                    style={{
                      padding: '0.45rem 0.5rem',
                      borderRadius: '8px',
                      backgroundColor: 'var(--bg-primary)',
                      border: '1px solid var(--border-color)',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)', fontWeight: 700 }}>{item.k}</div>
                    <div style={{ fontSize: '1.05rem', fontWeight: 900, color: item.c }}>{item.v}</div>
                  </div>
                ))}
              </div>

              <div style={{ width: '100%', height: '245px' }}>
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={backtest.series}
                    margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                    onClick={state => {
                      const clicked = state && (state as { activePayload?: Array<{ payload?: { dateStr?: string } }> }).activePayload?.[0]?.payload?.dateStr;
                      if (clicked && onSelectDate) onSelectDate(clicked);
                    }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                    <XAxis dataKey="shortDate" tick={{ fontSize: 10 }} interval={13} />
                    <YAxis tick={{ fontSize: 10 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-secondary)',
                        borderColor: 'var(--border-color)',
                        borderRadius: '8px',
                        fontSize: '0.78rem',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '0.75rem' }} />
                    <ReferenceLine y={180} stroke="#c84b31" strokeDasharray="4 3" />
                    <Bar dataKey="actual" name="実績入山数" fill="#94a3b8" opacity={0.65} />
                    <Line
                      type="monotone"
                      dataKey="predictedWeather"
                      name="予測(カレンダー×気象)"
                      stroke="#142b44"
                      strokeWidth={2}
                      dot={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '0.35rem' }}>
                ※ 棒をクリックすると当日の詳細画面へジャンプできます（赤点線＝180人 激混み境界）。
              </div>
            </>
          ) : (
            <div style={{ padding: '2rem 1rem', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.84rem' }}>
              ログと気象データが30日分以上読み込まれると、自動でバックテスト精度検証を表示します。
            </div>
          )}
        </div>

        {/* 右：説明可能な係数一覧＆離島特有の検証知見 */}
        <div style={cardStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.7rem' }}>
            <Info size={16} color="#0f766e" />
            <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              モデルの学習済み係数（説明可能なルール体系）
            </h4>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', fontSize: '0.78rem' }}>
            <div>
              <div style={{ fontWeight: 800, color: 'var(--text-primary)', marginBottom: '0.35rem' }}>
                1. カレンダー倍率（月・火・金＝1.00基準）
              </div>
              {(
                [
                  ['水・木（おすすめ）', modelParams.tierMult.midweek, '#0f766e'],
                  ['月・火・金（平日）', modelParams.tierMult.weekday_edge, '#3b6e9c'],
                  ['通常土日', modelParams.tierMult.weekend, '#d4822a'],
                  ['3連休・お盆前後', modelParams.tierMult.long_weekend, '#e06b3e'],
                  ['お盆コア（8/9〜15）', modelParams.tierMult.obon_core, '#c84b31'],
                ] as const
              ).map(([lbl, mult, col]) => (
                <div key={lbl} style={{ display: 'grid', gridTemplateColumns: '126px 1fr 48px', alignItems: 'center', gap: '0.4rem', marginBottom: '0.25rem' }}>
                  <span style={{ color: 'var(--text-secondary)', fontWeight: 700 }}>{lbl}</span>
                  <div style={{ height: '10px', backgroundColor: 'var(--bg-primary)', borderRadius: '4px', overflow: 'hidden' }}>
                    <div style={{ width: `${Math.min(100, (mult / 2.6) * 100)}%`, height: '100%', backgroundColor: col, borderRadius: '4px' }} />
                  </div>
                  <strong style={{ color: col, textAlign: 'right' }}>×{mult.toFixed(2)}</strong>
                </div>
              ))}
            </div>

            <div>
              <div style={{ fontWeight: 800, color: 'var(--text-primary)', marginBottom: '0.35rem' }}>
                2. 降水量・風速倍率（無降雨・中風＝1.00基準）
              </div>
              {(
                [
                  ['降雨なし (0mm)', modelParams.rainMult.dry, '#0f766e'],
                  ['小雨 (0.5〜4.5mm)', modelParams.rainMult.light, '#3b6e9c'],
                  ['雨 (5〜14.5mm)', modelParams.rainMult.mod, '#d4822a'],
                  ['本降り (15〜29.5mm)', modelParams.rainMult.heavy, '#e06b3e'],
                  ['大雨 (30mm以上)', modelParams.rainMult.storm, '#c84b31'],
                ] as const
              ).map(([lbl, mult, col]) => (
                <div key={lbl} style={{ display: 'grid', gridTemplateColumns: '126px 1fr 48px', alignItems: 'center', gap: '0.4rem', marginBottom: '0.25rem' }}>
                  <span style={{ color: 'var(--text-secondary)', fontWeight: 700 }}>{lbl}</span>
                  <div style={{ height: '10px', backgroundColor: 'var(--bg-primary)', borderRadius: '4px', overflow: 'hidden' }}>
                    <div style={{ width: `${Math.min(100, mult * 100)}%`, height: '100%', backgroundColor: col, borderRadius: '4px' }} />
                  </div>
                  <strong style={{ color: col, textAlign: 'right' }}>×{mult.toFixed(2)}</strong>
                </div>
              ))}
              <div style={{ marginTop: '0.35rem', fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                風速：穏やか(&lt;6m/s) <strong>×{modelParams.windMult.calm.toFixed(2)}</strong> ／ 普通 <strong>×1.00</strong> ／ 強風(9m/s+) <strong>×{modelParams.windMult.strong.toFixed(2)}</strong>
              </div>
            </div>

            <div
              style={{
                padding: '0.65rem 0.75rem',
                borderRadius: '8px',
                backgroundColor: 'rgba(245, 158, 11, 0.1)',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                fontSize: '0.75rem',
                lineHeight: 1.5,
                color: 'var(--text-primary)',
              }}
            >
              <strong>💡 利尻島の実データ検証知見：</strong>
              200人超の集中日は例外なく「①3連休・お盆」または「②6/25〜7/6の花ピーク」に発生。また離島は悪天候で来島自体が減るため、前日悪天候のリベンジ増は不採用としています。
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
