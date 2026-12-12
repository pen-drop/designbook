import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import type { Command } from 'commander';
import { loadConfig, type DesignbookConfig } from '../shared/config.js';
import { syncTargetDirResolver } from '../tools/resolvers/sync-target-dir.js';
import { hashContent, hashSource, lookupGenerated } from '../workflow/generated-manifest.js';

export type SyncStatus = 'new' | 'existing' | 'edited' | 'changed' | 'unchanged';
export interface SyncUnitRef {
  name: string;
  path: string;
  [key: string]: unknown;
}

/** `backend_cmd.exists_cmd <abs>` (exit 0 = present); without one, the file system decides. */
function existsVia(config: DesignbookConfig): (abs: string) => boolean {
  const cmd = config['backend_cmd.exists_cmd'];
  if (typeof cmd !== 'string' || cmd === '') return existsSync;
  return (abs) => spawnSync('sh', ['-c', `${cmd} "$1"`, 'sh', abs], { stdio: 'ignore' }).status === 0;
}

/**
 * Classify planned sync units (input order kept); first match wins:
 * absent → new; rewrite off or no manifest entry → existing; file hash differs → edited;
 * unit hash differs → changed; else unchanged. A hand edit is never reported as changed.
 */
export function classifyUnits(
  units: SyncUnitRef[],
  config: DesignbookConfig,
  exists: (abs: string) => boolean = existsVia(config),
): { name: string; path: string; status: SyncStatus }[] {
  const root = syncTargetDirResolver.resolve('', config, { config, params: {} }) as { value?: string; error?: string };
  if (typeof root.value !== 'string') throw new Error(root.error ?? 'sync_target_dir unresolved');
  const rewrite = config['sync_rewrite_generated'] === true;
  return units.map((unit) => {
    const path = join(root.value as string, unit.path);
    const entry = rewrite ? lookupGenerated(config.data, path) : undefined;
    const status: SyncStatus = !exists(path)
      ? 'new'
      : !entry
        ? 'existing'
        : !existsSync(path) || hashContent(readFileSync(path)) !== entry.content
          ? 'edited'
          : hashSource(unit) !== entry.source
            ? 'changed'
            : 'unchanged';
    return { name: unit.name, path, status };
  });
}

export function register(program: Command): void {
  const sync = program.command('sync').description('sync-to helpers');
  sync
    .command('status')
    .description('Classify sync units as new, existing, edited, changed or unchanged')
    .requiredOption('--units <file>', 'JSON array of SyncUnit')
    .action((opts: { units: string }) => {
      const units = JSON.parse(readFileSync(opts.units, 'utf8')) as SyncUnitRef[];
      console.log(JSON.stringify({ units: classifyUnits(units, loadConfig()) }, null, 2));
    });
}
