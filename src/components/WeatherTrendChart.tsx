import React, { useMemo, useState, useRef } from 'react';
import { Wind } from 'lucide-react';
import type { WeatherTrendPoint, WeatherTrendSeries } from '../utils/weatherApi';

type CompareMode = 'mountain' | 'island';
type StationKey = 'motodomari' | 'kutsugata' | 'upper850';

export interface WeatherTrendChartProps {
  series: WeatherTrendSeries | null;
  isLoading?: boolean;
  title?: string;
  selectedHour?: string;
  selectableHours?: string[];
  onSelectHour?: (hour: string) => void;
  compact?: boolean;
  defaultShowUpper850?: boolean;
}

const SVG_W = 640;
const SVG_H = 186;
const PAD_L = 46;
const PAD_R = 14;
const PLOT_W = SVG_W - PAD_L - PAD_R;

// 気温エリア（上段）と風速・風向エリア（下段）に十分な呼吸を持たせる
const TEMP_TOP = 20;
const TEMP_BOTTOM = 94;
const WIND_ARROW_Y = 118;
const WIND_BAR_TOP = 128;
const WIND_BAR_BOTTOM = 162;
const X_LABEL_Y = 178;

interface LineSeriesSpec {
  key: StationKey;
  label: string;
  subLabel: string;
  color: string;
  barColor: string;
  arrowColor: string;
  dashed: boolean;
  isForecast?: boolean;
  getTemp: (p: WeatherTrendPoint) => number | null | undefined;
  getWindSpeed: (p: WeatherTrendPoint) => number | null | undefined;
  getWindDir: (p: WeatherTrendPoint) => number | null | undefined;
  getWindDirText: (p: WeatherTrendPoint) => string | undefined;
}

const STATION_SPECS: Record<StationKey, LineSeriesSpec> = {
  motodomari: {
    key: 'motodomari',
    label: '本泊',
    subLabel: '標高30m・実測',
    color: '#ea580c',
    barColor: 'rgba(56, 189, 248, 0.5)',
    arrowColor: 'var(--text-primary)',
    dashed: false,
    getTemp: p => p.motodomariTemp,
    getWindSpeed: p => p.motodomariWindSpeed,
    getWindDir: p => p.motodomariWindDir,
    getWindDirText: p => p.motodomariWindDirText,
  },
  kutsugata: {
    key: 'kutsugata',
    label: '沓形',
    subLabel: '標高14m・実測',
    color: '#059669',
    barColor: 'rgba(16, 185, 129, 0.42)',
    arrowColor: 'var(--text-primary)',
    dashed: true,
    getTemp: p => p.kutsugataTemp,
    getWindSpeed: p => p.kutsugataWindSpeed,
    getWindDir: p => p.kutsugataWindDir,
    getWindDirText: p => p.kutsugataWindDirText,
  },
  upper850: {
    key: 'upper850',
    label: '上空 1,500m',
    subLabel: '850hPa・予報',
    color: '#2563eb',
    barColor: 'rgba(99, 102, 241, 0.44)',
    arrowColor: '#4f46e5',
    dashed: true,
    isForecast: true,
    getTemp: p => p.upper850Temp,
    getWindSpeed: p => p.upper850WindSpeed,
    getWindDir: p => p.upper850WindDir,
    getWindDirText: p => p.upper850WindDirText,
  },
};

function formatTemp(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '--';
  return `${val.toFixed(1)}℃`;
}

function formatWind(speed: number | null | undefined, dirText?: string): string {
  if (speed === null || speed === undefined || Number.isNaN(speed)) return '--';
  const dir = dirText && dirText !== '-' ? `${dirText} ` : '';
  return `${dir}${speed.toFixed(1)}m/s`;
}

function buildPolylineSegments(
  points: WeatherTrendPoint[],
  getX: (idx: number) => number,
  getVal: (p: WeatherTrendPoint) => number | null | undefined,
  getY: (val: number) => number
): string[] {
  const segments: string[] = [];
  let current: string[] = [];
  points.forEach((p, idx) => {
    const v = getVal(p);
    if (typeof v === 'number' && !Number.isNaN(v)) {
      current.push(`${getX(idx).toFixed(1)},${getY(v).toFixed(1)}`);
    } else if (current.length > 0) {
      if (current.length >= 2) segments.push(current.join(' '));
      current = [];
    }
  });
  if (current.length >= 2) segments.push(current.join(' '));
  return segments;
}

function niceWindMax(rawMax: number): number {
  if (rawMax <= 6) return 8;
  if (rawMax <= 10) return 12;
  if (rawMax <= 14) return 16;
  if (rawMax <= 18) return 20;
  if (rawMax <= 24) return 25;
  if (rawMax <= 30) return 35;
  return Math.ceil(rawMax / 10) * 10;
}

export const WeatherTrendChart: React.FC<WeatherTrendChartProps> = ({
  series,
  isLoading = false,
  title,
  selectedHour,
  selectableHours,
  onSelectHour,
  compact = false,
  defaultShowUpper850 = true,
}) => {
  const [compareMode, setCompareMode] = useState<CompareMode>(defaultShowUpper850 ? 'mountain' : 'island');
  const [windStationByMode, setWindStationByMode] = useState<Record<CompareMode, StationKey>>({
    mountain: 'motodomari',
    island: 'motodomari',
  });
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const points = useMemo(() => series?.points ?? [], [series]);
  const hasUpper850 = Boolean(series?.hasUpper850);
  const effectiveMode: CompareMode = hasUpper850 ? compareMode : 'island';

  // 表示する2本のラインを常に「主役2本」に絞る
  const pairSpecs: [LineSeriesSpec, LineSeriesSpec] = useMemo(() => {
    if (effectiveMode === 'mountain') {
      return [STATION_SPECS.motodomari, STATION_SPECS.upper850];
    }
    return [STATION_SPECS.motodomari, STATION_SPECS.kutsugata];
  }, [effectiveMode]);

  const activeWindKey: StationKey = useMemo(() => {
    const chosen = windStationByMode[effectiveMode];
    if (chosen === pairSpecs[0].key || chosen === pairSpecs[1].key) return chosen;
    return pairSpecs[0].key;
  }, [windStationByMode, effectiveMode, pairSpecs]);

  const activeWindSpec = STATION_SPECS[activeWindKey];

  const handleSelectWindStation = (key: StationKey) => {
    setWindStationByMode(prev => ({ ...prev, [effectiveMode]: key }));
  };

  // 選択中時刻 (selectedHour: "11" 等) に対応するインデックス
  const selectedIdx = useMemo(() => {
    if (!selectedHour || selectedHour === 'all' || points.length === 0) return null;
    const hrNum = parseInt(selectedHour, 10);
    if (Number.isNaN(hrNum)) return null;
    const exact = points.findIndex(p => p.hour === hrNum && p.minute === 0);
    if (exact >= 0) return exact;
    const approx = points.findIndex(p => p.hour === hrNum);
    return approx >= 0 ? approx : null;
  }, [points, selectedHour]);

  // 最新の実測データが入っているインデックス
  const latestValidIdx = useMemo(() => {
    for (let i = points.length - 1; i >= 0; i--) {
      const p = points[i];
      if (p.motodomariTemp !== null && p.motodomariTemp !== undefined) return i;
      if (p.kutsugataTemp !== null && p.kutsugataTemp !== undefined) return i;
    }
    return points.length > 0 ? points.length - 1 : -1;
  }, [points]);

  // ヘッダーに表示する基準点（ホバー優先 > アーカイブ選択時刻 > 最新観測点）
  const activeIdx =
    hoverIdx !== null
      ? hoverIdx
      : selectedIdx !== null
        ? selectedIdx
        : latestValidIdx >= 0
          ? latestValidIdx
          : null;
  const activePoint = activeIdx !== null && points[activeIdx] ? points[activeIdx] : null;

  // 気温スケール算出（現在表示中の2本だけに自動フィット）
  const { minTemp, maxTemp } = useMemo(() => {
    const vals: number[] = [];
    points.forEach(p => {
      const v0 = pairSpecs[0].getTemp(p);
      const v1 = pairSpecs[1].getTemp(p);
      if (typeof v0 === 'number') vals.push(v0);
      if (typeof v1 === 'number') vals.push(v1);
    });
    if (vals.length === 0) return { minTemp: -10, maxTemp: 10 };
    const rawMin = Math.min(...vals);
    const rawMax = Math.max(...vals);
    const pad = Math.max(1.2, (rawMax - rawMin) * 0.14);
    const step = rawMax - rawMin <= 6 ? 1 : 2;
    const lo = Math.floor((rawMin - pad) / step) * step;
    const hi = Math.ceil((rawMax + pad) / step) * step;
    return lo === hi ? { minTemp: lo - 2, maxTemp: hi + 2 } : { minTemp: lo, maxTemp: hi };
  }, [points, pairSpecs]);

  const maxWindScale = useMemo(() => {
    let maxW = 0;
    points.forEach(p => {
      const w = activeWindSpec.getWindSpeed(p);
      if (typeof w === 'number' && w > maxW) maxW = w;
    });
    return niceWindMax(maxW);
  }, [points, activeWindSpec]);

  const getX = (idx: number) => {
    if (points.length <= 1) return PAD_L;
    return PAD_L + (idx / (points.length - 1)) * PLOT_W;
  };

  const getTempY = (val: number) => {
    const ratio = (val - minTemp) / (maxTemp - minTemp);
    return TEMP_BOTTOM - ratio * (TEMP_BOTTOM - TEMP_TOP);
  };

  const getWindBarH = (val: number) => {
    const clamped = Math.max(0, Math.min(val, maxWindScale));
    return (clamped / maxWindScale) * (WIND_BAR_BOTTOM - WIND_BAR_TOP);
  };

  const primarySegments = useMemo(
    () => buildPolylineSegments(points, getX, pairSpecs[0].getTemp, getTempY),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [points, minTemp, maxTemp, pairSpecs]
  );
  const secondarySegments = useMemo(
    () => buildPolylineSegments(points, getX, pairSpecs[1].getTemp, getTempY),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [points, minTemp, maxTemp, pairSpecs]
  );

  // ポインター位置から最寄りデータ点インデックスを算出
  const resolveIndexFromClientX = (clientX: number): number | null => {
    if (!svgRef.current || points.length === 0) return null;
    const rect = svgRef.current.getBoundingClientRect();
    if (rect.width <= 0) return null;
    const svgX = ((clientX - rect.left) / rect.width) * SVG_W;
    const ratio = (svgX - PAD_L) / PLOT_W;
    const clamped = Math.max(0, Math.min(1, ratio));
    return Math.round(clamped * (points.length - 1));
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const idx = resolveIndexFromClientX(e.clientX);
    if (idx !== null) setHoverIdx(idx);
  };

  const handlePointerLeave = () => {
    setHoverIdx(null);
  };

  const handleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!onSelectHour || !selectableHours || selectableHours.length === 0) return;
    const idx = resolveIndexFromClientX(e.clientX);
    if (idx === null || !points[idx]) return;
    const clickedMinutes = points[idx].hour * 60 + points[idx].minute;
    let bestHour = selectableHours[0];
    let bestDiff = Infinity;
    selectableHours.forEach(hrStr => {
      const h = parseInt(hrStr, 10);
      if (Number.isNaN(h)) return;
      const diff = Math.abs(h * 60 - clickedMinutes);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestHour = hrStr;
      }
    });
    onSelectHour(bestHour);
  };

  if (isLoading) {
    return (
      <div
        style={{
          padding: compact ? '0.75rem 1rem' : '1rem 1.25rem',
          borderRadius: '12px',
          backgroundColor: 'var(--bg-primary)',
          border: '1px solid var(--border-color)',
          fontSize: '0.84rem',
          color: 'var(--text-secondary)',
        }}
      >
        気象推移データを読み込み中...
      </div>
    );
  }

  if (!series || points.length === 0) {
    return null;
  }

  // 日付境界（00:00）
  const midnightIdx =
    series.mode === 'recent24h'
      ? points.findIndex((p, idx) => idx > 0 && p.hour === 0 && p.minute === 0)
      : -1;

  // 正時ポイント（風向矢印・破線ドット）
  const hourlyPointIndices = points
    .map((p, idx) => ({ p, idx }))
    .filter(({ p }) => p.minute === 0);

  // X軸目盛り（3時間ごと）
  const xTicks = hourlyPointIndices.filter(({ p }) => p.hour % 3 === 0);

  // 0℃ラインの有無
  const showZeroLine = minTemp < 0 && maxTemp > 0;
  const zeroY = showZeroLine ? getTempY(0) : null;

  const barWidth = Math.max(2, Math.min(12, (PLOT_W / Math.max(points.length, 1)) * 0.7));

  const activeTimeTag = activePoint
    ? hoverIdx !== null
      ? `${activePoint.label} 時点`
      : selectedIdx !== null
        ? `${activePoint.label} 連動中`
        : `${activePoint.label} 観測`
    : '';

  const selectableHourSet = new Set(selectableHours || []);

  return (
    <div
      style={{
        backgroundColor: 'var(--bg-primary)',
        border: '1px solid var(--border-color)',
        borderRadius: '12px',
        padding: compact ? '0.8rem 0.95rem 0.7rem' : '1rem 1.15rem 0.85rem',
        display: 'flex',
        flexDirection: 'column',
        gap: compact ? '0.55rem' : '0.7rem',
      }}
    >
      {/* 1段目：タイトル＋時刻バッジ ／ モード切替（常に1か所だけ） */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.5rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          {title && (
            <span style={{ fontSize: '0.86rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              {title}
            </span>
          )}
          {activeTimeTag && (
            <span
              style={{
                fontSize: '0.74rem',
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
                padding: '0.12rem 0.52rem',
                borderRadius: '999px',
                backgroundColor:
                  hoverIdx !== null || selectedIdx !== null
                    ? 'rgba(37, 99, 235, 0.14)'
                    : 'rgba(148, 163, 184, 0.16)',
                color:
                  hoverIdx !== null || selectedIdx !== null
                    ? 'var(--accent-primary)'
                    : 'var(--text-secondary)',
              }}
            >
              {activeTimeTag}
            </span>
          )}
        </div>

        {/* 比較モード切替（上空850hPaがある日のみ2択を表示） */}
        {hasUpper850 && (
          <div
            role="tablist"
            aria-label="比較対象切替"
            style={{
              display: 'inline-flex',
              padding: '0.18rem',
              borderRadius: '8px',
              backgroundColor: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
              gap: '0.18rem',
            }}
          >
            {(
              [
                { id: 'mountain', label: '山頂×麓' },
                { id: 'island', label: '本泊×沓形' },
              ] as Array<{ id: CompareMode; label: string }>
            ).map(tab => {
              const active = effectiveMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setCompareMode(tab.id)}
                  style={{
                    padding: '0.22rem 0.62rem',
                    borderRadius: '6px',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: '0.76rem',
                    fontWeight: active ? 800 : 600,
                    backgroundColor: active ? 'var(--accent-primary)' : 'transparent',
                    color: active ? '#ffffff' : 'var(--text-secondary)',
                    transition: 'background-color 0.15s ease',
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 2段目：主役2本だけの見やすい2行凡例（行クリックで風バー対象を切替） */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: '0.45rem',
        }}
      >
        {pairSpecs.map(spec => {
          const isWindActive = activeWindKey === spec.key;
          const tempVal = activePoint ? spec.getTemp(activePoint) : null;
          const windSpd = activePoint ? spec.getWindSpeed(activePoint) : null;
          const windDirText = activePoint ? spec.getWindDirText(activePoint) : undefined;

          return (
            <button
              key={spec.key}
              type="button"
              onClick={() => handleSelectWindStation(spec.key)}
              title={`${spec.label}の風速・風向を下段バーに表示`}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.6rem',
                padding: '0.42rem 0.68rem',
                borderRadius: '9px',
                border: isWindActive
                  ? `1px solid ${spec.color}`
                  : '1px solid var(--border-color)',
                backgroundColor: isWindActive
                  ? 'var(--bg-secondary)'
                  : 'transparent',
                cursor: 'pointer',
                textAlign: 'left',
                fontVariantNumeric: 'tabular-nums',
                transition: 'border-color 0.15s ease, background-color 0.15s ease',
              }}
            >
              {/* 左：ライン種別アイコン＋地点名 */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.48rem', minWidth: 0 }}>
                {spec.dashed ? (
                  <span
                    style={{
                      width: '14px',
                      height: '0px',
                      borderTop: `2.5px dashed ${spec.color}`,
                      flexShrink: 0,
                    }}
                  />
                ) : (
                  <span
                    style={{
                      width: '11px',
                      height: '11px',
                      borderRadius: '50%',
                      backgroundColor: spec.color,
                      flexShrink: 0,
                    }}
                  />
                )}
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.35rem', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.84rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                    {spec.label}
                  </span>
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                    {spec.subLabel}
                  </span>
                </div>
              </div>

              {/* 右：気温 ＋ 風（風バー表示中インジケーター付き） */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexShrink: 0 }}>
                <span style={{ fontSize: '0.98rem', fontWeight: 800, color: spec.color }}>
                  {formatTemp(tempVal)}
                </span>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                    fontSize: '0.76rem',
                    fontWeight: isWindActive ? 700 : 500,
                    padding: '0.12rem 0.42rem',
                    borderRadius: '6px',
                    backgroundColor: isWindActive ? 'rgba(56, 189, 248, 0.16)' : 'transparent',
                    color: isWindActive ? 'var(--text-primary)' : 'var(--text-secondary)',
                  }}
                >
                  <Wind size={12} style={{ opacity: isWindActive ? 0.95 : 0.45, flexShrink: 0 }} />
                  {formatWind(windSpd, windDirText)}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* 3段目：SVG 複合グラフ本体（2本ライン＋風向矢印＋風速バー） */}
      <div style={{ width: '100%', overflow: 'hidden' }}>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          role="img"
          aria-label="気温・風速・風向の時系列推移グラフ"
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          onClick={handleClick}
          style={{
            width: '100%',
            height: 'auto',
            display: 'block',
            cursor: onSelectHour && selectableHours && selectableHours.length > 0 ? 'pointer' : 'crosshair',
            touchAction: 'pan-y',
            userSelect: 'none',
          }}
        >
          {/* 気温エリアの水平補助線（上端・下端・0℃ライン） */}
          <line
            x1={PAD_L}
            y1={TEMP_TOP}
            x2={SVG_W - PAD_R}
            y2={TEMP_TOP}
            stroke="var(--border-color)"
            strokeWidth="0.8"
            strokeDasharray="2 3"
          />
          <line
            x1={PAD_L}
            y1={TEMP_BOTTOM}
            x2={SVG_W - PAD_R}
            y2={TEMP_BOTTOM}
            stroke="var(--border-color)"
            strokeWidth="0.9"
          />
          {zeroY !== null && (
            <>
              <line
                x1={PAD_L}
                y1={zeroY}
                x2={SVG_W - PAD_R}
                y2={zeroY}
                stroke="var(--text-secondary)"
                strokeWidth="0.8"
                strokeDasharray="3 3"
                opacity="0.45"
              />
              <text
                x={PAD_L - 6}
                y={zeroY + 3.5}
                textAnchor="end"
                fontSize="9.5"
                fill="var(--text-secondary)"
                fontWeight="600"
              >
                0℃
              </text>
            </>
          )}

          {/* 左軸：最高/最低気温ラベル（ニュートラル色で視認性向上） */}
          <text
            x={PAD_L - 6}
            y={TEMP_TOP + 4}
            textAnchor="end"
            fontSize="10.5"
            fill="var(--text-secondary)"
            fontWeight="700"
          >
            {maxTemp}℃
          </text>
          <text
            x={PAD_L - 6}
            y={TEMP_BOTTOM + 2}
            textAnchor="end"
            fontSize="10.5"
            fill="var(--text-secondary)"
            fontWeight="700"
          >
            {minTemp}℃
          </text>

          {/* 風速エリアの基準線・左ラベル */}
          <line
            x1={PAD_L}
            y1={WIND_BAR_TOP}
            x2={SVG_W - PAD_R}
            y2={WIND_BAR_TOP}
            stroke="var(--border-color)"
            strokeWidth="0.7"
            strokeDasharray="2 3"
          />
          <line
            x1={PAD_L}
            y1={WIND_BAR_BOTTOM}
            x2={SVG_W - PAD_R}
            y2={WIND_BAR_BOTTOM}
            stroke="var(--border-color)"
            strokeWidth="0.9"
          />
          <text
            x={PAD_L - 6}
            y={WIND_BAR_TOP + 5}
            textAnchor="end"
            fontSize="10"
            fill="var(--text-secondary)"
            fontWeight="700"
          >
            {maxWindScale}m/s
          </text>

          {/* 日付境界（00:00）縦点線 */}
          {midnightIdx >= 0 && (
            <g>
              <line
                x1={getX(midnightIdx)}
                y1={8}
                x2={getX(midnightIdx)}
                y2={WIND_BAR_BOTTOM}
                stroke="var(--text-secondary)"
                strokeWidth="1"
                strokeDasharray="3 3"
                opacity="0.6"
              />
              <text
                x={getX(midnightIdx) + 4}
                y={15}
                fontSize="10"
                fill="var(--text-secondary)"
                fontWeight="700"
              >
                {points[midnightIdx].dateStr.slice(5).replace('-', '/')}
              </text>
            </g>
          )}

          {/* 風速の縦棒グラフ */}
          {points.map((p, idx) => {
            const w = activeWindSpec.getWindSpeed(p);
            if (typeof w !== 'number' || w <= 0) return null;
            const h = Math.max(1.2, getWindBarH(w));
            const x = getX(idx);
            return (
              <rect
                key={`wbar-${idx}`}
                x={x - barWidth / 2}
                y={WIND_BAR_BOTTOM - h}
                width={barWidth}
                height={h}
                fill={activeWindSpec.barColor}
                rx="0.9"
              />
            );
          })}

          {/* 風向矢印（1時間ごと・deg + 180 で風が吹いていく向き） */}
          {hourlyPointIndices.map(({ p, idx }) => {
            const dir = activeWindSpec.getWindDir(p);
            const spd = activeWindSpec.getWindSpeed(p);
            const x = getX(idx);
            if (spd === null || spd === undefined) return null;
            if (dir === null || dir === undefined || spd < 0.3) {
              return (
                <circle
                  key={`wdir-${idx}`}
                  cx={x}
                  cy={WIND_ARROW_Y}
                  r="1.6"
                  fill="var(--text-secondary)"
                  opacity="0.5"
                />
              );
            }
            const rot = (dir + 180) % 360;
            return (
              <g key={`wdir-${idx}`} transform={`translate(${x.toFixed(1)}, ${WIND_ARROW_Y}) rotate(${rot})`}>
                <path
                  d="M 0,-4.4 L 2.9,3.6 L 0,1.5 L -2.9,3.6 Z"
                  fill={activeWindSpec.arrowColor}
                  opacity="0.85"
                />
              </g>
            );
          })}

          {/* 比較ライン（2本目：破線＋正時ドット） */}
          {secondarySegments.map((pts, i) => (
            <polyline
              key={`sec-${i}`}
              points={pts}
              fill="none"
              stroke={pairSpecs[1].color}
              strokeWidth="2"
              strokeDasharray="5 3"
              strokeLinejoin="round"
              strokeLinecap="round"
              opacity="0.92"
            />
          ))}
          {hourlyPointIndices.map(({ p, idx }) => {
            const v = pairSpecs[1].getTemp(p);
            if (typeof v !== 'number') return null;
            return (
              <circle
                key={`sdot-${idx}`}
                cx={getX(idx)}
                cy={getTempY(v)}
                r="2.2"
                fill={pairSpecs[1].color}
              />
            );
          })}

          {/* 主ライン（1本目：実線） */}
          {primarySegments.map((pts, i) => (
            <polyline
              key={`pri-${i}`}
              points={pts}
              fill="none"
              stroke={pairSpecs[0].color}
              strokeWidth="2.4"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}

          {/* アーカイブ選択中の時刻カーソル（青い縦線） */}
          {selectedIdx !== null && points[selectedIdx] && (
            <g>
              <line
                x1={getX(selectedIdx)}
                y1={14}
                x2={getX(selectedIdx)}
                y2={WIND_BAR_BOTTOM + 2}
                stroke="#2563eb"
                strokeWidth="2"
              />
              <rect
                x={Math.min(SVG_W - PAD_R - 36, Math.max(PAD_L, getX(selectedIdx) - 18))}
                y={1}
                width={36}
                height={14}
                rx="4"
                fill="#2563eb"
              />
              <text
                x={Math.min(SVG_W - PAD_R - 18, Math.max(PAD_L + 18, getX(selectedIdx)))}
                y={11.5}
                textAnchor="middle"
                fontSize="9.5"
                fontWeight="800"
                fill="#ffffff"
              >
                {points[selectedIdx].label}
              </text>
            </g>
          )}

          {/* ホバー追従カーソル＆フォーカスドット */}
          {hoverIdx !== null && points[hoverIdx] && (
            <g>
              <line
                x1={getX(hoverIdx)}
                y1={TEMP_TOP - 4}
                x2={getX(hoverIdx)}
                y2={WIND_BAR_BOTTOM + 2}
                stroke="var(--text-secondary)"
                strokeWidth="1.2"
                strokeDasharray="2 2"
              />
              {pairSpecs.map(spec => {
                const v = spec.getTemp(points[hoverIdx]);
                if (typeof v !== 'number') return null;
                return (
                  <circle
                    key={`hdot-${spec.key}`}
                    cx={getX(hoverIdx)}
                    cy={getTempY(v)}
                    r="3.8"
                    fill={spec.color}
                    stroke="#ffffff"
                    strokeWidth="1.5"
                  />
                );
              })}
            </g>
          )}

          {/* アーカイブ画面のクリック可能カメラ撮影スロット目印 */}
          {onSelectHour &&
            selectableHourSet.size > 0 &&
            hourlyPointIndices.map(({ p, idx }) => {
              const hh = String(p.hour).padStart(2, '0');
              if (!selectableHourSet.has(hh)) return null;
              const isSelected = selectedHour === hh;
              return (
                <circle
                  key={`cam-slot-${idx}`}
                  cx={getX(idx)}
                  cy={WIND_BAR_BOTTOM + 4}
                  r={isSelected ? 3.2 : 2}
                  fill={isSelected ? '#2563eb' : 'var(--accent-primary)'}
                  opacity={isSelected ? 1 : 0.55}
                />
              );
            })}

          {/* X軸時刻ラベル（3時間おき） */}
          {xTicks.map(({ p, idx }) => (
            <text
              key={`xtick-${idx}`}
              x={getX(idx)}
              y={X_LABEL_Y}
              textAnchor="middle"
              fontSize="10"
              fill="var(--text-secondary)"
              fontWeight="600"
            >
              {p.hour}時
            </text>
          ))}
        </svg>
      </div>

      {/* 極小フッター（1行に簡潔化） */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          gap: '0.25rem 0.75rem',
          fontSize: '0.72rem',
          color: 'var(--text-secondary)',
        }}
      >
        <span>
          {series.sourceLabel} ・ 風バーは上カード選択で切替（矢印は吹走方向: ↓＝北風）
        </span>
        {onSelectHour && selectableHours && selectableHours.length > 0 && (
          <span>グラフクリックでカメラ時刻切替</span>
        )}
      </div>
    </div>
  );
};
