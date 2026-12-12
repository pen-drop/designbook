import { describe, it, expect } from 'vitest';
import { resolve } from 'node:path';
import { resolveIntakeContext } from '../workflow/intake-resolve.js';
import { interpolate } from '../shared/template/interpolate.js';
import type { DesignbookConfig } from '../shared/config.js';

const agents = resolve(process.cwd(), '../../.agents');
const config = {
  data: '/tmp/sync-to-contract',
  backend: 'wordpress',
  'frameworks.component': 'twig',
  extensions: [],
} as unknown as DesignbookConfig;

describe('sync-to transform contract', () => {
  it('takes one unit and renders its output path from it', async () => {
    const ctx = await resolveIntakeContext('sync-to', { agentsDir: agents, config });
    const transform = ctx.steps.find((s) => s.name === 'transform')!.tasks[0]!;
    expect((transform.params_schema as { required: string[] }).required).toContain('unit');
    const path = await interpolate(
      transform.outputs['output-file']!.path!,
      { sync_target_dir: '/w', unit: { name: 'post_type.recipe', path: 'plugins/x/post-types/recipe.php' } },
      { lenient: true },
    );
    expect(path).toBe('/w/plugins/x/post-types/recipe.php');
  });

  it('fingerprints the output file by its unit, outside the result schema', async () => {
    const ctx = await resolveIntakeContext('sync-to', { agentsDir: agents, config });
    const out = ctx.steps.find((s) => s.name === 'transform')!.tasks[0]!.outputs['output-file']!;
    expect(out.fingerprint).toBe('unit');
    expect(out.schema).not.toHaveProperty('fingerprint');
  });

  it('carries hand-edit conflicts from the outtake param into the summary', async () => {
    const ctx = await resolveIntakeContext('sync-to', { agentsDir: agents, config });
    const outtake = ctx.steps.find((s) => s.name === 'outtake')!.tasks[0]!;
    const props = (outtake.params_schema as { properties: Record<string, { type?: string }> }).properties;
    expect(props.conflicts?.type).toBe('array');
    const summary = JSON.stringify(ctx.definitions);
    expect(summary).toContain('SyncConflict');
  });
});
