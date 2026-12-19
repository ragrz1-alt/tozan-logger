/**
 * カメラAI解析の季節判定・対象時間帯・結果正規化の単一ソース（ブラウザUI・Nodeバッチ共通）
 * - AIの判定基準（空の雲量・1,721m山頂視認・視界上限高度）は通年統一。
 * - 季節差は日照時間に応じた解析対象時間帯 (getTargetHoursForDate) と、見本写真の無雪/冠雪切替のみに限定する。
 */

export const CURRENT_PROMPT_VERSION = 3;

/**
 * 冠雪期の見本画像を使う月（11〜5月）かどうかを返す
 */
export function isWinterReferenceDate(dateStr) {
  if (!dateStr) return false;
  const month = parseInt(String(dateStr).split('-')[1] || '7', 10);
  return month >= 11 || month <= 5;
}

/**
 * 対象日に応じた見本画像の相対パスを返す（winterReferenceImage 未設定地点は共通見本を使用）
 */
export function selectReferenceImagePath(loc, dateStr) {
  if (!loc) return null;
  if (isWinterReferenceDate(dateStr) && loc.winterReferenceImage) {
    return loc.winterReferenceImage;
  }
  return loc.referenceImage || null;
}

/**
 * 日付文字列 (YYYY-MM-DD) から季節区分を返す（後方互換・補助表示用）
 */
export function getSeasonModeForDate(dateStr) {
  if (!dateStr) return 'summer';
  const parts = String(dateStr).split('-');
  const month = parseInt(parts[1] || '7', 10);
  if ([11, 12, 1, 2, 3, 4].includes(month)) {
    return 'winter_bc';
  }
  return 'summer';
}

/**
 * 日照時間（北緯45°）に合わせたAI解析対象時間帯（2時間おき）を返す
 * - 2026-10-28以前の既存アーカイブ期間は 05〜17 時の7スロット記録
 * - 5〜8月: 03, 05, 07, 09, 11, 13, 15, 17, 19 (9回)
 * - 9〜10月・3〜4月: 05, 07, 09, 11, 13, 15, 17 (7回)
 * - 11〜2月: 07, 09, 11, 13, 15 (5回: 暗闇ノイズを除外)
 */
export function getTargetHoursForDate(dateStr) {
  if (!dateStr) return ['05', '07', '09', '11', '13', '15', '17'];
  if (dateStr < '2026-10-28') {
    return ['05', '07', '09', '11', '13', '15', '17'];
  }
  const month = parseInt(String(dateStr).split('-')[1] || '10', 10);
  if ([5, 6, 7, 8].includes(month)) {
    return ['03', '05', '07', '09', '11', '13', '15', '17', '19'];
  }
  if ([11, 12, 1, 2].includes(month)) {
    return ['07', '09', '11', '13', '15'];
  }
  return ['05', '07', '09', '11', '13', '15', '17'];
}

/**
 * AI解析結果1件の物理的整合性・派生フィールド（visibility / bc_field_status / mountain_weather）を決定論的に正規化・導出する
 */
export function normalizeImageAnalysis(raw) {
  const res = { ...raw };
  const isCamErrorFlag = res.is_camera_error === true;
  delete res.is_camera_error;

  if (res.visibility === 'missing' || res.status === 'missing') {
    res.status = 'missing';
    res.visibility = 'missing';
    res.is_sunny = false;
    res.summit_visible = false;
    res.cloud_cover = -1;
    res.visible_elevation_m = 0;
    res.bc_field_status = 'whiteout';
    return res;
  }

  if (isCamErrorFlag || res.visibility === 'camera_error' || res.status === 'camera_error') {
    res.is_sunny = false;
    res.summit_visible = false;
    res.cloud_cover = -1;
    res.visible_elevation_m = 0;
    res.bc_field_status = 'whiteout';
    res.status = 'camera_error';
    res.visibility = 'camera_error';
    return res;
  }

  if (typeof res.cloud_cover === 'number' && res.cloud_cover >= 0) {
    res.cloud_cover = Math.max(0, Math.min(10, Math.round(res.cloud_cover)));
  } else {
    res.cloud_cover = 5;
  }

  // 視界上限の4段階スナップ（数値のブレ防止）
  const snapElevation = elev => {
    if (typeof elev !== 'number' || Number.isNaN(elev)) return undefined;
    if (elev >= 1450) return 1700;
    if (elev >= 750) return 1000;
    if (elev >= 250) return 500;
    return 0;
  };
  if (typeof res.visible_elevation_m === 'number') {
    res.visible_elevation_m = snapElevation(res.visible_elevation_m);
  }

  // 1. 全天濃霧・全面曇天（full_overcast）は必ず山頂不可視・foggy・0mへ統一
  if (res.cloud_pattern === 'full_overcast') {
    res.summit_visible = false;
    res.visibility = 'foggy';
    res.visible_elevation_m = 0;
    res.bc_field_status = 'whiteout';
    res.is_sunny = false;
  }

  // 2. 山頂視認フラグと visibility / visible_elevation_m / bc_field_status / cloud_pattern / mountain_weather の決定論的導出
  if (res.summit_visible === true) {
    res.visibility = 'clear';
    res.visible_elevation_m = 1700;
    res.bc_field_status = 'alpine_clear';

    if (res.cloud_pattern === 'none' && res.cloud_cover >= 5) {
      res.cloud_pattern = 'high_clouds';
    }
    if (res.cloud_pattern !== undefined) {
      res.mountain_weather =
        res.cloud_pattern === 'high_clouds' || res.cloud_cover >= 7 ? 'high_overcast' : 'clear';
    }
  } else {
    res.summit_visible = false;

    const prevWasFoggy = res.visibility === 'foggy';
    const prevWasRainOrStorm = res.mountain_weather === 'rain_or_storm';

    // 旧データ互換：明らかな山体不可視表現は foggy 扱い
    const reasonSaysInvisible =
      typeof res.reason === 'string' &&
      (res.reason.includes('山全体が雲に隠れ') ||
        res.reason.includes('山は全く見え') ||
        res.reason.includes('山体が見え'));

    if (
      res.cloud_pattern === 'full_overcast' ||
      res.visible_elevation_m === 0 ||
      (prevWasFoggy && (res.visible_elevation_m === undefined || res.visible_elevation_m === 0)) ||
      (res.visible_elevation_m === undefined && reasonSaysInvisible)
    ) {
      res.visibility = 'foggy';
      res.visible_elevation_m = 0;
      res.bc_field_status = 'whiteout';
    } else if (res.visible_elevation_m === 500) {
      res.visibility = prevWasFoggy ? 'foggy' : 'cloudy';
      res.bc_field_status = 'treeline_only';
    } else {
      res.visibility = 'cloudy';
      res.visible_elevation_m = 1000;
      res.bc_field_status = 'mid_mountain_ok';
    }

    // 山頂不可視なのに 'none' や 'high_clouds' になっている矛盾を解消
    if (res.cloud_pattern === 'none' || res.cloud_pattern === 'high_clouds') {
      res.cloud_pattern = res.visible_elevation_m <= 500 ? 'mid_cloud_band' : 'summit_cap';
    }

    // mountain_weather を構造化フィールドから導出（旧データの rain_or_storm のみ保持）
    if (prevWasRainOrStorm) {
      res.mountain_weather = 'rain_or_storm';
    } else if (res.cloud_pattern !== undefined) {
      res.mountain_weather =
        res.visibility === 'foggy' || res.cloud_pattern === 'mid_cloud_band'
          ? 'summit_fog'
          : 'partly_cloudy';
    }
  }

  // 3. 日差し判定（is_sunny）の雲量・天候との物理整合
  if (
    res.cloud_cover >= 8 ||
    res.visibility === 'foggy' ||
    res.mountain_weather === 'rain_or_storm'
  ) {
    res.is_sunny = false;
  }

  // 4. confidence の値検証
  if (
    res.confidence !== undefined &&
    res.confidence !== 'high' &&
    res.confidence !== 'medium' &&
    res.confidence !== 'low'
  ) {
    res.confidence = 'medium';
  }

  res.status = 'ok';
  return res;
}
