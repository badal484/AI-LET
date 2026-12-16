import { describe, it, expect } from 'vitest';
import { saidAgo, memoryLine } from '../src/modules/memory/services/memoryRetriever.service.js';

/** Recalled memories carry when they were said, so old news isn't treated as today's. */
describe('memory lines say when the user said it', () => {
  const now = new Date('2026-12-16T12:00:00Z');
  const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000).toISOString();

  it('words the age', () => {
    expect(saidAgo(daysAgo(0), now)).toBe('said today');
    expect(saidAgo(daysAgo(1), now)).toBe('said yesterday');
    expect(saidAgo(daysAgo(4), now)).toBe('said 4 days ago');
    expect(saidAgo(daysAgo(7), now)).toBe('said 1 week ago');
    expect(saidAgo(daysAgo(20), now)).toBe('said 3 weeks ago');
    expect(saidAgo(daysAgo(60), now)).toBe('said 2 months ago');
    expect(saidAgo(daysAgo(400), now)).toBe('said over a year ago');
  });

  it('uses the latest time it was said (first said or repeated)', () => {
    expect(memoryLine({ content: 'User joined a gym. ', createdAt: daysAgo(90), lastReinforcedAt: daysAgo(2) }, now)).toBe(
      '- User joined a gym. (said 2 days ago)',
    );
    expect(memoryLine({ content: 'User has a cat.', createdAt: daysAgo(90), lastReinforcedAt: null }, now)).toBe(
      '- User has a cat. (said 3 months ago)',
    );
  });
});
