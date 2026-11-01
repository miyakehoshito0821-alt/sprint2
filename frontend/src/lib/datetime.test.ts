import { describe, expect, it } from 'vitest';
import { formatDateTime, formatTime } from './datetime';

describe('formatDateTime', () => {
  it.each([
    ['2026-10-20T05:00:00Z', '2026-10-20 14:00'],
    ['2026-10-19T15:00:00Z', '2026-10-20 00:00'], // the next day in Tokyo
    ['2026-12-31T14:59:00Z', '2026-12-31 23:59'],
  ])('shows %s in Asia/Tokyo as %s', (iso, shown) => {
    expect(formatDateTime(iso)).toBe(shown);
  });
});

describe('formatTime', () => {
  it('shows only the time of day in Asia/Tokyo (S-08.E-41)', () => {
    expect(formatTime('2026-10-20T05:05:00Z')).toBe('14:05');
    expect(formatTime('2026-10-19T15:00:00Z')).toBe('00:00');
  });
});
