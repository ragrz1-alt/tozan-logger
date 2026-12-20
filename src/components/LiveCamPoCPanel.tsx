import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { format, parseISO } from 'date-fns';
import { ja } from 'date-fns/locale';
import {
  RefreshCw,
  CheckCircle2,
  Play,
  Square,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  Sparkles,
  VideoOff,
  Maximize2,
  X,
} from 'lucide-react';
import {
  useCameraAnalysis,
  type ImageAnalysis,
  evaluateDailyCameraVisibility,
  persistCameraAnalysisResults,
  getTargetHoursForDate,
  getEffectiveElevation,
  isValidCameraAnalysis,
} from '../hooks/useCameraAnalysis';
import {
  fetchWeatherData,
  fetchDailyWeatherTrend,
  type WeatherData,
  type WeatherTrendSeries,
} from '../utils/weatherApi';
import { getCamImageUrl } from '../utils/camUrl';
import {
  fetchCamHistory,
  partitionCamerasForDisplay,
  type CamHistory,
} from '../utils/cameraStatus';
import {
  CAMERA_LOCATIONS,
  getTodayJstStr,
  getWindDirString,
  getAvailableDatesFromHistory,
  isDayAnalyzedForDate,
  analyzeSingleDateWithAi,
} from '../utils/cameraAiClient';
import { InactiveCamerasNotice } from './InactiveCamerasNotice';
import { CameraAiAdminPanel } from './CameraAiAdminPanel';
import { CameraAiMatrixTable } from './CameraAiMatrixTable';
import { WeatherTrendChart } from './WeatherTrendChart';

export interface LiveCamPoCPanelProps {
  isAdmin?: boolean;
}

function getSingleStatusPill(
  vis: string,
  summitVisible?: boolean,
  mountainWeather?: string,
  cloudPattern?: string
) {
  switch (vis) {
    case 'clear':
      if (mountainWeather === 'high_overcast' || cloudPattern === 'high_clouds') {
        return { label: '高曇り・山頂◯', bg: 'rgba(14, 165, 233, 0.14)', color: '#0369a1' };
      }
      return { label: '山頂視認', bg: 'rgba(16, 185, 129, 0.14)', color: '#047857' };
    case 'cloudy':
      return { label: summitVisible === false ? '雲隠れ' : '曇り', bg: 'rgba(100, 116, 139, 0.14)', color: '#334155' };
    case 'foggy':
      return { label: 'ガス不可視', bg: 'rgba(148, 163, 184, 0.16)', color: '#64748b' };
    case 'camera_error':
      return { label: '障害・暗転', bg: 'rgba(245, 158, 11, 0.14)', color: '#b45309' };
    case 'missing':
      return { label: '未記録', bg: 'rgba(148, 163, 184, 0.14)', color: 'var(--text-secondary)' };
    default:
      return null;
  }
}

export const LiveCamPoCPanel: React.FC<LiveCamPoCPanelProps> = ({ isAdmin = false }) => {
  // 共通フックから解析結果を取得（App.tsx と重複通信しない）
  const { analysisResults } = useCameraAnalysis();
  const analysisResultsRef = useRef<Record<string, ImageAnalysis[]>>(analysisResults);
  useEffect(() => {
    analysisResultsRef.current = analysisResults;
  }, [analysisResults]);

  const [camHistory, setCamHistory] = useState<CamHistory | null>(null);
  const historyRecords = useMemo(() => camHistory?.records || {}, [camHistory]);
  const availableDates = useMemo(() => getAvailableDatesFromHistory(camHistory), [camHistory]);

  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const today = getTodayJstStr();
    return today >= '2026-07-28' ? today : '2026-10-22';
  });
  const [selectedHourFilter, setSelectedHourFilter] = useState<string>('11');

  // 管理者パネル用ステート
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [rangeStart, setRangeStart] = useState('2026-10-01');
  const [rangeEnd, setRangeEnd] = useState(() => {
    const today = getTodayJstStr();
    return today >= '2026-07-28' ? today : '2026-10-22';
  });
  const [overwriteExisting, setOverwriteExisting] = useState(false);
  const [selectedModel, setSelectedModel] = useState('gemini-4-helium');

  const [weatherMap, setWeatherMap] = useState<Record<string, WeatherData>>({});
  const [isLoadingWeather, setIsLoadingWeather] = useState(false);
  const [dailyTrend, setDailyTrend] = useState<WeatherTrendSeries | null>(null);
  const [isLoadingTrend, setIsLoadingTrend] = useState(false);
  const [showTrendChart, setShowTrendChart] = useState(true);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{
    current: number;
    total: number;
    currentDate: string;
    activeModel: string;
  } | null>(null);
  const stopRequestedRef = useRef(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [modalImage, setModalImage] = useState<{ url: string; title: string; sub?: string } | null>(null);

  // history.json を取得して実記録日ベースで日付範囲を更新
  useEffect(() => {
    const syncLatestHistory = async () => {
      const data = await fetchCamHistory();
      if (!data) return;
      setCamHistory(data);
      const dates = getAvailableDatesFromHistory(data);
      if (dates.length > 0) {
        const latestRecorded = dates[dates.length - 1];
        setSelectedDate(latestRecorded);
        setRangeEnd(latestRecorded);
        setRangeStart(prev => (dates[0] > prev ? dates[0] : prev));
      }
    };
    void syncLatestHistory();
  }, []);

  // 気象データ取得
  const firstAvailableDate = availableDates[0] || '2026-07-28';
  const lastAvailableDate = availableDates[availableDates.length - 1] || getTodayJstStr();
  useEffect(() => {
    const loadW = async () => {
      setIsLoadingWeather(true);
      try {
        const w = await fetchWeatherData(0, 0, firstAvailableDate, lastAvailableDate);
        setWeatherMap(w);
      } catch (e) {
        console.warn('Weather load error:', e);
      } finally {
        setIsLoadingWeather(false);
      }
    };
    void loadW();
  }, [firstAvailableDate, lastAvailableDate]);

  // 選択日の気象推移データ（気温・風速・風向＋上空850hPa）を取得
  useEffect(() => {
    let active = true;
    const loadTrend = async () => {
      setIsLoadingTrend(true);
      try {
        const series = await fetchDailyWeatherTrend(selectedDate);
        if (active) setDailyTrend(series);
      } catch {
        if (active) setDailyTrend(null);
      } finally {
        if (active) setIsLoadingTrend(false);
      }
    };
    void loadTrend();
    return () => {
      active = false;
    };
  }, [selectedDate]);

  // ストレージ使用量概算（管理者パネル表示用）
  const storageStats = useMemo(() => {
    let totalPhotos = 0;
    Object.values(historyRecords).forEach(hrs => {
      Object.values(hrs || {}).forEach(hrObj => {
        if (hrObj && typeof hrObj === 'object') {
          totalPhotos += Object.keys(hrObj).filter(k => k !== 'timestamp').length;
        }
      });
    });
    const estMB = Math.round(((totalPhotos * 38) / 1024) * 10) / 10;
    const limitMB = 1000;
    const ratio = Math.min(100, Math.round((estMB / limitMB) * 100));
    return { totalPhotos, estMB, limitMB, ratio };
  }, [historyRecords]);

  // 対象日・時間帯に有効なカメラ仕分け
  const getLocationsPartitionForDate = useCallback(
    (dateStr: string, hourStr?: string) => {
      const dayRec = historyRecords[dateStr] || {};
      const recordedCamIds = new Set<string>();
      if (hourStr) {
        const hrObj = dayRec[hourStr] || {};
        Object.keys(hrObj).forEach(k => {
          if (k !== 'timestamp') recordedCamIds.add(k);
        });
      } else {
        Object.values(dayRec).forEach(hrObj => {
          if (hrObj && typeof hrObj === 'object') {
            Object.keys(hrObj).forEach(k => {
              if (k !== 'timestamp') recordedCamIds.add(k);
            });
          }
        });
      }
      const dayAnalysis = analysisResults[dateStr] || [];
      dayAnalysis.forEach(a => {
        if (isValidCameraAnalysis(a) && (!hourStr || a.fileName.startsWith(`${hourStr}_`))) {
          CAMERA_LOCATIONS.forEach(l => {
            if (a.fileName.includes(`_${l.id}.jpg`)) recordedCamIds.add(l.id);
          });
        }
      });

      return partitionCamerasForDisplay(CAMERA_LOCATIONS, {
        dateStr,
        history: camHistory,
        recordedCamIds,
        selectedHour: hourStr,
      });
    },
    [historyRecords, analysisResults, camHistory]
  );

  const { visible: activeLocationsForSelectedDate, inactive: inactiveLocationsForSelectedDate } = useMemo(
    () => getLocationsPartitionForDate(selectedDate, undefined),
    [selectedDate, getLocationsPartitionForDate]
  );

  // 選択日の表示対象時間帯（実記録または有効AI結果がある時刻枠のみ表示し、全欠測枠をノイズ除外）
  const activeTimesForSelectedDate = useMemo(() => {
    const baseTimes = new Set<string>(getTargetHoursForDate(selectedDate));
    const dayRes = analysisResults[selectedDate] || [];
    const dayRec = historyRecords[selectedDate] || {};
    const validHours = new Set<string>();

    Object.entries(dayRec).forEach(([hr, hrObj]) => {
      if (!hrObj || typeof hrObj !== 'object') return;
      const hasAnyCam = Object.keys(hrObj).some(k => k !== 'timestamp' && !!hrObj[k]);
      if (hasAnyCam && baseTimes.has(hr)) {
        validHours.add(hr);
      }
    });

    dayRes.forEach(r => {
      if (r.status !== 'missing' && r.visibility !== 'missing' && r.fileName.length >= 2) {
        validHours.add(r.fileName.slice(0, 2));
      }
    });

    return Array.from(validHours).sort();
  }, [selectedDate, analysisResults, historyRecords]);

  // 日付切替時はデフォルトで見やすい日中スロット（11→09→13→15→先頭）を選択
  useEffect(() => {
    if (activeTimesForSelectedDate.length === 0) return;
    if (selectedHourFilter === 'all' || activeTimesForSelectedDate.includes(selectedHourFilter)) {
      return;
    }
    const dayRec = historyRecords[selectedDate] || {};
    const preferred = ['11', '09', '13', '15', '07', '17'];
    const best =
      preferred.find(h => activeTimesForSelectedDate.includes(h) && dayRec[h]) ||
      preferred.find(h => activeTimesForSelectedDate.includes(h)) ||
      activeTimesForSelectedDate[0];
    setSelectedHourFilter(best);
  }, [selectedDate, activeTimesForSelectedDate, historyRecords, selectedHourFilter]);

  const displayedTimes = useMemo(() => {
    if (selectedHourFilter === 'all') return activeTimesForSelectedDate;
    return activeTimesForSelectedDate.includes(selectedHourFilter)
      ? [selectedHourFilter]
      : activeTimesForSelectedDate.slice(0, 1);
  }, [activeTimesForSelectedDate, selectedHourFilter]);

  const currentWeather = weatherMap[selectedDate];
  const currentResults = analysisResults[selectedDate];
  const dailySummary = useMemo(
    () => evaluateDailyCameraVisibility(currentResults, selectedDate, currentWeather?.windDirection),
    [currentResults, selectedDate, currentWeather?.windDirection]
  );

  const hasValidAnalysisForDay = Boolean(currentResults && currentResults.some(isValidCameraAnalysis));

  const formatDateWithDow = (d: string) => {
    try {
      return format(parseISO(d), 'yyyy-MM-dd (E)', { locale: ja });
    } catch {
      return d;
    }
  };

  const unanalyzedDates = useMemo(() => {
    return availableDates.filter(d => !isDayAnalyzedForDate(analysisResults[d], d, camHistory));
  }, [availableDates, analysisResults, camHistory]);

  const analyzedDaysCount = availableDates.length - unanalyzedDates.length;
  const unanalyzedRangeLabel = useMemo(() => {
    if (unanalyzedDates.length === 0) return '';
    const first = unanalyzedDates[0].slice(5).replace('-', '/');
    const last = unanalyzedDates[unanalyzedDates.length - 1].slice(5).replace('-', '/');
    return first === last ? first : `${first}〜${last}`;
  }, [unanalyzedDates]);

  const currentIdx = availableDates.indexOf(selectedDate);
  const prevDate = currentIdx > 0 ? availableDates[currentIdx - 1] : null;
  const nextDate = currentIdx >= 0 && currentIdx < availableDates.length - 1 ? availableDates[currentIdx + 1] : null;

  const isCurrentDayAnalyzed = isDayAnalyzedForDate(currentResults, selectedDate, camHistory);

  const saveDateResults = async (dateStr: string, dateResults: ImageAnalysis[]): Promise<boolean> => {
    const updated = { ...analysisResultsRef.current, [dateStr]: dateResults };
    analysisResultsRef.current = updated;
    setIsSyncingCloud(true);
    try {
      return await persistCameraAnalysisResults(updated, false);
    } finally {
      setIsSyncingCloud(false);
    }
  };

  const runSingleDayAnalysis = async () => {
    setIsAnalyzing(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const { results, usedModel } = await analyzeSingleDateWithAi(selectedDate, {
        history: camHistory,
        preferredModel: selectedModel,
      });
      const cloudOk = await saveDateResults(selectedDate, results);
      setStatusMsg(
        `✅ ${selectedDate} のAI解析（有効画像 ${results.filter(r => r.status === 'ok').length}枚）が完了し、${
          cloudOk ? 'クラウド(Firestore)へ保存しました！' : 'ローカルへ保存しました。'
        }（モデル: ${usedModel}）`
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setIsAnalyzing(false);
    }
  };

  const executeBatchList = async (targetList: string[]) => {
    if (targetList.length === 0) {
      setStatusMsg('対象となる未解析の日付はありません。');
      return;
    }

    setIsAnalyzing(true);
    stopRequestedRef.current = false;
    setErrorMsg(null);
    setStatusMsg(null);
    let completedCount = 0;

    try {
      for (let i = 0; i < targetList.length; i++) {
        if (stopRequestedRef.current) {
          setStatusMsg(`⏸️ 一括解析を中断しました。（${completedCount} / ${targetList.length} 日完了・保存済）`);
          break;
        }
        const dateStr = targetList[i];
        setSelectedDate(dateStr);
        setBatchProgress({
          current: i + 1,
          total: targetList.length,
          currentDate: dateStr,
          activeModel: selectedModel,
        });

        const { results, usedModel } = await analyzeSingleDateWithAi(dateStr, {
          history: camHistory,
          preferredModel: selectedModel,
        });
        await saveDateResults(dateStr, results);
        completedCount++;

        setBatchProgress({
          current: i + 1,
          total: targetList.length,
          currentDate: dateStr,
          activeModel: usedModel,
        });

        if (i < targetList.length - 1 && !stopRequestedRef.current) {
          await new Promise(r => setTimeout(r, 4200));
        }
      }

      if (!stopRequestedRef.current) {
        setStatusMsg(`🎉 ${completedCount}日分の一括AI解析が完了し、クラウドへ自動保存されました！`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(`一括解析中にエラーが発生しました (${completedCount}日完了時点・完了分は保存済): ${msg}`);
    } finally {
      setIsAnalyzing(false);
      setBatchProgress(null);
      stopRequestedRef.current = false;
    }
  };

  const runCustomRangeBatch = () => {
    if (rangeStart > rangeEnd) {
      setErrorMsg('開始日は終了日以前の日付を指定してください。');
      return;
    }
    const candidates = availableDates.filter(d => d >= rangeStart && d <= rangeEnd);
    const targetList = overwriteExisting
      ? candidates
      : candidates.filter(d => !isDayAnalyzedForDate(analysisResultsRef.current[d], d, camHistory));

    if (targetList.length === 0) {
      setStatusMsg('指定範囲内の日付はすべて解析済みです。');
      return;
    }
    void executeBatchList(targetList);
  };

  const handleClearAllAnalysis = async () => {
    if (!window.confirm('現在保持しているすべての雲量・視界解析データ（クラウド保存分含む）を初期化しますか？')) {
      return;
    }
    analysisResultsRef.current = {};
    setIsSyncingCloud(true);
    await persistCameraAnalysisResults({}, true);
    setIsSyncingCloud(false);
    setStatusMsg('🗑️ 既存の雲量解析データをクラウド・ローカルともにすべてクリアしました。');
  };

  const handleExportJson = () => {
    const dataStr = JSON.stringify(analysisResults, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'analysis_results.json';
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg('💾 バックアップ用 analysis_results.json をダウンロードしました。');
  };

  const handleImportJson = async (file: File) => {
    setErrorMsg(null);
    setStatusMsg(`📥 ${file.name} を読み込み中...`);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, ImageAnalysis[]>;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('JSON形式が不正です（日付キーのオブジェクトが必要です）。');
      }
      const dateKeys = Object.keys(parsed).filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k) && Array.isArray(parsed[k]));
      if (dateKeys.length === 0) {
        throw new Error('有効な YYYY-MM-DD 形式の解析データが含まれていません。');
      }
      const merged: Record<string, ImageAnalysis[]> = { ...analysisResultsRef.current };
      for (const d of dateKeys) {
        merged[d] = parsed[d];
      }
      analysisResultsRef.current = merged;
      setIsSyncingCloud(true);
      await persistCameraAnalysisResults(merged, false);
      setIsSyncingCloud(false);
      setStatusMsg(`✅ ${dateKeys.length}日分の解析データをインポートし、クラウド(Firestore)へ同期しました。`);
    } catch (err: unknown) {
      setIsSyncingCloud(false);
      setStatusMsg(null);
      setErrorMsg(err instanceof Error ? err.message : 'JSONインポートに失敗しました。');
    }
  };

  const verdictInfo =
    dailySummary.mountainCategory === 'clear'
      ? { label: '山頂視認', bg: 'rgba(16, 185, 129, 0.14)', color: '#047857' }
      : dailySummary.mountainCategory === 'foggy'
      ? { label: '終日ガス', bg: 'rgba(148, 163, 184, 0.16)', color: '#475569' }
      : dailySummary.mountainCategory === 'cloudy'
      ? { label: '山頂雲隠れ', bg: 'rgba(100, 116, 139, 0.14)', color: '#334155' }
      : null;

  return (
    <div className="card" style={{ borderTop: '3px solid #2563eb', marginBottom: '2rem', padding: '1.5rem 1.65rem' }}>
      {/* ===== ブロック1：ヘッダー ＆ 日付・気象・1日の結論 ===== */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.85rem',
          marginBottom: '1.25rem',
          paddingBottom: '1rem',
          borderBottom: '1px solid var(--border-color)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div
            style={{
              backgroundColor: '#1e293b',
              color: '#fff',
              width: '38px',
              height: '38px',
              borderRadius: '10px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Sparkles size={19} />
          </div>
          <h3 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0, color: 'var(--text-primary)' }}>
            利尻山 山頂視界・雲量アーカイブ
          </h3>
          <span
            style={{
              fontSize: '0.8rem',
              fontWeight: 700,
              padding: '0.2rem 0.65rem',
              borderRadius: '999px',
              backgroundColor: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-secondary)',
            }}
          >
            解析済 {analyzedDaysCount} / {availableDates.length}日
          </span>
        </div>

        {isAdmin && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            {!isAnalyzing ? (
              unanalyzedDates.length > 0 ? (
                <button
                  type="button"
                  onClick={() => executeBatchList(unanalyzedDates)}
                  title={`未解析期間: ${unanalyzedRangeLabel}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    padding: '0.46rem 0.9rem',
                    borderRadius: '8px',
                    border: 'none',
                    backgroundColor: '#2563eb',
                    color: '#fff',
                    fontWeight: 700,
                    fontSize: '0.84rem',
                    cursor: 'pointer',
                  }}
                >
                  <Play size={14} />
                  <span>未解析を実行 ({unanalyzedDates.length}日)</span>
                </button>
              ) : (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    padding: '0.4rem 0.75rem',
                    borderRadius: '8px',
                    backgroundColor: 'rgba(16, 185, 129, 0.12)',
                    color: '#047857',
                    fontWeight: 700,
                    fontSize: '0.82rem',
                  }}
                >
                  <CheckCircle2 size={14} />
                  <span>全日程済</span>
                </span>
              )
            ) : (
              <button
                type="button"
                onClick={() => {
                  stopRequestedRef.current = true;
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.46rem 0.9rem',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: '#dc2626',
                  color: '#fff',
                  fontWeight: 700,
                  fontSize: '0.84rem',
                  cursor: 'pointer',
                }}
              >
                <Square size={14} />
                <span>中断</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowAdvanced(!showAdvanced)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.44rem 0.8rem',
                borderRadius: '8px',
                border: showAdvanced ? '1px solid #2563eb' : '1px solid var(--border-color)',
                backgroundColor: showAdvanced ? 'rgba(37, 99, 235, 0.08)' : 'var(--bg-primary)',
                color: showAdvanced ? '#2563eb' : 'var(--text-secondary)',
                fontWeight: 700,
                fontSize: '0.84rem',
                cursor: 'pointer',
              }}
            >
              <SlidersHorizontal size={14} />
              <span>管理</span>
            </button>
          </div>
        )}
      </div>

      {/* 管理者一括解析中の進捗バー */}
      {isAdmin && batchProgress && (
        <div
          style={{
            marginBottom: '1.25rem',
            padding: '0.85rem 1rem',
            backgroundColor: 'var(--bg-secondary)',
            borderRadius: '10px',
            border: '1px solid #3b82f6',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.4rem', fontSize: '0.85rem', fontWeight: 700 }}>
            <span style={{ color: '#3b82f6' }}>
              🔄 一括解析中: {batchProgress.currentDate} を処理しています... (モデル: {batchProgress.activeModel})
            </span>
            <span>
              {batchProgress.current} / {batchProgress.total} 日 ({Math.round((batchProgress.current / batchProgress.total) * 100)}%)
            </span>
          </div>
          <div style={{ width: '100%', height: '10px', backgroundColor: 'var(--border-color)', borderRadius: '999px', overflow: 'hidden' }}>
            <div
              style={{
                width: `${Math.round((batchProgress.current / batchProgress.total) * 100)}%`,
                height: '100%',
                background: 'linear-gradient(90deg, #3b82f6, #10b981)',
                transition: 'width 0.3s ease',
              }}
            />
          </div>
        </div>
      )}

      {/* 管理者専用パネル */}
      {isAdmin && showAdvanced && (
        <CameraAiAdminPanel
          availableDates={availableDates}
          rangeStart={rangeStart}
          rangeEnd={rangeEnd}
          overwriteExisting={overwriteExisting}
          selectedModel={selectedModel}
          isAnalyzing={isAnalyzing}
          isSyncingCloud={isSyncingCloud}
          hasAnyResults={Object.keys(analysisResults).length > 0}
          storageStats={storageStats}
          onRangeStartChange={setRangeStart}
          onRangeEndChange={setRangeEnd}
          onOverwriteChange={setOverwriteExisting}
          onModelChange={setSelectedModel}
          onRunCustomRange={runCustomRangeBatch}
          onExportJson={handleExportJson}
          onImportJson={handleImportJson}
          onClearAll={handleClearAllAnalysis}
        />
      )}

      {statusMsg && (
        <div style={{ padding: '0.75rem 1rem', backgroundColor: 'rgba(16, 185, 129, 0.1)', color: '#059669', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: '8px', marginBottom: '1rem', fontSize: '0.86rem', fontWeight: 600 }}>
          {statusMsg}
        </div>
      )}

      {errorMsg && (
        <div style={{ padding: '0.75rem 1rem', backgroundColor: '#fef2f2', color: '#ef4444', border: '1px solid #f87171', borderRadius: '8px', marginBottom: '1rem', fontSize: '0.86rem', fontWeight: 600 }}>
          ⚠️ {errorMsg}
        </div>
      )}

      {/* ===== 1日の要点バー（日付ナビ ＋ 結論 ＋ アメダス気象） ===== */}
      <section
        style={{
          padding: '1.05rem 1.25rem',
          backgroundColor: 'var(--bg-secondary)',
          borderRadius: '12px',
          border: '1px solid var(--border-color)',
          marginBottom: '1.5rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.8rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.85rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => prevDate && setSelectedDate(prevDate)}
              disabled={!prevDate || isAnalyzing}
              style={{
                padding: '0.45rem 0.58rem',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-primary)',
                color: 'var(--text-primary)',
                cursor: !prevDate || isAnalyzing ? 'not-allowed' : 'pointer',
                opacity: !prevDate || isAnalyzing ? 0.35 : 1,
                display: 'flex',
                alignItems: 'center',
              }}
              title="前の日へ"
            >
              <ChevronLeft size={18} />
            </button>

            <select
              aria-label="確認する日付"
              value={selectedDate}
              onChange={e => setSelectedDate(e.target.value)}
              disabled={isAnalyzing}
              style={{
                padding: '0.48rem 0.9rem',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-primary)',
                color: 'var(--text-primary)',
                fontWeight: 800,
                fontSize: '1rem',
                cursor: 'pointer',
              }}
            >
              {[...availableDates].reverse().map(d => {
                const hasOk = isDayAnalyzedForDate(analysisResults[d], d, camHistory);
                return (
                  <option key={d} value={d}>
                    {formatDateWithDow(d)} {hasOk ? '（解析済）' : '（未解析）'}
                  </option>
                );
              })}
            </select>

            <button
              type="button"
              onClick={() => nextDate && setSelectedDate(nextDate)}
              disabled={!nextDate || isAnalyzing}
              style={{
                padding: '0.45rem 0.58rem',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-primary)',
                color: 'var(--text-primary)',
                cursor: !nextDate || isAnalyzing ? 'not-allowed' : 'pointer',
                opacity: !nextDate || isAnalyzing ? 0.35 : 1,
                display: 'flex',
                alignItems: 'center',
              }}
              title="次の日へ"
            >
              <ChevronRight size={18} />
            </button>

            {verdictInfo && (
              <span
                style={{
                  marginLeft: '0.35rem',
                  padding: '0.32rem 0.85rem',
                  borderRadius: '8px',
                  backgroundColor: verdictInfo.bg,
                  color: verdictInfo.color,
                  fontWeight: 800,
                  fontSize: '0.96rem',
                }}
              >
                {verdictInfo.label}
              </span>
            )}

            {hasValidAnalysisForDay && (
              <span style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                平均雲量 <strong style={{ color: 'var(--text-primary)' }}>{dailySummary.avgCloudCover ?? '-'}/10</strong>
                {dailySummary.morningClearAfternoonFoggy ? ' ・ 朝クリア→午後ガス傾向' : ''}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            {!isCurrentDayAnalyzed && (
              <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                AI未解析
              </span>
            )}
            {isAdmin && (
              <button
                type="button"
                onClick={runSingleDayAnalysis}
                disabled={isAnalyzing}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.42rem 0.82rem',
                  borderRadius: '8px',
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--bg-primary)',
                  color: '#2563eb',
                  fontWeight: 700,
                  fontSize: '0.84rem',
                  cursor: isAnalyzing ? 'wait' : 'pointer',
                  opacity: isAnalyzing ? 0.6 : 1,
                }}
              >
                <RefreshCw size={14} className={isAnalyzing && !batchProgress ? 'animate-spin' : ''} />
                <span>{isCurrentDayAnalyzed ? '再解析' : 'この日を解析'}</span>
              </button>
            )}
          </div>
        </div>

        <div
          style={{
            paddingTop: '0.7rem',
            borderTop: '1px solid var(--border-color)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.65rem 1.15rem',
            fontSize: '0.88rem',
            color: 'var(--text-secondary)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.55rem 1.15rem' }}>
            <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>アメダス気象</span>
            {currentWeather ? (
              <>
                <span>最高 <strong style={{ color: 'var(--text-primary)' }}>{currentWeather.tempMax}℃</strong> ／ 最低 <strong style={{ color: 'var(--text-primary)' }}>{currentWeather.tempMin}℃</strong></span>
                <span>降水 <strong style={{ color: currentWeather.precipitation > 0 ? '#2563eb' : 'var(--text-primary)' }}>{currentWeather.precipitation} mm</strong></span>
                <span>最大風速 <strong style={{ color: 'var(--text-primary)' }}>{currentWeather.windSpeedMax} m/s</strong>（{getWindDirString(currentWeather.windDirection)}）</span>
                <span>日照 <strong style={{ color: 'var(--text-primary)' }}>{currentWeather.sunshineDuration ?? '-'} h</strong></span>
              </>
            ) : (
              <span>{isLoadingWeather ? '気象データ読込中...' : '気象データなし'}</span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowTrendChart(v => !v)}
            style={{
              padding: '0.24rem 0.62rem',
              borderRadius: '7px',
              border: '1px solid var(--border-color)',
              backgroundColor: 'var(--bg-primary)',
              color: 'var(--text-secondary)',
              fontSize: '0.78rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {showTrendChart ? '推移グラフを隠す' : '気温・風推移グラフを表示'}
          </button>
        </div>

        {showTrendChart && (
          <WeatherTrendChart
            series={dailyTrend}
            isLoading={isLoadingTrend}
            title="1日の気温・風向・風速推移"
            selectedHour={selectedHourFilter}
            selectableHours={activeTimesForSelectedDate}
            onSelectHour={setSelectedHourFilter}
            compact
          />
        )}
      </section>

      {/* ===== ブロック2：時間帯 × 地点 視界一覧（1日の俯瞰＆時刻ナビ） ===== */}
      {hasValidAnalysisForDay && (
        <CameraAiMatrixTable
          selectedDate={selectedDate}
          activeTimes={activeTimesForSelectedDate}
          activeLocations={activeLocationsForSelectedDate}
          inactiveLocations={inactiveLocationsForSelectedDate}
          currentResults={currentResults}
          selectedHourFilter={selectedHourFilter}
          onSelectHour={setSelectedHourFilter}
          onOpenModalImage={setModalImage}
        />
      )}

      {/* ===== ブロック3：選択時刻の記録画像 ＆ AI判定 ===== */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {inactiveLocationsForSelectedDate.length > 0 && !hasValidAnalysisForDay && (
          <InactiveCamerasNotice items={inactiveLocationsForSelectedDate} compact />
        )}

        {/* マトリクスが無い（未解析日）のみ時刻切替バーを表示し、解析済日の重複操作バーを廃止 */}
        {!hasValidAnalysisForDay && activeTimesForSelectedDate.length > 0 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.65rem',
              paddingBottom: '0.6rem',
              borderBottom: '1px solid var(--border-color)',
            }}
          >
            <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              記録画像
            </h4>
            <div style={{ display: 'inline-flex', gap: '0.35rem', flexWrap: 'wrap' }}>
              {activeTimesForSelectedDate.map(hr => {
                const isSelected = selectedHourFilter === hr;
                return (
                  <button
                    key={hr}
                    type="button"
                    onClick={() => setSelectedHourFilter(hr)}
                    style={{
                      padding: '0.34rem 0.72rem',
                      borderRadius: '7px',
                      border: '1px solid var(--border-color)',
                      backgroundColor: isSelected ? '#2563eb' : 'var(--bg-primary)',
                      color: isSelected ? '#fff' : 'var(--text-primary)',
                      fontWeight: 700,
                      fontSize: '0.84rem',
                      cursor: 'pointer',
                    }}
                  >
                    {hr}:00
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setSelectedHourFilter('all')}
                style={{
                  padding: '0.34rem 0.75rem',
                  borderRadius: '7px',
                  border: '1px solid var(--border-color)',
                  backgroundColor: selectedHourFilter === 'all' ? '#1e293b' : 'var(--bg-primary)',
                  color: selectedHourFilter === 'all' ? '#fff' : 'var(--text-secondary)',
                  fontWeight: 700,
                  fontSize: '0.84rem',
                  cursor: 'pointer',
                }}
              >
                全枠
              </button>
            </div>
          </div>
        )}

        {displayedTimes.length === 0 && (
          <div style={{ padding: '1.5rem', textAlign: 'center', fontSize: '0.92rem', color: 'var(--text-secondary)', border: '1px dashed var(--border-color)', borderRadius: '10px' }}>
            この日の記録画像・解析データはありません。
          </div>
        )}

        {displayedTimes.map(time => {
          const dayRecHr = historyRecords[selectedDate]?.[time] || {};
          const locationsForSlot = getLocationsPartitionForDate(selectedDate, time).visible.filter(loc => {
            const hasHistoryImg = typeof dayRecHr[loc.id] === 'string' && dayRecHr[loc.id].trim().length > 0;
            const rec = currentResults?.find(r => r.fileName === `${time}_${loc.id}.jpg`);
            const hasValidAi = !!rec && rec.status !== 'missing' && rec.visibility !== 'missing';
            return hasHistoryImg || hasValidAi;
          });
          if (locationsForSlot.length === 0) return null;
          return (
            <div key={time}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  justifyContent: 'space-between',
                  marginBottom: '0.8rem',
                }}
              >
                <h4 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                  {time}:00 の記録画像（{locationsForSlot.length}地点）
                </h4>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: '1.1rem' }}>
                {locationsForSlot.map(loc => {
                  const fileName = `${time}_${loc.id}.jpg`;
                  const relPath = `cams/${selectedDate}/${fileName}`;
                  const cdnUrl = getCamImageUrl(relPath);
                  const localUrl = `/${relPath}`;
                  const imgKey = `${selectedDate}_${fileName}`;
                  const isBroken = !!brokenImages[imgKey];

                  const result = currentResults?.find(r => r.fileName === fileName);
                  const isMissingResult =
                    result?.status === 'missing' ||
                    result?.status === 'camera_error' ||
                    result?.visibility === 'missing' ||
                    result?.visibility === 'camera_error';
                  const elevInfo = result && !isMissingResult ? getEffectiveElevation(result) : null;
                  const statusPill = result
                    ? getSingleStatusPill(
                        result.visibility,
                        result.summit_visible,
                        result.mountain_weather,
                        result.cloud_pattern
                      )
                    : null;

                  const metaItems: string[] = [];
                  if (result && !isMissingResult && elevInfo) {
                    metaItems.push(`雲量 ${result.cloud_cover}/10`);
                    metaItems.push(result.is_sunny ? '日差しあり' : '日差しなし');
                  }

                  return (
                    <div
                      key={loc.id}
                      style={{
                        border: '1px solid var(--border-color)',
                        borderRadius: '12px',
                        overflow: 'hidden',
                        backgroundColor: 'var(--bg-primary)',
                        display: 'flex',
                        flexDirection: 'column',
                      }}
                    >
                      <div
                        style={{
                          padding: '0.62rem 0.9rem',
                          borderBottom: '1px solid var(--border-color)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '0.5rem',
                        }}
                      >
                        <span style={{ fontWeight: 800, fontSize: '0.95rem', color: 'var(--text-primary)' }} title={loc.name}>
                          {loc.shortName}
                        </span>
                        {statusPill && (
                          <span
                            style={{
                              fontSize: '0.8rem',
                              fontWeight: 700,
                              padding: '0.18rem 0.62rem',
                              borderRadius: '999px',
                              backgroundColor: statusPill.bg,
                              color: statusPill.color,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {statusPill.label}
                          </span>
                        )}
                      </div>

                      <div
                        style={{
                          position: 'relative',
                          aspectRatio: '16/9',
                          backgroundColor: isBroken ? 'var(--bg-secondary)' : '#0f172a',
                          cursor: !isBroken ? 'pointer' : 'default',
                          overflow: 'hidden',
                        }}
                        onClick={() => {
                          if (!isBroken) {
                            setModalImage({
                              url: cdnUrl,
                              title: `${loc.name} - ${selectedDate} ${time}:00`,
                              sub: result?.reason,
                            });
                          }
                        }}
                      >
                        {!isBroken ? (
                          <>
                            <img
                              src={cdnUrl}
                              alt={`${loc.name} ${selectedDate} ${time}:00`}
                              loading="lazy"
                              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                              onError={e => {
                                const imgEl = e.currentTarget;
                                if (!imgEl.dataset.triedLocal) {
                                  imgEl.dataset.triedLocal = 'true';
                                  imgEl.src = localUrl;
                                } else {
                                  setBrokenImages(prev => ({ ...prev, [imgKey]: true }));
                                }
                              }}
                            />
                            <div style={{ position: 'absolute', bottom: '0.5rem', right: '0.5rem', backgroundColor: 'rgba(0, 0, 0, 0.55)', color: '#fff', padding: '0.28rem', borderRadius: '5px', display: 'flex' }}>
                              <Maximize2 size={14} />
                            </div>
                          </>
                        ) : (
                          <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)', gap: '0.4rem', padding: '0.75rem', textAlign: 'center' }}>
                            <VideoOff size={26} style={{ opacity: 0.4 }} />
                            <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>記録画像なし</span>
                          </div>
                        )}
                      </div>

                      <div style={{ padding: '0.8rem 0.9rem', flex: 1, display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                        {result && !isMissingResult && elevInfo ? (
                          <>
                            <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                              <span>{metaItems.join(' ・ ')}</span>
                              {result.confidence === 'low' && (
                                <span style={{ color: '#dc2626', fontWeight: 700 }}>※要確認</span>
                              )}
                            </div>
                            <div
                              style={{
                                fontSize: '0.88rem',
                                color: 'var(--text-primary)',
                                lineHeight: 1.55,
                              }}
                            >
                              {result.reason}
                            </div>
                          </>
                        ) : (
                          <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                            {isBroken
                              ? '未記録（解析対象外）'
                              : isMissingResult && result?.reason
                              ? result.reason
                              : isAdmin
                              ? 'AI未解析'
                              : '解析データ準備中'}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </section>

      {/* 画像拡大モーダル */}
      {modalImage && (
        <div
          style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0, 0, 0, 0.85)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.25rem' }}
          onClick={() => setModalImage(null)}
        >
          <div
            style={{ maxWidth: '900px', width: '100%', backgroundColor: 'var(--bg-secondary)', borderRadius: '12px', overflow: 'hidden', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)' }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ padding: '0.85rem 1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', fontWeight: 700 }}>
              <span>{modalImage.title}</span>
              <button onClick={() => setModalImage(null)} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', display: 'flex' }}>
                <X size={22} />
              </button>
            </div>
            <div style={{ backgroundColor: '#000', display: 'flex', justifyContent: 'center' }}>
              <img src={modalImage.url} alt={modalImage.title} style={{ maxWidth: '100%', maxHeight: '75vh', objectFit: 'contain' }} />
            </div>
            {modalImage.sub && (
              <div style={{ padding: '0.75rem 1.25rem', fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                🤖 <strong>AI判定理由:</strong> {modalImage.sub}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
