const WEEKDAYS = '日一二三四五六';

/** 'YYYY-MM-DDTHH:mm' / 'YYYY-MM-DD' / 'HH:mm' → 「12月19日 周六 20:00」（今年的日期不写年份） */
export function formatPickerValue(value: string, type: 'datetime-local' | 'date' | 'time', now = new Date()): string {
  if (type === 'time') return value.slice(0, 5);
  const [datePart, timePart] = value.split('T');
  const [y, m, d] = (datePart ?? '').split('-').map(Number);
  if (!y || !m || !d) return value;
  const weekday = WEEKDAYS[new Date(y, m - 1, d).getDay()];
  const year = y === now.getFullYear() ? '' : `${y}年`;
  const time = type === 'datetime-local' && timePart ? ` ${timePart.slice(0, 5)}` : '';
  return `${year}${m}月${d}日 周${weekday}${time}`;
}
