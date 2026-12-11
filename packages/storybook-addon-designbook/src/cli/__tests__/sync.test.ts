import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { classifyUnits } from '../sync.js';
import { recordGenerated } from '../../workflow/generated-manifest.js';
import type { DesignbookConfig } from '../../shared/config.js';

function setup(flag = true) {
  const root = mkdtempSync(join(tmpdir(), 'sync-status-'));
  const data = join(root, 'designbook');
  const config = {
    workspace: root,
    data,
    sync_target_dir: 'wp-content',
    ...(flag ? { sync_rewrite_generated: true } : {}),
  } as unknown as DesignbookConfig;
  const generate = (unit: { name: string; path: string; [k: string]: unknown }, body = '<?php // gen') => {
    const abs = join(root, 'wp-content', unit.path);
    mkdirSync(join(abs, '..'), { recursive: true });
    writeFileSync(abs, body);
    recordGenerated(data, abs, unit.name, body, unit);
    return abs;
  };
  return { root, config, generate };
}

const unit = (name: string, extra: Record<string, unknown> = {}) => ({
  name,
  path: `plugins/x/${name}.php`,
  ...extra,
});

describe('sync status classifyUnits', () => {
  it('classifies each unit, first match wins, input order kept', () => {
    const { root, config, generate } = setup();
    const absent = unit('post_type.absent');
    const foreign = unit('post_type.foreign');
    mkdirSync(join(root, 'wp-content/plugins/x'), { recursive: true });
    writeFileSync(join(root, 'wp-content', foreign.path), 'hand-written');
    const edited = unit('post_type.edited');
    appendFileSync(generate(edited), '// mine');
    const editedChanged = unit('post_type.edchg');
    appendFileSync(generate(editedChanged), '// mine');
    const changed = unit('post_type.changed');
    generate(changed);
    const unchanged = unit('post_type.same', { fields: { a: 1, b: 2 } });
    generate(unchanged);

    const result = classifyUnits(
      [
        absent,
        foreign,
        edited,
        { ...editedChanged, label: 'new' },
        { ...changed, label: 'new' },
        { name: unchanged.name, fields: { b: 2, a: 1 }, path: unchanged.path },
      ],
      config,
    );
    expect(result.map((r) => [r.name, r.status])).toEqual([
      ['post_type.absent', 'new'],
      ['post_type.foreign', 'existing'],
      ['post_type.edited', 'edited'],
      ['post_type.edchg', 'edited'],
      ['post_type.changed', 'changed'],
      ['post_type.same', 'unchanged'],
    ]);
    expect(result[0]!.path).toBe(join(root, 'wp-content', absent.path));
  });

  it('treats every present file as existing when sync_rewrite_generated is off', () => {
    const { config, generate } = setup(false);
    const u = unit('post_type.changed');
    generate(u);
    expect(classifyUnits([{ ...u, label: 'new' }], config)[0]!.status).toBe('existing');
  });

  it('runs exists_cmd with the absolute path when configured', () => {
    const { config, generate } = setup();
    const u = unit('post_type.recipe');
    generate(u);
    const withCmd = { ...config, 'backend_cmd.exists_cmd': 'false' } as unknown as DesignbookConfig;
    expect(classifyUnits([u], withCmd)[0]!.status).toBe('new');
    const testE = { ...config, 'backend_cmd.exists_cmd': 'test -e' } as unknown as DesignbookConfig;
    expect(classifyUnits([u], testE)[0]!.status).toBe('unchanged');
  });
});
