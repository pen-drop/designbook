import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const REPO = resolve(__dirname, '../../../../..');
const read = (path: string): string => {
  const file = resolve(REPO, path);
  return existsSync(file) ? readFileSync(file, 'utf-8') : '';
};

const skill = read('.agents/skills/designbook/skills/design-review/SKILL.md');
const procedure = read('.agents/skills/designbook/resources/design-review.md');

describe('design-review skill', () => {
  it('is a thin index following the procedure', () => {
    expect(skill).toMatch(/^name: design-review$/m);
    expect(skill).toContain('../../resources/design-review.md');
  });

  it.each(['## Built as planned', '## What sync added', '## Existing rules', '## Gaps'])('reports under %s', (h) => {
    expect(procedure).toContain(h);
  });

  it.each([
    'plan tree',
    'plan summary',
    'validate file',
    'trigger.outputs',
    'instructions --file',
    'ExportSummary',
    'uncovered_units',
  ])('reads %s', (term) => {
    expect(procedure).toContain(term);
  });

  it('names rule file and ID per violation', () => {
    expect(procedure).toMatch(/rule file[^\n]*ID/);
  });

  it('checks rules and schema per changed file, planned or not', () => {
    expect(procedure).toMatch(/Per file the run changed, planned or not/);
    expect(procedure).toMatch(/schema error is a finding/);
  });

  it('lists a rule without a file type', () => {
    expect(procedure).toMatch(/without `trigger\.outputs`[^\n]*no file type/);
  });

  it('checks a direct edit by rules and schema alone', () => {
    expect(procedure).toMatch(/direct edit runs step 4 alone/);
  });

  it('proposes the wrong side and leaves the decision to a person', () => {
    expect(procedure).toMatch(/repair the result/);
    expect(procedure).toMatch(/change the scene or plan/);
    expect(procedure).toMatch(/person confirms/);
  });

  it('writes review.md only and repairs nothing', () => {
    expect(procedure).toContain('review.md');
    expect(procedure).toMatch(/no existing file/i);
  });

  it('adds no criterion of its own', () => {
    expect(procedure).toMatch(/no rule[^\n]*not checked/i);
  });

  it('covers pending tasks, problems.md, inapplicable rules, direct edit and digest mismatch', () => {
    for (const t of ['problems.md', 'pending', 'not applicable', 'direct edit', 'digest']) {
      expect(procedure).toContain(t);
    }
  });

  it.each([
    ['SKILL.md', skill],
    ['the procedure', procedure],
  ])('keeps %s free of the ticket system', (_name, text) => {
    expect(text).not.toBe('');
    expect(text).not.toMatch(/bakers|bb-|ticket|recipe/i);
  });

  it.each(['.agents/skills/designbook/SKILL.md', 'plugins/designbook-entry/SKILL.md'])('is indexed in %s', (p) => {
    expect(read(p)).toContain('design-review');
  });
});
