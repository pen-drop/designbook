/**
 * `plan done` validates a result against the frozen in-plan contract only — no skill
 * re-read, no discovery — and refuses when the stored digest no longer matches (AC-6).
 */
import { describe, it, expect } from 'vitest';
import { join, resolve } from 'node:path';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { Command, CommanderError } from 'commander';
import { register as registerPlan } from '../plan.js';
import { relPath } from '../../shared/config.js';
import { serializePlan, parsePlan, planDigest, type Plan } from '../../workflow/plan-document.js';
import { renderCompositionTree, type CompositionTree } from '../../workflow/plan-composition.js';
import { compilePlannedMapping } from '../../workflow/plan-composition-result.js';
import { lookupGenerated, hashContent, hashSource } from '../../workflow/generated-manifest.js';

/** Worktree root — resolves the real `.agents`/`.claude` skills tree. */
const workspaceRoot = resolve(process.cwd(), '../../');

function freshPlan(): Plan {
  const plan: Plan = {
    workflow: 'design-component',
    digest: '',
    definitions: { ComponentResult: { type: 'object', required: ['id'], properties: { id: { type: 'string' } } } },
    context: {},
    steps: [
      {
        name: 'component',
        context: [],
        tasks: [
          {
            name: 'create-component',
            title: 'pet-card',
            done: false,
            params: {},
            contract: {
              outputs: {
                component: { required: true, submission: 'data', schema: { $ref: '#/definitions/ComponentResult' } },
              },
            },
            results: null,
          },
        ],
      },
    ],
  };
  plan.digest = planDigest(plan);
  return plan;
}

async function runCli(args: string[]): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  const program = new Command();
  program.exitOverride();
  registerPlan(program);
  let stdout = '';
  let stderr = '';
  const originalOut = process.stdout.write.bind(process.stdout);
  const originalErr = process.stderr.write.bind(process.stderr);
  const originalConsoleError = console.error;
  process.stdout.write = ((chunk: string | Uint8Array) => {
    stdout += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
    return true;
  }) as typeof process.stdout.write;
  process.stderr.write = ((chunk: string | Uint8Array) => {
    stderr += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
    return true;
  }) as typeof process.stderr.write;
  console.error = ((...parts: unknown[]) => {
    stderr += `${parts.map(String).join(' ')}\n`;
  }) as typeof console.error;
  try {
    await program.parseAsync(['node', 'cli', ...args]);
  } catch (err: unknown) {
    if (err instanceof CommanderError) {
      stderr += `${err.message}\n`;
      process.exitCode = typeof err.exitCode === 'number' ? err.exitCode : 1;
    } else {
      throw err;
    }
  } finally {
    process.stdout.write = originalOut;
    process.stderr.write = originalErr;
    console.error = originalConsoleError;
  }
  return { stdout, stderr, exitCode: typeof process.exitCode === 'number' ? process.exitCode : 0 };
}

async function run(args: string[]): Promise<string> {
  const { stdout } = await runCli(args);
  return stdout;
}

/** A plan whose only obligation rule requires a task the plan may or may not contain. */
function planWithObligation(tasks: string[]): Plan {
  return {
    workflow: 'extract-reference',
    digest: 'x',
    definitions: {},
    context: {
      'ctx:publish-capture': {
        key: 'ctx:publish-capture',
        kind: 'rule',
        source: '/abs/rules/publish-capture.md',
        content: '---\nintake_obligation: the capture must be published\nrequires_task: publish-capture\n---\nBody.',
      },
    },
    steps: [
      {
        name: 'publication',
        context: ['ctx:publish-capture'],
        tasks: tasks.map((name) => ({
          name,
          title: '',
          done: false,
          params: {},
          contract: { outputs: {} },
          results: null,
        })),
      },
    ],
  };
}

describe('plan done', () => {
  it('only ticks the checkbox — it does not write the result into the plan', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'plan-done-'));
    const planPath = join(dir, 'plan.md');
    const dataPath = join(dir, 'r.json');
    writeFileSync(planPath, serializePlan(freshPlan()));
    writeFileSync(dataPath, JSON.stringify({ component: { id: 'zzz-secret-result-value' } }));
    try {
      process.exitCode = undefined;
      await run(['plan', 'done', planPath, '--task', 'create-component', '--data-file', dataPath]);
      expect(process.exitCode ?? 0).toBe(0);
      const raw = readFileSync(planPath, 'utf8');
      const after = parsePlan(raw);
      expect(after.steps[0]!.tasks[0]!.done).toBe(true); // checked off
      expect(after.steps[0]!.tasks[0]!.results).toBeNull(); // result NOT stored in the plan
      expect(raw).not.toContain('zzz-secret-result-value'); // the result value never lands in the plan
    } finally {
      process.exitCode = undefined;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects invalid results against the frozen contract', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'plan-done-'));
    const planPath = join(dir, 'plan.md');
    const dataPath = join(dir, 'r.json');
    writeFileSync(planPath, serializePlan(freshPlan()));
    writeFileSync(dataPath, JSON.stringify({ component: {} })); // missing required id
    try {
      process.exitCode = undefined;
      await run(['plan', 'done', planPath, '--task', 'create-component', '--data-file', dataPath]);
      expect(process.exitCode).toBe(1);
    } finally {
      process.exitCode = undefined;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('aborts on digest mismatch when the frozen contract is tampered with', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'plan-done-'));
    const planPath = join(dir, 'plan.md');
    const dataPath = join(dir, 'r.json');
    // Tamper: change a definition after the digest was sealed.
    const plan = freshPlan();
    plan.definitions.ComponentResult = { type: 'object', required: ['name'], properties: { name: { type: 'string' } } };
    writeFileSync(planPath, serializePlan(plan)); // digest still the pre-tamper value
    writeFileSync(dataPath, JSON.stringify({ component: { name: 'x' } }));
    try {
      process.exitCode = undefined;
      await run(['plan', 'done', planPath, '--task', 'create-component', '--data-file', dataPath]);
      expect(process.exitCode).toBe(1);
    } finally {
      process.exitCode = undefined;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('plan done data output', () => {
  it('writes a data output with a path to that file as YAML', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'plan-data-'));
    const planPath = join(dir, 'plan.md');
    const dataPath = join(dir, 'r.json');
    const outPath = join(dir, 'vision.yml');
    const plan: Plan = {
      workflow: 'vision',
      digest: '',
      definitions: {
        Vision: { type: 'object', required: ['product_name'], properties: { product_name: { type: 'string' } } },
      },
      context: {},
      steps: [
        {
          name: 'create-vision',
          context: [],
          tasks: [
            {
              name: 'create-vision',
              title: '',
              done: false,
              params: {},
              contract: {
                outputs: {
                  vision: {
                    required: true,
                    submission: 'data',
                    schema: { $ref: '#/definitions/Vision' },
                    path: outPath,
                  },
                },
              },
              results: null,
            },
          ],
        },
      ],
    };
    plan.digest = planDigest(plan);
    writeFileSync(planPath, serializePlan(plan));
    writeFileSync(dataPath, JSON.stringify({ vision: { product_name: 'PetMatch' } }));
    try {
      process.exitCode = undefined;
      await run(['plan', 'done', planPath, '--task', 'create-vision', '--data-file', dataPath]);
      expect(process.exitCode ?? 0).toBe(0);
      expect(existsSync(outPath)).toBe(true);
      expect(readFileSync(outPath, 'utf8')).toMatch(/product_name: PetMatch/);
    } finally {
      process.exitCode = undefined;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('plan done writes text data outputs raw', () => {
  it('writes a string result to a .twig path verbatim (not JSON-quoted)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'plan-twig-'));
    const planPath = join(dir, 'plan.md');
    const dataPath = join(dir, 'r.json');
    const twigPath = join(dir, 'header.twig');
    const plan: Plan = {
      workflow: 'design-shell',
      digest: '',
      definitions: {},
      context: {},
      steps: [
        {
          name: 'write-component',
          context: [],
          tasks: [
            {
              name: 'write-component',
              title: 'header',
              done: false,
              params: {},
              contract: {
                outputs: {
                  'component-twig': { required: true, submission: 'data', schema: { type: 'string' }, path: twigPath },
                },
              },
              results: null,
            },
          ],
        },
      ],
    };
    plan.digest = planDigest(plan);
    writeFileSync(planPath, serializePlan(plan));
    writeFileSync(dataPath, JSON.stringify({ 'component-twig': '<header>{{ title }}</header>' }));
    try {
      process.exitCode = undefined;
      await run(['plan', 'done', planPath, '--task', 'write-component', '--title', 'header', '--data-file', dataPath]);
      expect(process.exitCode ?? 0).toBe(0);
      expect(readFileSync(twigPath, 'utf8')).toBe('<header>{{ title }}</header>'); // raw, no quotes/escapes
    } finally {
      process.exitCode = undefined;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('plan done runs cmd validators of file outputs', () => {
  async function doneWith(content: string) {
    const dir = mkdtempSync(join(tmpdir(), 'plan-cmdval-'));
    const planPath = join(dir, 'plan.md');
    const dataPath = join(dir, 'r.json');
    const outPath = join(dir, 'out.twig');
    const plan: Plan = {
      workflow: 'sync-to',
      digest: '',
      definitions: {},
      context: {},
      steps: [
        {
          name: 'transform',
          context: [],
          tasks: [
            {
              name: 'transform',
              title: 'view',
              done: false,
              params: {},
              contract: {
                outputs: {
                  'output-file': {
                    required: true,
                    submission: 'data',
                    schema: { type: 'string' },
                    path: outPath,
                    validators: ['cmd:grep -q valid {{ file }}'],
                  },
                },
              },
              results: null,
            },
          ],
        },
      ],
    };
    plan.digest = planDigest(plan);
    writeFileSync(planPath, serializePlan(plan));
    writeFileSync(dataPath, JSON.stringify({ 'output-file': content }));
    process.exitCode = undefined;
    const { stderr } = await runCli(['plan', 'done', planPath, '--task', 'transform', '--data-file', dataPath]);
    const exitCode = process.exitCode ?? 0;
    const done = parsePlan(readFileSync(planPath, 'utf8')).steps[0]!.tasks[0]!.done;
    process.exitCode = undefined;
    rmSync(dir, { recursive: true, force: true });
    return { exitCode, done, stderr };
  }

  it('blocks completion when a validator fails on the written file', async () => {
    const r = await doneWith('broken');
    expect(r.exitCode).toBe(1);
    expect(r.done).toBe(false);
    expect(r.stderr).toMatch(/output-file/);
  });

  it('completes when every validator passes', async () => {
    const r = await doneWith('valid');
    expect(r.exitCode).toBe(0);
    expect(r.done).toBe(true);
  });
});

describe('plan seal', () => {
  it('computes and writes the digest so execution accepts the plan', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'plan-seal-'));
    const planPath = join(dir, 'plan.md');
    const plan = planWithObligation(['publish-capture']);
    plan.digest = 'PLACEHOLDER';
    writeFileSync(planPath, serializePlan(plan));
    try {
      process.exitCode = undefined;
      await run(['plan', 'seal', planPath]);
      expect(process.exitCode ?? 0).toBe(0);
      const sealed = parsePlan(readFileSync(planPath, 'utf8'));
      expect(sealed.digest).toBe(planDigest(sealed));
      expect(sealed.digest).not.toBe('PLACEHOLDER');
    } finally {
      process.exitCode = undefined;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('plan done --title (repeated task names)', () => {
  function twoComponents(): Plan {
    const p: Plan = {
      workflow: 'design-shell',
      digest: '',
      definitions: { R: { type: 'object', required: ['id'], properties: { id: { type: 'string' } } } },
      context: {},
      steps: [
        {
          name: 'write-component',
          context: [],
          tasks: ['header', 'footer'].map((title) => ({
            name: 'write-component',
            title,
            done: false,
            params: {},
            contract: {
              outputs: { component: { required: true, submission: 'data', schema: { $ref: '#/definitions/R' } } },
            },
            results: null,
          })),
        },
      ],
    };
    p.digest = planDigest(p);
    return p;
  }

  it('refuses an ambiguous name and targets the right instance with --title', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'plan-title-'));
    const planPath = join(dir, 'plan.md');
    const dataPath = join(dir, 'r.json');
    writeFileSync(planPath, serializePlan(twoComponents()));
    writeFileSync(dataPath, JSON.stringify({ component: { id: 'footer' } }));
    try {
      process.exitCode = undefined;
      await run(['plan', 'done', planPath, '--task', 'write-component', '--data-file', dataPath]);
      expect(process.exitCode).toBe(1); // ambiguous without --title

      process.exitCode = undefined;
      await run(['plan', 'done', planPath, '--task', 'write-component', '--title', 'footer', '--data-file', dataPath]);
      expect(process.exitCode ?? 0).toBe(0);
      const after = parsePlan(readFileSync(planPath, 'utf8'));
      const footer = after.steps[0]!.tasks.find((t) => t.title === 'footer')!;
      const header = after.steps[0]!.tasks.find((t) => t.title === 'header')!;
      expect(footer.done).toBe(true); // the right instance
      expect(header.done).toBe(false); // not the first one
    } finally {
      process.exitCode = undefined;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('does not drift the digest across successive done calls (run-state excluded)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'plan-drift-'));
    const planPath = join(dir, 'plan.md');
    const dataPath = join(dir, 'r.json');
    writeFileSync(planPath, serializePlan(twoComponents()));
    writeFileSync(dataPath, JSON.stringify({ component: { id: 'x' } }));
    try {
      process.exitCode = undefined;
      await run(['plan', 'done', planPath, '--task', 'write-component', '--title', 'header', '--data-file', dataPath]);
      expect(process.exitCode ?? 0).toBe(0);
      // second done on the already-partly-done plan must still pass the digest check
      await run(['plan', 'done', planPath, '--task', 'write-component', '--title', 'footer', '--data-file', dataPath]);
      expect(process.exitCode ?? 0).toBe(0);
      const after = parsePlan(readFileSync(planPath, 'utf8'));
      expect(after.steps[0]!.tasks.every((t) => t.done)).toBe(true);
    } finally {
      process.exitCode = undefined;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('plan validate', () => {
  it('reports a missing obligation with source and exits nonzero', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'plan-validate-'));
    const planPath = join(dir, 'plan.md');
    writeFileSync(planPath, serializePlan(planWithObligation([])));
    try {
      process.exitCode = undefined;
      const out = await run(['plan', 'validate', planPath]);
      expect(process.exitCode).toBe(1);
      const report = JSON.parse(out);
      expect(report.ok).toBe(false);
      expect(report.missing[0].source).toMatch(/publish-capture/);
    } finally {
      process.exitCode = undefined;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('passes a complete plan', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'plan-validate-'));
    const planPath = join(dir, 'plan.md');
    writeFileSync(planPath, serializePlan(planWithObligation(['publish-capture'])));
    try {
      process.exitCode = undefined;
      const out = await run(['plan', 'validate', planPath]);
      expect(process.exitCode ?? 0).toBe(0);
      expect(JSON.parse(out).ok).toBe(true);
    } finally {
      process.exitCode = undefined;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('plan steps', () => {
  it('lists steps and per-task checkbox state without discovery', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'plan-steps-'));
    const planPath = join(dir, 'plan.md');
    const plan = planWithObligation(['publish-capture']);
    plan.steps[0]!.tasks[0]!.done = true;
    writeFileSync(planPath, serializePlan(plan));
    try {
      const out = await run(['plan', 'steps', planPath]);
      const overview = JSON.parse(out);
      expect(overview.workflow).toBe('extract-reference');
      expect(overview.steps[0].tasks[0]).toEqual({ name: 'publish-capture', title: '', done: true });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('plan build --ephemeral', () => {
  it('seals under plans/.ephemeral as a bare .md file, not the canonical folder', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'plan-ephemeral-'));
    const dataDir = join(dir, 'data');
    const configPath = join(dir, 'config.json');
    const tasksPath = join(dir, 'tasks.json');
    writeFileSync(
      configPath,
      JSON.stringify({
        data: dataDir,
        technology: 'html',
        backend: 'drupal',
        'frameworks.component': 'sdc',
        'frameworks.css': 'tailwind',
        extensions: [],
      }),
    );
    writeFileSync(
      tasksPath,
      JSON.stringify({
        workflow: 'vision',
        tasks: [{ step: 'create-vision', task: 'create-vision', title: 'v', params: {} }],
      }),
    );
    try {
      process.exitCode = undefined;
      const out = await run([
        'plan',
        'build',
        'vision',
        '--tasks',
        tasksPath,
        '--ephemeral',
        '--config-dir',
        workspaceRoot,
        '--config',
        configPath,
        '--format',
        'json',
      ]);
      expect(process.exitCode ?? 0).toBe(0);
      const result = JSON.parse(out);
      expect(result.ok).toBe(true);
      expect(result.ephemeral).toBe(true);
      expect(result.plan).toContain('.ephemeral');
      expect(result.plan.endsWith('.md')).toBe(true);
      expect(result.plan.endsWith('.plan.md')).toBe(false);
      expect(existsSync(result.plan)).toBe(true);
      expect(result.steps).toBeGreaterThan(0);
      expect(result.tasks).toBeGreaterThan(0);
    } finally {
      process.exitCode = undefined;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('plan build --name', () => {
  function setupFixture() {
    const dir = mkdtempSync(join(tmpdir(), 'plan-name-'));
    const dataDir = join(dir, 'data');
    const configPath = join(dir, 'config.json');
    const tasksPath = join(dir, 'tasks.json');
    writeFileSync(
      configPath,
      JSON.stringify({
        data: dataDir,
        technology: 'html',
        backend: 'drupal',
        'frameworks.component': 'sdc',
        'frameworks.css': 'tailwind',
        extensions: [],
      }),
    );
    writeFileSync(
      tasksPath,
      JSON.stringify({
        workflow: 'vision',
        tasks: [{ step: 'create-vision', task: 'create-vision', title: 'v', params: {} }],
      }),
    );
    return { dir, dataDir, configPath, tasksPath };
  }

  it('refuses to persist a plan without --name, --output, or --ephemeral', async () => {
    const { dir, configPath, tasksPath } = setupFixture();
    try {
      process.exitCode = undefined;
      await run([
        'plan',
        'build',
        'vision',
        '--tasks',
        tasksPath,
        '--config-dir',
        workspaceRoot,
        '--config',
        configPath,
      ]);
      expect(process.exitCode).toBe(1);
    } finally {
      process.exitCode = undefined;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('writes plans/<date>-<slug>/plan.md and returns that exact path', async () => {
    const { dir, dataDir, configPath, tasksPath } = setupFixture();
    const today = new Date().toISOString().slice(0, 10);
    try {
      process.exitCode = undefined;
      const out = await run([
        'plan',
        'build',
        'vision',
        '--tasks',
        tasksPath,
        '--name',
        'Panel Removal!',
        '--config-dir',
        workspaceRoot,
        '--config',
        configPath,
        '--format',
        'json',
      ]);
      expect(process.exitCode ?? 0).toBe(0);
      const result = JSON.parse(out);
      expect(result.ok).toBe(true);
      expect(result.plan).toBe(relPath(join(dataDir, 'plans', `${today}-panel-removal`, 'plan.md')));
      expect(existsSync(result.plan)).toBe(true);
    } finally {
      process.exitCode = undefined;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('auto-suffixes the slug on a same-day collision instead of overwriting', async () => {
    const { dir, dataDir, configPath, tasksPath } = setupFixture();
    const today = new Date().toISOString().slice(0, 10);
    try {
      process.exitCode = undefined;
      const first = JSON.parse(
        await run([
          'plan',
          'build',
          'vision',
          '--tasks',
          tasksPath,
          '--name',
          'panel removal',
          '--config-dir',
          workspaceRoot,
          '--config',
          configPath,
          '--format',
          'json',
        ]),
      );
      const second = JSON.parse(
        await run([
          'plan',
          'build',
          'vision',
          '--tasks',
          tasksPath,
          '--name',
          'panel removal',
          '--config-dir',
          workspaceRoot,
          '--config',
          configPath,
          '--format',
          'json',
        ]),
      );
      expect(first.plan).toBe(relPath(join(dataDir, 'plans', `${today}-panel-removal`, 'plan.md')));
      expect(second.plan).toBe(relPath(join(dataDir, 'plans', `${today}-panel-removal-2`, 'plan.md')));
      expect(existsSync(first.plan)).toBe(true);
      expect(existsSync(second.plan)).toBe(true);
    } finally {
      process.exitCode = undefined;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('writes no plan when the composition tree cannot be derived', async () => {
    const { dir, dataDir, configPath, tasksPath } = setupFixture();
    const taskList = JSON.parse(readFileSync(tasksPath, 'utf8'));
    writeFileSync(tasksPath, JSON.stringify({ ...taskList, composition: { data_model: {} } }));
    try {
      process.exitCode = undefined;
      await runCli([
        'plan',
        'build',
        'vision',
        '--tasks',
        tasksPath,
        '--name',
        'broken composition',
        '--config-dir',
        workspaceRoot,
        '--config',
        configPath,
      ]).catch(() => undefined);
      expect(existsSync(join(dataDir, 'plans'))).toBe(false);
    } finally {
      process.exitCode = undefined;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects a --name that normalizes to an empty slug', async () => {
    const { dir, configPath, tasksPath } = setupFixture();
    try {
      process.exitCode = undefined;
      await run([
        'plan',
        'build',
        'vision',
        '--tasks',
        tasksPath,
        '--name',
        '!!!',
        '--config-dir',
        workspaceRoot,
        '--config',
        configPath,
      ]);
      expect(process.exitCode).toBe(1);
    } finally {
      process.exitCode = undefined;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

const signageFixturePath = resolve(process.cwd(), 'src/__tests__/fixtures/plans/signage-tasks.json');

function setupSignage() {
  const dir = mkdtempSync(join(tmpdir(), 'plan-tree-'));
  const dataDir = join(dir, 'data');
  mkdirSync(dataDir, { recursive: true });
  const configPath = join(dir, 'config.json');
  const tasksPath = join(dir, 'tasks.json');
  const planPath = join(dir, 'plan.md');
  writeFileSync(
    configPath,
    JSON.stringify({
      data: dataDir,
      technology: 'html',
      backend: 'none',
      'frameworks.component': 'vue',
      'frameworks.css': 'tailwind',
      extensions: [],
      'component.namespace': 'test_integration_vue',
    }),
  );
  writeFileSync(tasksPath, readFileSync(signageFixturePath, 'utf8'));
  return { dir, dataDir, configPath, tasksPath, planPath };
}

function listedPlanFiles(dataDir: string): string[] {
  const plans = join(dataDir, 'plans');
  if (!existsSync(plans)) return [];
  return readdirSync(plans, { recursive: true }).map(String);
}

describe('plan tree and plan build --format', () => {
  it('prints equivalent trees from saved JSON build and plan tree', async () => {
    const { dir, configPath, tasksPath, planPath } = setupSignage();
    try {
      process.exitCode = undefined;
      const built = JSON.parse(
        await run([
          'plan',
          'build',
          'design-entity',
          '--tasks',
          tasksPath,
          '--output',
          planPath,
          '--config-dir',
          workspaceRoot,
          '--config',
          configPath,
          '--format',
          'json',
        ]),
      ) as { tree: CompositionTree };
      const inspected = JSON.parse(await run(['plan', 'tree', planPath, '--format', 'json'])) as CompositionTree;
      expect(built.tree).toEqual(inspected);
      const text = await run(['plan', 'tree', planPath]);
      expect(text).toContain('paragraph.signage [full]');
    } finally {
      process.exitCode = undefined;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('ends plan build text with the saved path then the rendered tree', async () => {
    const { dir, configPath, tasksPath, planPath } = setupSignage();
    try {
      process.exitCode = undefined;
      const { stdout, exitCode } = await runCli([
        'plan',
        'build',
        'design-entity',
        '--tasks',
        tasksPath,
        '--output',
        planPath,
        '--config-dir',
        workspaceRoot,
        '--config',
        configPath,
      ]);
      expect(exitCode).toBe(0);
      expect(stdout).toContain(planPath);
      const treeText = await run(['plan', 'tree', planPath]);
      expect(stdout.trimEnd().endsWith(treeText.trimEnd())).toBe(true);
      const rendered = renderCompositionTree(
        JSON.parse(await run(['plan', 'tree', planPath, '--format', 'json'])) as CompositionTree,
      );
      expect(stdout.trimEnd().endsWith(rendered.trimEnd())).toBe(true);
    } finally {
      process.exitCode = undefined;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('previews a task list without writing a plan directory or file', async () => {
    const { dir, dataDir, configPath, tasksPath, planPath } = setupSignage();
    try {
      process.exitCode = undefined;
      const { stdout, exitCode } = await runCli([
        'plan',
        'tree',
        tasksPath,
        '--workflow',
        'design-entity',
        '--config-dir',
        workspaceRoot,
        '--config',
        configPath,
      ]);
      expect(exitCode).toBe(0);
      expect(stdout).toContain('paragraph.signage [full]');
      expect(existsSync(planPath)).toBe(false);
      expect(listedPlanFiles(dataDir)).toEqual([]);
      const preview = JSON.parse(
        await run([
          'plan',
          'tree',
          tasksPath,
          '--workflow',
          'design-entity',
          '--config-dir',
          workspaceRoot,
          '--config',
          configPath,
          '--format',
          'json',
        ]),
      ) as CompositionTree;
      expect(preview.roots.length).toBeGreaterThan(0);
      expect(existsSync(planPath)).toBe(false);
      expect(listedPlanFiles(dataDir)).toEqual([]);
    } finally {
      process.exitCode = undefined;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('writes no file when plan build is invalid', async () => {
    const { dir, configPath, tasksPath, planPath } = setupSignage();
    const list = JSON.parse(readFileSync(tasksPath, 'utf8')) as {
      tasks: Array<{ params?: { bindings?: Array<{ field: string }> } }>;
    };
    const mapping = list.tasks.find((t) => t.params?.bindings);
    mapping!.params!.bindings![0]!.field = 'field_nope';
    writeFileSync(tasksPath, JSON.stringify(list));
    try {
      process.exitCode = undefined;
      const { exitCode, stderr } = await runCli([
        'plan',
        'build',
        'design-entity',
        '--tasks',
        tasksPath,
        '--output',
        planPath,
        '--config-dir',
        workspaceRoot,
        '--config',
        configPath,
      ]);
      expect(exitCode).toBe(1);
      expect(stderr).toMatch(/field_nope/);
      expect(existsSync(planPath)).toBe(false);
    } finally {
      process.exitCode = undefined;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('renders a saved tree after baseline workspace files are removed', async () => {
    const { dir, dataDir, configPath, tasksPath, planPath } = setupSignage();
    try {
      process.exitCode = undefined;
      const { exitCode } = await runCli([
        'plan',
        'build',
        'design-entity',
        '--tasks',
        tasksPath,
        '--output',
        planPath,
        '--config-dir',
        workspaceRoot,
        '--config',
        configPath,
        '--format',
        'json',
      ]);
      expect(exitCode).toBe(0);
      rmSync(configPath, { force: true });
      rmSync(tasksPath, { force: true });
      rmSync(dataDir, { recursive: true, force: true });
      const text = await run(['plan', 'tree', planPath]);
      expect(process.exitCode ?? 0).toBe(0);
      expect(text).toContain('paragraph.signage [full]');
    } finally {
      process.exitCode = undefined;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('refuses plan tree when the sealed digest is tampered', async () => {
    const { dir, configPath, tasksPath, planPath } = setupSignage();
    try {
      process.exitCode = undefined;
      await run([
        'plan',
        'build',
        'design-entity',
        '--tasks',
        tasksPath,
        '--output',
        planPath,
        '--config-dir',
        workspaceRoot,
        '--config',
        configPath,
        '--format',
        'json',
      ]);
      const parsed = parsePlan(readFileSync(planPath, 'utf8'));
      parsed.workflow = 'design-screen';
      writeFileSync(planPath, serializePlan(parsed));
      process.exitCode = undefined;
      const { exitCode, stderr } = await runCli(['plan', 'tree', planPath]);
      expect(exitCode).toBe(1);
      expect(stderr).toMatch(/digest/);
    } finally {
      process.exitCode = undefined;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects an invalid format and a missing input path', async () => {
    const { dir, planPath } = setupSignage();
    writeFileSync(planPath, '# not a used plan\n');
    try {
      process.exitCode = undefined;
      const badFormat = await runCli(['plan', 'tree', planPath, '--format', 'yaml']);
      expect(badFormat.exitCode).toBe(1);
      expect(badFormat.stderr).toMatch(/yaml|format/i);

      process.exitCode = undefined;
      const missing = await runCli(['plan', 'tree', join(dir, 'missing.md')]);
      expect(missing.exitCode).toBe(1);
      expect(missing.stderr.length).toBeGreaterThan(0);
    } finally {
      process.exitCode = undefined;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('plan done composition enforcement', () => {
  async function sealSignage() {
    const setup = setupSignage();
    const { exitCode } = await runCli([
      'plan',
      'build',
      'design-entity',
      '--tasks',
      setup.tasksPath,
      '--output',
      setup.planPath,
      '--config-dir',
      workspaceRoot,
      '--config',
      setup.configPath,
      '--format',
      'json',
    ]);
    expect(exitCode).toBe(0);
    const plan = parsePlan(readFileSync(setup.planPath, 'utf8'));
    return { ...setup, plan };
  }

  it('rejects a scene whose items differ and leaves plan and data-output bytes unchanged', async () => {
    const { dir, planPath, plan } = await sealSignage();
    const task = plan.steps.flatMap((s) => s.tasks).find((t) => t.name === 'write-scene')!;
    const outPath = task.contract.outputs['scene-file']?.path;
    const beforePlan = readFileSync(planPath);
    const beforeOut = outPath && existsSync(outPath) ? readFileSync(outPath) : null;
    const dataPath = join(dir, 'scene.json');
    writeFileSync(
      dataPath,
      JSON.stringify({
        'scene-file': {
          id: 'signage',
          title: 'Signage',
          scenes: [
            {
              name: 'Signage',
              items: [{ entity: 'paragraph.signage', view_mode: 'teaser', record: 1 }],
            },
          ],
        },
      }),
    );
    try {
      process.exitCode = undefined;
      const { exitCode } = await runCli([
        'plan',
        'done',
        planPath,
        '--task',
        'write-scene',
        '--title',
        'Signage',
        '--data-file',
        dataPath,
      ]);
      expect(exitCode).toBe(1);
      const after = parsePlan(readFileSync(planPath, 'utf8'));
      expect(after.steps.flatMap((s) => s.tasks).find((t) => t.name === 'write-scene')!.done).toBe(false);
      expect(readFileSync(planPath)).toEqual(beforePlan);
      if (outPath) {
        if (beforeOut === null) expect(existsSync(outPath)).toBe(false);
        else expect(readFileSync(outPath)).toEqual(beforeOut);
      }
    } finally {
      process.exitCode = undefined;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('completes map-entity when the submitted expression matches the declared bindings', async () => {
    const { dir, planPath, plan } = await sealSignage();
    const task = plan.steps
      .flatMap((s) => s.tasks)
      .find((t) => t.name.includes('map-entity') && t.title === 'signage')!;
    expect(task.contract.outputs['entity-mapping']?.path).toContain(join(dir, 'data'));
    expect(task.contract.outputs['entity-mapping']?.path).not.toContain('$DESIGNBOOK_DATA');
    const dataPath = join(dir, 'mapping.json');
    writeFileSync(dataPath, JSON.stringify({ 'entity-mapping': compilePlannedMapping(task, plan) }));
    try {
      process.exitCode = undefined;
      const { exitCode } = await runCli([
        'plan',
        'done',
        planPath,
        '--task',
        task.name,
        '--title',
        'signage',
        '--data-file',
        dataPath,
      ]);
      expect(exitCode).toBe(0);
      const after = parsePlan(readFileSync(planPath, 'utf8'));
      expect(
        after.steps.flatMap((s) => s.tasks).find((t) => t.title === 'signage' && t.name.includes('map-entity'))!.done,
      ).toBe(true);
    } finally {
      process.exitCode = undefined;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('emits the compiled mapping expression for a map-entity task given as nodes', async () => {
    const { dir, planPath, plan } = await sealSignage();
    const task = plan.steps
      .flatMap((s) => s.tasks)
      .find((t) => t.name.includes('map-entity') && t.title === 'signage')!;
    const { component, bindings, ...rest } = task.params;
    task.params = { ...rest, nodes: [{ component, bindings }] };
    writeFileSync(planPath, serializePlan(plan));
    try {
      process.exitCode = undefined;
      const { stdout, exitCode } = await runCli(['plan', 'instructions', planPath, '--step', 'map-entity']);
      expect(exitCode).toBe(0);
      const payload = JSON.parse(stdout) as {
        tasks: Array<{ title: string; name: string; expected_mapping?: string }>;
      };
      const signage = payload.tasks.find((t) => t.title === 'signage' && t.name.includes('map-entity'))!;
      expect(signage.expected_mapping).toBe(compilePlannedMapping(task, plan));
    } finally {
      process.exitCode = undefined;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('emits the compiled mapping expression on map-entity plan instructions', async () => {
    const { dir, planPath, plan } = await sealSignage();
    try {
      process.exitCode = undefined;
      const { stdout, exitCode } = await runCli(['plan', 'instructions', planPath, '--step', 'map-entity']);
      expect(exitCode).toBe(0);
      const payload = JSON.parse(stdout) as {
        tasks: Array<{ title: string; name: string; expected_mapping?: string }>;
      };
      const signage = payload.tasks.find((t) => t.title === 'signage' && t.name.includes('map-entity'))!;
      const task = plan.steps
        .flatMap((s) => s.tasks)
        .find((t) => t.name.includes('map-entity') && t.title === 'signage')!;
      expect(signage.expected_mapping).toBe(compilePlannedMapping(task, plan));
    } finally {
      process.exitCode = undefined;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

const treeContract = (name: string, props: string[], slots: string[]) => ({
  component: name,
  group: 'layout',
  props: {
    type: 'object',
    properties: Object.fromEntries(props.map((p) => [p, { type: 'string' }])),
    required: [],
    additionalProperties: false,
  },
  slots: Object.fromEntries(slots.map((slot) => [slot, { description: slot, required: false }])),
});

const homeTree = [
  {
    component: 'test_integration_vue:section',
    slots: {
      column_1: [
        {
          component: 'test_integration_vue:hero',
          slots: { content: [{ component: 'test_integration_vue:rich_snippet', props: { headline: 'Home' } }] },
        },
      ],
    },
  },
];
const aboutTree = [{ component: 'test_integration_vue:rich_snippet', props: { headline: 'About' } }];

function setupTree() {
  const setup = setupSignage();
  writeFileSync(
    setup.tasksPath,
    JSON.stringify({
      workflow: 'design-entity',
      composition: {
        components: [],
        mappings: [],
        samples: [],
        scenes: [],
        data_model: {
          content: {
            canvas_page: {
              landing_page: {
                fields: { components: { type: 'component_tree' } },
                view_modes: { full: { template: 'canvas' } },
              },
            },
          },
        },
      },
      tasks: [
        {
          step: 'write-component',
          task: 'write-component',
          title: 'section',
          params: { component: treeContract('section', [], ['column_1']) },
        },
        {
          step: 'write-component',
          task: 'write-component',
          title: 'hero',
          params: { component: treeContract('hero', [], ['content']) },
        },
        {
          step: 'write-component',
          task: 'write-component',
          title: 'rich_snippet',
          params: { component: treeContract('rich_snippet', ['headline'], []) },
        },
        {
          step: 'create-sample-data',
          task: 'create-sample-data',
          title: 'landing_page',
          params: {
            section_id: 'home',
            bundle: { entity_type: 'canvas_page', bundle: 'landing_page' },
            data_model: {},
            components_dir: join(setup.dir, 'components'),
            records: [
              { id: 'home', summary: 'Home', values: { components: homeTree } },
              { id: 'about', summary: 'About', values: { components: aboutTree } },
            ],
          },
        },
        {
          step: 'map-entity',
          task: 'map-entity--design-screen',
          title: 'landing_page',
          params: {
            mapping: { entity_type: 'canvas_page', bundle: 'landing_page', mode_kind: 'view', view_mode: 'full' },
            data_model: {},
          },
        },
      ],
    }),
  );
  return setup;
}

const buildArgs = (s: ReturnType<typeof setupTree>, ...extra: string[]) => [
  'plan',
  'build',
  'design-entity',
  '--tasks',
  s.tasksPath,
  '--output',
  s.planPath,
  '--config-dir',
  workspaceRoot,
  '--config',
  s.configPath,
  ...extra,
];

describe('plan tree / build / done — component_tree samples', () => {
  it('draft tree, build and sealed tree agree on the nested per-record hierarchy', async () => {
    const s = setupTree();
    try {
      process.exitCode = undefined;
      const draftArgs = [
        'plan',
        'tree',
        s.tasksPath,
        '--workflow',
        'design-entity',
        '--config-dir',
        workspaceRoot,
        '--config',
        s.configPath,
      ];
      const draft = JSON.parse(await run([...draftArgs, '--format', 'json'])) as CompositionTree;
      const built = JSON.parse(await run(buildArgs(s, '--format', 'json'))) as { tree: CompositionTree };
      const sealed = JSON.parse(await run(['plan', 'tree', s.planPath, '--format', 'json'])) as CompositionTree;
      expect(built.tree).toEqual(draft);
      expect(sealed).toEqual(draft);
      expect(draft.roots.map((r) => r.record)).toEqual([0, 1]);

      const text = await run(['plan', 'tree', s.planPath]);
      expect(await run(draftArgs)).toBe(text);
      expect(text).toBe(
        [
          'canvas_page.landing_page [full] record 0',
          '└─ test_integration_vue:section (neu)',
          '   └─ slot column_1',
          '      └─ test_integration_vue:hero (neu)',
          '         └─ slot content',
          '            └─ test_integration_vue:rich_snippet (neu)',
          'canvas_page.landing_page [full] record 1',
          '└─ test_integration_vue:rich_snippet (neu)',
          '',
        ].join('\n'),
      );
    } finally {
      process.exitCode = undefined;
      rmSync(s.dir, { recursive: true, force: true });
    }
  });

  async function sealTree() {
    const s = setupTree();
    process.exitCode = undefined;
    expect((await runCli(buildArgs(s, '--format', 'json'))).exitCode).toBe(0);
    return { ...s, plan: parsePlan(readFileSync(s.planPath, 'utf8')) };
  }

  async function done(s: Awaited<ReturnType<typeof sealTree>>, task: string, data: unknown) {
    const dataPath = join(s.dir, 'result.json');
    writeFileSync(dataPath, JSON.stringify(data));
    process.exitCode = undefined;
    return runCli(['plan', 'done', s.planPath, '--task', task, '--title', 'landing_page', '--data-file', dataPath]);
  }

  const taskState = (planPath: string, name: string) =>
    parsePlan(readFileSync(planPath, 'utf8'))
      .steps.flatMap((st) => st.tasks)
      .find((t) => t.name === name)!;

  it.each([
    ['map-entity--design-screen', 'entity-mapping'],
    ['create-sample-data', 'sample-data'],
  ])('rejects a bad %s result without writes, then completes the exact one', async (name, key) => {
    const s = await sealTree();
    try {
      const task = s.plan.steps.flatMap((st) => st.tasks).find((t) => t.name === name)!;
      const outPath = task.contract.outputs[key]?.path;
      expect(outPath).toBeTruthy();
      const beforePlan = readFileSync(s.planPath);
      const beforeOut = outPath && existsSync(outPath) ? readFileSync(outPath) : null;
      const rows = (trees: unknown[]) =>
        ['home', 'about'].map((id, i) => ({ id, components: trees[i], __designbook: { section: 'home' } }));
      const bad =
        key === 'entity-mapping'
          ? '(\n  $record := $;\n  [{ "component": "test_integration_vue:section", "slots": { "column_1": $record.components } }]\n)\n'
          : rows([homeTree, [{ component: 'test_integration_vue:rich_snippet', props: { headline: 'Changed' } }]]);
      const good = key === 'entity-mapping' ? compilePlannedMapping(task, s.plan) : rows([homeTree, aboutTree]);

      const rejected = await done(s, name, { [key]: bad });
      expect(rejected.exitCode).toBe(1);
      expect(readFileSync(s.planPath)).toEqual(beforePlan);
      expect(taskState(s.planPath, name).done).toBe(false);
      if (outPath) {
        if (beforeOut === null) expect(existsSync(outPath)).toBe(false);
        else expect(readFileSync(outPath)).toEqual(beforeOut);
      }

      const accepted = await done(s, name, { [key]: good });
      expect(accepted.exitCode).toBe(0);
      expect(taskState(s.planPath, name).done).toBe(true);
      expect(existsSync(outPath!)).toBe(true);
    } finally {
      process.exitCode = undefined;
      rmSync(s.dir, { recursive: true, force: true });
    }
  });
});

describe('plan done records fingerprinted outputs', () => {
  async function doneWith(content: string) {
    const dir = mkdtempSync(join(tmpdir(), 'plan-fp-'));
    writeFileSync(join(dir, 'designbook.config.yml'), 'backend: wordpress\n');
    const planPath = join(dir, 'plan.md');
    const dataPath = join(dir, 'r.json');
    const outPath = join(dir, 'plugin', 'fields', 'post-job.php');
    const unit = { name: 'fields-post-job', path: 'fields/post-job.php' };
    const plan: Plan = {
      workflow: 'sync-to',
      digest: '',
      definitions: {},
      context: {},
      steps: [
        {
          name: 'transform',
          context: [],
          tasks: [
            {
              name: 'transform',
              title: 'job',
              done: false,
              params: { unit },
              contract: {
                outputs: {
                  'output-file': {
                    required: true,
                    submission: 'data',
                    schema: { type: 'string' },
                    path: outPath,
                    validators: ['cmd:grep -q valid {{ file }}'],
                    fingerprint: 'unit',
                  },
                },
              },
              results: null,
            },
          ],
        },
      ],
    };
    plan.digest = planDigest(plan);
    writeFileSync(planPath, serializePlan(plan));
    writeFileSync(dataPath, JSON.stringify({ 'output-file': content }));
    const prev = process.cwd();
    process.chdir(dir);
    process.exitCode = undefined;
    try {
      await runCli(['plan', 'done', planPath, '--task', 'transform', '--data-file', dataPath]);
    } finally {
      process.chdir(prev);
      process.exitCode = undefined;
    }
    return { dataDir: join(dir, 'designbook'), outPath, unit };
  }

  it('records the written file with the unit name and hashes', async () => {
    const { dataDir, outPath, unit } = await doneWith('valid');
    expect(lookupGenerated(dataDir, outPath)).toEqual({
      unit: unit.name,
      content: hashContent('valid'),
      source: hashSource(unit),
    });
  });

  it('records nothing when a validator fails', async () => {
    const { dataDir, outPath } = await doneWith('broken');
    expect(lookupGenerated(dataDir, outPath)).toBeUndefined();
  });
});
