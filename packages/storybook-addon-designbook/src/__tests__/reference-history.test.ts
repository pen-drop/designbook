import { describe, it, expect } from 'vitest';
import { groupByReference } from '../tools/reference-history.js';

describe('groupByReference', () => {
  it('picks the highest-numbered revision as current and orders history newest first', () => {
    const g = groupByReference<{ id: string; number?: number }>([
      { id: 'a', number: 1 },
      { id: 'a', number: 3 },
      { id: 'a' },
      { id: 'a', number: 2 },
      { id: 'b', number: 1 },
    ]);
    expect(g.map((x) => x.id)).toEqual(['a', 'b']);
    expect(g[0]!.current.number).toBe(3);
    expect(g[0]!.history.map((e) => e.number)).toEqual([2, 1, undefined]);
    expect(g[1]!.history).toEqual([]);
  });

  it('keeps a reference with only unpublished revisions as one group', () => {
    const g = groupByReference<{ id: string; number?: number }>([{ id: 'a' }, { id: 'a' }]);
    expect(g).toHaveLength(1);
    expect(g[0]!.history).toHaveLength(1);
  });
});
