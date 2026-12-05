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
  | 'weekend'
  | 'long_weekend'
  | 'obon_core';

export type RainBin = 'dry' | 'light' | 'mod' | 'heavy' | 'storm';
export type WindBin = 'calm' | 'mod' | 'strong';
export type SunBin = 'cloudy' | 'partly' | 'sunny';

export type CrowdLevel = 1 | 2 | 3 | 4;

export interface CrowdModelParams {
  seasonBase: Record<SeasonBucket, number>;
  tierMult: Record<CalendarTier, number>;
  rainMult: Record<RainBin, number>;
  windMult: Record<WindBin, number>;
  sunMult: Record<SunBin, number>;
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
  level: CrowdLevel;
  label: string;
  note: string;
}

export interface WeatherSimInput {
  precip: number;
  windMax: number;
  sunshine: number;
}

export interface WeatherSimResult {
  date: string;
  dowLabel: string;
  holidayName: string | null;
  seasonLabel: string;
  tierLabel: string;
  baseCalendarClimbers: number;
  predictedClimbers: number;
  estimatedPeakOccupancy: number;
  weatherMultiplier: number;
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
  weekend: '通常土日',
  long_weekend: '3連休・お盆前後',
  obon_core: 'お盆コア（8/9〜15）',
};

const DOW_LABELS = ['月', '火', '水', '木', '金', '土', '日'];

/** 2025〜2026年294日検証済みデフォルトパラメータ（データ不足時の安全なフォールバック） */
export const DEFAULT_VERIFIED_PARAMS: CrowdModelParams = {
  seasonBase: {
    jun_early: 62.6,
    flower_peak: 134.1,
    jul_late: 119.7,
    aug_peak: 83.4,
    aug_late: 86.7,
    sep_main: 78.7,
    sep_end: 35.4,
    oct_closed: 9.6,
  },
  tierMult: {
    midweek: 0.87,
    weekday_edge: 1.0,
    weekend: 1.32,
    long_weekend: 1.77,
    obon_core: 2.4,
  },
  rainMult: {
    dry: 1.0,
    light: 0.87,
    mod: 0.55,
    heavy: 0.5,
    storm: 0.14,
  },
  windMult: {
    calm: 1.1,
    mod: 1.0,
    strong: 0.89,
  },
  sunMult: {
    cloudy: 0.87,
    partly: 1.0,
    sunny: 1.03,
  },
  trainedDays: 294,
  trainedYears: [2025, 2026],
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

export function getCalendarTier(d: Date): CalendarTier {
  const m = d.getMonth() + 1;
  const day = d.getDate();
  if (m === 8 && day >= 9 && day <= 15) return 'obon_core';
  if (m === 8 && (day === 8 || day === 16)) return 'long_weekend';

  if (isOffDay(d)) {
    let contiguous = 1;
    const prev = new Date(d);
    prev.setDate(prev.getDate() - 1);
    while (isOffDay(prev)) {
      contiguous += 1;
      prev.setDate(prev.getDate() - 1);
    }
    const next = new Date(d);
    next.setDate(next.getDate() + 1);
    while (isOffDay(next)) {
      contiguous += 1;
      next.setDate(next.getDate() + 1);
    }
    return contiguous >= 3 ? 'long_weekend' : 'weekend';
  }

  const dow = getMonZeroDow(d);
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
  const yearCoverage: Record<number, { minDate: string; maxDate: string; count: number }> = {};

  for (const e of entries) {
    if ((e.course || 'oshidomari') !== 'oshidomari') continue;
    if (!isEntryEnter(e)) continue;
    const m = parseInt(e.dateStr.slice(5, 7), 10);
    if (m < 6 || m > 10) continue;
    dailyEnter[e.dateStr] = (dailyEnter[e.dateStr] || 0) + 1;
    const y = parseInt(e.dateStr.slice(0, 4), 10);
    if (!yearCoverage[y]) {
      yearCoverage[y] = { minDate: e.dateStr, maxDate: e.dateStr, count: 0 };
    }
    if (e.dateStr < yearCoverage[y].minDate) yearCoverage[y].minDate = e.dateStr;
    if (e.dateStr > yearCoverage[y].maxDate) yearCoverage[y].maxDate = e.dateStr;
    yearCoverage[y].count += 1;
  }

  const rows: DailyTrainRow[] = [];
  const years = Object.keys(yearCoverage)
    .map(Number)
    .filter(y => yearCoverage[y].count >= 500)
    .sort((a, b) => a - b);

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

/** 透明な乗法ルールモデルのパラメータを自動学習（Coordinate Descent） */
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
  const tierKeys: CalendarTier[] = ['midweek', 'weekday_edge', 'weekend', 'long_weekend', 'obon_core'];
  const rainKeys: RainBin[] = ['dry', 'light', 'mod', 'heavy', 'storm'];
  const windKeys: WindBin[] = ['calm', 'mod', 'strong'];
  const sunKeys: SunBin[] = ['cloudy', 'partly', 'sunny'];

  const sBase: Record<SeasonBucket, number> = { ...DEFAULT_VERIFIED_PARAMS.seasonBase };
  for (const sk of seasonKeys) {
    const drySub = train.filter(r => r.season === sk && r.precip < 5);
    if (drySub.length >= 2) {
      sBase[sk] = drySub.reduce((s, r) => s + r.enterCount, 0) / drySub.length;
    }
  }

  const tMult: Record<CalendarTier, number> = { ...DEFAULT_VERIFIED_PARAMS.tierMult };
  const rMult: Record<RainBin, number> = { ...DEFAULT_VERIFIED_PARAMS.rainMult };
  const wMult: Record<WindBin, number> = { ...DEFAULT_VERIFIED_PARAMS.windMult };
  const sunMult: Record<SunBin, number> = { ...DEFAULT_VERIFIED_PARAMS.sunMult };

  const mainRows = train.filter(r => r.season !== 'oct_closed');

  for (let iter = 0; iter < 8; iter++) {
    for (const sk of seasonKeys) {
      const sub = train.filter(r => r.season === sk);
      if (sub.length === 0) continue;
      const num = sub.reduce((s, r) => s + r.enterCount, 0);
      const den = sub.reduce(
        (s, r) =>
          s +
          tMult[r.tier] *
            rMult[getRainBin(r.precip)] *
            wMult[getWindBin(r.windMax)] *
            sunMult[getSunBin(r.sunshine)],
        0
      );
      if (den > 0) sBase[sk] = Math.max(3, num / den);
    }

    for (const tk of tierKeys) {
      const sub = mainRows.filter(r => r.tier === tk);
      if (sub.length < 3) continue;
      const num = sub.reduce((s, r) => s + r.enterCount, 0);
      const den = sub.reduce(
        (s, r) =>
          s +
          sBase[r.season] *
            rMult[getRainBin(r.precip)] *
            wMult[getWindBin(r.windMax)] *
            sunMult[getSunBin(r.sunshine)],
        0
      );
      if (den > 0) tMult[tk] = num / den;
    }
    const nt = tMult.weekday_edge || 1;
    for (const tk of tierKeys) tMult[tk] /= nt;
    for (const sk of seasonKeys) sBase[sk] *= nt;

    for (const rk of rainKeys) {
      const sub = mainRows.filter(r => getRainBin(r.precip) === rk);
      if (sub.length < 2) continue;
      const num = sub.reduce((s, r) => s + r.enterCount, 0);
      const den = sub.reduce(
        (s, r) =>
          s +
          sBase[r.season] * tMult[r.tier] * wMult[getWindBin(r.windMax)] * sunMult[getSunBin(r.sunshine)],
        0
      );
      if (den > 0) rMult[rk] = Math.max(0.08, Math.min(1.15, num / den));
    }
    const nr = rMult.dry || 1;
    for (const rk of rainKeys) rMult[rk] /= nr;
    for (const sk of seasonKeys) sBase[sk] *= nr;

    for (const wk of windKeys) {
      const sub = mainRows.filter(r => getWindBin(r.windMax) === wk);
      if (sub.length < 3) continue;
      const num = sub.reduce((s, r) => s + r.enterCount, 0);
      const den = sub.reduce(
        (s, r) =>
          s +
          sBase[r.season] * tMult[r.tier] * rMult[getRainBin(r.precip)] * sunMult[getSunBin(r.sunshine)],
        0
      );
      if (den > 0) wMult[wk] = Math.max(0.6, Math.min(1.4, num / den));
    }
    const nw = wMult.mod || 1;
    for (const wk of windKeys) wMult[wk] /= nw;
    for (const sk of seasonKeys) sBase[sk] *= nw;

    for (const sk of sunKeys) {
      const sub = mainRows.filter(r => getSunBin(r.sunshine) === sk);
      if (sub.length < 3) continue;
      const num = sub.reduce((s, r) => s + r.enterCount, 0);
      const den = sub.reduce(
        (s, r) =>
          s +
          sBase[r.season] * tMult[r.tier] * rMult[getRainBin(r.precip)] * wMult[getWindBin(r.windMax)],
        0
      );
      if (den > 0) sunMult[sk] = Math.max(0.7, Math.min(1.3, num / den));
    }
    const ns = sunMult.partly || 1;
    for (const sk of sunKeys) sunMult[sk] /= ns;
    for (const sb of seasonKeys) sBase[sb] *= ns;
  }

  const trainedYears = Array.from(new Set(train.map(r => r.year))).sort((a, b) => a - b);
  return {
    seasonBase: sBase,
    tierMult: tMult,
    rainMult: rMult,
    windMult: wMult,
    sunMult,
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
    label = `${years.slice(0, -1).join('・')}年学習 → ${testYear}年 アウトオブサンプル検証`;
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
    const level = classifyCrowdLevel(expected);

    let note = '';
    if (season === 'oct_closed') {
      note = '閉山期（9/30柵撤去・トイレ冬囲い済）';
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
      expectedDryClimbers: Math.round(expected),
      expectedOccupancyPeak: Math.round(expected * 0.85),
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
  const dt = makeLocalDate(y || 2027, m || 8, d || 11);
  const dowIndex = getMonZeroDow(dt);
  const holidayName = getHolidayName(dt);
  const season = getSeasonBucket(dt);
  const tier = getCalendarTier(dt);

  const baseCal = predictClimbersForRow(season, tier, params);
  const pred = predictClimbersForRow(season, tier, params, weather);
  const weatherMult = baseCal > 0 ? pred / baseCal : 1;
  const level = classifyCrowdLevel(pred);

  let actionAdvice = '';
  if (season === 'oct_closed') {
    actionAdvice = '9/30でロープ柵撤去・トイレ冬囲い済みの閉山期です。入山者への冬装備・日没（16時台）周知が必要です。';
  } else if (weather.precip >= 15 || weather.windMax >= 12) {
    actionAdvice = '荒天により入山者は大幅減の見込み。強風・低体温リスクが高いため無理な入山自粛を案内してください。';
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
    tierLabel: TIER_LABELS[tier],
    baseCalendarClimbers: Math.round(baseCal),
    predictedClimbers: Math.round(pred),
    estimatedPeakOccupancy: Math.round(pred * 0.85),
    weatherMultiplier: weatherMult,
    level,
    label: CROWD_LEVEL_META[level].label,
    actionAdvice,
  };
}

/** tozan_portal 連携用の軽量JSONペイロードを構築 */
export function buildPortalExportPayload(year: number, days: ForecastCalendarDay[], params: CrowdModelParams) {
  return {
    schemaVersion: '1.0',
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
    },
    days: days.map(d => ({
      date: d.date,
      month: d.month,
      day: d.day,
      dow: d.dowLabel,
      holiday: d.holidayName,
      expectedClimbers: d.expectedDryClimbers,
      level: d.level,
      label: d.label,
      note: d.note,
    })),
  };
}
