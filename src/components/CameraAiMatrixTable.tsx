import React from 'react';
import { getEffectiveElevation, type ImageAnalysis } from '../hooks/useCameraAnalysis';
import type { CameraLocationDef } from '../utils/cameraAiClient';
import { getCamImageUrl } from '../utils/camUrl';
import type { InactiveCameraInfo } from '../utils/cameraStatus';
import { InactiveCamerasNotice } from './InactiveCamerasNotice';

interface CameraAiMatrixTableProps {
  selectedDate: string;
  activeTimes: string[];
  activeLocations: CameraLocationDef[];
  inactiveLocations: InactiveCameraInfo<CameraLocationDef>[];
  currentResults?: ImageAnalysis[];
  selectedHourFilter: string;
  onSelectHour: (hour: string) => void;
  onOpenModalImage: (img: { url: string; title: string; sub?: string }) => void;
}

const CELL_STYLE_MAP = {
  alpine_clear: {
    bg: 'rgba(16, 185, 129, 0.16)',
    fg: '#047857',
    label: '山頂◯',
    elevText: '約1,700m',
  },
  high_overcast_clear: {
    bg: 'rgba(14, 165, 233, 0.16)',
    fg: '#0369a1',
    label: '高曇◯',
    elevText: '約1,700m',
  },
  mid_mountain_ok: {
    bg: 'rgba(100, 116, 139, 0.14)',
    fg: '#334155',
    label: '中腹',
    elevText: '約1,000m',
  },
  treeline_only: {
    bg: 'rgba(59, 130, 246, 0.13)',
    fg: '#1d4ed8',
    label: '山麓',
    elevText: '約500m',
  },
  whiteout: {
    bg: 'rgba(148, 163, 184, 0.12)',
    fg: '#64748b',
    label: 'ガス',
    elevText: '0m',
  },
} as const;

const LEGEND_ITEMS = [
  { bg: 'rgba(16, 185, 129, 0.28)', label: '山頂◯' },
  { bg: 'rgba(14, 165, 233, 0.28)', label: '高曇◯' },
  { bg: 'rgba(100, 116, 139, 0.26)', label: '中腹' },
  { bg: 'rgba(59, 130, 246, 0.25)', label: '山麓' },
  { bg: 'rgba(148, 163, 184, 0.24)', label: 'ガス' },
];

function hasUsableRecord(rec?: ImageAnalysis): boolean {
  if (!rec) return false;
  return rec.status !== 'missing' && rec.visibility !== 'missing';
}

export const CameraAiMatrixTable: React.FC<CameraAiMatrixTableProps> = ({
  selectedDate,
  activeTimes,
  activeLocations,
  inactiveLocations,
  currentResults,
  selectedHourFilter,
  onSelectHour,
  onOpenModalImage,
}) => {
  // 終日欠測している地点行・全地点欠測している時刻列を除外してノイズを減らす
  const visibleLocations = activeLocations.filter(loc =>
    activeTimes.some(t => hasUsableRecord(currentResults?.find(r => r.fileName === `${t}_${loc.id}.jpg`)))
  );
  const visibleTimes = activeTimes.filter(t =>
    visibleLocations.some(loc => hasUsableRecord(currentResults?.find(r => r.fileName === `${t}_${loc.id}.jpg`)))
  );

  if (visibleLocations.length === 0 || visibleTimes.length === 0) {
    return null;
  }

  const isAllMode = selectedHourFilter === 'all';
  const defaultSingleHour =
    ['11', '09', '13', '15', '07', '17'].find(h => visibleTimes.includes(h)) || visibleTimes[0];

  return (
    <section
      style={{
        marginBottom: '1.75rem',
        padding: '1.15rem 1.3rem',
        backgroundColor: 'var(--bg-primary)',
        borderRadius: '12px',
        border: '1px solid var(--border-color)',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.75rem',
          marginBottom: '0.9rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.65rem', flexWrap: 'wrap' }}>
          <h4 style={{ margin: 0, fontWeight: 800, fontSize: '1rem', color: 'var(--text-primary)' }}>
            時間帯 × 地点 視界一覧
          </h4>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            時刻クリックで下の写真を切替
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
            {LEGEND_ITEMS.map(item => (
              <span key={item.label} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.32rem' }}>
                <span
                  style={{
                    width: '10px',
                    height: '10px',
                    borderRadius: '3px',
                    backgroundColor: item.bg,
                    display: 'inline-block',
                  }}
                />
                {item.label}
              </span>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onSelectHour(isAllMode ? defaultSingleHour : 'all')}
            style={{
              padding: '0.32rem 0.75rem',
              borderRadius: '7px',
              border: isAllMode ? '1px solid #1e293b' : '1px solid var(--border-color)',
              backgroundColor: isAllMode ? '#1e293b' : 'var(--bg-secondary)',
              color: isAllMode ? '#fff' : 'var(--text-primary)',
              fontWeight: 700,
              fontSize: '0.8rem',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {isAllMode ? '1時間帯表示に戻す' : `全時間帯を表示 (${visibleTimes.length}枠)`}
          </button>
        </div>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem', minWidth: '540px' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
              <th
                style={{
                  textAlign: 'left',
                  padding: '0.55rem 0.65rem',
                  fontWeight: 700,
                  fontSize: '0.82rem',
                  color: 'var(--text-secondary)',
                  width: '132px',
                }}
              >
                地点
              </th>
              {visibleTimes.map(t => {
                const isSelected = selectedHourFilter === t;
                return (
                  <th
                    key={t}
                    style={{
                      textAlign: 'center',
                      padding: '0.45rem 0.3rem',
                      backgroundColor: isSelected ? 'rgba(37, 99, 235, 0.07)' : 'transparent',
                      borderRadius: isSelected ? '8px 8px 0 0' : undefined,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectHour(t)}
                      style={{
                        border: 'none',
                        backgroundColor: isSelected ? '#2563eb' : 'transparent',
                        color: isSelected ? '#fff' : 'var(--text-primary)',
                        fontWeight: 800,
                        fontSize: '0.88rem',
                        borderRadius: '7px',
                        padding: '0.28rem 0.65rem',
                        cursor: 'pointer',
                      }}
                      title={`${t}:00の写真を下に表示`}
                    >
                      {t}:00
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visibleLocations.map(loc => (
              <tr key={loc.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                <td style={{ padding: '0.6rem 0.65rem' }} title={`${loc.name}（${loc.bcSlopeName}）`}>
                  <div style={{ fontWeight: 700, color: 'var(--text-primary)', whiteSpace: 'nowrap', fontSize: '0.9rem' }}>
                    {loc.shortName}
                  </div>
                </td>
                {visibleTimes.map(t => {
                  const isColSelected = selectedHourFilter === t;
                  const fileName = `${t}_${loc.id}.jpg`;
                  const rec = currentResults?.find(r => r.fileName === fileName);
                  const colBg = isColSelected ? 'rgba(37, 99, 235, 0.07)' : 'transparent';

                  if (!hasUsableRecord(rec)) {
                    return (
                      <td
                        key={t}
                        style={{
                          textAlign: 'center',
                          padding: '0.45rem 0.3rem',
                          color: 'var(--text-secondary)',
                          backgroundColor: colBg,
                        }}
                      >
                        —
                      </td>
                    );
                  }
                  if (rec!.status === 'camera_error' || rec!.visibility === 'camera_error') {
                    return (
                      <td
                        key={t}
                        style={{
                          textAlign: 'center',
                          padding: '0.45rem 0.3rem',
                          color: '#b45309',
                          fontSize: '0.8rem',
                          fontWeight: 700,
                          backgroundColor: colBg,
                        }}
                        title={rec!.reason || 'カメラ障害・暗転のため除外'}
                      >
                        障害
                      </td>
                    );
                  }

                  const { bcStatus } = getEffectiveElevation(rec!);
                  const isHighOvercast =
                    bcStatus === 'alpine_clear' &&
                    (rec!.mountain_weather === 'high_overcast' || rec!.cloud_pattern === 'high_clouds');
                  const styleKey = isHighOvercast ? 'high_overcast_clear' : bcStatus;
                  const styleInfo = CELL_STYLE_MAP[styleKey] || CELL_STYLE_MAP.whiteout;

                  return (
                    <td key={t} style={{ textAlign: 'center', padding: '0.35rem 0.28rem', backgroundColor: colBg }}>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectHour(t);
                          onOpenModalImage({
                            url: getCamImageUrl(`cams/${selectedDate}/${fileName}`),
                            title: `${loc.name} - ${selectedDate} ${t}:00（視界目安: ${styleInfo.elevText}）`,
                            sub: rec!.reason,
                          });
                        }}
                        style={{
                          width: '100%',
                          padding: '0.46rem 0.3rem',
                          borderRadius: '7px',
                          border: 'none',
                          backgroundColor: styleInfo.bg,
                          color: styleInfo.fg,
                          fontWeight: 800,
                          fontSize: '0.86rem',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: '0.1rem',
                          lineHeight: 1.2,
                        }}
                        title={`${styleInfo.label}（${styleInfo.elevText}）: ${rec!.reason}`}
                      >
                        <span>{styleInfo.label}</span>
                        {typeof rec!.cloud_cover === 'number' && rec!.cloud_cover >= 0 && (
                          <span style={{ fontSize: '0.72rem', fontWeight: 600, opacity: 0.72 }}>
                            雲{rec!.cloud_cover}
                          </span>
                        )}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <InactiveCamerasNotice items={inactiveLocations} compact />
    </section>
  );
};
