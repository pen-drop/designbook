import { describe, expect, it } from 'vitest';
import { keepPathsAbsolute, relPath } from '../config.js';

describe('relPath', () => {
  it('is cwd-relative, and absolute once the CLI found no config (bootstrap)', () => {
    expect(relPath(`${process.cwd()}/a/b.md`)).toBe('a/b.md');
    keepPathsAbsolute();
    expect(relPath(`${process.cwd()}/a/b.md`)).toBe(`${process.cwd()}/a/b.md`);
  });
});
