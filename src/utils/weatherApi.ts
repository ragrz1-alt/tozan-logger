import { evaluateDailyCameraVisibility, type ImageAnalysis } from '../hooks/useCameraAnalysis';

export interface StationDailyWeather {
  precipitation: number;
  maxHourlyPrecip?: number;
  tempMax: number;
  tempMin: number;
  windSpeedMax: number;
  windDirection: number;
  windDirectionText?: string;
  sunshineDuration?: number;
}

export interface WeatherData {
  date: string;
  tempMax: number;
  tempMin: number;
  precipitation: number;
  maxHourlyPrecip?: number;
  weatherCode: number;
  windSpeedMax: number;
  windDirection: number;
  sunshineDuration?: number; // hours (沓形アメダス実測)
  isHeavyRain?: boolean; // 大雨フラグ (日降水20mm以上 または 最大1時間降水10mm以上)
  source?: string; // 'jma_amedas'
  kutsugata?: StationDailyWeather;
  motodomari?: StationDailyWeather;
}

// 気象庁アメダス観測点（利尻島）
const PREC_NO = '11';
const BLOCK_KUTSUGATA = '0002';
const BLOCK_MOTODOMARI = '1512';
const KUTSUGATA_LAT = 45.1870;
const KUTSUGATA_LON = 141.1410;
const MOTODOMARI_LAT = 45.2442;
const MOTODOMARI_LON = 141.2339;

const DIR_TO_DEG: Record<string, number> = {
  '北': 0,
  '北北東': 22.5,
  '北東': 45,
  '東北東': 67.5,
  '東': 90,
  '東南東': 112.5,
  '南東': 135,
  '南南東': 157.5,
  '南': 180,
  '南南西': 202.5,
  '南西': 225,
  '西南西': 247.5,
  '西': 270,
  '西北西': 292.5,
  '北西': 315,
  '北北西': 337.5,
};

function parseJmaNumber(raw: string | undefined, isPrecip = false): number | null {
  if (!raw) return isPrecip ? 0 : null;
  const s = raw.replace(/\s+/g, '');
  if (s === '--') return isPrecip ? 0 : null;
  if (s.includes('///') || s.includes('×') || s === '') return null;
  const m = s.match(/-?\d+(\.\d+)?/);
  if (!m) return isPrecip ? 0 : null;
  return parseFloat(m[0]);
}

function parseJmaWindDir(raw: string | undefined): { text: string; deg: number } {
  if (!raw) return { text: '不明', deg: 0 };
  const clean = raw.replace(/[)\]\s#]/g, '').trim();
  if (clean in DIR_TO_DEG) {
    return { text: clean, deg: DIR_TO_DEG[clean] };
  }
  return { text: clean || '不明', deg: 0 };
}

function deriveWeatherCodeFromAmedas(
  precip: number,
  maxHourlyPrecip: number,
  sunshine?: number
): number {
  const p = precip || 0;
  const p1h = maxHourlyPrecip || 0;
  if (p >= 20.0 || p1h >= 10.0) return 65;
  if (p >= 3.0) {
    if (sunshine !== undefined && sunshine >= 5.0 && p < 6.0) return 2;
    return 61;
  }
  if (p >= 1.0 && (sunshine === undefined || sunshine < 4.0)) return 61;
  if (sunshine !== undefined) {
    if (sunshine >= 8.0) return 0;
    if (sunshine >= 4.0) return 1;
    if (p >= 0.5) return 51;
    return 3;
  }
  return p >= 1.0 ? 61 : 3;
}

const BOSAI_KUTSUGATA = '11151';
const BOSAI_MOTODOMARI = '11091';
const HOURLY_WEATHER_CACHE_KEY = 'tozan_weather_hourly_amedas_v4';

// Convert wind direction degrees (0-360) to 16 compass points
export const getWindDirection = (degree: number) => {
  const directions = ['北', '北北東', '北東', '東北東', '東', '東南東', '南東', '南南東', '南', '南南西', '南西', '西南西', '西', '西北西', '北西', '北北西'];
  const val = Math.floor((degree / 22.5) + 0.5);
  return directions[(val % 16)];
};

export const getWindDirectionText = (deg?: number): string => {
  if (deg === undefined || deg === null || isNaN(deg)) return '-';
  const directions = ['北', '北北東', '北東', '東北東', '東', '東南東', '南東', '南南東', '南', '南南西', '南西', '西南西', '西', '西北西', '北西', '北北西'];
  const index = Math.round((deg % 360) / 22.5) % 16;
  return directions[index];
};

const getDatesInRange = (start: string, end: string): string[] => {
  const dates: string[] = [];
  const curr = new Date(start);
  const endDt = new Date(end);
  while (curr <= endDt) {
    dates.push(curr.toISOString().substring(0, 10));
    curr.setDate(curr.getDate() + 1);
  }
  return dates;
};

// サーバー側/ビルド時に同梱された静的JSON（weather-daily.json）を即時に読むインメモリキャッシュ
// ※ localStorageの5MB枠を圧迫しないよう、日別キャッシュはインメモリで保持する
let staticDailyWeatherCache: Record<string, WeatherData> | null = null;
let isLoadingStaticDailyCache = false;

const loadStaticDailyWeatherCache = async (): Promise<Record<string, WeatherData>> => {
  if (staticDailyWeatherCache) {
    return staticDailyWeatherCache;
  }
  if (isLoadingStaticDailyCache) {
    while (isLoadingStaticDailyCache) {
      await new Promise(r => setTimeout(r, 50));
    }
    return staticDailyWeatherCache || {};
  }
  isLoadingStaticDailyCache = true;
  try {
    const res = await fetch('/data/weather-daily.json');
    if (res.ok) {
      staticDailyWeatherCache = await res.json();
    } else {
      staticDailyWeatherCache = {};
    }
  } catch {
    staticDailyWeatherCache = {};
  } finally {
    isLoadingStaticDailyCache = false;
  }
  return staticDailyWeatherCache || {};
};

/**
 * 気象庁公式「過去の気象データ検索 (daily_a1.php)」から指定年月のアメダス実測データを直接取得する
 */
/**
 * 気象庁公式 防災アメダスJSON API (bosai/amedas) から指定日の日別実測集計を取得する
 * ※ weather-daily.json ビルド後に追加された新しい日付（直近10日以内）をブラウザ側でリアルタイム補完する
 */
async function fetchJmaBosaiDailyStationBrowser(
  bosaiCode: string,
  dateStr: string,
  hasSunshine: boolean
): Promise<StationDailyWeather | null> {
  try {
    const diffDays = (Date.now() - new Date(dateStr + 'T00:00:00+09:00').getTime()) / (1000 * 3600 * 24);
    if (diffDays < -1 || diffDays > 11) return null;

    const ymd = dateStr.replace(/-/g, '');
    const blocks = ['00', '03', '06', '09', '12', '15', '18', '21'];
    const urls = blocks.map(b => `https://www.jma.go.jp/bosai/amedas/data/point/${bosaiCode}/${ymd}_${b}.json`);
    const resList = await Promise.all(
      urls.map(u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null))
    );

    let precipSum = 0;
    let maxHourlyPrecip = 0;
    let tempMax = -Infinity;
    let tempMin = Infinity;
    let windSpeedMax = 0;
    let windDirAtMax = 0;
    let sunSum = 0;
    let count = 0;

    for (const j of resList) {
      if (!j) continue;
      for (const [k, v] of Object.entries<any>(j)) {
        const t = v.temp?.[0];
        if (t !== null && t !== undefined) {
          if (t > tempMax) tempMax = t;
          if (t < tempMin) tempMin = t;
          count++;
        }
        const w = v.wind?.[0];
        if (w !== null && w !== undefined && w > windSpeedMax) {
          windSpeedMax = w;
          const d16 = v.windDirection?.[0] || 0;
          windDirAtMax = (d16 * 22.5) % 360;
        }
        if (k.endsWith('0000')) {
          const p1h = v.precipitation1h?.[0] || 0;
          precipSum += p1h;
          if (p1h > maxHourlyPrecip) maxHourlyPrecip = p1h;
          if (hasSunshine && v.sun1h?.[0] !== null && v.sun1h?.[0] !== undefined) {
            sunSum += v.sun1h[0];
          }
        }
      }
    }
    if (count === 0) return null;
    return {
      precipitation: Math.round(precipSum * 10) / 10,
      maxHourlyPrecip: Math.round(maxHourlyPrecip * 10) / 10,
      tempMax: Math.round(tempMax * 10) / 10,
      tempMin: Math.round(tempMin * 10) / 10,
      windSpeedMax: Math.round(windSpeedMax * 10) / 10,
      windDirection: windDirAtMax,
      windDirectionText: getWindDirectionText(windDirAtMax),
      sunshineDuration: hasSunshine ? Math.round(sunSum * 10) / 10 : undefined,
    };
  } catch {
    return null;
  }
}

async function fetchJmaMonthlyStationBrowser(
  blockNo: string,
  year: number,
  month: number,
  hasSunshine: boolean
): Promise<Record<string, StationDailyWeather>> {
  const url = `https://www.data.jma.go.jp/stats/etrn/view/daily_a1.php?prec_no=${PREC_NO}&block_no=${blockNo}&year=${year}&month=${month}&day=&view=`;
  const map: Record<string, StationDailyWeather> = {};
  try {
    const res = await fetch(url);
    if (!res.ok) return map;
    const html = await res.text();
    const rows = html.split('<tr class=').slice(4);
    const mStr = String(month).padStart(2, '0');

    for (const r of rows) {
      const tds = r
        .split('<td')
        .slice(1)
        .map(s =>
          s
            .replace(/^[^>]*>/, '')
            .split('</td>')[0]
            .replace(/<[^>]+>/g, '')
            .replace(/&nbsp;/g, '')
            .trim()
        );
      if (tds.length < 16 || !/^\d+$/.test(tds[0])) continue;

      const dayNum = parseInt(tds[0], 10);
      if (dayNum < 1 || dayNum > 31) continue;
      const dateStr = `${year}-${mStr}-${String(dayNum).padStart(2, '0')}`;

      const precip = parseJmaNumber(tds[1], true);
      const maxHourlyPrecip = parseJmaNumber(tds[2], true);
      const tempAvg = parseJmaNumber(tds[4], false);
      const tempMax = parseJmaNumber(tds[5], false);
      const tempMin = parseJmaNumber(tds[6], false);
      const windSpeedMax = parseJmaNumber(tds[10], false);
      const windDirObj = parseJmaWindDir(tds[11]);
      const sunshine = hasSunshine ? parseJmaNumber(tds[15], false) : null;

      if (tempMax === null && tempMin === null && tempAvg === null && windSpeedMax === null) {
        continue;
      }

      map[dateStr] = {
        precipitation: precip ?? 0,
        maxHourlyPrecip: maxHourlyPrecip ?? 0,
        tempMax: tempMax ?? tempAvg ?? 0,
        tempMin: tempMin ?? tempAvg ?? 0,
        windSpeedMax: windSpeedMax ?? 0,
        windDirection: windDirObj.deg,
        windDirectionText: windDirObj.text,
        sunshineDuration: sunshine !== null ? sunshine : undefined,
      };
    }
  } catch {
    // ignore network error
  }
  return map;
}

/**
 * 気象庁アメダス「沓形 (0002)」と「本泊 (1512)」の実測データを掛け合わせた総合気象データを返します。
 */
export const fetchWeatherData = async (
  _lat: number,
  _lon: number,
  startDate: string,
  endDate: string
): Promise<Record<string, WeatherData>> => {
  const staticCache = await loadStaticDailyWeatherCache();
  const todayStr = new Date(Date.now() + 9 * 3600 * 1000).toISOString().substring(0, 10);
  const safeEnd = endDate > todayStr ? todayStr : endDate;
  const dates = getDatesInRange(startDate, safeEnd);

  // 未取得または source !== 'jma_amedas' の直近日付を JMA 防災アメダスJSON API (CORS対応) から優先補完
  const needBosaiDates = dates.filter(d => !staticCache[d] || staticCache[d].source !== 'jma_amedas');
  if (needBosaiDates.length > 0) {
    await Promise.all(
      needBosaiDates.map(async date => {
        const [k, mo] = await Promise.all([
          fetchJmaBosaiDailyStationBrowser(BOSAI_KUTSUGATA, date, true),
          fetchJmaBosaiDailyStationBrowser(BOSAI_MOTODOMARI, date, false),
        ]);
        if (k && mo) {
          const precip = Math.round(Math.max(k.precipitation, mo.precipitation) * 10) / 10;
          const maxHourlyPrecip = Math.round(Math.max(k.maxHourlyPrecip || 0, mo.maxHourlyPrecip || 0) * 10) / 10;
          const sunshine = k.sunshineDuration;
          const strongerWind = mo.windSpeedMax > k.windSpeedMax ? mo : k;
          staticCache[date] = {
            date,
            tempMax: Math.round(((k.tempMax + mo.tempMax) / 2) * 10) / 10,
            tempMin: Math.round(((k.tempMin + mo.tempMin) / 2) * 10) / 10,
            precipitation: precip,
            maxHourlyPrecip,
            weatherCode: deriveWeatherCodeFromAmedas(precip, maxHourlyPrecip, sunshine),
            windSpeedMax: Math.max(k.windSpeedMax, mo.windSpeedMax),
            windDirection: strongerWind.windDirection,
            sunshineDuration: sunshine,
            isHeavyRain: precip >= 20.0 || maxHourlyPrecip >= 10.0,
            source: 'jma_amedas',
            kutsugata: k,
            motodomari: mo,
          };
        }
      })
    );
  }

  // 未取得の日付がある月だけ JMA アメダスから差分取得してインメモリキャッシュを補完
  const missingDates = dates.filter(d => !staticCache[d]);
  if (missingDates.length > 0) {
    const ymSet = new Set(missingDates.map(d => d.substring(0, 7)));
    for (const ym of ymSet) {
      const [yStr, mStr] = ym.split('-');
      const y = parseInt(yStr, 10);
      const m = parseInt(mStr, 10);
      const [kMap, mMap] = await Promise.all([
        fetchJmaMonthlyStationBrowser(BLOCK_KUTSUGATA, y, m, true),
        fetchJmaMonthlyStationBrowser(BLOCK_MOTODOMARI, y, m, false),
      ]);
      const allD = new Set([...Object.keys(kMap), ...Object.keys(mMap)]);
      allD.forEach(date => {
        const k = kMap[date];
        const mo = mMap[date];
        if (k && mo) {
          const precip = Math.round(Math.max(k.precipitation, mo.precipitation) * 10) / 10;
          const maxHourlyPrecip = Math.round(
            Math.max(k.maxHourlyPrecip || 0, mo.maxHourlyPrecip || 0) * 10
          ) / 10;
          const sunshine = k.sunshineDuration;
          const strongerWind = mo.windSpeedMax > k.windSpeedMax ? mo : k;
          staticCache[date] = {
            date,
            tempMax: Math.round(((k.tempMax + mo.tempMax) / 2) * 10) / 10,
            tempMin: Math.round(((k.tempMin + mo.tempMin) / 2) * 10) / 10,
            precipitation: precip,
            maxHourlyPrecip,
            weatherCode: deriveWeatherCodeFromAmedas(precip, maxHourlyPrecip, sunshine),
            windSpeedMax: Math.max(k.windSpeedMax, mo.windSpeedMax),
            windDirection: strongerWind.windDirection,
            sunshineDuration: sunshine,
            isHeavyRain: precip >= 20.0 || maxHourlyPrecip >= 10.0,
            source: 'jma_amedas',
            kutsugata: k,
            motodomari: mo,
          };
        } else if (k || mo) {
          const single = (k || mo)!;
          const precip = single.precipitation || 0;
          const maxHourlyPrecip = single.maxHourlyPrecip || 0;
          const sunshine = k ? k.sunshineDuration : undefined;
          staticCache[date] = {
            date,
            tempMax: single.tempMax,
            tempMin: single.tempMin,
            precipitation: precip,
            maxHourlyPrecip,
            weatherCode: deriveWeatherCodeFromAmedas(precip, maxHourlyPrecip, sunshine),
            windSpeedMax: single.windSpeedMax,
            windDirection: single.windDirection,
            sunshineDuration: sunshine,
            isHeavyRain: precip >= 20.0 || maxHourlyPrecip >= 10.0,
            source: 'jma_amedas',
            kutsugata: k || undefined,
            motodomari: mo || undefined,
          };
        }
      });
    }
  }

  const finalResult: Record<string, WeatherData> = {};
  getDatesInRange(startDate, endDate).forEach(d => {
    if (staticCache[d]) {
      finalResult[d] = staticCache[d];
    }
  });
  return finalResult;
};

/**
 * 【気象庁アメダス実測 × 3方向ライブカメラAI ハイブリッド・クロス天候分類】
 * 1. カメラ未解析の日・過去年:
 *    - 大雨 (HeavyRain): 日降水 20.0mm以上 または 最大1時間降水10mm以上(code=65)
 *    - 雨 (Rainy): 日降水 3.0mm以上 (※ただし日照5.0時間以上かつ6mm未満の「日中快晴・夜間通り雨」はSunnyに救済)、
 *                  または 日降水 1.0〜2.5mm かつ 日照 4.0時間未満
 *    - 晴れ (Sunny): 沓形アメダス実測日照時間が 4.0時間以上
 *    - 曇り (Cloudy): 日降水 3.0mm未満 かつ 実測日照時間が 4.0時間未満
 * 2. カメラAI解析データ (camData) がある日:
 *    - 【カメラ救済】: 沓形市街地だけ海霧・雲で日照が 4.0h未満 でも、3方向カメラで山頂快晴(clear) または
 *                      日差し比率(sunnyRatio) 45%以上 または 平均雲量 5.0以下 なら「Sunny」へ救済
 *    - 【カメラ抑制】: 沓形海岸だけ 4.0〜6.5h の日照が出ても、3方向カメラすべてで終日山頂不可視(clearCount=0) かつ
 *                      平均雲量 8.5以上 かつ 日差し比率 20%未満 なら「Cloudy」へ抑制
 */
export const getWeatherCategory = (
  code: number,
  precipitation?: number,
  sunshineHours?: number,
  _dateStr?: string,
  camData?: ImageAnalysis[]
): 'Sunny' | 'Cloudy' | 'Rainy' | 'HeavyRain' => {
  const precip = precipitation || 0;

  // Step 1: 大雨・豪雨判定 (20mm以上 または 最大1時間10mm以上)
  if (precip >= 20.0 || code === 65) {
    return 'HeavyRain';
  }

  const camEval = camData && camData.length > 0 ? evaluateDailyCameraVisibility(camData) : null;
  const hasCam = camEval !== null && camEval.validCount > 0;
  // 高曇り（全天曇天・日差しゼロ）の山頂視認日は「晴れ救済」から除外し、雲量<=6.5または日差し比率>=35%の快晴系のみを晴れ扱いとする
  const isTrulySunnySummit =
    hasCam &&
    camEval.mountainCategory === 'clear' &&
    ((camEval.avgCloudCover !== null && camEval.avgCloudCover <= 6.5) || camEval.sunnyRatio >= 0.35);

  // Step 2: 雨判定 ＆ 夜間通り雨の救済
  if (precip >= 3.0) {
    // 3.0〜5.5mm程度の雨でも、日中に実測日照が5.0時間以上（またはカメラの半数以上が晴天）なら「夜間通り雨・日中晴れ」
    const isDaytimeSunny =
      (sunshineHours !== undefined && sunshineHours !== null && sunshineHours >= 5.0) ||
      (hasCam && camEval.sunnyRatio >= 0.5 && isTrulySunnySummit);
    if (precip < 6.0 && isDaytimeSunny) {
      return 'Sunny';
    }
    return 'Rainy';
  }

  if (precip >= 1.0) {
    // 1.0〜2.5mmの小雨: 日照が4.0時間未満 かつ カメラでも晴れていない場合は雨天
    const hasGoodSun = sunshineHours !== undefined && sunshineHours !== null && sunshineHours >= 4.0;
    const isCamSunny =
      hasCam &&
      (isTrulySunnySummit ||
        camEval.sunnyRatio >= 0.45 ||
        (camEval.avgCloudCover !== null && camEval.avgCloudCover <= 5.0));
    if (!hasGoodSun && !isCamSunny) {
      return 'Rainy';
    }
  }

  // Step 3: 3方向カメラ × アメダス日照のクロス判定（カメラデータがある場合）
  if (hasCam) {
    // パターンA【救済】: 沓形市街地の日照が短くても、鴛泊・仙法志を含む3方向カメラで好天・山頂快晴が確認された日
    if (
      isTrulySunnySummit ||
      camEval.sunnyRatio >= 0.45 ||
      (camEval.avgCloudCover !== null && camEval.avgCloudCover <= 5.0)
    ) {
      return 'Sunny';
    }

    // パターンB【抑制】: 沓形海岸だけ少し日照(4.0〜6.5h)が出たが、3方向カメラ全て終日濃霧・全天曇天だった日
    if (
      sunshineHours !== undefined &&
      sunshineHours !== null &&
      sunshineHours < 6.5 &&
      camEval.clearCount === 0 &&
      camEval.sunnyRatio < 0.2 &&
      camEval.avgCloudCover !== null &&
      camEval.avgCloudCover >= 8.5
    ) {
      return 'Cloudy';
    }
  }

  // Step 4: アメダス実測日照時間による標準判定
  if (sunshineHours !== undefined && sunshineHours !== null) {
    if (sunshineHours >= 4.0) {
      return 'Sunny';
    }
    return 'Cloudy';
  }

  // 日照時間データ自体が存在しない場合のフォールバック
  if (code === 0 || code === 1 || code === 2) return 'Sunny';
  if (code >= 60) return 'Rainy';
  return 'Cloudy';
};

/**
 * 実測アメダス値とカメラ解析結果から日本語天気ラベルと絵文字を返す
 */
export const getWeatherDescription = (
  code: number,
  precipitation?: number,
  sunshineHours?: number,
  dateStr?: string,
  camData?: ImageAnalysis[]
): { text: string; emoji: string } => {
  const precip = precipitation || 0;
  const cat = getWeatherCategory(code, precip, sunshineHours, dateStr, camData);

  if (cat === 'HeavyRain') {
    return { text: '大雨・荒天', emoji: '🚨' };
  }
  if (cat === 'Rainy') {
    if (precip < 3.0) {
      return { text: '小雨・曇り一時雨', emoji: '🌧️' };
    }
    return { text: '雨', emoji: '☔' };
  }
  if (cat === 'Sunny') {
    if (precip >= 1.0) {
      return { text: '晴れ (一時通り雨)', emoji: '🌤️' };
    }
    if (sunshineHours !== undefined && sunshineHours !== null && sunshineHours >= 8.0) {
      return { text: '快晴', emoji: '☀️' };
    }
    if (sunshineHours !== undefined && sunshineHours !== null && sunshineHours < 4.0) {
      return { text: '晴れ (沓形霧・山岳好天)', emoji: '🌤️' };
    }
    return { text: '晴れ時々曇り', emoji: '⛅' };
  }

  // Cloudy
  if (precip >= 0.5) {
    return { text: '曇り (一時微雨)', emoji: '☁️' };
  }
  return { text: '曇り', emoji: '☁️' };
};

export const getWeatherCategoryColor = (category: string) => {
  if (category === 'HeavyRain') return '#ef4444'; // Red (大雨・荒天アラート)
  if (category === 'Sunny') return '#fbbf24'; // Orange/Yellow (晴れ)
  if (category === 'Cloudy') return '#94a3b8'; // Gray (曇り)
  if (category === 'Rainy') return '#3b82f6'; // Blue (雨)
  return '#10b981';
};

export interface HourlyWeatherData {
  hour: string; // "00:00" to "23:00"
  temp: number;
  precipitation: number;
  sunshine?: number; // 0.0 to 1.0 h (沓形アメダス1時間日照)
  weatherCode: number;
  weatherText: string;
  weatherEmoji: string;
  windSpeed: number;
  windDirection?: number;
  windDirectionText?: string;
  kutsugata?: {
    temp: number;
    precipitation: number;
    windSpeed: number;
    windDirection?: number;
    windDirectionText: string;
    sunshine?: number;
  };
  motodomari?: {
    temp: number;
    precipitation: number;
    windSpeed: number;
    windDirection?: number;
    windDirectionText: string;
  };
}

/**
 * 気象庁公式「1時間ごとの値 (hourly_a1.php)」から指定日のアメダス時間別実測データを取得する（第1優先）
 */
/**
 * 気象庁公式 防災アメダスJSON API (bosai/amedas) から指定日の1時間実測値を取得する
 * ※ CORS許可(Access-Control-Allow-Origin: *)されており、直近約10日間の100%純粋なアメダス1時間実測値を取得可能
 */
async function fetchJmaBosaiHourlyStation(
  bosaiCode: string,
  dateStr: string,
  hasSunshine: boolean
): Promise<
  Record<
    string,
    {
      temp: number;
      precipitation: number;
      windSpeed: number;
      windDirection: number;
      windDirectionText: string;
      sunshine?: number;
    }
  >
> {
  const result: Record<string, any> = {};
  try {
    const diffDays = (Date.now() - new Date(dateStr + 'T00:00:00+09:00').getTime()) / (1000 * 3600 * 24);
    if (diffDays < -1 || diffDays > 11) return result;

    const ymd = dateStr.replace(/-/g, '');
    const blocks = ['00', '03', '06', '09', '12', '15', '18', '21'];
    const urls = blocks.map(b => `https://www.jma.go.jp/bosai/amedas/data/point/${bosaiCode}/${ymd}_${b}.json`);
    const responses = await Promise.all(
      urls.map(u =>
        fetch(u)
          .then(r => (r.ok ? r.json() : null))
          .catch(() => null)
      )
    );

    for (const json of responses) {
      if (!json) continue;
      for (const [timeKey, val] of Object.entries<any>(json)) {
        if (!timeKey.endsWith('0000')) continue;
        const hh = timeKey.slice(8, 10) + ':00';
        const temp = val.temp?.[0];
        const precip = val.precipitation1h?.[0];
        const wind = val.wind?.[0];
        const windDir16 = val.windDirection?.[0];
        const sun1h = hasSunshine ? val.sun1h?.[0] : undefined;

        if (temp === null && wind === null) continue;
        const deg = windDir16 ? (windDir16 * 22.5) % 360 : 0;

        result[hh] = {
          temp: temp ?? 0,
          precipitation: precip ?? 0,
          windSpeed: wind ?? 0,
          windDirection: deg,
          windDirectionText: windDir16 ? getWindDirectionText(deg) : '静穏',
          sunshine: sun1h !== null && sun1h !== undefined ? sun1h : undefined,
        };
      }
    }
  } catch {
    // ignore
  }
  return result;
}

async function fetchJmaHourlyStation(
  blockNo: string,
  dateStr: string,
  hasSunshine: boolean
): Promise<
  Record<
    string,
    {
      temp: number;
      precipitation: number;
      windSpeed: number;
      windDirection: number;
      windDirectionText: string;
      sunshine?: number;
    }
  >
> {
  const [yStr, mStr, dStr] = dateStr.split('-');
  const year = parseInt(yStr, 10);
  const month = parseInt(mStr, 10);
  const day = parseInt(dStr, 10);
  const url = `https://www.data.jma.go.jp/stats/etrn/view/hourly_a1.php?prec_no=${PREC_NO}&block_no=${blockNo}&year=${year}&month=${month}&day=${day}&view=`;
  const result: Record<string, any> = {};

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return result;
    const html = await res.text();
    const rows = html.split('<tr class=').slice(3);

    for (const r of rows) {
      const tds = r
        .split('<td')
        .slice(1)
        .map(s =>
          s
            .replace(/^[^>]*>/, '')
            .split('</td>')[0]
            .replace(/<[^>]+>/g, '')
            .replace(/&nbsp;/g, '')
            .trim()
        );
      if (tds.length < 9 || !/^\d+$/.test(tds[0])) continue;

      const hrNum = parseInt(tds[0], 10); // 1 to 24
      if (hrNum < 1 || hrNum > 24) continue;
      const hourIndex = hrNum === 24 ? 0 : hrNum;
      const hourKey = `${String(hourIndex).padStart(2, '0')}:00`;

      const precip = parseJmaNumber(tds[1], true);
      const temp = parseJmaNumber(tds[2], false);
      const windSpeed = parseJmaNumber(tds[6], false);
      const windDirObj = parseJmaWindDir(tds[7]);
      const sunshine = hasSunshine ? parseJmaNumber(tds[8], false) : null;

      if (temp === null && windSpeed === null) continue;

      result[hourKey] = {
        temp: temp ?? 0,
        precipitation: precip ?? 0,
        windSpeed: windSpeed ?? 0,
        windDirection: windDirObj.deg,
        windDirectionText: windDirObj.text,
        sunshine: sunshine !== null ? sunshine : undefined,
      };
    }
  } catch {
    // JMAサーバーメンテナンスや404/タイムアウト時はフォールバックへ移行
  }
  return result;
}

function getHourlyDescriptionFromAmedas(
  precip: number,
  sunshine?: number,
  hourIndex?: number
): { code: number; text: string; emoji: string } {
  if (precip >= 10.0) return { code: 65, text: '強い雨', emoji: '🚨' };
  if (precip >= 1.0) return { code: 61, text: '雨', emoji: '☔' };
  if (precip >= 0.5) return { code: 51, text: '小雨', emoji: '🌧️' };

  const isNight = hourIndex !== undefined && (hourIndex < 5 || hourIndex >= 19);
  if (sunshine !== undefined && sunshine !== null) {
    if (sunshine >= 0.7) return { code: 0, text: '快晴', emoji: '☀️' };
    if (sunshine >= 0.3) return { code: 1, text: '晴れ', emoji: '⛅' };
    if (isNight) return { code: 2, text: '夜間(無降水)', emoji: '🌙' };
    return { code: 3, text: '曇り', emoji: '☁️' };
  }

  return isNight
    ? { code: 2, text: '夜間(無降水)', emoji: '🌙' }
    : { code: 3, text: '曇り', emoji: '☁️' };
}

/**
 * 利尻島アメダス地点（沓形・本泊）から1地点の時間別気象データを取得（JMAサーバー停止時の第2優先）
 */
interface StationHourlyRaw {
  temp: number;
  precipitation: number;
  windSpeed: number;
  windDirection: number;
  windDirectionText: string;
  weatherCode: number;
  sunshine?: number;
}

const fetchSingleLocationHourlyWeather = async (
  lat: number,
  lon: number,
  dateStr: string
): Promise<Record<string, StationHourlyRaw>> => {
  try {
    const todayStr = new Date().toISOString().substring(0, 10);
    const isPast = dateStr < todayStr;

    const archiveJma = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}&start_date=${dateStr}&end_date=${dateStr}&hourly=temperature_2m,precipitation,weather_code,wind_speed_10m,wind_direction_10m,sunshine_duration&models=jma_msm&timezone=Asia%2FTokyo&wind_speed_unit=ms`;
    const archiveFallback = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}&start_date=${dateStr}&end_date=${dateStr}&hourly=temperature_2m,precipitation,weather_code,wind_speed_10m,wind_direction_10m,sunshine_duration&timezone=Asia%2FTokyo&wind_speed_unit=ms`;
    const forecastJma = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&start_date=${dateStr}&end_date=${dateStr}&hourly=temperature_2m,precipitation,weather_code,wind_speed_10m,wind_direction_10m,sunshine_duration&models=jma_msm&timezone=Asia%2FTokyo&wind_speed_unit=ms`;
    const forecastFallback = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&start_date=${dateStr}&end_date=${dateStr}&hourly=temperature_2m,precipitation,weather_code,wind_speed_10m,wind_direction_10m,sunshine_duration&timezone=Asia%2FTokyo&wind_speed_unit=ms`;

    const urlsToTry = isPast
      ? [archiveJma, archiveFallback, forecastJma, forecastFallback]
      : [forecastJma, forecastFallback, archiveJma, archiveFallback];

    let data: any = null;
    for (const url of urlsToTry) {
      try {
        const response = await fetch(url);
        if (response.ok) {
          const json = await response.json();
          if (
            json.hourly &&
            Array.isArray(json.hourly.temperature_2m) &&
            json.hourly.temperature_2m.some((v: any) => v !== null && v !== undefined)
          ) {
            data = json;
            break;
          }
        }
      } catch {
        // 次のURLへフォールバック
      }
    }

    if (!data || !data.hourly || !data.hourly.time) {
      return {};
    }

    const result: Record<string, StationHourlyRaw> = {};
    for (let i = 0; i < data.hourly.time.length; i++) {
      const timeStr = data.hourly.time[i]; // e.g. "2026-06-25T06:00"
      const hourPart = timeStr.split('T')[1] || `${String(i).padStart(2, '0')}:00`;
      const code = data.hourly.weather_code?.[i] ?? 3;
      const rawPrecip = data.hourly.precipitation?.[i] ?? 0;
      const precip = rawPrecip < 0.2 ? 0 : Math.round(rawPrecip * 10) / 10;
      const windSpeed = Math.round((data.hourly.wind_speed_10m?.[i] ?? 0) * 10) / 10;
      const windDeg = data.hourly.wind_direction_10m?.[i];
      const sunSec = data.hourly.sunshine_duration?.[i];
      const sunshine = sunSec !== undefined && sunSec !== null
        ? Math.round((sunSec / 3600) * 10) / 10
        : undefined;

      result[hourPart] = {
        temp: Math.round((data.hourly.temperature_2m?.[i] ?? 0) * 10) / 10,
        precipitation: precip,
        weatherCode: code,
        windSpeed,
        windDirection: windDeg ?? 0,
        windDirectionText: getWindDirectionText(windDeg),
        sunshine,
      };
    }
    return result;
  } catch (error) {
    console.error('Error fetching hourly weather station:', error);
    return {};
  }
};

function getHourlyDescription(
  code: number,
  precip: number,
  hourIndex: number
): { code: number; text: string; emoji: string } {
  if (precip >= 10.0) return { code: 65, text: '強い雨', emoji: '🚨' };
  if (precip >= 1.0) return { code: 61, text: '雨', emoji: '☔' };
  if (precip >= 0.5) return { code: 51, text: '小雨', emoji: '🌧️' };

  const isNight = hourIndex < 5 || hourIndex >= 19;
  if (code === 0) {
    return { code: 0, text: isNight ? '快晴(夜)' : '快晴', emoji: isNight ? '🌙' : '☀️' };
  }
  if (code === 1 || code === 2) {
    return { code: 1, text: isNight ? '晴れ(夜)' : '晴れ', emoji: isNight ? '🌙' : '⛅' };
  }
  if (isNight && precip === 0) {
    return { code: 2, text: '夜間(無降水)', emoji: '🌙' };
  }
  if (code >= 51 && code <= 67) {
    return { code: 61, text: '雨', emoji: '☔' };
  }
  return { code: 3, text: '曇り', emoji: '☁️' };
}

/**
 * Open-Meteoの1時間推計データを、気象庁アメダス日別実測データ（weather-daily.json）に完全整合するよう補正する
 * これにより、モーダル上部の日別実測サマリー（最高気温・総降水量・最大風速・実測日照時間）と24時間テーブルの矛盾をゼロにする
 */
function calibrateHourlyWithDailyAmedas(
  hoursMap: Record<string, HourlyWeatherData>,
  dailyActual?: WeatherData
): Record<string, HourlyWeatherData> {
  if (!dailyActual) return hoursMap;

  const hourKeys: string[] = [];
  for (let i = 0; i < 24; i++) {
    const k = `${String(i).padStart(2, '0')}:00`;
    if (hoursMap[k]) hourKeys.push(k);
  }
  if (hourKeys.length === 0) return hoursMap;

  // 1. 気温の線形キャリブレーション（日最高・日最低をアメダス実測値に一致させる）
  const temps = hourKeys.map(k => hoursMap[k].temp);
  const rawMinT = Math.min(...temps);
  const rawMaxT = Math.max(...temps);
  const targetMinT = dailyActual.tempMin;
  const targetMaxT = dailyActual.tempMax;

  // 2. 降水量のキャリブレーション（日降水量をアメダス実測値に一致させる）
  const rawPrecips = hourKeys.map(k => hoursMap[k].precipitation || 0);
  const rawPrecipSum = rawPrecips.reduce((a, b) => a + b, 0);
  const targetPrecipSum = dailyActual.precipitation || 0;
  const max1hCap = dailyActual.maxHourlyPrecip && dailyActual.maxHourlyPrecip > 0
    ? dailyActual.maxHourlyPrecip
    : targetPrecipSum;

  // 3. 風速のキャリブレーション（最大風速をアメダス実測最大風速に整合させる）
  const rawWinds = hourKeys.map(k => hoursMap[k].windSpeed || 0);
  const rawMaxWind = Math.max(...rawWinds);
  const targetMaxWind = dailyActual.windSpeedMax || 0;

  // 4. 日照時間に基づく日中（05:00〜18:00）の晴天時間枠の割り当て
  const daytimeKeys = hourKeys.filter(k => {
    const h = parseInt(k.split(':')[0], 10);
    return h >= 5 && h <= 18;
  });

  hourKeys.forEach(k => {
    const item = hoursMap[k];

    // 気温補正
    if (rawMaxT > rawMinT && targetMaxT >= targetMinT) {
      const ratio = (item.temp - rawMinT) / (rawMaxT - rawMinT);
      item.temp = Math.round((targetMinT + ratio * (targetMaxT - targetMinT)) * 10) / 10;
    } else if (targetMaxT >= targetMinT) {
      item.temp = Math.round(((targetMaxT + targetMinT) / 2) * 10) / 10;
    }

    // 降水量補正
    if (targetPrecipSum === 0) {
      item.precipitation = 0;
    } else if (rawPrecipSum > 0) {
      const scaled = item.precipitation * (targetPrecipSum / rawPrecipSum);
      const clamped = Math.min(scaled, max1hCap);
      item.precipitation = clamped < 0.2 ? 0 : Math.round(clamped * 10) / 10;
    }

    // 風速補正
    if (rawMaxWind > 0 && targetMaxWind > 0) {
      item.windSpeed = Math.round(item.windSpeed * (targetMaxWind / rawMaxWind) * 10) / 10;
    }
  });

  // もし実測で降水があるのに全時間帯が0mmになった場合、日照がない(sunshine<=0.1)曇天・夜間時間帯のうち最も雲が厚い時間帯に実測降水を割り当てる
  // ※ 日中快晴の時間帯（例: 2026-09-23 15:00 のような日照1.0hの晴天時）には絶対に雨を割り当てない
  const afterPrecipSum = hourKeys.reduce((acc, k) => acc + (hoursMap[k].precipitation || 0), 0);
  if (targetPrecipSum >= 0.5 && afterPrecipSum === 0) {
    const noSunHours = hourKeys.filter(k => (hoursMap[k].sunshine ?? 0) <= 0.1);
    const pool = noSunHours.length > 0 ? noSunHours : hourKeys;
    const sortedByCloud = [...pool].sort((a, b) => {
      const cb = hoursMap[b].weatherCode ?? 0;
      const ca = hoursMap[a].weatherCode ?? 0;
      if (cb !== ca) return cb - ca;
      const hb = parseInt(b, 10);
      const ha = parseInt(a, 10);
      const nightB = (hb >= 19 || hb < 5) ? 1 : 0;
      const nightA = (ha >= 19 || ha < 5) ? 1 : 0;
      return nightB - nightA;
    });
    if (sortedByCloud[0]) {
      hoursMap[sortedByCloud[0]].precipitation = Math.min(targetPrecipSum, max1hCap || targetPrecipSum);
    }
  }

  // 日照時間（sunshineDuration）との整合性補正
  const sunHours = dailyActual.sunshineDuration;
  const sunnyHourSet = new Set<string>();
  if (sunHours !== undefined && sunHours !== null) {
    const targetSunnyCount = Math.min(daytimeKeys.length, Math.round(sunHours));
    if (targetSunnyCount > 0) {
      // 降水がなく、元のweatherCodeが小さい（晴れに近い）日中時間を優先してtargetSunnyCount枠選ぶ
      const candidates = daytimeKeys
        .filter(k => (hoursMap[k].precipitation || 0) < 0.5)
        .sort((a, b) => {
          const ca = hoursMap[a].weatherCode ?? 3;
          const cb = hoursMap[b].weatherCode ?? 3;
          if (ca !== cb) return ca - cb;
          // 昼12時に近い方を優先
          const ha = Math.abs(parseInt(a, 10) - 12);
          const hb = Math.abs(parseInt(b, 10) - 12);
          return ha - hb;
        });
      candidates.slice(0, targetSunnyCount).forEach(k => sunnyHourSet.add(k));
    }
  }

  // 各時間帯の天気ラベル・絵文字を再算出
  hourKeys.forEach(k => {
    const item = hoursMap[k];
    const hourNum = parseInt(k.split(':')[0], 10);
    const shortHour = String(hourNum).padStart(2, '0');
    const isNight = hourNum < 5 || hourNum >= 19;

    let effectiveCode = item.weatherCode;
    if (item.precipitation >= 10.0) {
      effectiveCode = 65;
    } else if (item.precipitation >= 1.0) {
      effectiveCode = 61;
    } else if (item.precipitation >= 0.5) {
      effectiveCode = 51;
    } else if (!isNight && sunHours !== undefined && sunHours !== null) {
      if (sunnyHourSet.has(k)) {
        effectiveCode = sunHours >= 8.0 && item.weatherCode === 0 ? 0 : 1;
      } else {
        effectiveCode = 3; // 日照がなかった日中時間帯は曇り
      }
    } else if (isNight && item.precipitation === 0) {
      effectiveCode = 2; // 夜間無降水
    }

    const desc = getHourlyDescription(effectiveCode, item.precipitation, hourNum);
    item.weatherCode = desc.code;
    item.weatherText = desc.text;
    item.weatherEmoji = desc.emoji;

    hoursMap[k] = item;
    hoursMap[shortHour] = item;
  });

  return hoursMap;
}

// インメモリの時間別キャッシュ
const hourlyMemoryCache: Record<string, Record<string, HourlyWeatherData>> = {};

const getHourlyWeatherCache = (): Record<string, Record<string, HourlyWeatherData>> => {
  try {
    // 旧バージョンの肥大化キャッシュがあれば掃除
    localStorage.removeItem('tozan_weather_hourly_amedas_v1');
    localStorage.removeItem('tozan_weather_hourly_amedas_v2');
    localStorage.removeItem('tozan_weather_hourly_amedas_v3');
    const saved = localStorage.getItem(HOURLY_WEATHER_CACHE_KEY);
    return saved ? JSON.parse(saved) : {};
  } catch {
    return {};
  }
};

const saveHourlyWeatherCache = (cache: Record<string, Record<string, HourlyWeatherData>>) => {
  try {
    // localStorageの5MB上限を絶対に圧迫しないよう、直近参照した最大30日分のみ保持する
    const keys = Object.keys(cache);
    if (keys.length > 30) {
      const trimmed: Record<string, Record<string, HourlyWeatherData>> = {};
      keys.slice(-30).forEach(k => {
        trimmed[k] = cache[k];
      });
      localStorage.setItem(HOURLY_WEATHER_CACHE_KEY, JSON.stringify(trimmed));
    } else {
      localStorage.setItem(HOURLY_WEATHER_CACHE_KEY, JSON.stringify(cache));
    }
  } catch (err) {
    console.warn('Failed to save hourly weather cache:', err);
  }
};

/**
 * 利尻島「沓形 × 本泊」の時間帯別気象データを返します。
 * 1. 気象庁アメダス時間別実測テーブル (hourly_a1.php) を最優先で試行
 * 2. 気象庁サーバー停止・404時は Open-Meteo (JMA MSM) から24時間データを取得し、
 *    同梱済みの気象庁アメダス日別実測データ (weather-daily.json) で厳密にキャリブレーションして返却
 */
export const fetchHourlyWeatherData = async (
  _lat: number,
  _lon: number,
  dateStr: string
): Promise<Record<string, HourlyWeatherData>> => {
  if (hourlyMemoryCache[dateStr]) {
    return hourlyMemoryCache[dateStr];
  }

  const localCache = getHourlyWeatherCache();
  if (localCache[dateStr] && Object.keys(localCache[dateStr]).length >= 24) {
    hourlyMemoryCache[dateStr] = localCache[dateStr];
    return localCache[dateStr];
  }

  // Step 1A: 直近10日間は気象庁防災アメダスJSON API (CORS対応・100%アメダス1時間実測値) を最優先で取得
  let [jmaKutsugata, jmaMotodomari] = await Promise.all([
    fetchJmaBosaiHourlyStation(BOSAI_KUTSUGATA, dateStr, true),
    fetchJmaBosaiHourlyStation(BOSAI_MOTODOMARI, dateStr, false),
  ]);

  // Step 1B: 10日以前の日付は気象庁過去データ検索 (hourly_a1.php) を試行
  if (Object.keys(jmaKutsugata).length < 12 && Object.keys(jmaMotodomari).length < 12) {
    [jmaKutsugata, jmaMotodomari] = await Promise.all([
      fetchJmaHourlyStation(BLOCK_KUTSUGATA, dateStr, true),
      fetchJmaHourlyStation(BLOCK_MOTODOMARI, dateStr, false),
    ]);
  }

  const jmaHours = new Set([...Object.keys(jmaKutsugata), ...Object.keys(jmaMotodomari)]);
  const combined: Record<string, HourlyWeatherData> = {};

  if (jmaHours.size >= 12) {
    jmaHours.forEach(hour => {
      const k = jmaKutsugata[hour];
      const m = jmaMotodomari[hour];
      const hourNum = parseInt(hour.split(':')[0], 10);
      const hourPart = `${String(hourNum).padStart(2, '0')}:00`;
      const shortHour = String(hourNum).padStart(2, '0');

      let item: HourlyWeatherData;
      if (k && m) {
        const precip = Math.round(Math.max(k.precipitation, m.precipitation) * 10) / 10;
        const sunshine = k.sunshine;
        const desc = getHourlyDescriptionFromAmedas(precip, sunshine, hourNum);
        const strongerWind = m.windSpeed > k.windSpeed ? m : k;

        item = {
          hour: hourPart,
          temp: Math.round(((k.temp + m.temp) / 2) * 10) / 10,
          precipitation: precip,
          sunshine,
          weatherCode: desc.code,
          weatherText: desc.text,
          weatherEmoji: desc.emoji,
          windSpeed: Math.max(k.windSpeed, m.windSpeed),
          windDirection: strongerWind.windDirection,
          windDirectionText: strongerWind.windDirectionText,
          kutsugata: k,
          motodomari: m,
        };
      } else {
        const single = (k || m)!;
        const precip = single.precipitation || 0;
        const sunshine = k ? k.sunshine : undefined;
        const desc = getHourlyDescriptionFromAmedas(precip, sunshine, hourNum);

        item = {
          hour: hourPart,
          temp: single.temp,
          precipitation: precip,
          sunshine,
          weatherCode: desc.code,
          weatherText: desc.text,
          weatherEmoji: desc.emoji,
          windSpeed: single.windSpeed,
          windDirection: single.windDirection,
          windDirectionText: single.windDirectionText,
          kutsugata: k,
          motodomari: m,
        };
      }

      combined[hourPart] = item;
      combined[shortHour] = item;
    });

    hourlyMemoryCache[dateStr] = combined;
    localCache[dateStr] = combined;
    saveHourlyWeatherCache(localCache);
    return combined;
  }

  // Step 2: JMA時間別ページが404/メンテナンス等の場合、Open-Meteo (JMA MSM) + アメダス日別実測キャリブレーション
  const [omKutsugata, omMotodomari, staticDailyCache] = await Promise.all([
    fetchSingleLocationHourlyWeather(KUTSUGATA_LAT, KUTSUGATA_LON, dateStr),
    fetchSingleLocationHourlyWeather(MOTODOMARI_LAT, MOTODOMARI_LON, dateStr),
    loadStaticDailyWeatherCache(),
  ]);

  const allHours = new Set([...Object.keys(omKutsugata), ...Object.keys(omMotodomari)]);
  allHours.forEach(hour => {
    const k = omKutsugata[hour];
    const m = omMotodomari[hour];
    const hourNum = parseInt(hour.split(':')[0], 10);
    const hourPart = `${String(hourNum).padStart(2, '0')}:00`;
    const shortHour = String(hourNum).padStart(2, '0');

    let item: HourlyWeatherData;
    if (k && m) {
      const precip = Math.round(Math.max(k.precipitation, m.precipitation) * 10) / 10;
      const strongerWind = m.windSpeed > k.windSpeed ? m : k;
      const rawCode = precip >= 1.0 ? 61 : (k.weatherCode > m.weatherCode ? k.weatherCode : m.weatherCode);
      const desc = getHourlyDescription(rawCode, precip, hourNum);

      item = {
        hour: hourPart,
        temp: Math.round(((k.temp + m.temp) / 2) * 10) / 10,
        precipitation: precip,
        sunshine: k.sunshine,
        weatherCode: rawCode,
        weatherText: desc.text,
        weatherEmoji: desc.emoji,
        windSpeed: Math.round(Math.max(k.windSpeed, m.windSpeed) * 10) / 10,
        windDirection: strongerWind.windDirection,
        windDirectionText: strongerWind.windDirectionText,
        kutsugata: k,
        motodomari: m,
      };
    } else {
      const single = (k || m)!;
      const desc = getHourlyDescription(single.weatherCode, single.precipitation, hourNum);

      item = {
        hour: hourPart,
        temp: single.temp,
        precipitation: single.precipitation,
        sunshine: k ? k.sunshine : undefined,
        weatherCode: single.weatherCode,
        weatherText: desc.text,
        weatherEmoji: desc.emoji,
        windSpeed: single.windSpeed,
        windDirection: single.windDirection,
        windDirectionText: single.windDirectionText,
        kutsugata: k,
        motodomari: m,
      };
    }

    combined[hourPart] = item;
    combined[shortHour] = item;
  });

  // 気象庁アメダス日別実測データ (weather-daily.json) で24時間データを厳密補正
  const dailyActual = staticDailyCache[dateStr];
  calibrateHourlyWithDailyAmedas(combined, dailyActual);

  if (Object.keys(combined).length > 0) {
    hourlyMemoryCache[dateStr] = combined;
    localCache[dateStr] = combined;
    saveHourlyWeatherCache(localCache);
  }

  return combined;
};

export const clearWeatherCache = () => {
  try {
    localStorage.removeItem(HOURLY_WEATHER_CACHE_KEY);
  } catch {}
};

export interface CurrentWeather {
  temp: number;
  windSpeed: number;
  windDirection?: number | null;
  windDirectionText: string;
  weatherText: string;
  weatherEmoji: string;
  observedAt?: string;
  source?: 'amedas' | 'open_meteo';
  elevationM?: number;
}

const SUMMIT_LAT = 45.1786;
const SUMMIT_LON = 141.2419;

export interface WeatherTrendPoint {
  timestamp: string; // "YYYY-MM-DDTHH:mm" (JST)
  dateStr: string;   // "YYYY-MM-DD"
  hour: number;      // 0..23
  minute: number;    // 0..50
  label: string;     // "HH:mm"
  motodomariTemp?: number | null;
  motodomariWindSpeed?: number | null;
  motodomariWindDir?: number | null; // degrees 0..359, null when calm/missing
  motodomariWindDirText?: string;
  kutsugataTemp?: number | null;
  kutsugataWindSpeed?: number | null;
  kutsugataWindDir?: number | null;
  kutsugataWindDirText?: string;
  upper850Temp?: number | null;
  upper850WindSpeed?: number | null;
  upper850WindDir?: number | null;
  upper850WindDirText?: string;
}

export interface WeatherTrendSeries {
  mode: 'recent24h' | 'daily';
  points: WeatherTrendPoint[];
  intervalMinutes: 10 | 60;
  sourceLabel: string;
  upperSourceLabel?: string;
  latestObservedAt?: string;
  hasUpper850: boolean;
}

interface Jma10MinPoint {
  temp: number | null;
  windSpeed: number | null;
  windDirection: number | null;
  windDirectionText: string;
  precipitation1h: number | null;
  sun1h: number | null;
}

interface Upper850HourlyPoint {
  temp: number | null;
  windSpeed: number | null;
  windDirection: number | null;
  windDirectionText: string;
}

const formatJstParts = (date: Date) => {
  const jst = new Date(date.getTime() + 9 * 3600 * 1000);
  const y = jst.getUTCFullYear();
  const m = String(jst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(jst.getUTCDate()).padStart(2, '0');
  const hh = String(jst.getUTCHours()).padStart(2, '0');
  const mm = String(jst.getUTCMinutes()).padStart(2, '0');
  return {
    dateStr: `${y}-${m}-${d}`,
    ymd: `${y}${m}${d}`,
    hour: jst.getUTCHours(),
    minute: jst.getUTCMinutes(),
    hh,
    mm,
    timestamp: `${y}-${m}-${d}T${hh}:${mm}`,
  };
};

const parseJstTimestampToDate = (ts: string): Date => {
  // "YYYY-MM-DDTHH:mm" -> Date
  return new Date(`${ts}:00+09:00`);
};

const fetchJmaLatestTimeMs = async (): Promise<number> => {
  try {
    const res = await fetch('https://www.jma.go.jp/bosai/amedas/data/latest_time.txt');
    if (res.ok) {
      const txt = (await res.text()).trim();
      const parsed = Date.parse(txt);
      if (!Number.isNaN(parsed)) return parsed;
    }
  } catch {
    // fallback to local clock
  }
  const now = Date.now();
  return Math.floor(now / (10 * 60 * 1000)) * (10 * 60 * 1000);
};

async function fetchJmaBosaiBlocks(
  bosaiCode: string,
  ymdBlocks: Array<{ ymd: string; block: string }>
): Promise<Record<string, Jma10MinPoint>> {
  const result: Record<string, Jma10MinPoint> = {};
  const urls = ymdBlocks.map(
    ({ ymd, block }) => `https://www.jma.go.jp/bosai/amedas/data/point/${bosaiCode}/${ymd}_${block}.json`
  );
  const responses = await Promise.all(
    urls.map(u =>
      fetch(u)
        .then(r => (r.ok ? r.json() : null))
        .catch(() => null)
    )
  );

  for (const json of responses) {
    if (!json) continue;
    for (const [timeKey, val] of Object.entries<any>(json)) {
      if (timeKey.length < 12) continue;
      const y = timeKey.slice(0, 4);
      const m = timeKey.slice(4, 6);
      const d = timeKey.slice(6, 8);
      const hh = timeKey.slice(8, 10);
      const mm = timeKey.slice(10, 12);
      const ts = `${y}-${m}-${d}T${hh}:${mm}`;

      const temp = typeof val.temp?.[0] === 'number' ? Math.round(val.temp[0] * 10) / 10 : null;
      const windSpeed = typeof val.wind?.[0] === 'number' ? Math.round(val.wind[0] * 10) / 10 : null;
      const windDir16 = typeof val.windDirection?.[0] === 'number' ? val.windDirection[0] : null;
      const windDirection = windDir16 && windDir16 >= 1 && windDir16 <= 16 ? (windDir16 * 22.5) % 360 : null;
      const windDirectionText =
        windDirection !== null ? getWindDirectionText(windDirection) : windDir16 === 0 ? '静穏' : '-';
      const precipitation1h =
        typeof val.precipitation1h?.[0] === 'number' ? Math.round(val.precipitation1h[0] * 10) / 10 : null;
      const sun1h = typeof val.sun1h?.[0] === 'number' ? Math.round(val.sun1h[0] * 10) / 10 : null;

      if (temp === null && windSpeed === null) continue;
      result[ts] = {
        temp,
        windSpeed,
        windDirection,
        windDirectionText,
        precipitation1h,
        sun1h,
      };
    }
  }
  return result;
}

async function fetchUpper850HourlyRange(
  startDate: string,
  endDate: string
): Promise<{ map: Record<string, Upper850HourlyPoint>; modelLabel: string }> {
  const params = `latitude=${SUMMIT_LAT}&longitude=${SUMMIT_LON}&start_date=${startDate}&end_date=${endDate}&hourly=temperature_850hPa,wind_speed_850hPa,wind_direction_850hPa&timezone=Asia%2FTokyo&wind_speed_unit=ms`;
  const candidates = [
    { url: `https://api.open-meteo.com/v1/forecast?${params}&models=jma_msm`, label: '上空850hPa 約1,500m (JMA MSM)' },
    { url: `https://api.open-meteo.com/v1/forecast?${params}`, label: '上空850hPa 約1,500m (数値予報)' },
  ];

  for (const cand of candidates) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(cand.url, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) continue;
      const json = await res.json();
      const times: string[] | undefined = json?.hourly?.time;
      const temps: Array<number | null> | undefined = json?.hourly?.temperature_850hPa;
      const winds: Array<number | null> | undefined = json?.hourly?.wind_speed_850hPa;
      const dirs: Array<number | null> | undefined = json?.hourly?.wind_direction_850hPa;
      if (!Array.isArray(times) || !Array.isArray(temps)) continue;

      const hasAnyTemp = temps.some(v => typeof v === 'number');
      if (!hasAnyTemp) continue;

      const map: Record<string, Upper850HourlyPoint> = {};
      for (let i = 0; i < times.length; i++) {
        const ts = times[i]; // "YYYY-MM-DDTHH:00"
        const t = typeof temps[i] === 'number' ? Math.round((temps[i] as number) * 10) / 10 : null;
        const w = typeof winds?.[i] === 'number' ? Math.round((winds[i] as number) * 10) / 10 : null;
        const d = typeof dirs?.[i] === 'number' ? Math.round(((dirs[i] as number) % 360 + 360) % 360) : null;
        map[ts] = {
          temp: t,
          windSpeed: w,
          windDirection: d,
          windDirectionText: d !== null ? getWindDirectionText(d) : '-',
        };
      }
      return { map, modelLabel: cand.label };
    } catch {
      // try next candidate
    }
  }
  return { map: {}, modelLabel: '' };
}

const interpolateUpper850 = (
  upperMap: Record<string, Upper850HourlyPoint>,
  ts: string,
  minute: number
): Upper850HourlyPoint | null => {
  const hourTs = `${ts.slice(0, 13)}:00`;
  const cur = upperMap[hourTs];
  if (!cur) return null;
  if (minute === 0) return cur;

  const nextDate = new Date(parseJstTimestampToDate(hourTs).getTime() + 3600 * 1000);
  const nextTs = formatJstParts(nextDate).timestamp;
  const nxt = upperMap[nextTs];
  if (!nxt) return cur;

  const ratio = minute / 60;
  const temp =
    cur.temp !== null && nxt.temp !== null
      ? Math.round((cur.temp + (nxt.temp - cur.temp) * ratio) * 10) / 10
      : cur.temp;
  const windSpeed =
    cur.windSpeed !== null && nxt.windSpeed !== null
      ? Math.round((cur.windSpeed + (nxt.windSpeed - cur.windSpeed) * ratio) * 10) / 10
      : cur.windSpeed;

  return {
    temp,
    windSpeed,
    windDirection: cur.windDirection,
    windDirectionText: cur.windDirectionText,
  };
};

// インメモリキャッシュ（直近24時間は5分保持、日別トレンドはセッション保持）
let recent24hCache: { fetchedAt: number; data: WeatherTrendSeries } | null = null;
const dailyTrendCache: Record<string, WeatherTrendSeries> = {};

/**
 * 直近24時間（10分刻み・気象庁防災アメダス本泊×沓形＋上空850hPa）の気象推移データを取得
 */
export const fetchRecent24hWeatherTrend = async (): Promise<WeatherTrendSeries | null> => {
  if (recent24hCache && Date.now() - recent24hCache.fetchedAt < 5 * 60 * 1000) {
    return recent24hCache.data;
  }

  try {
    const latestMs = await fetchJmaLatestTimeMs();
    const startMs = latestMs - 24 * 3600 * 1000;

    // 対象範囲の3時間ブロック一覧を生成
    const blockSet = new Map<string, { ymd: string; block: string }>();
    for (let ms = startMs; ms <= latestMs; ms += 60 * 60 * 1000) {
      const p = formatJstParts(new Date(ms));
      const b = String(Math.floor(p.hour / 3) * 3).padStart(2, '0');
      blockSet.set(`${p.ymd}_${b}`, { ymd: p.ymd, block: b });
    }
    const latestParts = formatJstParts(new Date(latestMs));
    const startParts = formatJstParts(new Date(startMs));
    const latestBlock = String(Math.floor(latestParts.hour / 3) * 3).padStart(2, '0');
    blockSet.set(`${latestParts.ymd}_${latestBlock}`, { ymd: latestParts.ymd, block: latestBlock });
    const ymdBlocks = Array.from(blockSet.values());

    const [motoMap, kutsuMap, upperRes] = await Promise.all([
      fetchJmaBosaiBlocks(BOSAI_MOTODOMARI, ymdBlocks),
      fetchJmaBosaiBlocks(BOSAI_KUTSUGATA, ymdBlocks),
      fetchUpper850HourlyRange(startParts.dateStr, latestParts.dateStr),
    ]);

    const hasAmedas = Object.keys(motoMap).length > 0 || Object.keys(kutsuMap).length > 0;
    const hasUpper850 = Object.keys(upperRes.map).length > 0;

    if (hasAmedas) {
      // latest_time.txt より新しい10分観測値がすでにブロックJSONへ届いている場合はそちらまで伸ばす
      let effectiveEndMs = latestMs;
      for (const ts of [...Object.keys(motoMap), ...Object.keys(kutsuMap)]) {
        const ms = parseJstTimestampToDate(ts).getTime();
        if (!Number.isNaN(ms) && ms > effectiveEndMs && ms <= Date.now() + 5 * 60 * 1000) {
          effectiveEndMs = ms;
        }
      }
      const effectiveStartMs = effectiveEndMs - 24 * 3600 * 1000;

      const points: WeatherTrendPoint[] = [];
      let latestObservedAt: string | undefined;

      for (let ms = effectiveStartMs; ms <= effectiveEndMs; ms += 10 * 60 * 1000) {
        const p = formatJstParts(new Date(ms));
        const m = motoMap[p.timestamp];
        const k = kutsuMap[p.timestamp];
        const u = hasUpper850 ? interpolateUpper850(upperRes.map, p.timestamp, p.minute) : null;

        if (m || k) {
          latestObservedAt = `${p.hh}:${p.mm}`;
        }

        points.push({
          timestamp: p.timestamp,
          dateStr: p.dateStr,
          hour: p.hour,
          minute: p.minute,
          label: `${p.hh}:${p.mm}`,
          motodomariTemp: m?.temp ?? null,
          motodomariWindSpeed: m?.windSpeed ?? null,
          motodomariWindDir: m?.windDirection ?? null,
          motodomariWindDirText: m?.windDirectionText,
          kutsugataTemp: k?.temp ?? null,
          kutsugataWindSpeed: k?.windSpeed ?? null,
          kutsugataWindDir: k?.windDirection ?? null,
          kutsugataWindDirText: k?.windDirectionText,
          upper850Temp: u?.temp ?? null,
          upper850WindSpeed: u?.windSpeed ?? null,
          upper850WindDir: u?.windDirection ?? null,
          upper850WindDirText: u?.windDirectionText,
        });
      }

      const series: WeatherTrendSeries = {
        mode: 'recent24h',
        points,
        intervalMinutes: 10,
        sourceLabel: '気象庁アメダス実測 (10分値)',
        upperSourceLabel: hasUpper850 ? upperRes.modelLabel : undefined,
        latestObservedAt,
        hasUpper850,
      };
      recent24hCache = { fetchedAt: Date.now(), data: series };
      return series;
    }

    // フォールバック: アメダス取得不可時はOpen-Meteoで直近24時間の1時間値を構築
    const [omKutsuPrev, omKutsuCurr, omMotoPrev, omMotoCurr] = await Promise.all([
      fetchSingleLocationHourlyWeather(KUTSUGATA_LAT, KUTSUGATA_LON, startParts.dateStr),
      startParts.dateStr !== latestParts.dateStr
        ? fetchSingleLocationHourlyWeather(KUTSUGATA_LAT, KUTSUGATA_LON, latestParts.dateStr)
        : Promise.resolve<Record<string, StationHourlyRaw>>({}),
      fetchSingleLocationHourlyWeather(MOTODOMARI_LAT, MOTODOMARI_LON, startParts.dateStr),
      startParts.dateStr !== latestParts.dateStr
        ? fetchSingleLocationHourlyWeather(MOTODOMARI_LAT, MOTODOMARI_LON, latestParts.dateStr)
        : Promise.resolve<Record<string, StationHourlyRaw>>({}),
    ]);

    const points: WeatherTrendPoint[] = [];
    for (let ms = startMs; ms <= latestMs; ms += 60 * 60 * 1000) {
      const p = formatJstParts(new Date(ms));
      const hhKey = `${p.hh}:00`;
      const isStartDay = p.dateStr === startParts.dateStr;
      const m = isStartDay ? omMotoPrev[hhKey] : omMotoCurr[hhKey];
      const k = isStartDay ? omKutsuPrev[hhKey] : omKutsuCurr[hhKey];
      const u = hasUpper850 ? upperRes.map[`${p.dateStr}T${hhKey}`] : null;
      points.push({
        timestamp: `${p.dateStr}T${hhKey}`,
        dateStr: p.dateStr,
        hour: p.hour,
        minute: 0,
        label: hhKey,
        motodomariTemp: m?.temp ?? null,
        motodomariWindSpeed: m?.windSpeed ?? null,
        motodomariWindDir: m ? m.windDirection : null,
        motodomariWindDirText: m?.windDirectionText,
        kutsugataTemp: k?.temp ?? null,
        kutsugataWindSpeed: k?.windSpeed ?? null,
        kutsugataWindDir: k ? k.windDirection : null,
        kutsugataWindDirText: k?.windDirectionText,
        upper850Temp: u?.temp ?? null,
        upper850WindSpeed: u?.windSpeed ?? null,
        upper850WindDir: u?.windDirection ?? null,
        upper850WindDirText: u?.windDirectionText,
      });
    }

    const fallbackSeries: WeatherTrendSeries = {
      mode: 'recent24h',
      points,
      intervalMinutes: 60,
      sourceLabel: 'Open-Meteo JMA MSM (1時間値)',
      upperSourceLabel: hasUpper850 ? upperRes.modelLabel : undefined,
      latestObservedAt: `${latestParts.hh}:00`,
      hasUpper850,
    };
    recent24hCache = { fetchedAt: Date.now(), data: fallbackSeries };
    return fallbackSeries;
  } catch {
    return null;
  }
};

/**
 * 指定日（00:00〜23:50 / 00:00〜23:00）の気象推移データを取得（アーカイブ画面用）
 * - 直近10日以内は防災アメダス10分実測を最優先
 * - それ以前は既存の1時間別アメダス実測/キャリブレーション済みデータを使用
 * - 取得可能な日付では上空850hPa（約1,500m）を重ね合わせ
 */
export const fetchDailyWeatherTrend = async (dateStr: string): Promise<WeatherTrendSeries | null> => {
  const todayStr = formatJstParts(new Date()).dateStr;
  if (dateStr !== todayStr && dailyTrendCache[dateStr]) {
    return dailyTrendCache[dateStr];
  }

  try {
    const diffDays = (Date.now() - new Date(`${dateStr}T00:00:00+09:00`).getTime()) / (1000 * 3600 * 24);
    const upperPromise =
      diffDays >= -2 && diffDays <= 92
        ? fetchUpper850HourlyRange(dateStr, dateStr)
        : Promise.resolve<{ map: Record<string, Upper850HourlyPoint>; modelLabel: string }>({
            map: {},
            modelLabel: '',
          });

    // 直近10日以内は防災アメダス10分刻み実測を優先
    if (diffDays >= -1 && diffDays <= 10.5) {
      const ymd = dateStr.replace(/-/g, '');
      const ymdBlocks = ['00', '03', '06', '09', '12', '15', '18', '21'].map(block => ({ ymd, block }));
      const [motoMap, kutsuMap, upperRes] = await Promise.all([
        fetchJmaBosaiBlocks(BOSAI_MOTODOMARI, ymdBlocks),
        fetchJmaBosaiBlocks(BOSAI_KUTSUGATA, ymdBlocks),
        upperPromise,
      ]);

      const hasAmedas = Object.keys(motoMap).length > 0 || Object.keys(kutsuMap).length > 0;
      const hasUpper850 = Object.keys(upperRes.map).length > 0;

      if (hasAmedas) {
        const points: WeatherTrendPoint[] = [];
        let latestObservedAt: string | undefined;

        for (let h = 0; h < 24; h++) {
          for (let min = 0; min < 60; min += 10) {
            const hh = String(h).padStart(2, '0');
            const mm = String(min).padStart(2, '0');
            const ts = `${dateStr}T${hh}:${mm}`;
            const m = motoMap[ts];
            const k = kutsuMap[ts];
            const u = hasUpper850 ? interpolateUpper850(upperRes.map, ts, min) : null;
            if (m || k) latestObservedAt = `${hh}:${mm}`;

            points.push({
              timestamp: ts,
              dateStr,
              hour: h,
              minute: min,
              label: `${hh}:${mm}`,
              motodomariTemp: m?.temp ?? null,
              motodomariWindSpeed: m?.windSpeed ?? null,
              motodomariWindDir: m?.windDirection ?? null,
              motodomariWindDirText: m?.windDirectionText,
              kutsugataTemp: k?.temp ?? null,
              kutsugataWindSpeed: k?.windSpeed ?? null,
              kutsugataWindDir: k?.windDirection ?? null,
              kutsugataWindDirText: k?.windDirectionText,
              upper850Temp: u?.temp ?? null,
              upper850WindSpeed: u?.windSpeed ?? null,
              upper850WindDir: u?.windDirection ?? null,
              upper850WindDirText: u?.windDirectionText,
            });
          }
        }

        const series: WeatherTrendSeries = {
          mode: 'daily',
          points,
          intervalMinutes: 10,
          sourceLabel: '気象庁アメダス実測 (10分値)',
          upperSourceLabel: hasUpper850 ? upperRes.modelLabel : undefined,
          latestObservedAt,
          hasUpper850,
        };
        if (dateStr !== todayStr) dailyTrendCache[dateStr] = series;
        return series;
      }
    }

    // 10日より前または防災JSON取得不可時は既存の1時間別データを利用
    const [hourlyMap, upperRes] = await Promise.all([
      fetchHourlyWeatherData(0, 0, dateStr),
      upperPromise,
    ]);
    const hasUpper850 = Object.keys(upperRes.map).length > 0;

    const points: WeatherTrendPoint[] = [];
    for (let h = 0; h < 24; h++) {
      const hh = String(h).padStart(2, '0');
      const hhKey = `${hh}:00`;
      const ts = `${dateStr}T${hhKey}`;
      const item = hourlyMap[hhKey] || hourlyMap[hh];
      const m = item?.motodomari;
      const k = item?.kutsugata;
      const u = hasUpper850 ? upperRes.map[ts] : null;

      const resolveDir = (station?: { windDirection?: number; windDirectionText?: string }, fallbackDir?: number) => {
        if (!station) return null;
        if (typeof station.windDirection === 'number') return station.windDirection;
        if (station.windDirectionText && station.windDirectionText in DIR_TO_DEG) {
          return DIR_TO_DEG[station.windDirectionText];
        }
        return typeof fallbackDir === 'number' ? fallbackDir : null;
      };

      points.push({
        timestamp: ts,
        dateStr,
        hour: h,
        minute: 0,
        label: hhKey,
        motodomariTemp: m?.temp ?? item?.temp ?? null,
        motodomariWindSpeed: m?.windSpeed ?? item?.windSpeed ?? null,
        motodomariWindDir: m ? resolveDir(m, item?.windDirection) : item?.windDirection ?? null,
        motodomariWindDirText: m?.windDirectionText ?? item?.windDirectionText,
        kutsugataTemp: k?.temp ?? null,
        kutsugataWindSpeed: k?.windSpeed ?? null,
        kutsugataWindDir: k ? resolveDir(k, item?.windDirection) : null,
        kutsugataWindDirText: k?.windDirectionText,
        upper850Temp: u?.temp ?? null,
        upper850WindSpeed: u?.windSpeed ?? null,
        upper850WindDir: u?.windDirection ?? null,
        upper850WindDirText: u?.windDirectionText,
      });
    }

    const hasAnyPoint = points.some(p => p.motodomariTemp !== null || p.kutsugataTemp !== null);
    if (!hasAnyPoint) return null;

    const series: WeatherTrendSeries = {
      mode: 'daily',
      points,
      intervalMinutes: 60,
      sourceLabel: '気象庁アメダス (1時間値・日別実測整合)',
      upperSourceLabel: hasUpper850 ? upperRes.modelLabel : undefined,
      latestObservedAt: '23:00',
      hasUpper850,
    };
    if (dateStr !== todayStr) dailyTrendCache[dateStr] = series;
    return series;
  } catch {
    return null;
  }
};

export const fetchCurrentWeather = async (): Promise<{
  kutsugata: CurrentWeather | null;
  motodomari: CurrentWeather | null;
}> => {
  // 1. 気象庁防災アメダス最新10分実測を最優先で取得
  try {
    const latestMs = await fetchJmaLatestTimeMs();
    const p = formatJstParts(new Date(latestMs));
    const prevBlockDate = new Date(latestMs - 3 * 3600 * 1000);
    const pPrev = formatJstParts(prevBlockDate);
    const currBlock = String(Math.floor(p.hour / 3) * 3).padStart(2, '0');
    const prevBlock = String(Math.floor(pPrev.hour / 3) * 3).padStart(2, '0');
    const blocks =
      p.ymd === pPrev.ymd && currBlock === prevBlock
        ? [{ ymd: p.ymd, block: currBlock }]
        : [
            { ymd: pPrev.ymd, block: prevBlock },
            { ymd: p.ymd, block: currBlock },
          ];

    const [kutsuMap, motoMap] = await Promise.all([
      fetchJmaBosaiBlocks(BOSAI_KUTSUGATA, blocks),
      fetchJmaBosaiBlocks(BOSAI_MOTODOMARI, blocks),
    ]);

    const pickLatest = (
      map: Record<string, Jma10MinPoint>,
      elevationM: number,
      fallbackSun?: number | null
    ): CurrentWeather | null => {
      const keys = Object.keys(map).sort();
      for (let i = keys.length - 1; i >= 0; i--) {
        const ts = keys[i];
        const pt = map[ts];
        if (pt.temp === null && pt.windSpeed === null) continue;
        const hr = parseInt(ts.slice(11, 13), 10);
        const sun = pt.sun1h ?? fallbackSun ?? undefined;
        const desc = getHourlyDescriptionFromAmedas(pt.precipitation1h ?? 0, sun, hr);
        return {
          temp: pt.temp ?? 0,
          windSpeed: pt.windSpeed ?? 0,
          windDirection: pt.windDirection,
          windDirectionText: pt.windDirectionText,
          weatherText: desc.text,
          weatherEmoji: desc.emoji,
          observedAt: ts.slice(11, 16),
          source: 'amedas',
          elevationM,
        };
      }
      return null;
    };

    const latestKutsuKey = Object.keys(kutsuMap).sort().pop();
    const kutsuSun = latestKutsuKey ? kutsuMap[latestKutsuKey]?.sun1h : null;
    const amedasKutsu = pickLatest(kutsuMap, 14);
    const amedasMoto = pickLatest(motoMap, 30, kutsuSun);

    if (amedasKutsu || amedasMoto) {
      return { kutsugata: amedasKutsu, motodomari: amedasMoto };
    }
  } catch {
    // fallback to Open-Meteo below
  }

  // 2. フォールバック: Open-Meteo 現在値
  const fetchNow = async (lat: number, lon: number, elevationM: number): Promise<CurrentWeather | null> => {
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true&wind_speed_unit=ms&timezone=Asia%2FTokyo`;
      const response = await fetch(url);
      if (!response.ok) return null;
      const data = await response.json();
      if (!data.current_weather) return null;

      const cw = data.current_weather;
      const code = cw.weathercode;
      const windSpeed = Math.round(cw.windspeed * 10) / 10;
      const desc = getWeatherDescription(code, 0);

      return {
        temp: cw.temperature,
        windSpeed,
        windDirection: typeof cw.winddirection === 'number' ? cw.winddirection : null,
        windDirectionText: getWindDirectionText(cw.winddirection),
        weatherText: desc.text,
        weatherEmoji: desc.emoji,
        observedAt: typeof cw.time === 'string' ? cw.time.slice(11, 16) : undefined,
        source: 'open_meteo',
        elevationM,
      };
    } catch {
      return null;
    }
  };

  const [kutsugata, motodomari] = await Promise.all([
    fetchNow(KUTSUGATA_LAT, KUTSUGATA_LON, 14),
    fetchNow(MOTODOMARI_LAT, MOTODOMARI_LON, 30),
  ]);

  return { kutsugata, motodomari };
};
