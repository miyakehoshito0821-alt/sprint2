// Date-times come from the API in UTC (05 §0.1) and are shown in Asia/Tokyo as the mock shows them,
// "2026-10-20 14:00" (03 S-05.E-31, S-09.E-02, S-09.E-35).
const parts = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Tokyo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function formatDateTime(iso: string): string {
  const p = Object.fromEntries(parts.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

/** The time of day only, "14:05" (03 S-08.E-41「下書きを保存しました（14:05）」). */
export function formatTime(iso: string): string {
  return formatDateTime(iso).slice(11);
}
