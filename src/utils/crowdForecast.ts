// @ts-ignore
import * as JapaneseHolidays from 'japanese-holidays';
import { isEntryEnter, type LogEntry } from './logParser';
import type { WeatherData } from './weatherApi';

export type SeasonBucket =
  | 'jun_early'
  | 'flower_peak'
  | 'jul_late'
  | 'aug_peak'
  | 'aug_late'
  | 'sep_main'
  | 'sep_end'
  | 'oct_closed';

export type CalendarTier =
  | 'midweek'
  | 'weekday_edge'
  | 'weekend_sun'
  | 'weekend_sat'
  | 'flower_sat'
  | 'holiday_day1'
  | 'holiday_last'
  | 'holiday_mid'
  | 'holiday_core'
  | 'obon_day1'
  | 'obon_late'
  | 'obon_wave2'
  | 'obon_peak';

export type RainBin = 'dry' | 'light' | 'mod' | 'heavy' | 'storm';
export type WindBin = 'calm' | 'mod' | 'strong';
export type SunBin = 'cloudy' | 'partly' | 'sunny';

export type AdjacentWeatherShift = 'none' | 'shift_in' | 'shift_out';

export type CrowdLevel = 1 | 2 | 3 | 4;

export interface CrowdModelParams {
  seasonBase: Record<SeasonBucket, number>;
  tierMult: Record<CalendarTier, number>;
  rainMult: Record<RainBin, number>;
  windMult: Record<WindBin, number>;
  sunMult: Record<SunBin, number>;
  yearScale: Record<number, number>;
  trainedDays: number;
  trainedYears: number[];
  isFallbackDefault: boolean;
}

export interface DailyTrainRow {
  dateStr: string;
  year: number;
  month: number;
  day: number;
  dow: number; // 0=Mon .. 6=Sun
  enterCount: number;
  precip: number;
  windMax: number;
  sunshine: number;
  season: SeasonBucket;
  tier: CalendarTier;
}

export interface CrowdBacktestMetrics {
  label: string;
  trainYears: number[];
  testYear: number | null;
  sampleDays: number;
  r: number;
  r2: number;
  mae: number;
  spikeMae: number | null;
  spikeCount: number;
  exactRatePct: number;
  withinOneRatePct: number;
  confusionMatrix: number[][]; // [actual 0..3][pred 0..3]
  series: Array<{
    dateStr: string;
    shortDate: string;
    actual: number;
    predictedCalendar: number;
    predictedWeather: number;
    precip: number;
    windMax: number;
    tierLabel: string;
  }>;
}

export interface ForecastCalendarDay {
  date: string;
  month: number;
  day: number;
  dowIndex: number; // 0=Mon .. 6=Sun
  dowLabel: string;
  holidayName: string | null;
  season: SeasonBucket;
  seasonLabel: string;
  tier: CalendarTier;
  tierLabel: string;
  expectedDryClimbers: number;
  expectedOccupancyPeak: number;
  isSpikeCandidate: boolean; // 晴天基準 200人超えスパイク警戒日
  level: CrowdLevel;
  label: string;
  note: string;
}

export interface WeatherSimInput {
  precip: number;
  windMax: number;
  sunshine: number;
  adjacentShift?: AdjacentWeatherShift;
}

export interface WeatherSimResult {
  date: string;
  dowLabel: string;
  holidayName: string | null;
  seasonLabel: string;
  tier: CalendarTier;
  tierLabel: string;
  baseCalendarClimbers: number;
  predictedClimbers: number;
  estimatedPeakOccupancy: number;
  weatherMultiplier: number;
  shiftMultiplier: number;
  isSpikeAlert: boolean;
  level: CrowdLevel;
  label: string;
  actionAdvice: string;
}

export const CROWD_LEVEL_META: Record<
  CrowdLevel,
  { label: string; shortLabel: string; rangeText: string; bg: string; fg: string; border: string }
> = {
  1: {
    label: '空いている',
    shortLabel: '空き',
    rangeText: '〜49人',
    bg: '#e2e8f0',
    fg: '#1e293b',
    border: '#cbd5e1',
  },
  2: {
    label: '普通',
    shortLabel: '普通',
    rangeText: '50〜119人',
    bg: '#a7dfd2',
    fg: '#134e4a',
    border: '#5eead4',
  },
  3: {
    label: '混雑注意',
    shortLabel: '混雑',
    rangeText: '120〜179人',
    bg: '#f5b895',
    fg: '#7c2d12',
    border: '#fb923c',
  },
  4: {
    label: '激混み警戒',
    shortLabel: '激混み',
    rangeText: '180人〜',
    bg: '#c84b31',
    fg: '#ffffff',
    border: '#991b1b',
  },
};

export const SEASON_LABELS: Record<SeasonBucket, string> = {
  jun_early: '6月上旬（残雪期明け）',
  flower_peak: '花シーズン（6/20〜7/10）',
  jul_late: '盛夏・7月中下旬',
  aug_peak: 'お盆・8月上中旬',
  aug_late: '晩夏・8月下旬',
  sep_main: '秋山・9月（日没注意）',
  sep_end: '9月末（閉山直前）',
  oct_closed: '10月（事実上閉山期）',
};

export const TIER_LABELS: Record<CalendarTier, string> = {
  midweek: '平日（水・木）',
  weekday_edge: '平日（月・火・金）',
  weekend_sun: '通常日曜（帰路減衰）',
  weekend_sat: '通常土曜（前乗りアタック）',
  flower_sat: '花ピーク土曜（6/25〜7/6）',
  holiday_day1: '3連休+ 初日（来島日）',
  holiday_last: '3連休+ 最終日（帰路日）',
  holiday_mid: '大型連休 3日目以降（中日）',
  holiday_core: '3連休+ 2日目（中日スパイク）',
  obon_day1: 'お盆連休 初日（来島日）',
  obon_late: 'お盆後半（8/15〜16・帰路）',
  obon_wave2: 'お盆中日（第2波）',
  obon_peak: 'お盆連休 2〜3日目（第1波スパイク）',
};

export const ADJACENT_SHIFT_MULT: Record<AdjacentWeatherShift, number> = {
  none: 1.0,
  shift_in: 1.25,
  shift_out: 0.85,
};

const DOW_LABELS = ['月', '火', '水', '木', '金', '土', '日'];

const PRIOR_TIER_MULT: Record<CalendarTier, number> = {
  midweek: 0.86,
  weekday_edge: 1.0,
  weekend_sun: 1.12,
  weekend_sat: 1.38,
  flower_sat: 1.85,
  holiday_day1: 1.5,
  holiday_last: 1.25,
  holiday_mid: 2.0,
  holiday_core: 2.55,
  obon_day1: 1.75,
  obon_late: 1.55,
  obon_wave2: 2.2,
  obon_peak: 3.0,
};

/** 2010〜2026年（年次トレンドを2025〜2026年水準に正規化）検証済みデフォルトパラメータ */
export const DEFAULT_VERIFIED_PARAMS: CrowdModelParams = {
  seasonBase: {
    jun_early: 64.4,
    flower_peak: 118.5,
    jul_late: 123.3,
    aug_peak: 97.4,
    aug_late: 86.9,
    sep_main: 76.6,
    sep_end: 33.4,
    oct_closed: 9.9,
  },
  tierMult: {
    midweek: 0.86,
    weekday_edge: 1.0,
    weekend_sun: 1.12,
    weekend_sat: 1.39,
    flower_sat: 1.76,
    holiday_day1: 1.75,
    holiday_last: 1.25,
    holiday_mid: 2.05,
    holiday_core: 2.62,
    obon_day1: 1.7,
    obon_late: 1.51,
    obon_wave2: 2.0,
    obon_peak: 2.8,
  },
  rainMult: {
    dry: 1.0,
    light: 0.81,
    mod: 0.65,
    heavy: 0.49,
    storm: 0.31,
  },
  windMult: {
    calm: 1.04,
    mod: 1.0,
    strong: 0.9,
  },
  sunMult: {
    cloudy: 0.88,
    partly: 1.0,
    sunny: 1.05,
  },
  yearScale: {
    2010: 0.63,
    2011: 0.65,
    2012: 0.65,
    2013: 0.68,
    2016: 0.72,
    2024: 0.78,
    2025: 0.99,
    2026: 1.0,
  },
  trainedDays: 1085,
  trainedYears: [2010, 2011, 2012, 2013, 2016, 2024, 2025, 2026],
  isFallbackDefault: true,
};

function makeLocalDate(year: number, month: number, day: number): Date {
  return new Date(year, month - 1, day, 12, 0, 0);
}

function formatDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** 0=月 .. 6=日 */
export function getMonZeroDow(d: Date): number {
  return (d.getDay() + 6) % 7;
}

export function getHolidayName(d: Date): string | null {
  const h = JapaneseHolidays.isHoliday(d);
  return h || null;
}

function isOffDay(d: Date): boolean {
  const dow = getMonZeroDow(d);
  return dow >= 5 || Boolean(JapaneseHolidays.isHoliday(d));
}

/**
 * お盆期間（8/8〜16）の実質連休ブロック判定：
 * - 土日祝（8/11 山の日・振替休日含む）
 * - 8/12〜15（一般的な企業お盆休みコア）
 * - 休日に1日だけ挟まれた飛び石平日（有休ブリッジ：例 2026/8/10月）
 */
function isObonBlockDay(d: Date): boolean {
  const m = d.getMonth() + 1;
  const day = d.getDate();
  if (m !== 8 || day < 8 || day > 16) return false;
  if (isOffDay(d)) return true;
  if (day >= 12 && day <= 15) return true;
  const prev = new Date(d);
  prev.setDate(prev.getDate() - 1);
  const next = new Date(d);
  next.setDate(next.getDate() + 1);
  return isOffDay(prev) && isOffDay(next);
}

function getObonBlockInfo(d: Date): { start: number; end: number; len: number; pos: number } | null {
  if (!isObonBlockDay(d)) return null;
  const y = d.getFullYear();
  const day = d.getDate();
  let start = day;
  while (start > 8 && isObonBlockDay(makeLocalDate(y, 8, start - 1))) {
    start -= 1;
  }
  let end = day;
  while (end < 16 && isObonBlockDay(makeLocalDate(y, 8, end + 1))) {
    end += 1;
  }
  return { start, end, len: end - start + 1, pos: day - start + 1 };
}

/**
 * カレンダー並びに基づく動的ティア判定（離島2泊3日構造・山の日曜日連動）
 */
export function getCalendarTier(d: Date): CalendarTier {
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const dow = getMonZeroDow(d);

  // 1. お盆連休ブロックの動的判定（8/8〜16）
  if (m === 8 && day >= 8 && day <= 16) {
    const info = getObonBlockInfo(d);
    if (info && info.len >= 3) {
      if (info.pos === 1) return 'obon_day1';
      if (info.pos === 2 || info.pos === 3) return 'obon_peak';
      if (day >= 15 || info.pos === info.len) return 'obon_late';
      return 'obon_wave2';
    }
  }

  // 2. お盆以外の連休（3連休以上をポジション分解）＆通常週末の土日分離
  if (isOffDay(d)) {
    let before = 0;
    const prev = new Date(d);
    prev.setDate(prev.getDate() - 1);
    while (isOffDay(prev)) {
      before += 1;
      prev.setDate(prev.getDate() - 1);
    }
    let after = 0;
    const next = new Date(d);
    next.setDate(next.getDate() + 1);
    while (isOffDay(next)) {
      after += 1;
      next.setDate(next.getDate() + 1);
    }
    const len = before + 1 + after;
    const pos = before + 1;

    if (len >= 3) {
      if (pos === 1) return 'holiday_day1';
      if (pos === 2) return 'holiday_core';
      if (pos === len) return 'holiday_last';
      return 'holiday_mid';
    }

    if (dow === 5) {
      if ((m === 6 && day >= 25) || (m === 7 && day <= 6)) {
        return 'flower_sat';
      }
      return 'weekend_sat';
    }
    if (dow === 6) return 'weekend_sun';
    return 'weekend_sat'; // 単独平日祝日（例: 木曜の秋分の日）
  }

  return dow === 2 || dow === 3 ? 'midweek' : 'weekday_edge';
}

export function getSeasonBucket(d: Date): SeasonBucket {
  const m = d.getMonth() + 1;
  const day = d.getDate();
  if (m < 6 || (m === 6 && day < 20)) return 'jun_early';
  if ((m === 6 && day >= 20) || (m === 7 && day <= 10)) return 'flower_peak';
  if (m === 7) return 'jul_late';
  if (m === 8 && day <= 20) return 'aug_peak';
  if (m === 8) return 'aug_late';
  if (m === 9 && day <= 24) return 'sep_main';
  if (m === 9) return 'sep_end';
  return 'oct_closed';
}

export function getRainBin(precip: number): RainBin {
  if (precip <= 0) return 'dry';
  if (precip < 5) return 'light';
  if (precip < 15) return 'mod';
  if (precip < 30) return 'heavy';
  return 'storm';
}

export function getWindBin(windMax: number): WindBin {
  if (windMax < 6) return 'calm';
  if (windMax < 9) return 'mod';
  return 'strong';
}

export function getSunBin(sunshine: number): SunBin {
  if (sunshine < 3) return 'cloudy';
  if (sunshine < 8) return 'partly';
  return 'sunny';
}

export function classifyCrowdLevel(climbers: number): CrowdLevel {
  if (climbers < 50) return 1;
  if (climbers < 120) return 2;
  if (climbers < 180) return 3;
  return 4;
}

/** 鴛泊コースの6〜10月生ログと日次気象データを結合した学習用データセットを生成 */
export function buildDailyDataset(
  entries: LogEntry[],
  weatherData: Record<string, WeatherData>
): DailyTrainRow[] {
  const dailyEnter: Record<string, number> = {};
  const yearCoverage: Record<number, { minDate: string; maxDate: string; count: number; activeDays: number }> = {};

  for (const e of entries) {
    if ((e.course || 'oshidomari') !== 'oshidomari') continue;
    if (!isEntryEnter(e)) continue;
    const m = parseInt(e.dateStr.slice(5, 7), 10);
    if (m < 6 || m > 10) continue;
    const prev = dailyEnter[e.dateStr] || 0;
    dailyEnter[e.dateStr] = prev + 1;
    const y = parseInt(e.dateStr.slice(0, 4), 10);
    if (!yearCoverage[y]) {
      yearCoverage[y] = { minDate: e.dateStr, maxDate: e.dateStr, count: 0, activeDays: 0 };
    }
    if (prev === 0) yearCoverage[y].activeDays += 1;
    if (e.dateStr < yearCoverage[y].minDate) yearCoverage[y].minDate = e.dateStr;
    if (e.dateStr > yearCoverage[y].maxDate) yearCoverage[y].maxDate = e.dateStr;
    yearCoverage[y].count += 1;
  }

  const rows: DailyTrainRow[] = [];
  // 欠測だらけの年を除外し、主要シーズンが揃った年（80日以上かつ3,000件以上、ただし単年のみなら500件以上）を採用
  const allYears = Object.keys(yearCoverage).map(Number).sort((a, b) => a - b);
  const fullYears = allYears.filter(y => yearCoverage[y].activeDays >= 80 && yearCoverage[y].count >= 3000);
  const years = fullYears.length > 0 ? fullYears : allYears.filter(y => yearCoverage[y].count >= 500);

  for (const y of years) {
    const start = makeLocalDate(y, 6, 1);
    const maxParts = yearCoverage[y].maxDate.split('-').map(Number);
    const end = makeLocalDate(y, Math.min(10, maxParts[1]), maxParts[1] > 10 ? 31 : maxParts[2]);
    const cur = new Date(start);
    while (cur <= end) {
      const ds = formatDateStr(cur);
      const w = weatherData[ds];
      if (w) {
        rows.push({
          dateStr: ds,
          year: y,
          month: cur.getMonth() + 1,
          day: cur.getDate(),
          dow: getMonZeroDow(cur),
          enterCount: dailyEnter[ds] || 0,
          precip: Number(w.precipitation || 0),
          windMax: Number(w.windSpeedMax || 7),
          sunshine: w.sunshineDuration !== undefined ? Number(w.sunshineDuration) : 5,
          season: getSeasonBucket(cur),
          tier: getCalendarTier(cur),
        });
      }
      cur.setDate(cur.getDate() + 1);
    }
  }
  return rows;
}

/**
 * 透明な乗法ルールモデルのパラメータを自動学習（年次水準正規化 YearScale + 経験ベイズ正則化）
 * - 複数年のデータがある場合、年次トレンド（yearScale）を分離して直近水準に正規化するため、
 *   過去10年分の豊富な連休パターンを倍率学習に活かしつつ、予測人数は最新の需要規模に一致する。
 */
export function fitCrowdModel(train: DailyTrainRow[]): CrowdModelParams {
  if (train.length < 60) {
    return { ...DEFAULT_VERIFIED_PARAMS };
  }

  const seasonKeys: SeasonBucket[] = [
    'jun_early',
    'flower_peak',
    'jul_late',
    'aug_peak',
    'aug_late',
    'sep_main',
    'sep_end',
    'oct_closed',
  ];
  const tierKeys: CalendarTier[] = [
    'midweek',
    'weekday_edge',
    'weekend_sun',
    'weekend_sat',
    'flower_sat',
    'holiday_day1',
    'holiday_last',
    'holiday_mid',
    'holiday_core',
    'obon_day1',
    'obon_late',
    'obon_wave2',
    'obon_peak',
  ];
  const rainKeys: RainBin[] = ['dry', 'light', 'mod', 'heavy', 'storm'];
  const windKeys: WindBin[] = ['calm', 'mod', 'strong'];
  const sunKeys: SunBin[] = ['cloudy', 'partly', 'sunny'];

  const trainedYears = Array.from(new Set(train.map(r => r.year))).sort((a, b) => a - b);
  const maxYear = trainedYears[trainedYears.length - 1];
  const RECENCY_DECAY = 0.85;
  const PRIOR_STRENGTH = 2.0;

  const weighted = train.map(r => ({
    ...r,
    weight: Math.pow(RECENCY_DECAY, Math.max(0, maxYear - r.year)),
  }));

  const sBase: Record<SeasonBucket, number> = { ...DEFAULT_VERIFIED_PARAMS.seasonBase };
  for (const sk of seasonKeys) {
    const drySub = weighted.filter(r => r.season === sk && r.precip < 5);
    if (drySub.length >= 2) {
      const wSum = drySub.reduce((s, r) => s + r.weight, 0);
      if (wSum > 0) {
        sBase[sk] = drySub.reduce((s, r) => s + r.weight * r.enterCount, 0) / wSum;
      }
    }
  }

  const tMult: Record<CalendarTier, number> = { ...PRIOR_TIER_MULT };
  const rMult: Record<RainBin, number> = { ...DEFAULT_VERIFIED_PARAMS.rainMult };
  const wMult: Record<WindBin, number> = { ...DEFAULT_VERIFIED_PARAMS.windMult };
  const sunMult: Record<SunBin, number> = { ...DEFAULT_VERIFIED_PARAMS.sunMult };
  const yScale: Record<number, number> = {};
  for (const y of trainedYears) yScale[y] = 1.0;

  const mainRows = weighted.filter(r => r.season !== 'oct_closed');

  for (let iter = 0; iter < 14; iter++) {
    // 1. 季節ベース
    for (const sk of seasonKeys) {
      const sub = weighted.filter(r => r.season === sk);
      if (sub.length === 0) continue;
      let num = 0;
      let den = 0;
      for (const r of sub) {
        num += r.weight * r.enterCount;
        den +=
          r.weight *
          yScale[r.year] *
          tMult[r.tier] *
          rMult[getRainBin(r.precip)] *
          wMult[getWindBin(r.windMax)] *
          sunMult[getSunBin(r.sunshine)];
      }
      if (den > 0) sBase[sk] = Math.max(3, num / den);
    }

    // 2. 年次トレンド係数（最新1〜2年水準＝1.0 に正規化）
    if (trainedYears.length >= 2) {
      for (const y of trainedYears) {
        const sub = mainRows.filter(r => r.year === y);
        if (sub.length < 20) continue;
        let num = 0;
        let den = 0;
        for (const r of sub) {
          num += r.enterCount;
          den +=
            sBase[r.season] *
            tMult[r.tier] *
            rMult[getRainBin(r.precip)] *
            wMult[getWindBin(r.windMax)] *
            sunMult[getSunBin(r.sunshine)];
        }
        if (den > 0) yScale[y] = Math.max(0.4, Math.min(2.5, num / den));
      }
      const latestScale = yScale[maxYear];
      const prevYear = trainedYears[trainedYears.length - 2];
      const prevScale = maxYear - prevYear <= 2 ? yScale[prevYear] : latestScale;
      const refScale = 0.75 * latestScale + 0.25 * prevScale;
      if (refScale > 0) {
        for (const y of trainedYears) yScale[y] /= refScale;
        for (const sk of seasonKeys) sBase[sk] *= refScale;
      }
    }

    // 3. カレンダー並び倍率（経験ベイズ縮小で少数カテゴリの暴走を防止）
    for (const tk of tierKeys) {
      const sub = mainRows.filter(r => r.tier === tk);
      if (sub.length === 0) continue;
      const prior = PRIOR_TIER_MULT[tk];
      let num = PRIOR_STRENGTH * prior * 90;
      let den = PRIOR_STRENGTH * 90;
      for (const r of sub) {
        num += r.weight * r.enterCount;
        den +=
          r.weight *
          yScale[r.year] *
          sBase[r.season] *
          rMult[getRainBin(r.precip)] *
          wMult[getWindBin(r.windMax)] *
          sunMult[getSunBin(r.sunshine)];
      }
      if (den > 0) tMult[tk] = Math.max(0.5, Math.min(4.0, num / den));
    }
    const nt = tMult.weekday_edge || 1;
    for (const tk of tierKeys) tMult[tk] /= nt;
    for (const sk of seasonKeys) sBase[sk] *= nt;

    // 4. 降水量倍率
    for (const rk of rainKeys) {
      const sub = mainRows.filter(r => getRainBin(r.precip) === rk);
      if (sub.length < 2) continue;
      let num = 0;
      let den = 0;
      for (const r of sub) {
        num += r.weight * r.enterCount;
        den +=
          r.weight *
          yScale[r.year] *
          sBase[r.season] *
          tMult[r.tier] *
          wMult[getWindBin(r.windMax)] *
          sunMult[getSunBin(r.sunshine)];
      }
      if (den > 0) rMult[rk] = Math.max(0.08, Math.min(1.15, num / den));
    }
    const nr = rMult.dry || 1;
    for (const rk of rainKeys) rMult[rk] /= nr;
    for (const sk of seasonKeys) sBase[sk] *= nr;

    // 5. 風速倍率
    for (const wk of windKeys) {
      const sub = mainRows.filter(r => getWindBin(r.windMax) === wk);
      if (sub.length < 3) continue;
      let num = 0;
      let den = 0;
      for (const r of sub) {
        num += r.weight * r.enterCount;
        den +=
          r.weight *
          yScale[r.year] *
          sBase[r.season] *
          tMult[r.tier] *
          rMult[getRainBin(r.precip)] *
          sunMult[getSunBin(r.sunshine)];
      }
      if (den > 0) wMult[wk] = Math.max(0.6, Math.min(1.4, num / den));
    }
    const nw = wMult.mod || 1;
    for (const wk of windKeys) wMult[wk] /= nw;
    for (const sk of seasonKeys) sBase[sk] *= nw;

    // 6. 日照倍率
    for (const sk of sunKeys) {
      const sub = mainRows.filter(r => getSunBin(r.sunshine) === sk);
      if (sub.length < 3) continue;
      let num = 0;
      let den = 0;
      for (const r of sub) {
        num += r.weight * r.enterCount;
        den +=
          r.weight *
          yScale[r.year] *
          sBase[r.season] *
          tMult[r.tier] *
          rMult[getRainBin(r.precip)] *
          wMult[getWindBin(r.windMax)];
      }
      if (den > 0) sunMult[sk] = Math.max(0.7, Math.min(1.3, num / den));
    }
    const ns = sunMult.partly || 1;
    for (const sk of sunKeys) sunMult[sk] /= ns;
    for (const sb of seasonKeys) sBase[sb] *= ns;
  }

  return {
    seasonBase: sBase,
    tierMult: tMult,
    rainMult: rMult,
    windMult: wMult,
    sunMult,
    yearScale: yScale,
    trainedDays: train.length,
    trainedYears,
    isFallbackDefault: false,
  };
}

export function predictClimbersForRow(
  season: SeasonBucket,
  tier: CalendarTier,
  params: CrowdModelParams,
  weather?: WeatherSimInput
): number {
  let val = params.seasonBase[season] * params.tierMult[tier];
  if (weather) {
    val *=
      params.rainMult[getRainBin(weather.precip)] *
      params.windMult[getWindBin(weather.windMax)] *
      params.sunMult[getSunBin(weather.sunshine)];
    if (weather.adjacentShift && weather.adjacentShift !== 'none') {
      val *= ADJACENT_SHIFT_MULT[weather.adjacentShift];
    }
  }
  return Math.max(0, val);
}

/** バックテスト精度検証（2年以上あれば前年まで学習→最新年アウトオブサンプル検証、1年のみなら通期検証） */
export function runBacktest(allRows: DailyTrainRow[]): CrowdBacktestMetrics | null {
  if (allRows.length < 30) return null;
  const years = Array.from(new Set(allRows.map(r => r.year))).sort((a, b) => a - b);

  let trainRows: DailyTrainRow[];
  let testRows: DailyTrainRow[];
  let label: string;
  let testYear: number | null;

  if (years.length >= 2) {
    testYear = years[years.length - 1];
    trainRows = allRows.filter(r => r.year < testYear!);
    testRows = allRows.filter(r => r.year === testYear);
    const trainYearsList = years.slice(0, -1);
    const trainRangeText =
      trainYearsList.length <= 3
        ? trainYearsList.join('・')
        : `${trainYearsList[0]}〜${trainYearsList[trainYearsList.length - 1]}`;
    label = `${trainRangeText}年学習 → ${testYear}年 アウトオブサンプル検証`;
  } else {
    testYear = years[0];
    trainRows = allRows;
    testRows = allRows;
    label = `${years[0]}年 通期フィット検証`;
  }

  const params = fitCrowdModel(trainRows);
  const series = testRows.map(r => {
    const predictedCalendar = Math.round(predictClimbersForRow(r.season, r.tier, params));
    const predictedWeather = Math.round(
      predictClimbersForRow(r.season, r.tier, params, {
        precip: r.precip,
        windMax: r.windMax,
        sunshine: r.sunshine,
      })
    );
    return {
      dateStr: r.dateStr,
      shortDate: `${r.month}/${r.day}`,
      actual: r.enterCount,
      predictedCalendar,
      predictedWeather,
      precip: r.precip,
      windMax: r.windMax,
      tierLabel: TIER_LABELS[r.tier],
    };
  });

  const n = series.length;
  const meanA = series.reduce((s, d) => s + d.actual, 0) / n;
  const meanP = series.reduce((s, d) => s + d.predictedWeather, 0) / n;
  let cov = 0;
  let varA = 0;
  let varP = 0;
  let sqErr = 0;
  let absErr = 0;
  let spikeAbsErr = 0;
  let spikeCount = 0;
  const cm = [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ];

  for (const d of series) {
    cov += (d.actual - meanA) * (d.predictedWeather - meanP);
    varA += (d.actual - meanA) ** 2;
    varP += (d.predictedWeather - meanP) ** 2;
    sqErr += (d.actual - d.predictedWeather) ** 2;
    absErr += Math.abs(d.actual - d.predictedWeather);
    if (d.actual >= 180) {
      spikeCount += 1;
      spikeAbsErr += Math.abs(d.actual - d.predictedWeather);
    }
    cm[classifyCrowdLevel(d.actual) - 1][classifyCrowdLevel(d.predictedWeather) - 1] += 1;
  }

  const r = varA > 0 && varP > 0 ? cov / Math.sqrt(varA * varP) : 0;
  const r2 = varA > 0 ? 1 - sqErr / varA : 0;
  const mae = absErr / n;
  let exact = 0;
  let withinOne = 0;
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      if (i === j) exact += cm[i][j];
      if (Math.abs(i - j) <= 1) withinOne += cm[i][j];
    }
  }

  return {
    label,
    trainYears: Array.from(new Set(trainRows.map(x => x.year))).sort((a, b) => a - b),
    testYear,
    sampleDays: n,
    r,
    r2,
    mae,
    spikeMae: spikeCount > 0 ? spikeAbsErr / spikeCount : null,
    spikeCount,
    exactRatePct: (exact / n) * 100,
    withinOneRatePct: (withinOne / n) * 100,
    confusionMatrix: cm,
    series,
  };
}

/** 指定年（例：2027年）の6/1〜10/15 混雑傾向カレンダーを生成 */
export function generateSeasonCalendar(year: number, params: CrowdModelParams): ForecastCalendarDay[] {
  const days: ForecastCalendarDay[] = [];
  const cur = makeLocalDate(year, 6, 1);
  const end = makeLocalDate(year, 10, 15);

  while (cur <= end) {
    const ds = formatDateStr(cur);
    const dowIndex = getMonZeroDow(cur);
    const holidayName = getHolidayName(cur);
    const season = getSeasonBucket(cur);
    const tier = getCalendarTier(cur);
    const expected = predictClimbersForRow(season, tier, params);
    const roundedExpected = Math.round(expected);
    const level = classifyCrowdLevel(roundedExpected);
    const isSpikeCandidate = season !== 'oct_closed' && roundedExpected >= 200;

    let note = '';
    if (season === 'oct_closed') {
      note = '閉山期（9/30柵撤去・トイレ冬囲い済）';
    } else if (isSpikeCandidate) {
      if (tier === 'holiday_core') {
        note = '🔥200人超スパイク本命（3連休2日目・前日来島組が一斉入山）';
      } else if (tier === 'obon_peak') {
        note = '🔥200人超スパイク本命（お盆連休2〜3日目・第1波集中）';
      } else if (tier === 'flower_sat') {
        note = '🔥200人超スパイク本命（花ピーク土曜・金曜前乗り組集中）';
      } else {
        note = '🔥200人超スパイク警戒（駐車場満車・宿の時差送迎／沓形・三眺山も検討）';
      }
    } else if (level === 4) {
      note = '激混み警戒（駐車場満車・宿の時差送迎／沓形・三眺山も検討）';
    } else if (level === 3) {
      note = '混雑注意（早朝出発・携帯トイレ事前準備）';
    } else if (tier === 'midweek' && season !== 'jun_early') {
      note = 'おすすめ曜日（週末比約6割で快適）';
    } else if (season === 'sep_main' || season === 'sep_end') {
      note = '秋山・日没17時台（04:30〜05:00出発推奨）';
    }

    days.push({
      date: ds,
      month: cur.getMonth() + 1,
      day: cur.getDate(),
      dowIndex,
      dowLabel: DOW_LABELS[dowIndex],
      holidayName,
      season,
      seasonLabel: SEASON_LABELS[season],
      tier,
      tierLabel: TIER_LABELS[tier],
      expectedDryClimbers: roundedExpected,
      expectedOccupancyPeak: Math.round(roundedExpected * 0.85),
      isSpikeCandidate,
      level,
      label: CROWD_LEVEL_META[level].label,
      note,
    });
    cur.setDate(cur.getDate() + 1);
  }
  return days;
}

/** 任意の日付×気象予報条件での直前混雑シミュレーション */
export function simulateDayForecast(
  dateStr: string,
  weather: WeatherSimInput,
  params: CrowdModelParams
): WeatherSimResult {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = makeLocalDate(y || 2027, m || 8, d || 12);
  const dowIndex = getMonZeroDow(dt);
  const holidayName = getHolidayName(dt);
  const season = getSeasonBucket(dt);
  const tier = getCalendarTier(dt);

  const baseCal = predictClimbersForRow(season, tier, params);
  const weatherOnly = predictClimbersForRow(season, tier, params, {
    precip: weather.precip,
    windMax: weather.windMax,
    sunshine: weather.sunshine,
  });
  const shiftMult = ADJACENT_SHIFT_MULT[weather.adjacentShift || 'none'];
  const pred = weatherOnly * shiftMult;
  const roundedPred = Math.round(pred);
  const weatherMult = baseCal > 0 ? weatherOnly / baseCal : 1;
  const level = classifyCrowdLevel(roundedPred);
  const isSpikeAlert = season !== 'oct_closed' && roundedPred >= 200;

  let actionAdvice = '';
  if (season === 'oct_closed') {
    actionAdvice = '9/30でロープ柵撤去・トイレ冬囲い済みの閉山期です。入山者への冬装備・日没（16時台）周知が必要です。';
  } else if (weather.precip >= 15 || weather.windMax >= 12) {
    actionAdvice =
      '荒天により入山者は大幅減の見込み。強風・低体温リスクが高いため無理な入山自粛を案内し、前後晴天日への集中シフトも警戒してください。';
  } else if (isSpikeAlert) {
    actionAdvice =
      '🔥200人超えスパイク警戒レベルです！駐車場満車・山頂/9合目トイレ大滞留の恐れがあるため、宿泊施設の時差送迎（4:30/5:00/5:30）、携帯トイレ必携の事前周知、沓形コース・三眺山への分散案内を強く推奨します。';
  } else if (level === 4) {
    actionAdvice =
      '駐車場満車・山頂/9合目トイレ滞留の警戒レベルです。宿泊施設の時差送迎（4:30/5:00/5:30）や、沓形・三眺山への分散案内が有効です。';
  } else if (level === 3) {
    actionAdvice =
      '通常より混雑する見込みです（05:15〜05:30に入山集中、08:00〜11:30が山内滞留ピーク）。携帯トイレ携行と早出を周知してください。';
  } else if (level === 2) {
    actionAdvice = '標準的な利用規模の見込みです。朝イチ船（8:55着）到着組の遅発（09:30〜）への声かけを意識すると安全です。';
  } else {
    actionAdvice = '落ち着いた入山規模の見込みです。快適な登山日和（天候不良の場合は安全第一で判断）。';
  }

  return {
    date: dateStr,
    dowLabel: DOW_LABELS[dowIndex],
    holidayName,
    seasonLabel: SEASON_LABELS[season],
    tier,
    tierLabel: TIER_LABELS[tier],
    baseCalendarClimbers: Math.round(baseCal),
    predictedClimbers: roundedPred,
    estimatedPeakOccupancy: Math.round(roundedPred * 0.85),
    weatherMultiplier: weatherMult,
    shiftMultiplier: shiftMult,
    isSpikeAlert,
    level,
    label: CROWD_LEVEL_META[level].label,
    actionAdvice,
  };
}

/** tozan_portal 連携用の軽量JSONペイロードを構築 */
export function buildPortalExportPayload(year: number, days: ForecastCalendarDay[], params: CrowdModelParams) {
  return {
    schemaVersion: '1.1',
    year,
    course: 'oshidomari',
    generatedAt: new Date().toISOString(),
    trainedYears: params.trainedYears,
    trainedDays: params.trainedDays,
    levelThresholds: {
      lv1Max: 49,
      lv2Max: 119,
      lv3Max: 179,
      lv4Min: 180,
      spikeMin: 200,
    },
    spikeCandidateDates: days.filter(d => d.isSpikeCandidate).map(d => d.date),
    days: days.map(d => ({
      date: d.date,
      month: d.month,
      day: d.day,
      dow: d.dowLabel,
      holiday: d.holidayName,
      tier: d.tier,
      tierLabel: d.tierLabel,
      expectedClimbers: d.expectedDryClimbers,
      isSpikeCandidate: d.isSpikeCandidate,
      level: d.level,
      label: d.label,
      note: d.note,
    })),
  };
}
