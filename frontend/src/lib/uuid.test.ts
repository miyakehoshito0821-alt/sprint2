import { afterEach, describe, expect, it, vi } from 'vitest';
import { uuidV4 } from './uuid';

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// 05 §0.8: the screen makes the IDs as UUID v4. Production is served over plain HTTP (06 §3),
// where crypto.randomUUID() does not exist, so uuidV4() must not rely on it.
describe('uuidV4', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('makes a UUID v4', () => {
    expect(uuidV4()).toMatch(V4);
  });

  it('makes a different ID each time', () => {
    const ids = new Set(Array.from({ length: 1000 }, uuidV4));
    expect(ids.size).toBe(1000);
  });

  it('works without crypto.randomUUID (an insecure context)', () => {
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) });
    expect(uuidV4()).toMatch(V4);
  });

  it('sets the version and variant bits whatever the random bytes are', () => {
    vi.stubGlobal('crypto', { getRandomValues: (a: Uint8Array) => a.fill(0xff) });
    expect(uuidV4()).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
    vi.stubGlobal('crypto', { getRandomValues: (a: Uint8Array) => a.fill(0x00) });
    expect(uuidV4()).toBe('00000000-0000-4000-8000-000000000000');
  });
});
