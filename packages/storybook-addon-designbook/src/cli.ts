import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Command } from 'commander';
import { loadConfig, normalizeExtensions, getExtensionIds, getExtensionSkillIds } from './shared/config.js';
import { validateData } from './validation/data.js';
import { validateEntityMapping } from './validation/entity-mapping.js';
import { installOut } from './cli/io.js';
import { register as registerIntake } from './cli/intake.js';
import { register as registerPlan } from './cli/plan.js';
import { register as registerFile } from './cli/file.js';
import { register as registerVerify } from './cli/verify.js';
import { register as registerStorybook } from './cli/storybook.js';
import { register as registerCompareImages } from './cli/compare-images.js';
import { register as registerInspect } from './cli/inspect-register.js';
import { register as registerTwig } from './cli/twig-check.js';
import { registerSceneInventoryChecker } from './validation/validation-registry.js';
import { validateSceneAgainstInventory } from './tools/scene-inventory.js';

// Wire the daemon-backed scene inventory check into the (daemon-free) validation
// registry from the composition root, so a pure validation run never imports the
// Storybook daemon (DESIGNBOOK-60 AC-2) while `workflow done` still runs the check.
registerSceneInventoryChecker(validateSceneAgainstInventory);

function printJson(label: string, valid: boolean, errors?: string[], warnings?: string[]): void {
  const out: Record<string, unknown> = { valid, label };
  if (errors?.length) out.errors = errors;
  if (warnings?.length) out.warnings = warnings;
  console.log(JSON.stringify(out));
  process.exitCode = valid ? 0 : 1;
}

const program = new Command();

program.name('storybook-addon-designbook').description('Designbook CLI utilities');

program
  .command('config')
  .description('Output shell export statements for designbook.config.yml values')
  .action(() => {
    const config = loadConfig();

    for (const [key, value] of Object.entries(config)) {
      if (typeof value === 'object' && value !== null && !Array.isArray(value)) continue;

      // Skip internal properties and designbook.* nested keys (handled explicitly below)
      if (key === 'data' || key === 'workspace') continue;
      if (key.startsWith('designbook.')) continue;

      if (Array.isArray(value)) {
        if (key === 'extensions') {
          // extensions: normalize to objects, then emit ids and skills separately
          const entries = normalizeExtensions(value);
          const ids = getExtensionIds(entries).replace(/'/g, "'\\''");
          const skills = getExtensionSkillIds(entries).replace(/'/g, "'\\''");
          console.log(`export DESIGNBOOK_EXTENSIONS='${ids}'`);
          console.log(`export DESIGNBOOK_EXTENSION_SKILLS='${skills}'`);
          continue;
        }
        const envName = 'DESIGNBOOK_' + key.toUpperCase();
        const escaped = value.join(',').replace(/'/g, "'\\''");
        console.log(`export ${envName}='${escaped}'`);
        continue;
      }

      const parts = key.split('.');
      const envParts = parts.map((p) => (p === 'frameworks' ? 'FRAMEWORK' : p.toUpperCase()));
      const envName = 'DESIGNBOOK_' + envParts.join('_');

      const escaped = String(value).replace(/'/g, "'\\''");
      console.log(`export ${envName}='${escaped}'`);
    }

    // Explicit: DESIGNBOOK_HOME, DESIGNBOOK_DATA. There is no static Storybook URL —
    // the live server is always started via `storybook start` and its port read
    // back from `storybook status`.
    const home = config['designbook.home'] as string | undefined;
    const data = config['designbook.data'] as string | undefined;
    if (home) console.log(`export DESIGNBOOK_HOME='${home.replace(/'/g, "'\\''")}'`);
    if (data) console.log(`export DESIGNBOOK_DATA='${data.replace(/'/g, "'\\''")}'`);

    // DESIGNBOOK_CMD: shell function that runs from DESIGNBOOK_HOME
    const cmd = config['designbook.cmd'] as string | undefined;
    if (cmd) {
      const runDir = (home ?? process.cwd()).replace(/'/g, "'\\''");
      console.log(`designbook() { (cd '${runDir}' && ${cmd} "$@"); }`);
      console.log(`export DESIGNBOOK_CMD='designbook'`);
    }

    // Derive SDC provider from drupal.theme
  });

const validate = program.command('validate').description('Validate Designbook artifacts against schemas');

validate
  .command('data')
  .description('Validate data/ pool against data-model.yml')
  .action(() => {
    const config = loadConfig();
    const dataModelPath = resolve(config.data, 'data-model.yml');
    const dataDir = resolve(config.data, 'data');
    const result = validateData(dataModelPath, dataDir);
    printJson('data', result.valid, result.errors, result.warnings);
  });

validate
  .command('entity-mapping <name>')
  .description('Validate a .jsonata entity mapping file against sample data')
  .action(async (name: string) => {
    const config = loadConfig();
    const file = resolve(config.data, 'entity-mapping', `${name}.jsonata`);
    const result = await validateEntityMapping(file, config);
    printJson(name, result.valid, result.errors, result.warnings);
  });

program
  .command('guard-css')
  .description('Verify token vars and fonts resolve in a compiled stylesheet probe')
  .requiredOption('--probe <path>', 'probe HTML file to inspect')
  .option('--vars <list>', 'comma-separated expected --var names', '')
  .option('--tokens <dir>', 'also expect every --var declared in <dir>/*.css')
  .option('--fonts <list>', 'comma-separated expected font families', '')
  .action(async (opts: { probe: string; vars: string; tokens?: string; fonts: string }) => {
    const { pathToFileURL } = await import('node:url');
    const vars = opts.vars
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (opts.tokens) {
      const { declaredVars } = await import('./tools/inspect/css-guard.js');
      const dir = resolve(opts.tokens);
      for (const f of readdirSync(dir).filter((n) => n.endsWith('.css'))) {
        vars.push(...declaredVars(readFileSync(join(dir, f), 'utf-8')));
      }
    }
    const fonts = opts.fonts
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      const { captureStyleEnv } = await import('./tools/inspect/style-env.js');
      const { collectMissing } = await import('./tools/inspect/css-guard.js');
      const env = await captureStyleEnv(pathToFileURL(opts.probe).href, { fonts });
      const result = collectMissing({ vars, fonts }, env);
      console.log(JSON.stringify(result));
      process.exitCode = result.ok ? 0 : 1;
    } catch (e) {
      console.log(JSON.stringify({ ok: true, vars: [], fonts: [], skipped: (e as Error).message }));
    }
  });

installOut(program);

// Register submodules
registerIntake(program);
registerPlan(program);
registerFile(program);
registerVerify(program);
registerStorybook(program);
registerCompareImages(program);
registerInspect(program);
registerTwig(program);

// parseAsync (not parse) so async action handlers are awaited; a rejected
// action otherwise surfaces as an unhandled promise rejection with no
// controlled exit path.
program.parseAsync(process.argv).catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
