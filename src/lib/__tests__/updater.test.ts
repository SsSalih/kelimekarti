import { describe, expect, it } from 'vitest';
import { compareSemver } from '../appUpdater';

describe('compareSemver', () => {
  it('handles leading v prefix and patch increments', () => {
    expect(compareSemver('v1.1.3', '1.1.2')).toBe(1);
    expect(compareSemver('1.1.2', 'v1.1.3')).toBe(-1);
  });

  it('handles minor and major rollovers', () => {
    expect(compareSemver('1.2.0', '1.1.9')).toBe(1);
    expect(compareSemver('2.0.0', '1.9.9')).toBe(1);
    expect(compareSemver('1.10.0', '1.2.0')).toBe(1);
  });

  it('returns 0 for equal versions including differing segment lengths', () => {
    expect(compareSemver('1.1.0', 'v1.1.0')).toBe(0);
    expect(compareSemver('1.1', '1.1.0')).toBe(0);
  });

  it('ignores prerelease/build metadata cleanly and handles malformed inputs', () => {
    expect(compareSemver('v1.2.0-beta.1', '1.1.9')).toBe(1);
    expect(compareSemver('latest-apk', '1.1.0')).toBe(0);
    expect(compareSemver('', '1.1.0')).toBe(0);
  });
});
