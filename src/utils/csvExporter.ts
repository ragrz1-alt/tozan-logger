import { format } from 'date-fns';

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  const safe = FORMULA_PREFIX_RE.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export const exportToCSV = (
  dailyData: { date: string; enter: number; exit: number }[],
  hourlyData: { hour: string; enter: number; exit: number }[]
) => {
  const lines: string[] = [];

  lines.push('--- 日別集計 ---');
  lines.push('日付,入山者数,下山者数,合計');
  dailyData.forEach(row => {
    const total = row.enter + row.exit;
    lines.push(
      [row.date, row.enter, row.exit, total].map(escapeCsvCell).join(',')
    );
  });

  lines.push('');
  lines.push('--- 時間帯別集計 ---');
  lines.push('時間帯,入山者数,下山者数,合計');
  hourlyData.forEach(row => {
    const total = row.enter + row.exit;
    lines.push(
      [row.hour, row.enter, row.exit, total].map(escapeCsvCell).join(',')
    );
  });

  const csvBody = '\uFEFF' + lines.join('\r\n') + '\r\n';
  const blob = new Blob([csvBody], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `hiker_counter_export_${format(new Date(), 'yyyyMMdd_HHmmss')}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
