/**
 * `trigger.outputs`: a rule/blueprint attaches to a file type by the name a task gives its
 * output, OR-connected with `steps`/`domain`, while `filter` keeps its AND semantics.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { matchRuleFiles } from '../planning-sources.js';
import type { DesignbookConfig } from '../config.js';

let agentsDir: string;

function config(component: string): DesignbookConfig {
  return { 'frameworks.component': component, extensions: [] } as unknown as DesignbookConfig;
}

beforeAll(() => {
  agentsDir = realpathSync(mkdtempSync(join(tmpdir(), 'output-trigger-')));
  const rules = join(agentsDir, 'skills/x/rules');
  mkdirSync(rules, { recursive: true });
  writeFileSync(
    join(rules, 'vue.md'),
    '---\ntrigger:\n  outputs: [component-template]\nfilter:\n  frameworks.component: vue\n---\n# vue\n',
  );
  writeFileSync(
    join(rules, 'stories.md'),
    '---\ntrigger:\n  steps: [write-component]\n  outputs: [component-story, variant-story]\n---\n# stories\n',
  );
});

afterAll(() => rmSync(agentsDir, { recursive: true, force: true }));

const match = (step: string, component: string, outputs?: string[]) =>
  matchRuleFiles(step, config(component), agentsDir, undefined, undefined, undefined, outputs).map((f) =>
    f.split('/').pop(),
  );

describe('trigger.outputs', () => {
  it('matches a step that writes the named output', () => {
    expect(match('edit', 'vue', ['component-template'])).toContain('vue.md');
  });

  it('skips a step that writes other outputs', () => {
    expect(match('edit', 'vue', ['component-definition'])).not.toContain('vue.md');
  });

  it('filter still applies', () => {
    expect(match('edit', 'sdc', ['component-template'])).not.toContain('vue.md');
  });

  it('matches any one of several named outputs', () => {
    expect(match('edit', 'vue', ['variant-story'])).toContain('stories.md');
  });

  it('outputs undefined defers, steps still match', () => {
    const names = match('write-component', 'vue');
    expect(names).toContain('stories.md');
    expect(names).not.toContain('vue.md');
  });
});
