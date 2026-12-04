import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { formatNaira, koboToNairaText, nairaToKobo } from '../lib/money.js';
import { useCountdown } from '../lib/useCountdown.js';

describe('money', () => {
  it('formats whole kobo as naira at the display edge', () => {
    expect(formatNaira(500000)).toContain('5,000.00');
  });
});

describe('typing prices', () => {
  it('turns typed naira into whole kobo without float errors', () => {
    expect(nairaToKobo('5000')).toBe(500000);
    expect(nairaToKobo('5,000.50')).toBe(500050);
    expect(nairaToKobo('0.1')).toBe(10);
    expect(nairaToKobo('19.99')).toBe(1999);
    expect(nairaToKobo('abc')).toBeNull();
    expect(nairaToKobo('1.234')).toBeNull();
    expect(koboToNairaText(500050)).toBe('5000.50');
  });
});

describe('useCountdown', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('counts down to a server timestamp and expires', () => {
    const now = Date.now();
    const { result } = renderHook(() => useCountdown(new Date(now + 3000).toISOString(), new Date(now).toISOString()));
    expect(result.current.label).toBe('00:03');
    act(() => { vi.advanceTimersByTime(3500); });
    expect(result.current.expired).toBe(true);
  });

  it('corrects for a device clock that is wrong', () => {
    const now = Date.now();
    const serverNow = new Date(now + 10 * 60000).toISOString(); // device clock is 10 minutes behind
    const { result } = renderHook(() => useCountdown(new Date(now + 10 * 60000 + 60000).toISOString(), serverNow));
    expect(result.current.label).toBe('01:00');
  });
});
