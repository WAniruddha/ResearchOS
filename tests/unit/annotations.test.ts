import { describe, expect, it } from 'vitest';
import { extractRuns, textAnchor, matchesAnchor, orderedFragments, projectRect, canonicalRect } from '../../src/domain/annotations';

describe('PDF evidence anchors', () => {
  it('retains extraction spaces, UTF-16 offsets, exact context and the selected occurrence', () => {
    const page = extractRuns([{ str: 'A  repeated phrase', hasEOL: true }, { str: '🪶 repeated phrase.', hasEOL: false }]);
    expect(page.text).toBe('A  repeated phrase\n🪶 repeated phrase.');
    expect(page.starts).toEqual([0, 19]);
    const start = page.text.lastIndexOf('repeated');
    const evidence = textAnchor(page.text, start, start + 15);
    expect(evidence.quote).toBe('repeated phrase');
    expect(evidence.prefix).toBe('A  repeated phrase\n🪶 ');
    expect(evidence.suffix).toBe('.');
    expect(matchesAnchor(page.text, evidence)).toBe(true);
    expect(matchesAnchor(page.text, { ...evidence, start: 3, end: 18 })).toBe(false);
    expect(matchesAnchor('Different lead\n🪶 repeated phrase.', evidence)).toBe(false);
  });
  it('stores rectangles in unrotated crop-relative coordinates at all four rotations', () => {
    const source = { x: .10, y: .20, width: .30, height: .15 };
    const known = [[.10, .20, .30, .15], [.65, .10, .15, .30], [.60, .65, .30, .15], [.20, .60, .15, .30]];
    for (const [i, rotation] of ([0, 90, 180, 270] as const).entries()) {
      const display = projectRect(source, rotation);
      Object.values(display).forEach((v, k) => expect(v).toBeCloseTo(known[i]![k]!, 10));
      const saved = canonicalRect(display, rotation);
      for (const key of ['x', 'y', 'width', 'height'] as const) expect(saved[key]).toBeCloseTo(source[key], 10);
    }
  });
  it('refuses offsets that split a supplementary character', () => {
    expect(() => textAnchor('A🪶B', 0, 2)).toThrow();
    expect(() => textAnchor('A🪶B', 2, 4)).toThrow();
  });
  it('groups by physical page and extraction offset and refuses overlapping fragments', () => {
    const rect = { x: .1, y: .2, width: .15, height: .05 };
    const first = { ...textAnchor('repeat repeat', 0, 6), pageIndex: 0, pageLabel: 'iii', rotation: 90 as const, rects: [rect] };
    const last = { ...first, ...textAnchor('repeat repeat', 7, 13) };
    const next = { ...first, pageIndex: 1, pageLabel: '1' };
    expect(orderedFragments([next, last, first])).toEqual([first, last, next]);
    expect(() => orderedFragments([first, first])).toThrow();
  });
});
